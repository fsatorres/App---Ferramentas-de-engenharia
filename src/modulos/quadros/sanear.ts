// Um projeto vindo de arquivo pode ter campo ausente, null ou de outro tipo. Aqui cada falta vira o valor vazio
// que o cálculo já recusa com pendência; onde ele não recusaria, vale o lado seguro e a pendência sai daqui.
import type { Cabo } from '../../nucleo/tipos';
import {
  alvoDoSecundario, alvoDoTrafo, alvosDeDisjuntor, semParticularesSoltos, type Circuito, type Fase, type LinhaDeDisjuntor, type Projeto, type Quadro, type TrafoDaCarga, type Transformador, type Trecho,
} from './projeto';
import type { Ajuste, Carga, TipoCarga } from './tiposDeCarga';

// A mesma mensagem de `calcularAmpacidade`, para sair uma vez só.
const SEM_CLASSE = 'Escolha a classe da isolação: 70 °C ou 90 °C.';

export type Falta = { alvoId: string | null; mensagem: string };

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const ehObjeto = (v: unknown): v is object => typeof v === 'object' && v !== null && !Array.isArray(v);
// Tudo opcional: o que falta aparece como undefined.
const objeto = <T extends object>(v: T): Partial<T> => (ehObjeto(v) ? v : {});
const ehNumero = (v: unknown): v is number => typeof v === 'number';
const numeroOuNulo = (v: unknown) => v === null || ehNumero(v);

const caboValido = (c: Cabo) => Boolean(c) && [c.origem, c.isolacao, c.arranjo].every((t) => typeof t === 'string')
  && (c.material === 'cobre' || c.material === 'aluminio')
  && [c.secao, c.r, c.x, c.tempRef].every(Number.isFinite) && c.secao > 0 && c.r > 0 && c.x >= 0;

const marcaOuAusente = (v: unknown) => v === undefined || v === true;
const linhaValida = (l: LinhaDeDisjuntor) => {
  const numeros = (x: unknown, ...campos: string[]) => ehObjeto(x) && campos.every((k) => Number.isFinite((x as Record<string, unknown>)[k]));
  const listaDe = <T,>(v: T[], serve: (x: T) => boolean) => Array.isArray(v) && v.every(serve);
  return ehObjeto(l) && (l.curvas === null || listaDe(l.curvas, (x) => ['B', 'C', 'D'].includes(x))) && listaDe(l.capacidades, (x) => numeros(x, 'ate', 'ka'))
    && listaDe(l.correntes, (x) => numeros(x, 'de', 'ate') && numeroOuNulo(x.disparo)
      && (x.energia === null || (numeros(x.energia, 'desde', 'tensao') && listaDe(x.energia.pontos, (y) => numeros(y, 'ik', 'i2t')))));
};

export function sanear(p: Projeto): { projeto: Projeto; faltas: Falta[] } {
  const faltas: Falta[] = [];
  // Devolve se o valor serve; se não, anota a falta.
  const exigir = (serve: boolean, alvoId: string | null, mensagem: string) => {
    if (!serve) faltas.push({ alvoId, mensagem });
    return serve;
  };
  const simOuNao = (v: unknown, seguro: boolean, alvoId: string | null, mensagem: string): boolean =>
    (exigir(typeof v === 'boolean', alvoId, mensagem) ? v as boolean : seguro);
  // Só o tipo: true e [1] passariam por 1 nas comparações. O valor é conferido por quem calcula, que recusa NaN.
  const numero = (v: unknown, alvoId: string | null, nome: string): number =>
    (exigir(ehNumero(v), alvoId, `${nome}: informe um número.`) ? v as number : NaN);
  const numeroSeHouver = (v: unknown, alvoId: string | null, nome: string): number | null => (v === null ? null : numero(v, alvoId, nome));

  // Só a ausência quer dizer que não há fator próprio.
  const ajuste = (a: Ajuste | undefined, alvoId: string | null): Ajuste | undefined => {
    if (a === undefined) return undefined;
    const o = objeto(a);
    return {
      fator: numero(o.fator, alvoId, 'Fator de demanda alterado'), motivo: texto(o.motivo),
      daTabela: numeroSeHouver(o.daTabela, alvoId, 'Fator da tabela guardado com o alterado'),
    };
  };
  const ajustes = (v: Projeto['ajustes'], alvoId: string | null): Projeto['ajustes'] => {
    exigir(ehObjeto(v), alvoId, 'Os fatores de demanda alterados não puderam ser lidos: confira-os.');
    return Object.fromEntries(Object.entries(objeto(v)).map(([id, a]) => [id, ajuste(a, alvoId)]));
  };
  const lista = <T,>(v: T[], nome: string): T[] => (exigir(Array.isArray(v), null, `A lista de ${nome} não pôde ser lida.`) ? v : []);

  const carga = (c: Carga, alvoId: string | null): Carga => {
    const o = objeto(c);
    const nome = texto(o.descricao) || 'Carga';
    exigir(o.cv === undefined || typeof o.cv === 'string', alvoId, `${nome}: escolha de novo a potência do motor, em cv.`);
    return {
      ...o, id: texto(o.id), descricao: texto(o.descricao), ajuste: ajuste(o.ajuste, alvoId),
      quantidade: numero(o.quantidade, alvoId, `${nome}, quantidade`), potencia: numero(o.potencia, alvoId, `${nome}, potência`),
      fp: numero(o.fp, alvoId, `${nome}, fator de potência`),
      cv: typeof o.cv === 'string' ? o.cv : undefined,
      rendimento: o.rendimento == null ? null : numero(o.rendimento, alvoId, `${nome}, rendimento`),
      reserva: simOuNao(o.reserva, false, alvoId, `${nome}: diga se é aparelho de reserva. Até lá, conta na demanda.`),
    } as Carga;
  };

  const instalacao = (i: Trecho['instalacao'], alvoId: string): Trecho['instalacao'] | undefined => {
    if (!ehObjeto(i)) return undefined;
    exigir(i.classe === 70 || i.classe === 90, alvoId, SEM_CLASSE);
    return {
      ...i, temperatura: numero(i.temperatura, alvoId, 'Temperatura da instalação'),
      ...(i.resistividadeSolo !== undefined && { resistividadeSolo: numero(i.resistividadeSolo, alvoId, 'Resistividade térmica do solo') }),
    };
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
      comprimento: numeroSeHouver(o.comprimento, alvoId, 'Comprimento'),
      condutoresPorFase: numero(o.condutoresPorFase, alvoId, 'Condutores por fase'),
      tempCondutor: numero(o.tempCondutor, alvoId, 'Temperatura do condutor'),
      circuitosInformados: numeroSeHouver(o.circuitosInformados, alvoId, 'Número de circuitos agrupados'),
      instalacao: instalacao(o.instalacao!, alvoId),
      neutroCarregado: simOuNao(o.neutroCarregado, true, alvoId,
        'Diga se o neutro é carregado por harmônicas. Até lá, vale como carregado.'),
      neutroReduzido: simOuNao(o.neutroReduzido, false, alvoId, 'Confira a redução do neutro. Até lá, ele fica igual à fase.'),
      paralelosConferidos: simOuNao(o.paralelosConferidos, false, alvoId, 'Confira os condutores em paralelo e o número de circuitos agrupados.'),
    } as Trecho;
  };

  // Não entra no cálculo: ilegível, vale o automático.
  const geral = (g: Quadro['geral'], alvoId: string): Quadro['geral'] => {
    if (g === null) return null;
    const { corrente } = objeto(g!);
    exigir(ehObjeto(g) && numeroOuNulo(corrente), alvoId, 'Confira o disjuntor geral na entrada do quadro. Até lá, vale o automático.');
    return { corrente: ehNumero(corrente) ? corrente : null };
  };

  // O que não servir fica como está, ou vazio: o cálculo o recusa, com pendência no transformador.
  const trafo = <T extends Transformador | TrafoDaCarga>(t: T, donoId: string): T => {
    const o = objeto<Transformador | TrafoDaCarga>(t);
    const valor = (v: unknown) => (ehNumero(v) ? v : null);
    return {
      ...o, nome: texto(o.nome), tensaoLinha: valor(o.tensaoLinha), tensaoFase: valor(o.tensaoFase), potencia: valor(o.potencia),
      impedancia: valor(o.impedancia), perdasVazio: valor(o.perdasVazio), perdasTotais: valor(o.perdasTotais),
      secundario: trecho(o.secundario!, alvoDoSecundario(donoId)),
    } as T;
  };

  const trafoDaCarga = (t: TrafoDaCarga, circuitoId: string): TrafoDaCarga => ({
    ...trafo(t, circuitoId),
    comNeutro: simOuNao(objeto(t).comNeutro, true, alvoDoTrafo(circuitoId), 'Diga se há neutro depois do transformador. Até lá, vale como se houvesse.'),
  });

  const quadro = (q: Quadro): Quadro => {
    const o = objeto(q);
    const id = texto(o.id);
    return {
      ...o, id, nome: texto(o.nome), alimentador: trecho(o.alimentador!, id), ajuste: ajuste(o.ajuste, id),
      ...(o.ajustes !== undefined && { ajustes: ajustes(o.ajustes, id) }),
      ...(o.geral !== undefined && { geral: geral(o.geral, id) }),
      ...(o.transformador !== undefined && { transformador: trafo(o.transformador, id) }),
      reservaPct: numero(o.reservaPct, id, 'Reserva para crescimento'),
    } as Quadro;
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
      ...(o.transformador !== undefined && { transformador: trafoDaCarga(o.transformador, id) }),
    } as Circuito;
  };

  const cabos = lista(p.cabos, 'cabos');
  const validos = cabos.filter(caboValido);
  exigir(validos.length === cabos.length, null, 'Há cabo do projeto com dado ausente ou inválido: escolha-o de novo no catálogo.');
  const disjuntores = lista(p.disjuntores, 'disjuntores');
  exigir(disjuntores.every(ehNumero), null, 'Há disjuntor sem corrente na lista de disjuntores: corrija a lista.');

  // O curto fica como veio: cada verificação recusa o que lhe falta. Só não passa por desligado, ou por vazio, o que não se pôde ler.
  if (p.curto !== undefined && exigir(ehObjeto(p.curto), null, 'Os dados do curto-circuito não puderam ser lidos.')
    && exigir(typeof p.curto.ligado === 'boolean', null, 'Diga se o curto-circuito é verificado.') && p.curto.ligado) {
    // Uma linha ou um valor próprio ilegível não pode dar a vez, calado, a outra linha que atenda.
    const { disjuntores: linhas, particulares } = p.curto;
    if (exigir(Array.isArray(linhas), null, 'As linhas de disjuntores do curto-circuito não puderam ser lidas.')) {
      exigir(linhas.every(linhaValida), null, 'Há linha de disjuntores do curto-circuito com dado ausente ou inválido: corrija-a ou acrescente-a de novo.');
    }
    if (exigir(ehObjeto(particulares) && Object.values(particulares).every(ehObjeto), null, 'Os dados próprios dos disjuntores, do curto-circuito, não puderam ser lidos.')) {
      exigir(Object.values(particulares).every((x) => marcaOuAusente(x.analisar)), null, 'Diga quais circuitos são analisados no curto-circuito.');
    }
    const { alimenta, tipo, automatica, deTabela } = objeto(p.curto.fonte) as Record<string, unknown>;
    exigir([undefined, 'proprio', 'rua'].includes(alimenta as string), null, 'Diga quem alimenta a instalação, na fonte do curto-circuito.');
    exigir([undefined, 'oleo', 'seco'].includes(tipo as string), null, 'Diga se o transformador da fonte do curto-circuito é a óleo ou a seco.');
    exigir(marcaOuAusente(automatica) && marcaOuAusente(deTabela), null, 'Diga se os dados do transformador da fonte do curto-circuito são estimados ou digitados.');
    exigir(marcaOuAusente(p.curto.verificarDisparo), null, 'Diga se o disparo no fim da linha é verificado no curto-circuito.');
  }

  const projeto: Projeto = {
    ...p,
    tensaoLinha: numero(p.tensaoLinha, null, 'Tensão de linha'), tensaoFase: numero(p.tensaoFase, null, 'Tensão de fase'),
    quedaInicialPct: numero(p.quedaInicialPct, null, 'Queda inicial'),
    quadros: lista(p.quadros, 'quadros').map(quadro), circuitos: lista(p.circuitos, 'circuitos').map(circuito),
    aDistribuir: lista(p.aDistribuir, 'cargas a distribuir').map((c) => carga(c, null)),
    disjuntores, cabos: validos,
    ajustes: ajustes(p.ajustes, null),
    ...(p.recomecarNoTransformador !== undefined && { recomecarNoTransformador: { motivo: texto(objeto(p.recomecarNoTransformador).motivo) } }),
    desprezarLeves: simOuNao(p.desprezarLeves, false, null,
      'Diga se os circuitos pouco carregados são desprezados na contagem. Até lá, todos contam.'),
  };
  return { projeto: semParticularesSoltos(projeto, alvosDeDisjuntor(projeto)), faltas };
}

export const TIPOS_DE_CARGA: Record<TipoCarga, true> = {
  iluminacao: true, tug: true, agua: true, lavanderia: true, fogao: true, 'ar-unitario': true, 'ar-central': true,
  'motor-mono': true, 'motor-tri': true, 'solda-arco': true, 'solda-resistencia': true, 'raios-x': true, especifico: true,
};

// Sem o tipo, a carga ficaria fora da demanda; sem a unidade, W valeria como VA.
export function faltasDaCarga(c: Carga): string[] {
  const nome = c.descricao || 'Carga';
  return [
    ...(typeof c.tipo === 'string' && Object.hasOwn(TIPOS_DE_CARGA, c.tipo) ? [] : [`${nome}: escolha o tipo da carga.`]),
    ...(c.unidade === 'W' || c.unidade === 'VA' ? [] : [`${nome}: escolha a unidade da potência, W ou VA.`]),
  ];
}
