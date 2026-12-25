// Um projeto vindo de arquivo pode ter campo ausente, null ou de outro tipo. Aqui cada falta vira o valor vazio
// que o cálculo já recusa com pendência; onde ele não recusaria, vale o lado seguro e a pendência sai daqui.
import type { Cabo } from '../../nucleo/tipos';
import type { Circuito, Fase, Projeto, Quadro, Trecho } from './projeto';
import type { Ajuste, Carga, TipoCarga } from './tiposDeCarga';

export type Falta = { alvoId: string | null; mensagem: string };

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
// Tudo opcional: o que falta aparece como undefined.
const objeto = <T extends object>(v: T): Partial<T> => (v && typeof v === 'object' ? v : {});
const numeroOuNulo = (v: unknown) => v === null || typeof v === 'number';

// Só a ausência quer dizer que não há fator próprio. Um fator null passaria por zero.
const ajuste = (a: Ajuste | undefined): Ajuste | undefined => {
  if (a === undefined) return undefined;
  const o = objeto(a);
  return { fator: typeof o.fator === 'number' ? o.fator : NaN, motivo: texto(o.motivo), daTabela: typeof o.daTabela === 'number' ? o.daTabela : null };
};

const caboValido = (c: Cabo) => Boolean(c) && [c.origem, c.isolacao, c.arranjo].every((t) => typeof t === 'string')
  && (c.material === 'cobre' || c.material === 'aluminio')
  && [c.secao, c.r, c.x, c.tempRef].every(Number.isFinite) && c.secao > 0 && c.r > 0 && c.x >= 0;

export function sanear(p: Projeto): { projeto: Projeto; faltas: Falta[] } {
  const faltas: Falta[] = [];
  // Devolve se o valor serve; se não, anota a falta.
  const exigir = (serve: boolean, alvoId: string | null, mensagem: string) => {
    if (!serve) faltas.push({ alvoId, mensagem });
    return serve;
  };
  const simOuNao = (v: unknown, seguro: boolean, alvoId: string | null, mensagem: string): boolean =>
    (exigir(typeof v === 'boolean', alvoId, mensagem) ? v as boolean : seguro);
  const lista = <T,>(v: T[], nome: string): T[] => (exigir(Array.isArray(v), null, `A lista de ${nome} não pôde ser lida.`) ? v : []);

  const carga = (c: Carga, alvoId: string | null): Carga => {
    const o = objeto(c);
    const nome = texto(o.descricao) || 'Carga';
    exigir(o.cv === undefined || typeof o.cv === 'string', alvoId, `${nome}: escolha de novo a potência do motor, em cv.`);
    return {
      ...o, id: texto(o.id), descricao: texto(o.descricao), ajuste: ajuste(o.ajuste),
      cv: typeof o.cv === 'string' ? o.cv : undefined,
      reserva: simOuNao(o.reserva, false, alvoId, `${nome}: diga se é aparelho de reserva. Até lá, conta na demanda.`),
    } as Carga;
  };

  const trecho = (t: Trecho, alvoId: string): Trecho => {
    const o = objeto(t);
    const secaoValida = exigir(numeroOuNulo(o.secao), alvoId, 'Escolha a seção do cabo ou deixe-a automática.');
    const disjuntorValido = exigir(numeroOuNulo(o.disjuntor), alvoId, 'Escolha o disjuntor ou deixe-o automático.');
    const arranjoValido = exigir(o.arranjo === null || typeof o.arranjo === 'string', alvoId, 'Escolha o arranjo dos cabos ou deixe-o automático.');
    exigir(typeof o.eletroduto === 'string', alvoId, 'Confira o nome do eletroduto.');
    return {
      ...o, origemCabo: texto(o.origemCabo), eletroduto: texto(o.eletroduto),
      secao: secaoValida ? o.secao : null, disjuntor: disjuntorValido ? o.disjuntor : null, arranjo: arranjoValido ? o.arranjo : null,
      instalacao: o.instalacao && typeof o.instalacao === 'object' ? o.instalacao : undefined,
      neutroCarregado: simOuNao(o.neutroCarregado, true, alvoId,
        'Diga se o neutro é carregado por harmônicas. Até lá, vale como carregado.'),
      neutroReduzido: simOuNao(o.neutroReduzido, false, alvoId, 'Confira a redução do neutro. Até lá, ele fica igual à fase.'),
      paralelosConferidos: simOuNao(o.paralelosConferidos, false, alvoId, 'Confira os condutores em paralelo e o número de circuitos agrupados.'),
    } as Trecho;
  };

  const quadro = (q: Quadro): Quadro => {
    const o = objeto(q);
    const id = texto(o.id);
    return { ...o, id, nome: texto(o.nome), alimentador: trecho(o.alimentador!, id), ajuste: ajuste(o.ajuste) } as Quadro;
  };

  const circuito = (c: Circuito): Circuito => {
    const o = objeto(c);
    const id = texto(o.id);
    exigir(o.uso === 'iluminacao' || o.uso === 'forca', id, 'Escolha o uso do circuito: iluminação ou força.');
    return {
      ...o, id, quadroId: texto(o.quadroId), numero: texto(o.numero), nome: texto(o.nome),
      cargas: Array.isArray(o.cargas) ? o.cargas.map((x) => carga(x, id)) : [],
      fases: Array.isArray(o.fases) ? o.fases as Fase[] : [], trecho: trecho(o.trecho!, id),
      comNeutro: simOuNao(o.comNeutro, true, id, 'Diga se o circuito tem neutro. Até lá, vale como se tivesse.'),
    } as Circuito;
  };

  const cabos = lista(p.cabos, 'cabos');
  const validos = cabos.filter(caboValido);
  exigir(validos.length === cabos.length, null, 'Há cabo do projeto com dado ausente ou inválido: escolha-o de novo no catálogo.');
  const disjuntores = lista(p.disjuntores, 'disjuntores');
  exigir(disjuntores.every((d) => typeof d === 'number'), null, 'Há disjuntor sem corrente na lista de disjuntores: corrija a lista.');
  exigir(Boolean(p.ajustes) && typeof p.ajustes === 'object', null, 'Os fatores de demanda alterados não puderam ser lidos: confira-os.');

  const projeto: Projeto = {
    ...p,
    quadros: lista(p.quadros, 'quadros').map(quadro), circuitos: lista(p.circuitos, 'circuitos').map(circuito),
    aDistribuir: lista(p.aDistribuir, 'cargas a distribuir').map((c) => carga(c, null)),
    disjuntores, cabos: validos,
    ajustes: Object.fromEntries(Object.entries(objeto(p.ajustes)).map(([id, a]) => [id, ajuste(a)])),
    desprezarLeves: simOuNao(p.desprezarLeves, false, null,
      'Diga se os circuitos pouco carregados são desprezados na contagem. Até lá, todos contam.'),
  };
  return { projeto, faltas };
}

const TIPOS: Record<TipoCarga, true> = {
  iluminacao: true, tug: true, agua: true, lavanderia: true, fogao: true, 'ar-unitario': true, 'ar-central': true,
  'motor-mono': true, 'motor-tri': true, 'solda-arco': true, 'solda-resistencia': true, 'raios-x': true, especifico: true,
};

// Sem o tipo, a carga ficaria fora da demanda; sem a unidade, W valeria como VA.
export function faltasDaCarga(c: Carga): string[] {
  const nome = c.descricao || 'Carga';
  return [
    ...(Object.hasOwn(TIPOS, c.tipo) ? [] : [`${nome}: escolha o tipo da carga.`]),
    ...(c.unidade === 'W' || c.unidade === 'VA' ? [] : [`${nome}: escolha a unidade da potência, W ou VA.`]),
  ];
}
