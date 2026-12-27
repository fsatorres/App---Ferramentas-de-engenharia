import type { Instalacao } from '../modulos/ampacidade/calculo';
import { METODOS, type TipoCabo } from '../modulos/ampacidade/metodos';
import type { TipoDeCurto } from '../modulos/quadros/impedancia';
import { TABELA_5 } from '../modulos/quadros/ndu';
import { CAMPOS, ondeNoEstudo } from '../modulos/quadros/onde';
import {
  alvoDoGeral, alvoDoSecundario, alvosDoTrafo, CLASSES_DE_DPS, ordemDosQuadros, POR_TERMINAR, QUEDA_TOTAL, type Circuito, type Conferencia, type Curto, type DadosDoUnifilar, type DisjuntorParticular, type Dps, type FaixaDeCorrente, type Fase, type FonteDeCurto,
  type LigacaoDaCarga, type LinhaDeDisjuntor, type Projeto, type Quadro, type TrafoDaCarga,
  type Transformador, type Trecho,
} from '../modulos/quadros/projeto';
import { TIPOS_DE_CARGA } from '../modulos/quadros/sanear';
import type { Ajuste, Carga } from '../modulos/quadros/tiposDeCarga';
import type { Entrada, Sistema } from '../modulos/queda-tensao/calculo';
import type { Cabo } from '../nucleo/tipos';
import type { Cenario, Emissao, EmissaoQuadros, EstudoQuadros, EstudoQueda, Perfil, UltimoLimite } from './tipos';
import type { CurtoEmitido, SituacaoEmitida } from './curtoEmitido';
import type { SecundarioEmitido, TrafoDaCargaEmitido, TrafoEmitido } from './trafoEmitido';
import type { CircuitoEmitido, QuadroEmitido, UnifilarEmitido } from './unifilarEmitido';
import { citarCenario, nomeDoCenario } from '../modulos/queda-tensao/formato';

// Cada leitor confere um valor e devolve um novo, só com os campos conhecidos.
// Vale para o que entra por arquivo e para o que é gravado no aparelho.

export type Leitor<T> = (valor: unknown, caminho: string) => T;

export class ValorInvalido extends Error {
  readonly caminho: string;
  readonly motivo: string;
  constructor(caminho: string, motivo = 'valor inválido') {
    super(`${motivo} em "${caminho}"`);
    this.caminho = caminho;
    this.motivo = motivo;
  }
}

export function recusar(caminho: string, motivo?: string): never {
  throw new ValorInvalido(caminho, motivo);
}

const texto: Leitor<string> = (v, c) => (typeof v === 'string' ? v : recusar(c));
const numero: Leitor<number> = (v, c) => (typeof v === 'number' && Number.isFinite(v) ? v : recusar(c));
const booleano: Leitor<boolean> = (v, c) => (typeof v === 'boolean' ? v : recusar(c));
const id: Leitor<string> = (v, c) => texto(v, c) || recusar(c);
// Exatamente o formato que o app escreve (Date#toISOString).
export const data: Leitor<string> = (v, c) => {
  const t = texto(v, c);
  const d = new Date(t);
  return !Number.isNaN(d.getTime()) && d.toISOString() === t ? t : recusar(c);
};

export const um = <T extends string | number>(...opcoes: T[]): Leitor<T> => (v, c) =>
  opcoes.includes(v as T) ? (v as T) : recusar(c);

// Uma das chaves de um registro que já enumera as opções.
export const chaveDe = <K extends string>(opcoes: Record<K, unknown>): Leitor<K> => um(...(Object.keys(opcoes) as K[]));

const ouNulo = <T>(ler: Leitor<T>): Leitor<T | null> => (v, c) => (v === null ? null : ler(v, c));

// Campo que arquivos e registros anteriores não têm: ausente, continua ausente.
export const opcional = <T>(ler: Leitor<T>): Leitor<T | undefined> => (v, c) => (v === undefined ? undefined : ler(v, c));

export const registro: Leitor<Record<string, unknown>> = (v, c) =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : recusar(c);

export const objeto = <T>(campos: { [K in keyof T]-?: Leitor<T[K]> }): Leitor<T> => (v, c) => {
  const origem = registro(v, c);
  return Object.fromEntries(
    Object.entries<Leitor<unknown>>(campos)
      .map(([nome, ler]) => [nome, ler(origem[nome], c ? `${c}.${nome}` : nome)])
      .filter(([, valor]) => valor !== undefined),
  ) as T;
};

export const lista = <T>(ler: Leitor<T>, min = 0, max = Infinity): Leitor<T[]> => (v, c) =>
  Array.isArray(v) && v.length >= min && v.length <= max ? v.map((item, i) => ler(item, `${c}[${i}]`)) : recusar(c);

export const comIdsUnicos = <T extends { id: string }>(ler: Leitor<T[]>): Leitor<T[]> => (v, c) => {
  const itens = ler(v, c);
  const vistos = new Set<string>();
  itens.forEach((item, i) => {
    if (vistos.has(item.id)) recusar(`${c}[${i}].id`);
    vistos.add(item.id);
  });
  return itens;
};

const mapa = <T>(ler: Leitor<T>): Leitor<Record<string, T>> => (v, c) =>
  Object.fromEntries(Object.entries(registro(v, c)).map(([nome, valor]) => [nome, ler(valor, `${c}.${nome}`)]));
export const textos = mapa(texto);

export const cabo = objeto<Cabo>({
  id, nome: texto, origem: texto, material: um('cobre', 'aluminio'), isolacao: texto, arranjo: texto,
  secao: numero, r: numero, tempRef: numero, x: numero, fonte: texto,
});

const carga: Leitor<Entrada['carga']> = (v, c) =>
  um('corrente', 'potencia')(registro(v, c).tipo, `${c}.tipo`) === 'corrente'
    ? objeto<Extract<Entrada['carga'], { tipo: 'corrente' }>>({ tipo: um('corrente'), a: numero })(v, c)
    : objeto<Extract<Entrada['carga'], { tipo: 'potencia' }>>({
      tipo: um('potencia'), w: numero, rendimento: numero,
    })(v, c);

const disposicao = um<NonNullable<Instalacao['disposicao']>>('trifolio', 'plano', 'horizontal', 'vertical');
const distancia = um<NonNullable<Instalacao['distancia']>>('nula', 'diametro', '0,125', '0,25', '0,5', '1,0');
// Só a forma e os valores admitidos: se a combinação vale, quem diz é o cálculo.
const daInstalacao: { [K in keyof Instalacao]-?: Leitor<Instalacao[K]> } = {
  metodo: um(...METODOS.map((m) => m.id)),
  tipoCabo: um<TipoCabo>('isolado', 'unipolar', 'multipolar'),
  classe: um<Instalacao['classe']>(70, 90),
  condutoresCarregados: um<Instalacao['condutoresCarregados']>(2, 3, 4),
  disposicao: opcional(disposicao),
  agrupamento: um<Instalacao['agrupamento']>(
    'feixe', 'camada-parede', 'camada-teto', 'bandeja-perfurada', 'leito',
    'eletrodutos-enterrados', 'diretamente-enterrados',
  ),
  circuitos: numero,
  paralelosConferidos: opcional(booleano),
  distancia: opcional(distancia),
  temperatura: numero,
  resistividadeSolo: opcional(numero),
};
const instalacao = objeto<Instalacao>(daInstalacao);

const entrada = objeto<Entrada>({
  sistema: um<Sistema>('cc', 'mono', 'bi', 'tri'), tensao: numero, carga, fp: numero,
  natureza: um('indutiva', 'capacitiva'), comprimento: numero, cabo, condutoresPorFase: numero,
  tempCondutor: numero, limitePct: numero, limiteReferencia: texto,
  instalacao: opcional(instalacao),
});

const cenario = objeto<Cenario>({ id, nome: texto, entrada: ouNulo(entrada), rascunho: ouNulo(textos) });

const daEmissao = { revisao: texto, data: texto, descricao: texto, versaoApp: texto };
const emissao = objeto<Emissao>({
  ...daEmissao,
  resultados: lista(objeto<Emissao['resultados'][number]>({
    cenarioId: id, quedaPct: numero, limitePct: opcional(numero), atende: opcional(booleano), iz: opcional(numero),
  })),
});

const textosDoEstudo = objeto<EstudoQueda['textos']>({ objetivo: texto, conclusao: texto });

export const estudoQueda = objeto<EstudoQueda>({
  id, modulo: um('queda-tensao'), nome: texto, cliente: texto, local: texto, responsavel: texto,
  registro: texto, art: texto, revisao: texto, criadoEm: data, alteradoEm: data, versaoApp: texto,
  cenarios: comIdsUnicos(lista(cenario, 1, 4)),
  textos: textosDoEstudo,
  emissoes: lista(emissao),
});

// --- Projeto de quadros: só a forma. O que falta ou não serve ao cálculo vira pendência lá, e precisa ser guardado. ---

const ajuste = objeto<Ajuste>({ fator: numero, motivo: texto, daTabela: ouNulo(numero) });

// Um fator que voltou ao da tabela pode deixar a chave, sem valor: vale como ausente.
const ajustes: Leitor<Projeto['ajustes']> = (v, c) =>
  mapa(ajuste)(Object.fromEntries(Object.entries(registro(v, c)).filter(([, valor]) => valor !== undefined)), c);

const cargaDoCircuito = objeto<Carga>({
  id, descricao: texto, tipo: chaveDe(TIPOS_DE_CARGA), quantidade: numero, potencia: numero, unidade: um('W', 'VA'),
  fp: numero, cv: opcional(texto), rendimento: opcional(ouNulo(numero)), reserva: booleano, ajuste: opcional(ajuste),
});

const { circuitos: _, condutoresCarregados: __, paralelosConferidos: ___, ...doTrecho } = daInstalacao;
const curva = um<Trecho['curva']>('B', 'C', 'D');
const daInstalacaoDoTrecho = { ...doTrecho, metodo: um('', ...METODOS.map((m) => m.id)) }; // '': ainda por escolher
const camposDoTrecho = {
  origemCabo: texto, arranjo: ouNulo(texto), comprimento: ouNulo(numero), condutoresPorFase: numero, tempCondutor: numero,
  secao: ouNulo(numero), disjuntor: ouNulo(numero), curva, tipoDisjuntor: texto,
  instalacao: objeto<Trecho['instalacao']>(daInstalacaoDoTrecho), eletroduto: texto, circuitosInformados: ouNulo(numero),
  paralelosConferidos: booleano, neutroCarregado: booleano, neutroReduzido: booleano,
};
const trecho = objeto<Trecho>(camposDoTrecho);

const dps = ouNulo(objeto<Dps>({ quantidade: ouNulo(numero), tensao: ouNulo(numero), classe: um(...CLASSES_DE_DPS), corrente: ouNulo(numero) }));
const unifilar = objeto<DadosDoUnifilar>({ barramento: ouNulo(numero), reservas: ouNulo(numero), entrada: texto, dps });
const geral = ouNulo(objeto<NonNullable<Quadro['geral']>>({ corrente: ouNulo(numero) }));
// Autotransformador trifásico: uma ligação só. A placa que falta ou não serve é do cálculo, como no trecho.
const ligacaoCoerente = <T extends { tipo: Transformador['tipo']; ligacao: LigacaoDaCarga }>(ler: Leitor<T>, qual = 'o autotransformador'): Leitor<T> => (v, c) => {
  const t = ler(v, c);
  return t.tipo === 'auto' && t.ligacao === 'triangulo-estrela' ? recusar(`${c}.ligacao`, `${qual} só admite estrela-estrela`) : t;
};
const placa = {
  nome: texto, tipo: um<Transformador['tipo']>('isolador', 'auto'), ligacao: um<Transformador['ligacao']>('triangulo-estrela', 'estrela-estrela'),
  tensaoLinha: ouNulo(numero), tensaoFase: ouNulo(numero), potencia: ouNulo(numero), impedancia: ouNulo(numero),
  perdasVazio: ouNulo(numero), perdasTotais: ouNulo(numero),
};
const trafo = ligacaoCoerente(objeto<Transformador>({ ...placa, secundario: trecho }));
const placaDaCarga = { ...placa, ligacao: um<LigacaoDaCarga>('triangulo-estrela', 'estrela-estrela', 'monofasico'), comNeutro: booleano };
const DO_CIRCUITO = 'o autotransformador trifásico';
const trafoDaCarga = ligacaoCoerente(objeto<TrafoDaCarga>({ ...placaDaCarga, secundario: trecho }), DO_CIRCUITO);
const recomeco = objeto<NonNullable<Projeto['recomecarNoTransformador']>>({ motivo: texto });
const marcado: Leitor<true> = (v, c) => (v === true ? v : recusar(c));

// Do curto-circuito, também só a forma. As chaves na ordem em que o app as escreve.
const formaDoTrafoDaFonte = objeto<Extract<FonteDeCurto, { modo: 'transformador' }>>({
  modo: um('transformador'), alimenta: opcional(um('proprio', 'rua')), tipo: opcional(um('oleo', 'seco')), automatica: opcional(marcado), deTabela: opcional(marcado),
  potencia: ouNulo(numero), impedancia: ouNulo(numero), perdasVazio: ouNulo(numero), perdasTotais: ouNulo(numero),
  potenciaDeCurto: ouNulo(numero),
  cabo: ouNulo(objeto({
    origemCabo: texto, arranjo: ouNulo(texto), secao: ouNulo(numero), neutro: ouNulo(numero), condutoresPorFase: numero, comprimento: ouNulo(numero),
  })),
});
// Um número guardado sob uma marca que o ignora enganaria quem o lesse.
const doTrafoDaFonte: typeof formaDoTrafoDaFonte = (v, c) => {
  const f = formaDoTrafoDaFonte(v, c);
  if (f.automatica && f.potencia !== null) recusar(`${c}.potencia`, 'fica em branco com a potência estimada');
  const deTabela = f.deTabela && (['impedancia', 'perdasVazio', 'perdasTotais'] as const).find((campo) => f[campo] !== null);
  if (deTabela) recusar(`${c}.${deTabela}`, 'fica em branco com os valores de tabela');
  if (f.alimenta === 'rua' && f.tipo === 'seco') recusar(`${c}.tipo`, 'o transformador da rua é a óleo');
  return f;
};
const daCorrente = objeto<Extract<FonteDeCurto, { modo: 'corrente' }>>({ modo: um('corrente'), maxima: ouNulo(numero), minima: ouNulo(numero) });
const fonteDeCurto: Leitor<FonteDeCurto> = (v, c) =>
  (um('transformador', 'corrente')(registro(v, c).modo, `${c}.modo`) === 'corrente' ? daCorrente : doTrafoDaFonte)(v, c);
const linhaDeDisjuntor = objeto<LinhaDeDisjuntor>({
  id, nome: texto, fonte: texto, curvas: ouNulo(lista(curva)), capacidades: lista(objeto({ ate: numero, ka: numero })),
  correntes: lista(objeto<FaixaDeCorrente>({
    de: numero, ate: numero, disparo: ouNulo(numero),
    energia: ouNulo(objeto({ desde: numero, pontos: lista(objeto({ ik: numero, i2t: numero })), tensao: numero, fonte: opcional(texto) })),
  })),
});
const disjuntorParticular = objeto<DisjuntorParticular>({
  analisar: opcional(marcado),
  linhaId: opcional(texto), capacidade: opcional(objeto({ ka: numero, tensao: numero })), disparo: opcional(numero),
  energia: opcional(objeto({ ik: numero, i2t: numero, tensao: numero })),
  conferido: opcional(objeto<Conferencia>({
    referencia: texto, ik: numero, secao: numero, neutro: ouNulo(numero), suporta: opcional(numero), origemCabo: texto, in: numero, curva: texto, tensao: numero,
    linhaId: ouNulo(texto), dadosDaLinha: ouNulo(texto), proprios: ouNulo(texto),
  })),
});
const dadosDoCurto = { verificarDisparo: opcional(marcado), fonte: fonteDeCurto, disjuntores: comIdsUnicos(lista(linhaDeDisjuntor)), particulares: mapa(disjuntorParticular) };
const curto = objeto<Curto>({ ligado: booleano, ...dadosDoCurto });

const formaDoProjeto = objeto<Projeto>({
  tensaoLinha: numero, tensaoFase: numero, origem: chaveDe(QUEDA_TOTAL), quedaInicialPct: numero,
  atividade: chaveDe(TABELA_5), ajustes, fatoresSoNoTotal: opcional(booleano), desprezarLeves: booleano,
  quadros: lista(objeto<Quadro>({
    id, nome: texto, local: texto, paiId: ouNulo(id), alimentador: trecho, reservaPct: numero, ajuste: opcional(ajuste),
    ajustes: opcional(ajustes), unifilar: opcional(unifilar), geral: opcional(geral), transformador: opcional(trafo),
  })),
  circuitos: lista(objeto<Circuito>({
    id, quadroId: id, numero: texto, nome: texto, uso: um('iluminacao', 'forca'), fases: lista(um<Fase>('A', 'B', 'C')),
    comNeutro: booleano, cargas: lista(cargaDoCircuito), trecho, observacao: opcional(texto),
    transformador: opcional(trafoDaCarga),
  })),
  aDistribuir: lista(cargaDoCircuito), disjuntores: lista(numero), cabos: lista(cabo),
  semMedidor: opcional(marcado), recomecarNoTransformador: opcional(recomeco),
  curto: opcional(curto),
});

// Além da forma, a árvore: sem ela o projeto não tem como ser mostrado nem corrigido na tela.
const projeto: Leitor<Projeto> = (v, c) => {
  const p = formaDoProjeto(v, c);
  if (p.quadros.length === 0) recusar(`${c}.quadros`, 'nenhum quadro');
  const vistos = new Set<string>();
  // Os alvos que não são ids: mesmo sem transformador, porque pode vir a ter. O do disjuntor geral só o curto-circuito usa.
  const reservados = new Set([
    ...[...p.quadros, ...p.circuitos].flatMap((x) => alvosDoTrafo(x.id)), ...(p.curto ? p.quadros.map((q) => alvoDoGeral(q.id)) : []),
  ]);
  const unicos = (itens: { id: string }[], onde: string) => itens.forEach((item, i) => {
    if (vistos.has(item.id) || reservados.has(item.id)) recusar(`${onde}[${i}].id`, 'identificação repetida');
    vistos.add(item.id);
  });
  unicos(p.quadros, `${c}.quadros`);
  const quadros = new Set(vistos);
  unicos(p.circuitos, `${c}.circuitos`);
  p.circuitos.forEach((x, i) => unicos(x.cargas, `${c}.circuitos[${i}].cargas`));
  unicos(p.aDistribuir, `${c}.aDistribuir`);
  p.quadros.forEach((q, i) => {
    if (q.paiId !== null && !quadros.has(q.paiId)) recusar(`${c}.quadros[${i}].paiId`, 'ligação a um quadro que não existe');
  });
  p.circuitos.forEach((x, i) => {
    if (!quadros.has(x.quadroId)) recusar(`${c}.circuitos[${i}].quadroId`, 'ligação a um quadro que não existe');
  });
  if (!ordemDosQuadros(p)) recusar(`${c}.quadros`, 'ligados em círculo');
  return p;
};

// O registro do desenho: a parte conhecida se confere; a de uma versão mais nova se guarda como veio.
const comOutrasPartes = <T extends object>(ler: Leitor<T>): Leitor<T> => (v, c) => ({ ...registro(v, c), ...ler(v, c) });
const ouPorTerminar = <T>(ler: Leitor<T>): Leitor<T | typeof POR_TERMINAR> => (v, c) => (v === POR_TERMINAR ? v : ler(v, c));
const potencia = opcional(ouNulo(objeto<{ kw: number; kva: number }>({ kw: numero, kva: numero })));
const ids = opcional(lista(id));
const trechoEmitido = {
  curva: opcional(curva), eletroduto: opcional(texto), condutoresPorFase: opcional(numero), neutro: opcional(ouNulo(numero)),
};
const unifilarEmitido = comOutrasPartes(objeto<UnifilarEmitido>({
  medidor: opcional(booleano), tensaoLinha: opcional(ouNulo(numero)), tensaoFase: opcional(ouNulo(numero)), aDistribuir: opcional(numero),
  raizes: ids,
  quadros: opcional(comIdsUnicos(lista(comOutrasPartes(objeto<QuadroEmitido>({
    id, nome: opcional(texto), local: opcional(texto), paiId: opcional(ouNulo(id)), saidas: ids, ...trechoEmitido,
    geral: opcional(ouNulo(numero)), barramento: opcional(ouPorTerminar(ouNulo(numero))), reservas: opcional(ouPorTerminar(numero)), dps: opcional(dps), entrada: opcional(texto),
    comprimento: opcional(ouNulo(numero)), isolacao: opcional(texto), reservaPct: opcional(numero), instalada: potencia, demanda: potencia,
    neutroDepois: opcional(numero), isolacaoDepois: opcional(texto), quedaInterna: opcional(numero),
  }))))),
  circuitos: opcional(comIdsUnicos(lista(comOutrasPartes(objeto<CircuitoEmitido>({
    id, quadroId: opcional(id), numero: opcional(texto), nome: opcional(texto), fases: opcional(texto), observacao: opcional(texto), ...trechoEmitido,
    neutroDepois: opcional(ouNulo(numero)), isolacaoDepois: opcional(texto), quedaInterna: opcional(numero),
  }))))),
}));

const { instalacao: ____, secao: secaoFixada, disjuntor: disjuntorFixado, ...doSecundario } = camposDoTrecho;
const secundarioEmitido = objeto<SecundarioEmitido>({
  ...doSecundario, ...daInstalacaoDoTrecho, secaoFixada, disjuntorFixado, condutoresPorFase: ouNulo(numero),
  tempCondutor: ouNulo(numero), temperatura: ouNulo(numero), resistividadeSolo: ouNulo(numero), disposicao: ouNulo(disposicao), distancia: ouNulo(distancia),
});
const daContaDoTrafo = {
  atende: booleano, carregamentoPct: numero, quedaPct: numero, quedaAcumuladaPct: numero,
  perdas: objeto<TrafoEmitido['perdas']>({ kw: numero, kvar: numero }),
};
const trafoEmitido = ligacaoCoerente(objeto<TrafoEmitido>({
  ...placa, quadroId: id, ...daContaDoTrafo, demandaKva: opcional(numero), tensaoFaseNoPrimario: opcional(ouNulo(numero)),
  secundario: secundarioEmitido,
}));
const trafoDaCargaEmitido = ligacaoCoerente(objeto<TrafoDaCargaEmitido>({
  ...placaDaCarga, circuitoId: id, ...daContaDoTrafo, cargaKva: numero,
  tensaoNoPrimario: ouNulo(objeto<NonNullable<TrafoDaCargaEmitido['tensaoNoPrimario']>>({ linha: numero, fase: numero })),
  secundario: secundarioEmitido,
}), DO_CIRCUITO);

const FALTAS: Record<TipoDeCurto, true> = { trifásica: true, 'fase-fase': true, 'fase-neutro': true, 'duas fases-neutro': true };
const SITUACOES: Record<SituacaoEmitida, true> = { atende: true, 'nao-atende': true, pendente: true };
const noPonto = { maxima: ouNulo(numero), tipo: ouNulo(chaveDe(FALTAS)) };
const situacaoEmitida = chaveDe(SITUACOES);
const curtoEmitido = objeto<CurtoEmitido>({
  ...dadosDoCurto, origem: objeto<CurtoEmitido['origem']>(noPonto), quadros: lista(objeto<CurtoEmitido['quadros'][number]>({ quadroId: id, ...noPonto })),
  linhas: lista(objeto<CurtoEmitido['linhas'][number]>({
    alvoId: id, maxima: ouNulo(numero), minima: ouNulo(numero), capacidade: ouNulo(numero), linhaId: ouNulo(texto),
    interrompe: situacaoEmitida, dispara: ouNulo(situacaoEmitida), aquece: ouNulo(situacaoEmitida),
  })),
  porTerminar: opcional(lista(texto)),
});

const formaDaEmissao = objeto<EmissaoQuadros>({
  ...daEmissao, atende: booleano, demandaKva: numero, unifilar: opcional(unifilarEmitido),
  resultados: lista(objeto<EmissaoQuadros['resultados'][number]>({
    alvoId: id, nome: texto, secao: numero, in: numero, ib: numero, iz: numero, quedaAcumuladaPct: numero, atende: booleano,
  })),
  trafos: opcional(lista(trafoEmitido)), trafosDosCircuitos: opcional(lista(trafoDaCargaEmitido)), recomecarNoTransformador: opcional(recomeco),
  curto: opcional(curtoEmitido),
});
// Cada transformador é de um quadro ou de um circuito da própria emissão, com o trecho 2 dele.
const emissaoQuadros: Leitor<EmissaoQuadros> = (v, c) => {
  const x = formaDaEmissao(v, c);
  const restam = new Set(x.resultados.map((r) => r.alvoId));
  const conferirDono = (donoId: string, onde: string) => {
    if (!restam.has(donoId) || !restam.delete(alvoDoSecundario(donoId))) recusar(`${c}.${onde}`);
  };
  x.trafos?.forEach((t, i) => conferirDono(t.quadroId, `trafos[${i}].quadroId`));
  x.trafosDosCircuitos?.forEach((t, i) => conferirDono(t.circuitoId, `trafosDosCircuitos[${i}].circuitoId`));
  // E a Ik e as verificações são de um quadro ou de um trecho dela, uma vez cada.
  const emitidos = new Set(x.resultados.map((r) => r.alvoId));
  const doQuadro = new Set(emitidos);
  const verificados = new Set([...emitidos].flatMap((alvo) => [alvo, alvoDoGeral(alvo)]));
  x.curto?.quadros.forEach(({ quadroId }, i) => doQuadro.delete(quadroId) || recusar(`${c}.curto.quadros[${i}].quadroId`));
  x.curto?.linhas.forEach(({ alvoId }, i) => verificados.delete(alvoId) || recusar(`${c}.curto.linhas[${i}].alvoId`));
  return x;
};

const formaDoEstudo = objeto<EstudoQuadros>({
  id, modulo: um('quadros'), nome: texto, cliente: texto, local: texto, responsavel: texto,
  registro: texto, art: texto, revisao: texto, criadoEm: data, alteradoEm: data, versaoApp: texto,
  projeto, rascunhos: mapa(textos), textos: textosDoEstudo, emissoes: lista(emissaoQuadros),
});
// O trecho 2 de um circuito não se emite sem o transformador dele. O de um quadro não se confere: a 0.5.0 o aceitava.
export const estudoQuadros: Leitor<EstudoQuadros> = (v, c) => {
  const e = formaDoEstudo(v, c);
  const deQuadros = new Set(e.projeto.quadros.map((q) => alvoDoSecundario(q.id)));
  e.emissoes.forEach(({ resultados, trafos = [], trafosDosCircuitos = [] }, i) => {
    const comTrafo = new Set([...trafos.map((t) => t.quadroId), ...trafosDosCircuitos.map((t) => t.circuitoId)].map(alvoDoSecundario));
    resultados.forEach(({ alvoId }, j) => {
      if (!alvoId.endsWith(alvoDoSecundario('')) || comTrafo.has(alvoId) || deQuadros.has(alvoId)) return;
      recusar(`${c && `${c}.`}emissoes[${i}].resultados[${j}].alvoId`, 'falta o transformador do circuito');
    });
  });
  return e;
};

export const ultimoLimite = objeto<UltimoLimite>({ limitePct: texto, limiteReferencia: texto });

const logotipo: Leitor<string> = (v, c) =>
  /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(texto(v, c)) ? (v as string) : recusar(c);

export const perfil = objeto<Perfil>({ responsavel: texto, registro: texto, logotipo: ouNulo(logotipo) });

// --- Mensagens: dizem onde está o valor recusado, pelo nome do que o usuário vê. ---

// O estudo pode ter justamente um nome que não é texto.
const rotuloNaMensagem = (e: EstudoQueda, indice: number) =>
  nomeDoCenario(e.cenarios.map((c) => ({ nome: typeof c?.nome === 'string' ? c.nome : '' })), indice);

export function problemaNaQueda(e: EstudoQueda, caminho: string): string {
  const estudoDito = `O estudo "${e.nome}"`;
  if (caminho === 'cenarios') return `${estudoDito} precisa ter no mínimo 1 e no máximo 4 cenários.`;
  const [, indice, campo] = /^cenarios\[(\d+)\]\.(.+)$/.exec(caminho) ?? [];
  const onde = indice === undefined
    ? `no campo ${caminho}`
    : `no ${citarCenario(rotuloNaMensagem(e, Number(indice)), '"', '"')}, campo ${campo}`;
  return `${estudoDito} tem um valor inválido ${onde}.`;
}

// Os campos que os quadros não têm, ou chamam de outro jeito.
const CAMPOS_DA_QUEDA: Record<string, string> = {
  ...CAMPOS, entrada: 'entradas', rascunho: 'textos por terminar', sistema: 'sistema', tensao: 'tensão', carga: 'carga',
  a: 'corrente', w: 'potência', natureza: 'natureza da carga', limitePct: 'limite de queda',
  limiteReferencia: 'norma e item do limite', cabo: 'cabo', condutoresCarregados: 'condutores carregados',
  circuitos: 'circuitos agrupados',
};

// 'cenarios[0].entrada.carga.a' → '“Cenário 1”: corrente (valor inválido)'.
export function lugarNaQueda(e: unknown, caminho: string, motivo: string): string {
  const [, indice, resto] = /^cenarios\[(\d+)\](.*)$/.exec(caminho) ?? [];
  if (indice === undefined) return `${ondeNoEstudo(e, caminho) || 'cenários'} (${motivo})`;
  const campo = resto.split('.').findLast((nome) => Object.hasOwn(CAMPOS_DA_QUEDA, nome));
  const onde = citarCenario(rotuloNaMensagem(e as EstudoQueda, Number(indice)));
  return `${onde}${campo ? `: ${CAMPOS_DA_QUEDA[campo]}` : ''} (${motivo})`;
}

export const lugarNosQuadros = (e: unknown, caminho: string, motivo: string) => `${ondeNoEstudo(e, caminho)} (${motivo})`;
export const problemaNosQuadros = (e: EstudoQuadros, caminho: string, motivo: string) =>
  `Confira o estudo “${e.nome}”, ${lugarNosQuadros(e, caminho, motivo)}.`;

export function problemaNoPerfil(caminho: string): string {
  return caminho === 'logotipo'
    ? 'o logotipo precisa ser uma imagem PNG ou JPEG.'
    : `valor inválido no campo ${caminho}.`;
}

// Confere com os mesmos leitores da importação e devolve o que se leu, que é o que volta de um arquivo.
export function conferir<T>(ler: Leitor<T>, valor: T, mensagem: (caminho: string, motivo: string) => string): T {
  try {
    return ler(valor, '');
  } catch (erro) {
    if (erro instanceof ValorInvalido) throw new Error(mensagem(erro.caminho, erro.motivo));
    throw erro;
  }
}
