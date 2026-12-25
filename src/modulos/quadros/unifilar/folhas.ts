// O projeto de quadros em folhas do unifilar: dados puros, já com os textos. Nenhuma conta de dimensionamento é feita aqui.
import type { EstudoQuadros } from '../../../estudos/tipos';
import { normalizarRevisao } from '../../../nucleo/nomes';
import { computado, formatar, paraCampo } from '../../../nucleo/numeros';
import { classeDaIsolacao } from '../../ampacidade/calculo';
import { METODOS } from '../../ampacidade/metodos';
import { fasesValidas, type ResultadoProjeto, type ResultadoQuadro, type ResultadoTrecho } from '../calculo';
import {
  nomeDoQuadro, ordemDosQuadros, type Circuito, type Fase, type Projeto, type Quadro, type Trecho,
} from '../projeto';
import { DO_PROJETO, DO_UNIFILAR } from '../rascunhos';
import {
  acumulada, avisoDasReservas, avisoDoBarramento, avisoDoGeral, geralDoQuadro, cargasPorTerminar, casas, correnteDe, espacosDeReserva, isolacaoDoCabo, notaADistribuir,
  motivoForaDaDemanda, nadaASomar, porFase, potenciaDoCircuito, potenciaDoQuadro, quedaDoTrecho, situacaoDoProjeto, situacaoDoQuadro, situacaoDoTrecho,
  subarvore, type Situacao,
} from '../resumo';
import { DA_OBSERVACAO, DO_CABO, larguraDoTexto, LETRA, quebrar, SEM_NUMERO, sobraDoNumero } from './simbolos';
import { alturaDaLinha, COLUNAS } from './tabela';

export { COLUNAS };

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
  disjuntorEm: string | null; // onde fica, se não for neste quadro
  geral: string | null; // o disjuntor geral na entrada de um quadro ligado a outro
  condutores: Condutores; marca: string | null;
};
// `extra`: a observação e o eletroduto que não cabem no desenho.
export type LinhaDaTabela = { alvoId: string; celulas: string[]; marca: string | null; extra: string };
export type Total = { rotulo: string; nota?: string; celulas: string[] }; // as células das duas primeiras colunas dão lugar ao rótulo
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

// Circuitos, quadros ligados abaixo e espaços de reserva. É o que cabe com todos os nomes em duas linhas na tabela;
// menos, só quando observações longas enchem a tabela.
export const LINHAS_POR_FOLHA = 18;
const ALTURA_DAS_LINHAS = 108; // mm, na tabela

const FASES: Fase[] = ['A', 'B', 'C'];
const NADA = '–';
const NAO_VERIFICA = 'Não verifica curto-circuito, capacidade de interrupção, seletividade nem proteção contra choques.';
const escrito = (texto: string | undefined) => texto?.trim() || NADA;
const numero = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? paraCampo(v) : NADA);
// Inteiros a partir de 100 W; abaixo disso, sem perder o que faz diferença.
const watts = (w: number) => (w >= 100 ? formatar(w, 0) : computado(w));
const emDuas = (v: number) => formatar(v, 2);
// Vazio quando não há reserva para crescimento, ou é menor do que se escreve.
const reservaEmTexto = ({ reservaPct }: Quadro) => (reservaPct >= 0.005 ? `${paraCampo(Math.round(reservaPct * 100) / 100)}%` : '');
// O Ib é o de um circuito ou quadro ligado, maior que a demanda: não leva a reserva.
const doMaiorTrecho = ({ ib, correntePorFase }: ResultadoQuadro) => ib > Math.max(...Object.values(correntePorFase)) * (1 + 1e-9);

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
  return { t, r, condutores, marca: marcaDe(situacaoDoTrecho(p, r)) };
}

const marcaDe = ({ classe, texto }: Situacao) => (texto.includes('PENDÊNCIAS') ? 'NÃO ATENDE, PENDENTE' : MARCAS[classe]);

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

const comprimentoDo = ({ porTerminar }: Contexto, id: string, t: Trecho) => (porTerminar(id, 'comprimento') ? NADA : numero(t.comprimento));

// ---- Entrada e resumo ----

const paiDe = (p: Projeto, q: Quadro) => p.quadros.find((x) => x.id === q.paiId);

function entradaDo(c: Contexto, q: Quadro): Entrada {
  const { p, porTerminar } = c;
  const x = doAlimentador(c, q);
  const pai = paiDe(p, q);
  const isolacao = isolacaoDoCabo(p, x.t);
  const classe = classeDaIsolacao(isolacao);
  const comprimento = comprimentoDo(c, q.id, x.t);
  const queda = quedaDoTrecho(x.r);
  const geral = geralDoQuadro(q, x.r);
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
    observacao: q.unifilar?.entrada.trim() ?? '', disjuntor: textoDoDisjuntor(x),
    disjuntorEm: q.paiId === null ? null : `no ${pai?.nome.trim() || 'quadro de cima'}`, condutores: { fases: 3, neutro: true }, marca: x.marca,
    geral: geral && `3P ${geral.corrente === null ? NADA : `${paraCampo(geral.corrente)} A`}`,
  };
}

function resumoDo(c: Contexto, q: Quadro): string[] {
  const instalada = potenciaDoQuadro(c.p, q.id, c.semValor);
  const { demanda } = c.r.quadros[q.id];
  const calculada = demanda && demanda.instaladaKw > 0 ? demanda : null;
  const corrente = correnteDe(doAlimentador(c, q).r);
  const reserva = reservaEmTexto(q);
  const nota = doMaiorTrecho(c.r.quadros[q.id]) ? ' (a do maior trecho ligado)' : reserva && ` (com reserva de ${reserva})`;
  return [
    `Local: ${escrito(q.local)}`,
    `Potência instalada: ${instalada ? `${emDuas(instalada.kva)} kVA (${emDuas(instalada.kw)} kW)` : NADA}`,
    `Fator de potência: ${instalada ? emDuas(instalada.fp) : NADA}`,
    `Demanda: ${calculada ? `${emDuas(calculada.demandaKva)} kVA (${emDuas(calculada.demandaKw)} kW)` : NADA}`,
    // Em kW, como no relatório: a demanda em kVA usa o FP fixo da NDU 001, e a divisão poderia passar de 1.
    `Fator de demanda: ${calculada ? `${emDuas(calculada.demandaKw / calculada.instaladaKw)} (kW ÷ kW)` : NADA}`,
    `Corrente do alimentador: ${corrente === NADA ? NADA : `${corrente} A${nota}`}`,
  ];
}

function situacaoDaFolha({ p, r }: Contexto, q: Quadro): Destaque {
  const { classe, texto } = situacaoDoQuadro(p, r, q.id);
  return {
    texto: classe === 'pendente' ? `PENDENTE (${texto})` : classe === 'sem' ? 'NÃO DIMENSIONADO' : texto, alerta: classe !== 'atende',
  };
}

// Os quadros de cima, do mais próximo à origem.
function acimaDe(p: Projeto, q: Quadro): Quadro[] {
  const acima: Quadro[] = [];
  for (let x = paiDe(p, q); x && x !== q && !acima.includes(x); x = paiDe(p, x)) acima.push(x);
  return acima;
}

function notasDo(c: Contexto, q: Quadro): Destaque[] {
  const { p, r, e } = c;
  const abaixo = p.quadros.filter((x) => x.id !== q.id && subarvore(p, q.id).quadros.includes(x.id) && situacaoDaFolha(c, x).alerta);
  const quais = abaixo.length > 3 ? String(abaixo.length) : abaixo.map(nomeDoQuadro).join(', ');
  const acima = acimaDe(p, q).flatMap((x) => {
    const { marca } = doAlimentador(c, x);
    return marca ? [`${nomeDoQuadro(x)} (${marca})`] : [];
  });
  const alertas = [
    acima.length ? `Alimentador acima deste quadro com problema: ${acima.join(', ')}.` : null,
    avisoDoGeral(q, r),
    avisoDoBarramento(q, r, e.rascunhos),
    avisoDasReservas(p, q, e.rascunhos),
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
): Omit<LinhaDaTabela, 'extra'> {
  const { t, r: { dimensionado: d, circuitosNoEletroduto }, condutores } = x;
  const { instalacao } = t;
  const campoDaTensao = fases.length === 1 ? 'tensaoFase' : 'tensaoLinha';
  return {
    alvoId: id, marca: x.marca,
    celulas: [
      ...inicio, potencia ? watts(potencia.w) : NADA, potencia ? emDuas(potencia.fp) : NADA,
      condutores ? fases.join('') : NADA, !condutores || c.porTerminar(DO_PROJETO, campoDaTensao) ? NADA : numero(c.p[campoDaTensao]),
      correnteDe(x.r),
      d ? porFase(t, d.secao) : NADA, !d ? NADA : d.neutro === null ? 'não há' : porFase(t, d.neutro), d ? porFase(t, d.terra) : NADA,
      isolacaoDoCabo(c.p, t) || NADA, circuitosNoEletroduto ? String(circuitosNoEletroduto) : NADA,
      METODOS.find((m) => m.id === instalacao?.metodo)?.referencia[instalacao.tipoCabo] ?? NADA,
      d ? paraCampo(d.in) : NADA, comprimentoDo(c, id, t), acumulada(c.p, x.r),
      ...FASES.map((f) => (condutores && fases.includes(f) ? porFaseLigada(f) : '')),
    ],
  };
}

type Item = { saida: Saida; linha: LinhaDaTabela };

function itemDe(saida: Saida, linha: Omit<LinhaDaTabela, 'extra'>): Item {
  const { observacao, eletroduto, cabo, numero: numeroDele } = saida;
  const { largura, linhas } = DA_OBSERVACAO;
  // Pelo número mais largo que a folha possa ter: na dúvida, o eletroduto sai nos dois lugares.
  const cabe = larguraDoTexto(`${cabo} · ${eletroduto}`, LETRA) <= DO_CABO - Math.max(sobraDoNumero('W'.repeat(8)), sobraDoNumero(numeroDele));
  const extra = [
    quebrar(observacao, largura, linhas + 1).length > linhas && `Obs.: ${observacao}`, eletroduto && !cabe && `Eletroduto: ${eletroduto}`,
  ].filter(Boolean).join(' · ');
  return { saida, linha: { ...linha, extra } };
}

function itemDoCircuito(c: Contexto, x: Circuito): Item {
  const trecho = doCircuito(c, x);
  const numeroDele = x.numero.trim() || SEM_NUMERO;
  const nome = nomeOuFalta(x.nome);
  const fases = FASES.filter((f) => x.fases.includes(f));
  return itemDe(
    saidaDe(trecho, {
      tipo: 'circuito', alvoId: x.id, fases: trecho.condutores ? fases.join('') : NADA, numero: numeroDele, observacao: x.observacao?.trim() ?? '', destino: nome,
    }),
    linhaDe(c, x.id, trecho, {
      inicio: [numeroDele, nome], potencia: potenciaDoCircuito(x, c.semValor), fases, porFaseLigada: () => correnteDe(trecho.r),
    }),
  );
}

// A saída de um quadro leva a marca do que houver nele ou abaixo, e não só a do alimentador.
function doQuadroLigado(c: Contexto, q: Quadro): NoTrecho {
  const x = doAlimentador(c, q);
  const situacao = situacaoDoQuadro(c.p, c.r, q.id);
  if (situacao.classe !== 'nao-atende' && situacao.classe !== 'pendente') return x;
  return { ...x, marca: situacao.onde && !x.marca ? `${marcaDe(situacao)} NO QUADRO` : marcaDe(situacao) };
}

function itemDoQuadro(c: Contexto, q: Quadro): Item {
  const trecho = doQuadroLigado(c, q);
  const instalada = potenciaDoQuadro(c.p, q.id, c.semValor);
  const { correntePorFase } = c.r.quadros[q.id];
  const item = itemDe(
    saidaDe(trecho, {
      tipo: 'quadro', alvoId: q.id, fases: 'ABC', numero: '', observacao: q.unifilar?.entrada.trim() ?? '', destino: nomeDoQuadro(q),
    }),
    linhaDe(c, q.id, trecho, {
      inicio: [NADA, `Quadro ${nomeDoQuadro(q)}`], potencia: instalada && { w: instalada.kw * 1000, fp: instalada.fp },
      fases: FASES, porFaseLigada: (f) => (trecho.r.ib > 0 ? emDuas(correntePorFase[f]) : NADA),
    }),
  );
  const extra = [motivoForaDaDemanda(c.p, q.id), item.linha.extra].filter(Boolean).join(' · ');
  return { ...item, linha: { ...item.linha, extra } };
}

const totalCom = (rotulo: string, valores: Partial<Record<(typeof COLUNAS)[number], string>> = {}, nota?: string): Total =>
  ({ rotulo, ...(nota && { nota }), celulas: COLUNAS.map((coluna) => valores[coluna] ?? '') });

// A soma por fase é aritmética: junta correntes cheias com demandadas, e não se compara com o disjuntor.
const DAS_FASES = 'Fases: circuitos sem fator de demanda; quadros já com a demanda e a reserva deles';

// A coluna como está escrita nas linhas; vazio é fase não ligada. null: alguma não foi calculada.
function somaDaColuna(linhas: LinhaDaTabela[], coluna: (typeof COLUNAS)[number]): number | null {
  const i = COLUNAS.indexOf(coluna);
  const valores = linhas.map((l) => Number(l.celulas[i].replace(/\./g, '').replace(',', '.')));
  return valores.every(Number.isFinite) ? valores.reduce((total, v) => total + v, 0) : null;
}

// `linhas`: todas as do quadro, de todas as folhas dele.
function totaisDo(c: Contexto, q: Quadro, linhas: LinhaDaTabela[], folhas: [number, number]): Total[] {
  // Sem fases escolhidas, não se sabe em qual somar.
  const somam = linhas.filter((l) => !nadaASomar(c.p, l.alvoId));
  // Sem fases, ou sem a corrente de uma linha, nenhuma fase tem soma: não se sabe o que falta em cada uma.
  const semFases = somam.some((l) => [l.celulas[COLUNAS.indexOf('Fases')], ...l.celulas.slice(-3)].includes(NADA));
  const w = linhas.length ? somaDaColuna(somam, 'Pot. (W)') : null;
  const comQuadros = somam.some((l) => c.p.quadros.some((x) => x.id === l.alvoId));
  const { correntePorFase, ib } = c.r.quadros[q.id];
  const demandada = ib > 0 ? correntePorFase : null;
  const reserva = demandada && reservaEmTexto(q);
  const [primeira, ultima] = folhas;
  return [
    totalCom(`Soma total${primeira < ultima ? ` das folhas ${primeira} a ${ultima}` : ''}`, {
      'Pot. (W)': w === null ? NADA : watts(w),
      ...Object.fromEntries(FASES.map((f) => {
        const soma = semFases || !linhas.length ? null : somaDaColuna(somam, `${f} (A)`);
        return [`${f} (A)`, soma === null ? NADA : emDuas(soma)];
      })),
    }, comQuadros ? DAS_FASES : undefined),
    totalCom(`Corrente demandada do quadro${doMaiorTrecho(c.r.quadros[q.id])
      ? ` (${reserva ? `A, B, C com reserva de ${reserva}; ` : ''}Ib: maior trecho)` : reserva ? `, com reserva de ${reserva}` : ''}`, {
      'Ib (A)': casas(ib), ...Object.fromEntries(FASES.map((f) => [`${f} (A)`, demandada ? emDuas(demandada[f]) : NADA])),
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

// As folhas de um quadro. `quantas`: os espaços de reserva; null: por terminar. As reservas nunca abrem uma folha só delas: se não couberem na última, viram uma linha.
function repartir(itens: Item[], quantas: number | null): { saidas: Saida[]; linhas: LinhaDaTabela[] }[] {
  const folhas: { saidas: Saida[]; linhas: LinhaDaTabela[] }[] = [{ saidas: [], linhas: [] }];
  let altura = 0;
  for (const { saida, linha } of itens) {
    const desta = alturaDaLinha(linha);
    if (folhas.at(-1)!.saidas.length === LINHAS_POR_FOLHA || altura + desta > ALTURA_DAS_LINHAS) {
      folhas.push({ saidas: [], linhas: [] });
      altura = 0;
    }
    altura += desta;
    folhas.at(-1)!.saidas.push(saida);
    folhas.at(-1)!.linhas.push(linha);
  }
  const { saidas } = folhas.at(-1)!;
  if (quantas === null) saidas.push(reserva(`Espaços de reserva: ${NADA}`));
  else if (saidas.length + quantas <= LINHAS_POR_FOLHA) saidas.push(...Array.from({ length: quantas }, () => reserva('Reserva')));
  else saidas.push(reserva(`${paraCampo(quantas)} ${quantas === 1 ? 'espaço' : 'espaços'} de reserva`));
  return folhas;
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
    const partes = repartir([...circuitos.map((x) => itemDoCircuito(c, x)), ...abaixo.map((x) => itemDoQuadro(c, x))],
      c.porTerminar(q.id, `${DO_UNIFILAR}reservas`) ? null : espacosDeReserva(p, q));
    const primeira = folhas.length + 1;
    const ultima = folhas.length + partes.length;
    const nome = nomeDoQuadro(q);
    const comum = {
      quadroId: q.id, titulo: `Diagrama unifilar · ${nome}`, quadro: nome, resumo: resumoDo(c, q), situacao: situacaoDaFolha(c, q),
      notas: notasDo(c, q), carimbo,
    };
    partes.forEach((parte, i) => {
      const n = primeira + i;
      folhas.push({
        ...comum, numero: n, continua: n < ultima,
        continuaNa: n < ultima ? `continua na folha ${n + 1}` : null, continuacaoDa: i ? `continuação da folha ${n - 1}` : null,
        entrada: i ? null : entradaDo(c, q), barramento: i ? null : barramentoDo(c, q), dps: i ? null : dpsDo(c, q),
        ...parte,
        totais: n < ultima ? [totalCom(`Totais na folha ${ultima}`)] : totaisDo(c, q, partes.flatMap((x) => x.linhas), [primeira, ultima]),
      });
    });
  }
  return folhas.map((f) => ({ ...f, total: folhas.length }));
}
