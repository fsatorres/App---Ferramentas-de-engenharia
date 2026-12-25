// O projeto de quadros em folhas do unifilar: dados puros, já com os textos. Nenhuma conta de dimensionamento é feita aqui.
import type { EstudoQuadros } from '../../../estudos/tipos';
import { normalizarRevisao } from '../../../nucleo/nomes';
import { computado, formatar, paraCampo } from '../../../nucleo/numeros';
import { classeDaIsolacao } from '../../ampacidade/calculo';
import { METODOS } from '../../ampacidade/metodos';
import { fasesValidas, somarPorFase, type ResultadoProjeto, type ResultadoTrecho } from '../calculo';
import {
  chaveDeTexto, circuitosDoQuadro, nomeDoQuadro, ordemDosQuadros, reservasMinimas, type Circuito, type Fase, type Projeto, type Quadro,
  type Trecho,
} from '../projeto';
import { DO_PROJETO, DO_UNIFILAR } from '../rascunhos';
import {
  acumulada, avisoDoBarramento, cargasPorTerminar, casas, correnteDe, notaADistribuir, porFase, potenciaDoCircuito, potenciaDoQuadro,
  quedaDoTrecho, situacaoDoProjeto, situacaoDoQuadro, situacaoDoTrecho, subarvore, type Situacao,
} from '../resumo';

export type Destaque = { texto: string; alerta: boolean };
export type Condutores = { fases: number; neutro: boolean }; // a proteção existe sempre
export type Saida = {
  tipo: 'circuito' | 'quadro' | 'reserva';
  alvoId: string | null; // null: espaço de reserva
  fases: string;
  disjuntor: string;
  condutores: Condutores | null; // null: sem fases escolhidas
  numero: string;
  cabo: string;
  eletroduto: string;
  observacao: string;
  destino: string;
  marca: string | null; // o que há de errado com o trecho
};
export type Entrada = {
  origem: string; tensoes: string; medidor: boolean; cabo: string; detalhes: string[]; observacao: string; disjuntor: string;
  condutores: Condutores; marca: string | null;
};
export type LinhaDaTabela = { alvoId: string; celulas: string[]; marca: string | null };
export type Total = { rotulo: string; celulas: string[] }; // as células das duas primeiras colunas dão lugar ao rótulo
export type Carimbo = {
  obra: string; cliente: string; local: string; responsavel: string; registro: string; art: string; data: string; revisao: string;
  situacao: Destaque;
};
export type Folha = {
  quadroId: string;
  titulo: string;
  numero: number; // no projeto inteiro
  total: number;
  continua: boolean;
  continuaNa: string | null;
  continuacaoDa: string | null;
  quadro: string;
  resumo: string[];
  situacao: Destaque;
  entrada: Entrada | null; // só na primeira folha do quadro
  barramento: string | null;
  dps: string[] | null;
  saidas: Saida[];
  notas: Destaque[];
  linhas: LinhaDaTabela[];
  totais: Total[];
  carimbo: Carimbo;
};

// Circuitos, quadros ligados abaixo e espaços de reserva. É o que cabe com todos os nomes em duas linhas na tabela.
export const LINHAS_POR_FOLHA = 18;

export const COLUNAS = [
  'Circ.', 'Descrição', 'Pot. (W)', 'FP', 'Fases', 'Tensão (V)', 'Ib (A)', 'Fase (mm²)', 'Neutro (mm²)', 'Terra (mm²)', 'Isol.',
  'Circ. no eletr.', 'Mét.', 'Disj. (A)', 'Comp. (m)', 'ΔV acum. (%)', 'A', 'B', 'C',
] as const;

const FASES: Fase[] = ['A', 'B', 'C'];
const NADA = '–';
const NAO_VERIFICA = 'Não verifica curto-circuito, capacidade de interrupção, seletividade nem proteção contra choques.';
const escrito = (texto: string | undefined) => texto?.trim() || NADA;
const numero = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? paraCampo(v) : NADA);
// Inteiros a partir de 100 W; abaixo disso, sem perder o que faz diferença.
const watts = (w: number) => (w >= 100 ? formatar(w, 0) : computado(w));
const emDuas = (v: number) => formatar(v, 2);

type Contexto = {
  e: EstudoQuadros; p: Projeto; r: ResultadoProjeto; semValor: ReadonlySet<string>;
  porTerminar: (alvoId: string, campo: string) => boolean;
};
type NoTrecho = { t: Trecho; r: ResultadoTrecho; condutores: Condutores | null; marca: string | null };

const MARCAS: Record<Situacao['classe'], string | null> = {
  atende: null, 'nao-atende': 'NÃO ATENDE', pendente: 'PENDENTE', sem: 'NÃO DIMENSIONADO',
};

// Seção ou disjuntor por terminar, que o cálculo não trata, também não mostram o valor antigo.
function noTrecho({ p, porTerminar }: Contexto, id: string, t: Trecho, r: ResultadoTrecho, condutores: Condutores | null): NoTrecho {
  if (porTerminar(id, 'secao') || porTerminar(id, 'disjuntor')) {
    return { t, r: { ...r, dimensionado: null, quedaPct: 0, quedaAcumuladaPct: 0 }, condutores, marca: MARCAS.pendente };
  }
  const { classe, texto } = situacaoDoTrecho(p, r);
  return { t, r, condutores, marca: texto.includes('PENDÊNCIAS') ? 'NÃO ATENDE, PENDENTE' : MARCAS[classe] };
}

function doCircuito(c: Contexto, x: Circuito): NoTrecho {
  return noTrecho(c, x.id, x.trecho, c.r.circuitos[x.id], fasesValidas(x.fases) ? { fases: x.fases.length, neutro: x.comNeutro } : null);
}
const doAlimentador = (c: Contexto, q: Quadro): NoTrecho => noTrecho(c, q.id, q.alimentador, c.r.quadros[q.id], { fases: 3, neutro: true });

function textoDoCabo({ t, r: { dimensionado: d }, condutores }: NoTrecho): string {
  if (!d || !condutores) return `cabo ${NADA}`;
  const conjunto = `${condutores.fases}×${paraCampo(d.secao)}${d.neutro === null ? '' : ` (${paraCampo(d.neutro)})`} + T ${paraCampo(d.terra)}`;
  return t.condutoresPorFase > 1 ? `${t.condutoresPorFase}×[${conjunto}] mm²` : `${conjunto} mm²`;
}

function textoDoDisjuntor({ t, r: { dimensionado: d }, condutores }: NoTrecho): string {
  if (!condutores) return NADA;
  return d ? `${condutores.fases}P ${paraCampo(d.in)} A ${t.curva}` : `${condutores.fases}P ${NADA}`;
}

const isolacaoDo = ({ p }: Contexto, t: Trecho) => p.cabos.find((x) => chaveDeTexto(x.origem) === chaveDeTexto(t.origemCabo))?.isolacao.trim() ?? '';
const comprimentoDo = ({ porTerminar }: Contexto, id: string, t: Trecho) => (porTerminar(id, 'comprimento') ? NADA : numero(t.comprimento));

// ---- Entrada e resumo ----

function entradaDo(c: Contexto, q: Quadro): Entrada {
  const { p, porTerminar } = c;
  const x = doAlimentador(c, q);
  const pai = p.quadros.find((y) => y.id === q.paiId);
  const isolacao = isolacaoDo(c, x.t);
  const classe = classeDaIsolacao(isolacao);
  const comprimento = comprimentoDo(c, q.id, x.t);
  const queda = quedaDoTrecho(x.r);
  const tensao = (campo: 'tensaoLinha' | 'tensaoFase') => (porTerminar(DO_PROJETO, campo) ? NADA : numero(p[campo]));
  return {
    origem: q.paiId === null ? 'Rede' : `Vem de ${pai ? nomeDoQuadro(pai) : NADA}`,
    tensoes: `${tensao('tensaoLinha')}/${tensao('tensaoFase')} V · 3F+N+T`,
    medidor: q.paiId === null && !p.semMedidor,
    cabo: textoDoCabo(x),
    detalhes: [
      `${isolacao ? `${isolacao}${classe ? ` ${classe} °C` : ''}` : `isolação ${NADA}`} · ${comprimento === NADA ? `comprimento ${NADA}` : `${comprimento} m`}`,
      `queda ${queda}${queda === NADA ? '' : '%'}`,
    ],
    observacao: q.unifilar?.entrada.trim() ?? '', disjuntor: textoDoDisjuntor(x), condutores: { fases: 3, neutro: true }, marca: x.marca,
  };
}

function resumoDo(c: Contexto, q: Quadro): string[] {
  const instalada = potenciaDoQuadro(c.p, q.id, c.semValor);
  const { demanda } = c.r.quadros[q.id];
  const calculada = demanda && demanda.instaladaKw > 0 ? demanda : null;
  const corrente = correnteDe(doAlimentador(c, q).r);
  const reserva = q.reservaPct > 0 && !c.porTerminar(q.id, 'reservaPct') ? ` (com reserva de ${paraCampo(q.reservaPct)}%)` : '';
  return [
    `Local: ${escrito(q.local)}`,
    `Potência instalada: ${instalada ? `${emDuas(instalada.kva)} kVA (${emDuas(instalada.kw)} kW)` : NADA}`,
    `Fator de potência: ${instalada ? emDuas(instalada.fp) : NADA}`,
    `Demanda: ${calculada ? `${emDuas(calculada.demandaKva)} kVA (${emDuas(calculada.demandaKw)} kW)` : NADA}`,
    // Em kW, como no relatório: a demanda em kVA usa o FP fixo da NDU 001, e a divisão poderia passar de 1.
    `Fator de demanda: ${calculada ? `${emDuas(calculada.demandaKw / calculada.instaladaKw)} (kW ÷ kW)` : NADA}`,
    `Corrente do alimentador: ${corrente === NADA ? NADA : `${corrente} A${reserva}`}`,
  ];
}

function situacaoDaFolha({ p, r }: Contexto, q: Quadro): Destaque {
  const { classe, texto } = situacaoDoQuadro(p, r, q.id);
  return {
    texto: classe === 'pendente' ? `PENDENTE (${texto})` : classe === 'sem' ? 'NÃO DIMENSIONADO' : texto, alerta: classe !== 'atende',
  };
}

function reservasDo({ p, porTerminar }: Contexto, q: Quadro): { textos: string[]; abaixo: string | null } {
  if (porTerminar(q.id, `${DO_UNIFILAR}reservas`)) return { textos: [`Espaços de reserva: ${NADA}`], abaixo: null };
  const minimo = reservasMinimas(circuitosDoQuadro(p, q.id));
  const quantas = q.unifilar?.reservas ?? minimo;
  return {
    textos: quantas > LINHAS_POR_FOLHA ? [`${paraCampo(quantas)} espaços de reserva`] : Array<string>(quantas).fill('Reserva'),
    abaixo: quantas < minimo ? `Espaços de reserva: ${paraCampo(quantas)}, abaixo do mínimo de ${minimo} da NBR 5410, Tabela 59.` : null,
  };
}

function notasDo(c: Contexto, q: Quadro): Destaque[] {
  const { p, r, e } = c;
  const abaixo = p.quadros.filter((x) => x.id !== q.id && subarvore(p, q.id).quadros.includes(x.id) && situacaoDaFolha(c, x).alerta);
  const quais = abaixo.length > 3 ? String(abaixo.length) : abaixo.map(nomeDoQuadro).join(', ');
  const alertas = [
    avisoDoBarramento(q, r, e.rascunhos),
    reservasDo(c, q).abaixo,
    abaixo.length ? `Quadros abaixo deste que não atendem, têm pendência ou não foram dimensionados: ${quais}.` : null,
    notaADistribuir(p),
  ].flatMap((texto) => (texto ? [{ texto, alerta: true }] : []));
  return [...alertas, { texto: `${NAO_VERIFICA} “${NADA}”: não calculado ou não informado.`, alerta: false }];
}

function dpsDo({ porTerminar }: Contexto, q: Quadro): string[] | null {
  const dps = q.unifilar?.dps;
  if (!dps) return null;
  const valor = (campo: 'quantidade' | 'tensao' | 'corrente') => (porTerminar(q.id, DO_UNIFILAR + campo) ? NADA : numero(dps[campo]));
  return [`${valor('quantidade')} DPS · ${valor('tensao')} V`, `classe ${dps.classe} · ${valor('corrente')} kA`];
}

function barramentoDo({ porTerminar }: Contexto, q: Quadro): string | null {
  const porEscrever = porTerminar(q.id, `${DO_UNIFILAR}barramento`);
  const valor = q.unifilar?.barramento ?? null;
  return valor === null && !porEscrever ? null : `Barramento ${porEscrever ? NADA : numero(valor)} A`;
}

// ---- Saídas e tabela ----

const nomeOuFalta = (nome: string) => nome.trim() || 'Sem nome';

const saidaDe = (x: NoTrecho, dados: Pick<Saida, 'tipo' | 'alvoId' | 'fases' | 'numero' | 'observacao' | 'destino'>): Saida => ({
  ...dados, disjuntor: textoDoDisjuntor(x), condutores: x.condutores, cabo: textoDoCabo(x), eletroduto: x.t.eletroduto.trim(), marca: x.marca,
});

const reserva = (destino: string): Saida => ({
  tipo: 'reserva', alvoId: null, fases: '', disjuntor: '', condutores: null, numero: '', cabo: '', eletroduto: '', observacao: '', destino, marca: null,
});

function linhaDe(
  c: Contexto, id: string, x: NoTrecho,
  { inicio, potencia, fases, porFaseLigada }: { inicio: [string, string]; potencia: { w: number; fp: number } | null; fases: Fase[]; porFaseLigada: (f: Fase) => string },
): LinhaDaTabela {
  const { t, r: { dimensionado: d, circuitosNoEletroduto }, condutores } = x;
  const { instalacao } = t;
  const campoDaTensao = fases.length === 1 ? 'tensaoFase' : 'tensaoLinha';
  return {
    alvoId: id, marca: x.marca,
    celulas: [
      ...inicio, potencia ? watts(potencia.w) : NADA, potencia ? emDuas(potencia.fp) : NADA,
      condutores ? fases.join('') : NADA, !condutores || c.porTerminar(DO_PROJETO, campoDaTensao) ? NADA : numero(c.p[campoDaTensao]),
      correnteDe(x.r),
      d ? porFase(t, d.secao) : NADA, d && d.neutro !== null ? porFase(t, d.neutro) : NADA, d ? porFase(t, d.terra) : NADA,
      isolacaoDo(c, t) || NADA, circuitosNoEletroduto ? String(circuitosNoEletroduto) : NADA,
      METODOS.find((m) => m.id === instalacao?.metodo)?.referencia[instalacao.tipoCabo] ?? NADA,
      d ? paraCampo(d.in) : NADA, comprimentoDo(c, id, t), acumulada(c.p, x.r),
      ...FASES.map((f) => (condutores && fases.includes(f) ? porFaseLigada(f) : '')),
    ],
  };
}

type Item = { saida: Saida; linha: LinhaDaTabela };

function itemDoCircuito(c: Contexto, x: Circuito): Item {
  const trecho = doCircuito(c, x);
  const numeroDele = x.numero.trim() || 's/nº';
  const nome = nomeOuFalta(x.nome);
  const fases = FASES.filter((f) => x.fases.includes(f));
  return {
    saida: saidaDe(trecho, {
      tipo: 'circuito', alvoId: x.id, fases: trecho.condutores ? fases.join('') : NADA, numero: numeroDele, observacao: x.observacao?.trim() ?? '', destino: nome,
    }),
    linha: linhaDe(c, x.id, trecho, {
      inicio: [numeroDele, nome], potencia: potenciaDoCircuito(x, c.semValor), fases, porFaseLigada: () => correnteDe(trecho.r),
    }),
  };
}

function itemDoQuadro(c: Contexto, q: Quadro): Item {
  const trecho = doAlimentador(c, q);
  const instalada = potenciaDoQuadro(c.p, q.id, c.semValor);
  const { correntePorFase } = c.r.quadros[q.id];
  return {
    saida: saidaDe(trecho, {
      tipo: 'quadro', alvoId: q.id, fases: 'ABC', numero: '', observacao: q.unifilar?.entrada.trim() ?? '', destino: nomeDoQuadro(q),
    }),
    linha: linhaDe(c, q.id, trecho, {
      inicio: [NADA, `Quadro ${nomeDoQuadro(q)}`], potencia: instalada && { w: instalada.kw * 1000, fp: instalada.fp },
      fases: FASES, porFaseLigada: (f) => (trecho.r.ib > 0 ? emDuas(correntePorFase[f]) : NADA),
    }),
  };
}

const totalCom = (rotulo: string, valores: Partial<Record<(typeof COLUNAS)[number], string>> = {}): Total =>
  ({ rotulo, celulas: COLUNAS.map((coluna) => valores[coluna] ?? '') });

function totaisDo(c: Contexto, q: Quadro, circuitos: Circuito[], temQuadros: boolean, folhas: [number, number]): Total[] {
  // O circuito só com reservas não soma; o que ainda não tem corrente ou potência impede a soma.
  const somam = circuitos.filter((x) => !x.cargas.length || x.cargas.some((carga) => !carga.reserva));
  const trechos = somam.map((x) => ({ fases: x.fases, corrente: c.r.circuitos[x.id].ib }));
  const completa = trechos.length > 0 && trechos.every((x) => x.corrente > 0 && fasesValidas(x.fases));
  const soma = somarPorFase(completa ? trechos : []);
  const potencias = somam.map((x) => potenciaDoCircuito(x, c.semValor)?.w ?? NaN);
  const w = potencias.reduce((total, v) => total + v, 0);
  const { correntePorFase, ib } = c.r.quadros[q.id];
  const demandada = ib > 0 ? correntePorFase : null;
  const doPiso = demandada && ib > Math.max(...Object.values(demandada)) * (1 + 1e-9);
  const [primeira, ultima] = folhas;
  return [
    totalCom(`Soma dos circuitos${primeira < ultima ? ` das folhas ${primeira} a ${ultima}` : ''}${temQuadros ? ', sem os quadros ligados abaixo' : ''}`, {
      'Pot. (W)': w > 0 ? watts(w) : NADA,
      ...Object.fromEntries(FASES.map((f) => [f, completa ? emDuas(soma[f]) : NADA])),
    }),
    totalCom(`Corrente demandada do quadro${demandada && q.reservaPct > 0 ? `, com reserva de ${paraCampo(q.reservaPct)}%` : ''}`
      + `${doPiso ? ' (Ib: a do maior trecho ligado)' : ''}`, {
      'Ib (A)': casas(ib), ...Object.fromEntries(FASES.map((f) => [f, demandada ? emDuas(demandada[f]) : NADA])),
    }),
  ];
}

// ---- Folhas ----

function carimboDe({ e, p, r }: Contexto, quando: Date): Carimbo {
  const { texto } = situacaoDoProjeto(p, r);
  return {
    obra: escrito(e.nome), cliente: escrito(e.cliente), local: escrito(e.local), responsavel: escrito(e.responsavel), registro: escrito(e.registro),
    art: escrito(e.art), data: quando.toLocaleDateString('pt-BR'), revisao: escrito(normalizarRevisao(e.revisao)),
    situacao: { texto, alerta: texto !== 'ATENDE' },
  };
}

// `resultado`: o de `calcularComRascunhos`, que não se apoia nos valores antigos dos campos por terminar.
export function montarFolhas(e: EstudoQuadros, resultado: ResultadoProjeto, quando: Date): Folha[] {
  const p = e.projeto;
  const c: Contexto = {
    e, p, r: resultado, semValor: cargasPorTerminar(e.rascunhos), porTerminar: (alvoId, campo) => e.rascunhos[alvoId]?.[campo] !== undefined,
  };
  const carimbo = carimboDe(c, quando);
  const folhas: Omit<Folha, 'total'>[] = [];
  for (const q of ordemDosQuadros(p) ?? p.quadros) {
    const circuitos = p.circuitos.filter((x) => x.quadroId === q.id);
    const abaixo = p.quadros.filter((x) => x.paiId === q.id);
    const itens: (Item | { saida: Saida; linha: null })[] = [
      ...circuitos.map((x) => itemDoCircuito(c, x)), ...abaixo.map((x) => itemDoQuadro(c, x)),
      ...reservasDo(c, q).textos.map((texto) => ({ saida: reserva(texto), linha: null })),
    ];
    const quantas = Math.max(1, Math.ceil(itens.length / LINHAS_POR_FOLHA));
    const primeira = folhas.length + 1;
    const ultima = folhas.length + quantas;
    const nome = nomeDoQuadro(q);
    const comum = {
      quadroId: q.id, titulo: `Diagrama unifilar · ${nome}`, quadro: nome, resumo: resumoDo(c, q), situacao: situacaoDaFolha(c, q),
      notas: notasDo(c, q), carimbo,
    };
    for (let i = 0; i < quantas; i++) {
      const desta = itens.slice(i * LINHAS_POR_FOLHA, (i + 1) * LINHAS_POR_FOLHA);
      const n = primeira + i;
      folhas.push({
        ...comum, numero: n, continua: n < ultima,
        continuaNa: n < ultima ? `continua na folha ${n + 1}` : null, continuacaoDa: i ? `continuação da folha ${n - 1}` : null,
        entrada: i ? null : entradaDo(c, q), barramento: i ? null : barramentoDo(c, q), dps: i ? null : dpsDo(c, q),
        saidas: desta.map((x) => x.saida), linhas: desta.flatMap((x) => x.linha ?? []),
        totais: n < ultima ? [totalCom(`Totais na folha ${ultima}`)] : totaisDo(c, q, circuitos, abaixo.length > 0, [primeira, ultima]),
      });
    }
  }
  return folhas.map((f) => ({ ...f, total: folhas.length }));
}
