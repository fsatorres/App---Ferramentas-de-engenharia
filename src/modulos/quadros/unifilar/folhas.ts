// O projeto de quadros em folhas do unifilar: dados puros, já com os textos. Nenhuma conta de dimensionamento é feita aqui.
import type { EstudoQuadros } from '../../../estudos/tipos';
import { normalizarRevisao } from '../../../nucleo/nomes';
import { computado, formatar, paraCampo } from '../../../nucleo/numeros';
import { classeDaIsolacao } from '../../ampacidade/calculo';
import { TOLERANCIA } from '../../queda-tensao/calculo';
import { METODOS } from '../../ampacidade/metodos';
import { casasNoPonto, escopoDoCurto, ESTIMADA, textoDoCurto } from '../curto';
import { fasesValidas, type CausaDoIb, type ResultadoProjeto, type ResultadoQuadro, type ResultadoTrecho } from '../calculo';
import {
  alimentadorComNeutro, contaDesde, motivoDoRecomeco, alvoDoSecundario, alvoDoTrafo, alvoDoGeral, donoDaTensao, polosDepoisDoTrafo, tensaoDaCarga, nomeDoAlvo, nomeDoQuadro, ordemDosQuadros, type Circuito, type Fase, type Projeto,
  type Quadro, type TrafoDaCarga, type Transformador, type Trecho,
} from '../projeto';
import { DO_PROJETO, DO_UNIFILAR } from '../rascunhos';
import {
  acumulada, avisoDasReservas, avisoDoBarramento, avisoDoGeral, geralDoQuadro, cargasPorTerminar, casas, correnteDe, espacosDeReserva, isolacaoDoCabo, notaADistribuir,
  motivoForaDaDemanda, situacaoDoAlimentador, situacaoDoCircuito, tensoesDoCircuito, trechoPorAcabar, viaDoTrafo, limiteDoConjunto, nadaASomar, porFase, potenciaDoCircuito, potenciaDoQuadro, quedaDoTrecho, situacaoDoProjeto, situacaoDoQuadro, situacaoDoTransformador, situacaoDoTrecho,
  subarvore, type Situacao,
} from '../resumo';
import { perdasDoSozinho, textoDasPerdas } from '../sozinho';
import { linhasOcupadas } from './desenho';
import { caber, DA_OBSERVACAO, DO_CABO, larguraDoTexto, LETRA, quebrar, SEM_NUMERO, sobraDoNumero } from './simbolos';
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
  via?: string; // o quadro de baixo chega por um transformador
  trafo?: TrafoNaSaida; // o circuito tem um antes da carga
  interrupcao?: string; // só com o curto: a capacidade do disjuntor, com a tensão
};
export type TextoDaSaida = { texto: string; alerta?: boolean };
// O circuito com transformador: os campos da saída são os do trecho antes dele. Tudo já em texto.
export type TrafoNaSaida = {
  tipo: Transformador['tipo'];
  antes: TextoDaSaida[]; // sob o trecho antes dele
  depois: TextoDaSaida[]; // sob o trecho depois dele, a começar pelo disjuntor
  dados: TextoDaSaida[]; // dele e do circuito, nas duas colunas
  condutores: Condutores; // do trecho depois dele
  carga: string; // sob o nome, no destino
};
// O transformador e o trecho 2, entre o alimentador e o barramento. O disjuntor do trecho 2 é o geral do quadro.
export type TrafoNaFolha = {
  tipo: Transformador['tipo']; linhas: string[]; marca: string | null;
  depois: { tensoes: string; cabo: string; detalhes: string[]; disjuntor: string; condutores: Condutores; marca: string | null; interrupcao?: string };
};
export type Entrada = {
  origem: string; tensoes: string; medidor: boolean; cabo: string; detalhes: string[]; observacao: string; disjuntor: string;
  disjuntorEm: string | null; // onde fica, se não for neste quadro
  geral: string | null; // o disjuntor geral na entrada de um quadro ligado a outro
  condutores: Condutores; marca: string | null;
  trafo?: TrafoNaFolha; // com ele, o que está acima é o do primário
  interrupcao?: string; // do disjuntor do alimentador
  geralInterrupcao?: Destaque & { marca?: string }; // o geral não é trecho: a marca dele vem com a capacidade
};
// `extra`: a observação e o eletroduto que não cabem no desenho.
export type LinhaDaTabela = { alvoId: string; celulas: string[]; marca: string | null; extra: string };
export type Total = { rotulo: string; nota?: string; celulas: string[] }; // as células das duas primeiras colunas dão lugar ao rótulo
export type Carimbo = {
  obra: string; cliente: string; local: string; responsavel: string; registro: string; art: string; data: string; revisao: string;
  situacao: Destaque;
};
export type Nota = Destaque & { linhas?: number }; // linhas: o máximo em que quebra, quando passa do usual
export type Folha = {
  quadroId: string;
  titulo: string;
  numero: number; // no projeto inteiro
  total: number;
  continua: boolean;
  continuaNa: string | null;
  continuacaoDa: string | null;
  quadro: string;
  comTrafo?: true; // o projeto tem transformador
  resumo: string[];
  situacao: Destaque;
  entrada: Entrada | null; // só na primeira folha do quadro
  barramento: string | null;
  ik?: string; // só com o curto: a máxima no barramento
  dps: string[] | null;
  saidas: Saida[];
  notas: Nota[];
  linhas: LinhaDaTabela[];
  totais: Total[];
  carimbo: Carimbo;
};

// Circuitos, quadros ligados abaixo e espaços de reserva. É o que cabe com todos os nomes em duas linhas na tabela;
// menos, só quando observações longas enchem a tabela.
export const LINHAS_POR_FOLHA = 18;
const ALTURA_DAS_LINHAS = 108; // mm, na tabela
const DA_LINHA_DAS_PERDAS = 9;

const FASES: Fase[] = ['A', 'B', 'C'];
const NADA = '–';
const NAO_VERIFICA = 'Não verifica curto-circuito, capacidade de interrupção, seletividade nem proteção contra choques.';
const COM_CURTO = 'Int.: capacidade de interrupção.';
const escrito = (texto: string | undefined) => texto?.trim() || NADA;
const numero = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? paraCampo(v) : NADA);
// Inteiros a partir de 100 W; abaixo disso, sem perder o que faz diferença.
const watts = (w: number) => (w >= 100 ? formatar(w, 0) : computado(w));
const emDuas = (v: number) => formatar(v, 2);
// Vazio quando não há reserva para crescimento, ou é menor do que se escreve.
const reservaEmTexto = ({ reservaPct }: Quadro) => (reservaPct >= 0.005 ? `${paraCampo(Math.round(reservaPct * 100) / 100)}%` : '');
const NOMES_DO_TIPO: Record<Transformador['tipo'], string> = { isolador: 'Isolador', auto: 'Autotransformador' };
const LIGACOES: Record<TrafoDaCarga['ligacao'], string> = {
  'triangulo-estrela': 'Triângulo-estrela', 'estrela-estrela': 'Estrela-estrela', monofasico: 'Monofásico',
};
// O trecho que chega ao barramento: com transformador, o segundo. A corrente dele é a do quadro.
const noBarramento = (r: ResultadoQuadro): ResultadoTrecho => r.secundario ?? r;

// Por que o Ib passa das correntes por fase mostradas, pelo que o cálculo disse: `nota` vai junto da corrente, e
// `noTotal`, na linha da corrente demandada. Sem transformador no quadro nem abaixo, só pode ser o maior trecho ligado.
type Porque = { nota: string; noTotal: string; inteira?: string };
function porqueDoIb(
  { p }: Contexto, ib: number, linhas: Record<Fase, number> | undefined, causa: CausaDoIb | undefined, comPerdas: boolean,
  quadroId: string, antes = false,
): Porque | null {
  if (!linhas || !(ib > Math.max(...Object.values(linhas)) * (1 + 1e-9))) return null;
  if (causa?.tipo === 'demanda') return null;
  if (causa?.tipo === 'grupo') return { nota: 'pior posição do grupo de ligação abaixo', noTotal: 'Ib: grupo de ligação' };
  if (!causa?.sozinho) return { nota: 'a do maior trecho ligado', noTotal: 'Ib: maior trecho' };
  const quem = caber(nomeDoAlvo(p, causa.id), 40);
  const quais = perdasDoSozinho(p, quadroId, causa, antes);
  const oQue = causa.tipo === 'circuito' ? `a de ${quem}, ligado sozinho` : `a da demanda de ${quem}, ligada sozinha`;
  const noTotal = causa.tipo === 'circuito' ? 'Ib: um circuito sozinho' : 'Ib: um quadro sozinho';
  // Sem transformador em circuito, são as do barramento.
  if (!quais) return { nota: `${oQue}${comPerdas ? ', mais as perdas dos transformadores' : ''}`, noTotal };
  // A frase não cabe na linha do resumo: vai inteira numa nota da folha.
  return { nota: 'ver a nota abaixo', noTotal, inteira: `${oQue}${textoDasPerdas(quais, causa.tipo, 'folha')}.` };
}
// Perdas que entram nas correntes, além das cargas.
const temPerdas = (x: { kw: number; kvar: number } | undefined) => Boolean(x && (x.kw > 0 || x.kvar > 0));
const doIbDoBarramento = (c: Contexto, q: Quadro) => {
  const r = c.r.quadros[q.id];
  return porqueDoIb(c, noBarramento(r).ib, r.correntePorFase, r.causaDoIb, temPerdas(r.perdasAbaixo), q.id);
};

// Transformador entre quadros abaixo deste, ou num circuito deste quadro ou de um abaixo.
const temTrafoAbaixo = (p: Projeto, q: Quadro) => {
  const { quadros, circuitos } = subarvore(p, q.id);
  return p.quadros.some((x) => x.id !== q.id && x.transformador && quadros.includes(x.id))
    || p.circuitos.some((x) => x.transformador && circuitos.includes(x.id));
};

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
// Como no circuito: com seção ou disjuntor por terminar, a reprovação que já se sabe não some atrás da pendência.
function doQuadroAteOBarramento(c: Contexto, q: Quadro, id: string, x: NoTrecho): NoTrecho {
  if (!c.porTerminar(id, 'secao') && !c.porTerminar(id, 'disjuntor')) return x;
  const reprova = situacaoDoAlimentador(c.p, c.r.quadros[q.id]).classe === 'nao-atende'
    || (q.transformador !== undefined && situacaoDoTransformador(c.p, c.r, q.id, c.e.rascunhos).classe === 'nao-atende');
  return reprova ? { ...x, marca: 'NÃO ATENDE, PENDENTE' } : x;
}
const doAlimentador = (c: Contexto, q: Quadro): NoTrecho => doQuadroAteOBarramento(c, q, q.id,
  noTrecho(c, q.id, q.alimentador, c.r.quadros[q.id], { fases: 3, neutro: alimentadorComNeutro(q) }));
const depoisDoTrafo = (c: Contexto, q: Quadro): NoTrecho => doQuadroAteOBarramento(c, q, alvoDoSecundario(q.id),
  noTrecho(c, alvoDoSecundario(q.id), q.transformador!.secundario, c.r.quadros[q.id].secundario!, { fases: 3, neutro: true }));

function marcaDoTrafo({ p, r, e }: Contexto, q: { id: string }): string | null {
  const s = situacaoDoTransformador(p, r, q.id, e.rascunhos);
  return s.classe === 'sem' ? 'NÃO CALCULADO' : marcaDe(s);
}
// As marcas de tudo o que chega ao barramento do quadro, sem repetir.
function marcasDaChegada(c: Contexto, q: Quadro): string[] {
  const marcas = [doAlimentador(c, q).marca, ...(q.transformador ? [marcaDoTrafo(c, q), depoisDoTrafo(c, q).marca] : [])];
  return [...new Set(marcas.filter((m) => m !== null))];
}

// Uma tensão no barramento do quadro (null: na origem): a do projeto ou a do secundário do transformador acima.
function tensaoDe({ p, porTerminar }: Contexto, quadroId: string | null, campo: 'tensaoLinha' | 'tensaoFase'): string {
  const dono = quadroId === null ? null : donoDaTensao(p, quadroId);
  if (dono === undefined) return NADA;
  const [alvo, de] = dono ? [alvoDoTrafo(dono.id), dono.transformador!] : [DO_PROJETO, p];
  return porTerminar(alvo, campo) ? NADA : numero(de[campo]);
}
const tensoesDe = (c: Contexto, quadroId: string | null) => `${tensaoDe(c, quadroId, 'tensaoLinha')}/${tensaoDe(c, quadroId, 'tensaoFase')} V`;
const condutoresEm = (c: Contexto, quadroId: string | null, neutro: boolean) => `${tensoesDe(c, quadroId)} · 3F+${neutro ? 'N+' : ''}T`;

function textoDoCabo({ t, r: { dimensionado: d }, condutores }: NoTrecho): string {
  if (!d || !condutores) return `cabo ${NADA}`;
  const conjunto = `${condutores.fases}×${paraCampo(d.secao)}${d.neutro === null ? '' : ` (${paraCampo(d.neutro)})`} + T ${paraCampo(d.terra)}`;
  return t.condutoresPorFase > 1 ? `${t.condutoresPorFase}×[${conjunto}] mm²` : `${conjunto} mm²`;
}

function textoDoDisjuntor({ t, r, condutores }: NoTrecho): string {
  const { dimensionado: d } = r;
  if (!condutores) return NADA;
  if (!d) return `${condutores.fases}P ${NADA}`;
  // A linha de disjuntores sem curva B, C ou D não a leva.
  return `${condutores.fases}P ${paraCampo(d.in)} A${r.curto?.disjuntor?.curva === null ? '' : ` ${t.curva}`}`;
}

// A capacidade de interrupção do disjuntor de um alvo, como o cálculo do curto a usou. Sem o curto, ou quem ele não analisa, nada.
function interrupcaoDe({ r }: Contexto, alvo: string | null): string | undefined {
  const linha = alvo === null ? undefined : r.curto?.linhas[alvo];
  if (!linha) return undefined;
  return linha.disjuntor && linha.capacidade !== null ? `Int. ${paraCampo(linha.capacidade)} kA/${paraCampo(linha.disjuntor.tensao)} V` : `Int. ${NADA}`;
}
function comInterrupcao(c: Contexto, alvo: string | null): { interrupcao?: string } {
  const interrupcao = interrupcaoDe(c, alvo);
  return interrupcao === undefined ? {} : { interrupcao };
}

const comprimentoDo = ({ porTerminar }: Contexto, id: string, t: Trecho) => (porTerminar(id, 'comprimento') ? NADA : numero(t.comprimento));

// ---- Entrada e resumo ----

const paiDe = (p: Projeto, q: Quadro) => p.quadros.find((x) => x.id === q.paiId);

// O cabo, o comprimento e a queda de um trecho da entrada.
function detalhesDo(c: Contexto, id: string, x: NoTrecho): string[] {
  const isolacao = isolacaoDoCabo(c.p, x.t);
  const classe = classeDaIsolacao(isolacao);
  const comprimento = comprimentoDo(c, id, x.t);
  const queda = quedaDoTrecho(x.r);
  return [
    `${isolacao ? `${isolacao}${classe ? ` ${classe} °C` : ''}` : `isolação ${NADA}`} · ${comprimento === NADA ? `comprimento ${NADA}` : `${comprimento} m`}`,
    `queda ${queda}${queda === NADA ? '' : '%'}`,
  ];
}

// Ao lado do símbolo, a reprovação leva o motivo, quando é a queda na saída.
function marcaComMotivo(c: Contexto, q: { id: string }): string | null {
  const { texto } = situacaoDoTransformador(c.p, c.r, q.id, c.e.rascunhos);
  return texto.startsWith('NÃO ATENDE:') ? texto : marcaDoTrafo(c, q);
}
const placaDe = (c: Contexto, id: string, t: Transformador | TrafoDaCarga, campo: 'potencia' | 'impedancia') =>
  (c.porTerminar(alvoDoTrafo(id), campo) ? NADA : numero(t[campo]));
const quedaInterna = ({ carregamentoPct, quedaPct }: { carregamentoPct: number; quedaPct: number }) =>
  (carregamentoPct > 0 ? `${formatar(quedaPct, 2)}%` : NADA);

function trafoDo(c: Contexto, q: Quadro): TrafoNaFolha {
  const t = q.transformador!;
  const depois = depoisDoTrafo(c, q);
  const valor = (campo: 'potencia' | 'impedancia') => placaDe(c, q.id, t, campo);
  return {
    tipo: t.tipo,
    linhas: [
      `${t.nome.trim() || 'Transformador'} · ${NOMES_DO_TIPO[t.tipo]}`,
      `${valor('potencia')} kVA · Z ${valor('impedancia')}%`,
      `Primário ${tensoesDe(c, q.paiId)}`,
      `Secundário ${tensoesDe(c, q.id)}`,
      LIGACOES[t.ligacao],
      `queda interna ${quedaInterna(c.r.quadros[q.id].trafo!)}`,
    ],
    marca: marcaComMotivo(c, q),
    depois: {
      tensoes: condutoresEm(c, q.id, true), cabo: textoDoCabo(depois), detalhes: detalhesDo(c, alvoDoSecundario(q.id), depois),
      disjuntor: textoDoDisjuntor(depois), condutores: { fases: 3, neutro: true }, marca: depois.marca, ...comInterrupcao(c, alvoDoSecundario(q.id)),
    },
  };
}

function entradaDo(c: Contexto, q: Quadro): Entrada {
  const { p } = c;
  const x = doAlimentador(c, q);
  const pai = paiDe(p, q);
  const geral = geralDoQuadro(q, x.r);
  const neutro = alimentadorComNeutro(q);
  return {
    origem: q.paiId === null ? 'Rede' : `Vem de ${pai ? nomeDoQuadro(pai) : NADA}`,
    tensoes: condutoresEm(c, q.paiId, neutro),
    medidor: q.paiId === null && !p.semMedidor,
    cabo: textoDoCabo(x),
    detalhes: detalhesDo(c, q.id, x),
    observacao: q.unifilar?.entrada.trim() ?? '', disjuntor: textoDoDisjuntor(x),
    disjuntorEm: q.paiId === null ? null : `no ${pai?.nome.trim() || 'quadro de cima'}`, condutores: { fases: 3, neutro }, marca: x.marca,
    geral: geral && `3P ${geral.corrente === null ? NADA : `${paraCampo(geral.corrente)} A`}`,
    ...(q.transformador && { trafo: trafoDo(c, q) }),
    ...comInterrupcao(c, q.id),
    ...(geral && doGeral(c, q)),
  };
}

// Sem linha no curto (só cargas de reserva), o geral sai como no desenho sem ele.
function doGeral(c: Contexto, q: Quadro): Pick<Entrada, 'geralInterrupcao'> {
  const alvo = alvoDoGeral(q.id);
  const classe = c.r.curto?.linhas[alvo]?.interrupcao.classe;
  if (!classe) return {};
  return { geralInterrupcao: {
    texto: interrupcaoDe(c, alvo)!, alerta: classe !== 'atende',
    ...(classe !== 'atende' && { marca: MARCAS[classe]! }),
  } };
}

const doIbNoPrimario = (c: Contexto, q: Quadro) => {
  const { ib, correntePorFaseNoPrimario, causaDoIbNoPrimario, trafo, perdasAbaixo } = c.r.quadros[q.id];
  return porqueDoIb(c, ib, correntePorFaseNoPrimario, causaDoIbNoPrimario, temPerdas(trafo?.perdas) || temPerdas(perdasAbaixo), q.id, true);
};
// Como o resumo chama cada corrente do quadro.
function nomesDasCorrentes(c: Contexto, q: Quadro): { antes: string; noBarramento: string } {
  if (!q.transformador) return { antes: '', noBarramento: 'Corrente do alimentador' };
  return {
    antes: `Corrente antes do ${caber(q.transformador.nome.trim() || 'transformador', 32)} (${tensaoDe(c, q.paiId, 'tensaoLinha')} V)`,
    noBarramento: `Corrente no quadro (${tensaoDe(c, q.id, 'tensaoLinha')} V)`,
  };
}

function resumoDo(c: Contexto, q: Quadro): string[] {
  const instalada = potenciaDoQuadro(c.p, q.id, c.semValor);
  const { demanda } = c.r.quadros[q.id];
  const calculada = demanda && demanda.instaladaKw > 0 ? demanda : null;
  const reserva = reservaEmTexto(q);
  const porque = doIbDoBarramento(c, q);
  const nota = porque ? ` (${porque.nota})` : reserva && ` (com reserva de ${reserva})`;
  const noPrimario = q.transformador ? doIbNoPrimario(c, q) : null;
  const emAmperes = (r: ResultadoTrecho, depois = '') => (correnteDe(r) === NADA ? NADA : `${correnteDe(r)} A${depois}`);
  const nomes = nomesDasCorrentes(c, q);
  // Com transformador, cada lado com a sua tensão; a do barramento só se escreve quando o projeto tem mais de uma.
  const correntes = q.transformador ? [
    `${nomes.antes}: ${emAmperes(doAlimentador(c, q).r, noPrimario ? ` (${noPrimario.nota})` : '')}`,
    `${nomes.noBarramento}: ${emAmperes(depoisDoTrafo(c, q).r, nota)}`,
  ] : [`${nomes.noBarramento}: ${emAmperes(doAlimentador(c, q).r, nota)}`];
  return [
    `Local: ${escrito(q.local)}`,
    ...(c.p.quadros.some((x) => x.transformador) ? [`Tensão: ${tensoesDe(c, q.id)}`] : []),
    `Potência instalada: ${instalada ? `${emDuas(instalada.kva)} kVA (${emDuas(instalada.kw)} kW)` : NADA}`,
    `Fator de potência: ${instalada ? emDuas(instalada.fp) : NADA}`,
    `Demanda: ${calculada ? `${emDuas(calculada.demandaKva)} kVA (${emDuas(calculada.demandaKw)} kW)` : NADA}`,
    // Em kW, como no relatório: a demanda em kVA usa o FP fixo da NDU 001, e a divisão poderia passar de 1.
    `Fator de demanda: ${calculada ? `${emDuas(calculada.demandaKw / calculada.instaladaKw)} (kW ÷ kW)` : NADA}`,
    ...correntes,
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

function notasDo(c: Contexto, q: Quadro): Nota[] {
  const { p, r, e } = c;
  const abaixo = p.quadros.filter((x) => x.id !== q.id && subarvore(p, q.id).quadros.includes(x.id) && situacaoDaFolha(c, x).alerta);
  const quais = abaixo.length > 3 ? String(abaixo.length) : abaixo.map(nomeDoQuadro).join(', ');
  const acima = acimaDe(p, q).flatMap((x) => {
    const marcas = marcasDaChegada(c, x);
    return marcas.length ? [`${nomeDoQuadro(x)} (${marcas.join('; ')})`] : [];
  });
  const comTrafo = acimaDe(p, q).some((x) => x.transformador);
  const alertas = [
    acima.length ? `Alimentador${comTrafo ? ' ou transformador' : ''} acima deste quadro com problema: ${acima.join(', ')}.` : null,
    avisoDoGeral(q, r),
    avisoDoBarramento(q, r, e.rascunhos),
    avisoDasReservas(p, q, e.rascunhos),
    abaixo.length ? `Quadros abaixo deste que não atendem, têm pendência ou não foram dimensionados: ${quais}.` : null,
    notaADistribuir(p),
  ].flatMap((texto) => (texto ? [{ texto, alerta: true }] : []));
  const semProtecao = r.curto?.semProtecao[alvoDoSecundario(q.id)];
  const daLinha = semProtecao ? [{ texto: semProtecao, alerta: true, linhas: 6 }] : [];
  const dono = contaDesde(p, q.id);
  const semRecomeco = p.circuitos.some((x) => x.quadroId === q.id && x.transformador)
    ? 'Nos circuitos com transformador, a contagem não recomeça neles. ' : '';
  // Inteiro, com o motivo do usuário: a folha é assinada e pode ir sozinha.
  const recomeco = dono ? [{
    texto: `ΔV acum. contada a partir do secundário do ${caber(dono, 40)}, por escolha do projeto. ${semRecomeco}Motivo: ${motivoDoRecomeco(p)}`,
    alerta: false, linhas: 10,
  }] : [];
  // O porquê do Ib que não cabe na linha do resumo.
  const nomes = nomesDasCorrentes(c, q);
  const doIb = [[nomes.antes, q.transformador ? doIbNoPrimario(c, q) : null], [nomes.noBarramento, doIbDoBarramento(c, q)]] as const;
  const inteiras = doIb.flatMap(([nome, porque]) => (porque?.inteira ? [{ texto: `${nome}: ${porque.inteira}`, alerta: false, linhas: 8 }] : []));
  const semDizer = `“${NADA}”: não calculado ou não informado.`;
  // A folha vai sozinha: a potência estimada se diz nela.
  const estimada = r.curto?.fonte?.estimada ? ` ${ESTIMADA}` : '';
  const doFim = r.curto
    ? [{ texto: `${escopoDoCurto(p.curto!.verificarDisparo === true)} ${COM_CURTO}${estimada} ${semDizer}`, alerta: false, linhas: estimada ? 8 : 6 }]
    : [{ texto: `${NAO_VERIFICA} ${semDizer}`, alerta: false }];
  return [...alertas, ...daLinha, ...inteiras, ...recomeco, ...doFim];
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

// Em todas as folhas do quadro: cada uma pode ser lida sozinha.
function ikDo({ r }: Contexto, q: Quadro): { ik?: string } {
  if (!r.curto) return {};
  const maxima = r.curto.quadros[q.id]?.maxima ?? null;
  return { ik: `Ik máx. ${textoDoCurto(maxima, casasNoPonto(r.curto, maxima))}` };
}

// ---- Saídas e tabela ----

const nomeOuFalta = (nome: string) => nome.trim() || 'Sem nome';

const saidaDe = (x: NoTrecho, dados: Pick<Saida, 'tipo' | 'alvoId' | 'fases' | 'numero' | 'observacao' | 'destino'>): Saida => ({
  ...dados, disjuntor: textoDoDisjuntor(x), condutores: x.condutores, cabo: textoDoCabo(x), eletroduto: x.t.eletroduto.trim(), marca: x.marca,
});

const reserva = (destino: string): Saida => ({
  tipo: 'reserva', alvoId: null, fases: '', disjuntor: '', condutores: null, numero: '', cabo: '', eletroduto: '', observacao: '', destino, marca: null,
});

// `no`: o quadro de cujo barramento a saída parte.
function linhaDe(
  c: Contexto, id: string, no: string, x: NoTrecho,
  { inicio, potencia, fases, porFaseLigada }: { inicio: [string, string]; potencia: { w: number; fp: number } | null; fases: Fase[]; porFaseLigada: (f: Fase) => string },
): Omit<LinhaDaTabela, 'extra'> {
  const { t, r: { dimensionado: d, circuitosNoEletroduto }, condutores } = x;
  const { instalacao } = t;
  const campoDaTensao = fases.length === 1 ? 'tensaoFase' : 'tensaoLinha';
  return {
    alvoId: id, marca: x.marca,
    celulas: [
      ...inicio, potencia ? watts(potencia.w) : NADA, potencia ? emDuas(potencia.fp) : NADA,
      condutores ? fases.join('') : NADA, condutores ? tensaoDe(c, no, campoDaTensao) : NADA,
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

// Com seção ou disjuntor por terminar, a reprovação que já se sabe não some atrás da pendência.
function marcaPorAcabar(c: Contexto, x: Circuito): string {
  const reprova = situacaoDoCircuito(c.p, c.r.circuitos[x.id]).classe === 'nao-atende'
    || (x.transformador !== undefined && situacaoDoTransformador(c.p, c.r, x.id, c.e.rascunhos).classe === 'nao-atende');
  return reprova ? 'NÃO ATENDE, PENDENTE' : MARCAS.pendente!;
}

function itemDoCircuito(c: Contexto, x: Circuito): Item {
  if (x.transformador) return itemComTrafo(c, x);
  const doTrecho = doCircuito(c, x);
  const porAcabar = c.porTerminar(x.id, 'secao') || c.porTerminar(x.id, 'disjuntor');
  const trecho = porAcabar ? { ...doTrecho, marca: marcaPorAcabar(c, x) } : doTrecho;
  const numeroDele = x.numero.trim() || SEM_NUMERO;
  const nome = nomeOuFalta(x.nome);
  const fases = FASES.filter((f) => x.fases.includes(f));
  return itemDe(
    { ...saidaDe(trecho, {
      tipo: 'circuito', alvoId: x.id, fases: trecho.condutores ? fases.join('') : NADA, numero: numeroDele, observacao: x.observacao?.trim() ?? '', destino: nome,
    }), ...comInterrupcao(c, x.id) },
    linhaDe(c, x.id, x.quadroId, trecho, {
      inicio: [numeroDele, nome], potencia: potenciaDoCircuito(x, c.semValor), fases, porFaseLigada: () => correnteDe(trecho.r),
    }),
  );
}

// ---- Circuito com transformador antes da carga ----

// “220/127 V” depois dele; no monofásico, uma tensão só.
function depoisEmTexto(c: Contexto, x: Circuito): string {
  const { depois } = tensoesDoCircuito(c.p, x, c.e.rascunhos);
  const tensoes = x.transformador!.ligacao === 'monofasico' || depois === '– V' ? null : tensaoDaCarga(c.p, x);
  return tensoes ? `${paraCampo(tensoes.linha)}/${paraCampo(tensoes.fase)} V` : depois;
}

const alertados = (textos: (string | TextoDaSaida | false | null | '')[]): TextoDaSaida[] =>
  textos.flatMap((t) => (!t ? [] : [typeof t === 'string' ? { texto: t } : t]));
const emAlerta = (texto: string | null): TextoDaSaida | null => (texto === null ? null : { texto, alerta: true });

// Os números da linha são os do trecho antes dele, na tensão do quadro; a potência, a da carga, e a queda acumulada,
// a que chega a ela. O nunca ATENDE pela metade é do circuito inteiro: `situacaoDoCircuito`.
function itemComTrafo(c: Contexto, x: Circuito): Item {
  const t = x.transformador!;
  const r = c.r.circuitos[x.id];
  const idDepois = alvoDoSecundario(x.id);
  const antes = doCircuito(c, x);
  const depois = noTrecho(c, idDepois, t.secundario, r.secundario!, { fases: polosDepoisDoTrafo(t), neutro: t.comNeutro });
  const porAcabar = trechoPorAcabar(c.e.rascunhos, x.id);
  const situacao = situacaoDoCircuito(c.p, r);
  const marca = porAcabar ? marcaPorAcabar(c, x) : marcaDe(situacao);
  const total = porAcabar ? undefined : r.quedaTotalPct;
  const limite = limiteDoConjunto(c.p, r, total);
  const totalEmTexto = total === undefined ? NADA : `${limite.total}%`;
  const tensoes = tensoesDoCircuito(c.p, x, c.e.rascunhos);
  const emPorCento = (v: string) => `queda ${v}${v === NADA ? '' : '%'}`;
  const comprimento = (id: string, trecho: Trecho) => {
    const v = comprimentoDo(c, id, trecho);
    return v === NADA ? `comprimento ${NADA}` : `${v} m`;
  };
  const doTrecho = (id: string, y: NoTrecho, tensao: string) => [
    [textoDoCabo(y), y.t.eletroduto.trim()].filter(Boolean).join(' · '),
    `${tensao} · ${comprimento(id, y.t)}`, emPorCento(quedaDoTrecho(y.r)), emAlerta(y.marca),
  ];
  const kva = placaDe(c, x.id, t, 'potencia');
  const numeroDele = x.numero.trim() || SEM_NUMERO;
  const nome = nomeOuFalta(x.nome);
  const fases = FASES.filter((f) => x.fases.includes(f));
  const potencia = potenciaDoCircuito(x, c.semValor);
  const observacao = x.observacao?.trim() ?? '';
  const trafo: TrafoNaSaida = {
    tipo: t.tipo, condutores: depois.condutores!,
    antes: alertados(doTrecho(x.id, antes, tensoes.antes)),
    depois: alertados([textoDoDisjuntor(depois), interrupcaoDe(c, idDepois) ?? null, ...doTrecho(idDepois, depois, tensoes.depois)]),
    dados: alertados([
      `${t.nome.trim() || 'Transformador'} · ${NOMES_DO_TIPO[t.tipo]} · ${kva} kVA · Z ${placaDe(c, x.id, t, 'impedancia')}%`,
      `${tensoes.antes} para ${depoisEmTexto(c, x)} · ${LIGACOES[t.ligacao]}`,
      { texto: `queda interna ${quedaInterna(r.trafo!)} · do circuito ${totalEmTexto} (${limite.texto})`,
        alerta: total !== undefined && total > limite.pct * (1 + TOLERANCIA) },
      emAlerta(marcaComMotivo(c, x)),
      observacao && `Obs.: ${observacao}`,
    ]),
    carga: `${potencia ? watts(potencia.w) : NADA} W · FP ${potencia ? emDuas(potencia.fp) : NADA}`,
  };
  const saida: Saida = {
    ...saidaDe({ ...antes, marca }, {
      tipo: 'circuito', alvoId: x.id, fases: antes.condutores ? fases.join('') : NADA, numero: numeroDele, observacao, destino: nome,
    }),
    trafo, ...comInterrupcao(c, x.id),
  };
  const linha = linhaDe(c, x.id, x.quadroId, { ...antes, marca }, {
    inicio: [numeroDele, nome], potencia, fases, porFaseLigada: () => correnteDe(antes.r),
  });
  linha.celulas[COLUNAS.indexOf('ΔV acum. (%)')] = porAcabar || !depois.r.dimensionado ? NADA : acumulada(c.p, depois.r);
  // Como no Word: a corrente se sabe mesmo com a seção ou o disjuntor por terminar.
  const ibDepois = correnteDe(r.secundario!);
  // Na tabela, o que não está nas colunas: elas são as do trecho antes dele.
  const extra = `${viaDoTrafo(c.p, x, c.e.rascunhos)}. Nas colunas, o trecho antes dele (${tensoes.antes}), com a ΔV acum. até a carga. `
    + `Depois dele (${tensoes.depois}): ${textoDoCabo(depois)}, ${textoDoDisjuntor(depois)}, Ib ${ibDepois === NADA ? NADA : `${ibDepois} A`}, `
    + `${comprimento(idDepois, depois.t)}. Queda do circuito: ${totalEmTexto} (${limite.texto}).`;
  return { saida, linha: { ...linha, extra } };
}

// A saída de um quadro leva a marca do que houver nele ou abaixo, e não só a do alimentador.
function doQuadroLigado(c: Contexto, q: Quadro): NoTrecho {
  const x = doAlimentador(c, q);
  const situacao = situacaoDoQuadro(c.p, c.r, q.id);
  if (situacao.classe !== 'nao-atende' && situacao.classe !== 'pendente') return x;
  return { ...x, marca: situacao.onde && !x.marca ? `${marcaDe(situacao)} NO QUADRO` : marcaDe(situacao) };
}

// “via TR1, 75 kVA, 380 V para 220 V”: as tensões de linha do primário e do secundário.
function viaDe(c: Contexto, q: Quadro): string {
  const t = q.transformador!;
  const potencia = c.porTerminar(alvoDoTrafo(q.id), 'potencia') ? NADA : numero(t.potencia);
  return `via ${caber(t.nome.trim() || 'transformador', 24)}, ${potencia} kVA, ${tensaoDe(c, q.paiId, 'tensaoLinha')} V para ${tensaoDe(c, q.id, 'tensaoLinha')} V`;
}

// Os números são os do alimentador: com transformador, os do primário, já com as perdas dele.
function itemDoQuadro(c: Contexto, q: Quadro): Item {
  const trecho = doQuadroLigado(c, q);
  const instalada = potenciaDoQuadro(c.p, q.id, c.semValor);
  const { correntePorFase, correntePorFaseNoPrimario } = c.r.quadros[q.id];
  const porLinha = q.transformador ? correntePorFaseNoPrimario : correntePorFase;
  const via = q.transformador && viaDe(c, q);
  const item = itemDe(
    {
      ...saidaDe(trecho, {
        tipo: 'quadro', alvoId: q.id, fases: 'ABC', numero: '', observacao: q.unifilar?.entrada.trim() ?? '', destino: nomeDoQuadro(q),
      }),
      ...(via && { via }),
      ...comInterrupcao(c, q.id),
    },
    linhaDe(c, q.id, q.paiId!, trecho, {
      inicio: [NADA, `Quadro ${nomeDoQuadro(q)}`], potencia: instalada && { w: instalada.kw * 1000, fp: instalada.fp },
      fases: FASES, porFaseLigada: (f) => (trecho.r.ib > 0 && porLinha ? emDuas(porLinha[f]) : NADA),
    }),
  );
  const extra = [via, motivoForaDaDemanda(c.p, q.id), item.linha.extra].filter(Boolean).join(' · ');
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
  const { correntePorFase, perdasAbaixo } = c.r.quadros[q.id];
  const { ib } = noBarramento(c.r.quadros[q.id]);
  const demandada = ib > 0 ? correntePorFase : null;
  const reserva = demandada && reservaEmTexto(q);
  const doIb = doIbDoBarramento(c, q)?.noTotal ?? '';
  const comTensao = c.p.quadros.some((x) => x.transformador) ? ` (${tensaoDe(c, q.id, 'tensaoLinha')} V)` : '';
  const [primeira, ultima] = folhas;
  return [
    totalCom(`Soma total${primeira < ultima ? ` das folhas ${primeira} a ${ultima}` : ''}`, {
      'Pot. (W)': w === null ? NADA : watts(w),
      ...Object.fromEntries(FASES.map((f) => {
        const soma = semFases || !linhas.length ? null : somaDaColuna(somam, `${f} (A)`);
        return [`${f} (A)`, soma === null ? NADA : emDuas(soma)];
      })),
    }, comQuadros ? DAS_FASES : undefined),
    // As dos transformadores abaixo não são carga: vão à parte.
    ...(temTrafoAbaixo(c.p, q) ? [totalCom('Perdas dos transformadores abaixo', {
      'Pot. (W)': perdasAbaixo ? watts(perdasAbaixo.kw * 1000) : NADA,
    }, `Fora da soma${perdasAbaixo ? `; ${formatar(perdasAbaixo.kvar, 2)} kvar` : ''}. Pode passar da soma de cada um`)] : []),
    totalCom(`Corrente demandada do quadro${comTensao}${doIb
      ? ` (${reserva ? `A, B, C com reserva de ${reserva}; ` : ''}${doIb})` : reserva ? `, com reserva de ${reserva}` : ''}`, {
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
function repartir(itens: Item[], quantas: number | null, alturaDasLinhas: number): { saidas: Saida[]; linhas: LinhaDaTabela[] }[] {
  const folhas: { saidas: Saida[]; linhas: LinhaDaTabela[] }[] = [{ saidas: [], linhas: [] }];
  let altura = 0;
  // O lugar no diagrama, em linhas: a saída com transformador toma mais de uma.
  let ocupadas = 0;
  for (const { saida, linha } of itens) {
    const desta = alturaDaLinha(linha);
    const lugar = linhasOcupadas(saida);
    if (ocupadas + lugar > LINHAS_POR_FOLHA + 1e-9 || altura + desta > alturaDasLinhas) {
      folhas.push({ saidas: [], linhas: [] });
      altura = 0;
      ocupadas = 0;
    }
    ocupadas += lugar;
    altura += desta;
    folhas.at(-1)!.saidas.push(saida);
    folhas.at(-1)!.linhas.push(linha);
  }
  const { saidas } = folhas.at(-1)!;
  if (quantas === null) saidas.push(reserva(`Espaços de reserva: ${NADA}`));
  else if (ocupadas + quantas <= LINHAS_POR_FOLHA + 1e-9) saidas.push(...Array.from({ length: quantas }, () => reserva('Reserva')));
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
      c.porTerminar(q.id, `${DO_UNIFILAR}reservas`) ? null : espacosDeReserva(p, q),
      ALTURA_DAS_LINHAS - (temTrafoAbaixo(p, q) ? DA_LINHA_DAS_PERDAS : 0));
    const primeira = folhas.length + 1;
    const ultima = folhas.length + partes.length;
    const nome = nomeDoQuadro(q);
    const comTrafo = p.quadros.some((x) => x.transformador);
    const comum = {
      quadroId: q.id, titulo: `Diagrama unifilar · ${nome}`, quadro: nome, resumo: resumoDo(c, q), situacao: situacaoDaFolha(c, q),
      notas: notasDo(c, q), carimbo,
    };
    partes.forEach((parte, i) => {
      const n = primeira + i;
      folhas.push({
        ...comum, ...(comTrafo && { comTrafo: true as const }), numero: n, continua: n < ultima,
        continuaNa: n < ultima ? `continua na folha ${n + 1}` : null, continuacaoDa: i ? `continuação da folha ${n - 1}` : null,
        entrada: i ? null : entradaDo(c, q), barramento: i ? null : barramentoDo(c, q), dps: i ? null : dpsDo(c, q), ...ikDo(c, q),
        ...parte,
        totais: n < ultima ? [totalCom(`Totais na folha ${ultima}`)] : totaisDo(c, q, partes.flatMap((x) => x.linhas), [primeira, ultima]),
      });
    });
  }
  return folhas.map((f) => ({ ...f, total: folhas.length }));
}
