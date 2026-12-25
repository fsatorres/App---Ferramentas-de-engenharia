// Um projeto vindo de arquivo pode ter campo ausente, null ou de outro tipo. Aqui cada falta vira o valor vazio
// que o cálculo já recusa com pendência; nada é corrigido em silêncio.
import type { Cabo } from '../../nucleo/tipos';
import type { Circuito, Fase, Projeto, Quadro, Trecho } from './projeto';
import type { Ajuste, Carga, TipoCarga } from './tiposDeCarga';

const texto = (v: unknown) => (typeof v === 'string' ? v : '');
const lista = <T,>(v: T[]): T[] => (Array.isArray(v) ? v : []);
// Tudo opcional: o que falta aparece como undefined.
const objeto = <T extends object>(v: T): Partial<T> => (v && typeof v === 'object' ? v : {});

const ajuste = (a: Ajuste | undefined): Ajuste | undefined =>
  (a == null ? undefined : { fator: NaN, daTabela: null, ...objeto(a), motivo: texto(objeto(a).motivo) });

const carga = (c: Carga): Carga => {
  const o = objeto(c);
  return { ...o, id: texto(o.id), descricao: texto(o.descricao), ajuste: ajuste(o.ajuste) } as Carga;
};

const trecho = (t: Trecho): Trecho => {
  const o = objeto(t);
  return {
    ...o, origemCabo: texto(o.origemCabo), arranjo: typeof o.arranjo === 'string' ? o.arranjo : null,
    eletroduto: texto(o.eletroduto), secao: o.secao ?? null, disjuntor: o.disjuntor ?? null,
    instalacao: o.instalacao && typeof o.instalacao === 'object' ? o.instalacao : undefined,
  } as Trecho;
};

const quadro = (q: Quadro): Quadro => {
  const o = objeto(q);
  return { ...o, id: texto(o.id), alimentador: trecho(o.alimentador!), ajuste: ajuste(o.ajuste) } as Quadro;
};

const circuito = (c: Circuito): Circuito => {
  const o = objeto(c);
  return {
    ...o, id: texto(o.id), quadroId: texto(o.quadroId), cargas: lista(o.cargas!).map(carga),
    fases: lista<Fase>(o.fases!), trecho: trecho(o.trecho!),
  } as Circuito;
};

const cabo = (c: Cabo): Cabo =>
  ({ ...c, origem: texto(c.origem), isolacao: texto(c.isolacao), arranjo: texto(c.arranjo) });

export function sanear(p: Projeto): Projeto {
  return {
    ...p,
    quadros: lista(p.quadros).map(quadro), circuitos: lista(p.circuitos).map(circuito), aDistribuir: lista(p.aDistribuir).map(carga),
    disjuntores: lista(p.disjuntores),
    ajustes: Object.fromEntries(Object.entries(objeto(p.ajustes)).map(([id, a]) => [id, ajuste(a)])),
    // Um cabo sem material não entra em tabela nenhuma: é como se não estivesse no projeto.
    cabos: lista(p.cabos).filter((c) => c?.material === 'cobre' || c?.material === 'aluminio').map(cabo),
  };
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
