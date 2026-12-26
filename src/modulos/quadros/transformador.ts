// As contas do transformador, entre dois quadros ou dentro de um circuito. As da placa supõem que `errosDaPlaca` não achou nada.
import { parComparado } from '../../nucleo/numeros';
import type { Erro } from '../../nucleo/tipos';
import { TOLERANCIA } from '../queda-tensao/calculo';
import type { Fase, LigacaoDaCarga } from './projeto';

export type Tensoes = { linha: number; fase: number }; // V
export type Ligacao = 'triangulo-estrela' | 'estrela-estrela'; // o autotransformador é estrela-estrela
export type Placa = { potencia: number; impedancia: number; perdasVazio: number; perdasTotais: number }; // kVA, %, W, W
export type PorFase = Record<Fase, number>; // A

// Uma carga vista por um trecho ou transformador: a corrente de linha, em A, as fases dela e o ângulo de atraso, em rad.
// Uma fase: atraso em relação à tensão de fase. Três: idem, equilibrada. Duas, sem neutro: em relação à tensão
// AB, BC ou CA, seja qual for a ordem em `fases`; pode sair negativo depois de um triângulo-estrela.
export type Elemento = { corrente: number; fases: Fase[]; atraso: number };
// Um elemento ou, quando não se sabe como a carga se liga, as opções: vale a pior em cada linha e em cada tensão.
export type Parcela = Elemento | { opcoes: Parcela[][] };

const FASES: Fase[] = ['A', 'B', 'C'];
export const fasesValidas = (fases: Fase[]) =>
  fases.length > 0 && new Set(fases).size === fases.length && fases.every((f) => FASES.includes(f));

// null: servem. As correntes por fase supõem rede trifásica em estrela.
export function erroDasTensoes({ linha, fase }: { linha: number | null; fase: number | null }): string | null {
  const valida = (v: number | null): v is number => Number.isFinite(v) && v! > 0 && v! <= 1000;
  if (!valida(linha) || !valida(fase)) return 'Informe as tensões de linha e de fase, maiores que zero e até 1000 V.';
  return Math.abs(linha / fase / Math.sqrt(3) - 1) > 0.01
    ? 'A tensão de linha deve ser √3 vezes a de fase, como em 220/127 V e 380/220 V.' : null;
}

const TRINTA = Math.PI / 6;
const ANGULO: Record<Fase, number> = { A: 0, B: -4 * TRINTA, C: 4 * TRINTA }; // da tensão de fase

// As tensões de linha AB, BC e CA, 30° à frente da fase que lhes dá o nome aqui. No triângulo-estrela, são também as
// linhas que alimentam o enrolamento de cada fase do secundário. É uma convenção: as linhas de verdade dependem do
// grupo da ligação (Dyn1, Dyn11...), que troca as linhas entre si, mas não os valores.
const LINHAS: Record<Fase, [Fase, Fase]> = { A: ['A', 'B'], B: ['B', 'C'], C: ['C', 'A'] };
const parOrientado = (fases: Fase[]) => LINHAS[FASES.find((f) => LINHAS[f].every((x) => fases.includes(x)))!];

// O mesmo elemento visto do primário, para transformadores em série e para os alimentadores acima. Um circuito ainda
// sem fases não dá elemento nenhum.
export function elementosNoPrimario(e: Elemento, ligacao: Ligacao, primario: Tensoes, secundario: Tensoes): Elemento[] {
  if (!fasesValidas(e.fases)) return [];
  const a = primario.linha / secundario.linha;
  if (ligacao === 'estrela-estrela' || e.fases.length === 3) return [{ ...e, corrente: e.corrente / a }];
  // A tensão do enrolamento está em fase com a da fase que ele alimenta: ali o atraso não muda.
  const enrolamento = (f: Fase, atraso: number): Elemento => ({ corrente: e.corrente / (Math.sqrt(3) * a), fases: LINHAS[f], atraso });
  if (e.fases.length === 1) return [enrolamento(e.fases[0], e.atraso)];
  const [de, para] = parOrientado(e.fases);
  return [enrolamento(de, e.atraso - TRINTA), enrolamento(para, e.atraso + TRINTA)];
}

// Corrente do primário de um conjunto de correntes de UM circuito no secundário. `fases`: as do circuito, em
// qualquer ordem. As de vários circuitos se somam linha a linha: sem os ângulos, a soma nunca fica abaixo da real.
// Entre duas fases, a linha comum aos dois enrolamentos recebe as duas parcelas: fica com o dobro.
export function noPrimario(correnteA: number, fases: Fase[], ligacao: Ligacao, primario: Tensoes, secundario: Tensoes): PorFase {
  const saida: PorFase = { A: 0, B: 0, C: 0 };
  for (const e of elementosNoPrimario({ corrente: correnteA, fases, atraso: 0 }, ligacao, primario, secundario)) {
    for (const f of e.fases) saida[f] += e.corrente;
  }
  return saida;
}

export const parcelasNoPrimario = (parcelas: Parcela[], ligacao: Ligacao, primario: Tensoes, secundario: Tensoes): Parcela[] =>
  parcelas.flatMap((x): Parcela[] => ('opcoes' in x
    ? [{ opcoes: x.opcoes.map((o) => parcelasNoPrimario(o, ligacao, primario, secundario)) }]
    : elementosNoPrimario(x, ligacao, primario, secundario)));

const trocar = (parcelas: Parcela[], por: Record<Fase, Fase>): Parcela[] => parcelas.map((x) => ('opcoes' in x
  ? { opcoes: x.opcoes.map((o) => trocar(o, por)) } : { ...x, fases: x.fases.map((f) => por[f]) }));
const girar = (parcelas: Parcela[]) => trocar(parcelas, { A: 'B', B: 'C', C: 'A' });
// Na sequência A-C-B, a tensão da fase B está onde a conta põe a da C, e vice-versa: trocam-se os nomes.
export const ESPELHO: Record<Fase, Fase> = { A: 'A', B: 'C', C: 'B' };
export const naSequenciaInversa = (parcelas: Parcela[]) => trocar(parcelas, ESPELHO);
export const equilibrada = (x: Parcela): boolean => ('opcoes' in x ? x.opcoes.every((o) => o.every(equilibrada)) : x.fases.length === 3);

// O grupo do triângulo-estrela (Dyn1, Dyn11...) diz que linhas alimentam cada fase, e o app não o pede. Sozinho, o
// transformador dá os mesmos valores em qualquer grupo; somado a outras cargas, não: ficam as três posições.
export function emQualquerGrupo(parcelas: Parcela[]): Parcela[] {
  if (parcelas.every(equilibrada)) return parcelas;
  const uma = girar(parcelas);
  return [{ opcoes: [parcelas, uma, girar(uma)] }];
}

// A soma por linha, sem os ângulos. `pior`: a pior opção em cada linha; senão, sempre a primeira.
export function correntesPorLinha(parcelas: Parcela[], pior: boolean): PorFase {
  const total: PorFase = { A: 0, B: 0, C: 0 };
  for (const x of parcelas) {
    if ('opcoes' in x) {
      const somas = (pior ? x.opcoes : x.opcoes.slice(0, 1)).map((o) => correntesPorLinha(o, pior));
      for (const f of FASES) total[f] += Math.max(0, ...somas.map((s) => s[f]));
    } else for (const f of x.fases) total[f] += x.corrente;
  }
  return total;
}

export function correnteNominal(potencia: number, t: Tensoes): number {
  return (potencia * 1000) / (Math.sqrt(3) * t.linha);
}

export function correnteNominalDe(potencia: number, t: Tensoes, ligacao: LigacaoDaCarga): number {
  return ligacao === 'monofasico' ? (potencia * 1000) / t.linha : correnteNominal(potencia, t);
}

export function resistenciaEReatancia({ potencia, impedancia, perdasVazio, perdasTotais }: Placa): { r: number; x: number } { // %
  const r = ((perdasTotais - perdasVazio) / 1000 / potencia) * 100;
  return { r, x: Math.sqrt(Math.max(0, impedancia ** 2 - r ** 2)) }; // r = Z pode dar um resto negativo
}

export function perdasNoCarregamento(placa: Placa, carregamento: number): { kw: number; kvar: number } {
  const { x } = resistenciaEReatancia(placa);
  return {
    kw: (placa.perdasVazio + (placa.perdasTotais - placa.perdasVazio) * carregamento ** 2) / 1000,
    kvar: (x / 100) * placa.potencia * carregamento ** 2,
  };
}

// `corrente`: a da fase mais carregada do secundário, em A.
export function perdas(placa: Placa, corrente: number, secundario: Tensoes): { kw: number; kvar: number; carregamento: number } {
  const carregamento = corrente / correnteNominal(placa.potencia, secundario);
  return { ...perdasNoCarregamento(placa, carregamento), carregamento };
}

const seno = (fp: number) => Math.sqrt(Math.max(0, 1 - fp ** 2));

// Fasor da corrente do elemento em cada fase.
function correntes({ corrente, fases, atraso }: Elemento): Record<Fase, [number, number]> {
  const saida: Record<Fase, [number, number]> = { A: [0, 0], B: [0, 0], C: [0, 0] };
  const por = (f: Fase, angulo: number, sinal = 1) => {
    saida[f] = [sinal * corrente * Math.cos(angulo), sinal * corrente * Math.sin(angulo)];
  };
  if (fases.length === 2) {
    const [de, para] = parOrientado(fases);
    const angulo = ANGULO[de] + TRINTA - atraso;
    por(de, angulo);
    por(para, angulo, -1);
  } else for (const f of fases) por(f, ANGULO[f] - atraso);
  return saida;
}

// O que cada corrente derruba, em cada tensão, por Ω de resistência e de reatância: Re(I·z·conj(u)) = r·ativa + x·reativa,
// com u o unitário da tensão. As do neutro ficam à parte, para a impedância do condutor neutro.
type Projecao = { ativa: number; reativa: number; doNeutro: { ativa: number; reativa: number } };
type Projetada = Projecao[] | { opcoes: Projetada[][] };
// Nove tensões: as três de fase; as três de fase sem a parcela do neutro, a média das três; as três de linha.
const GRUPOS = { fase: 0, semNeutro: 3, linha: 6 };

function projetar(x: Parcela): Projetada {
  if ('opcoes' in x) return { opcoes: x.opcoes.map((o) => o.map(projetar)) };
  if (!fasesValidas(x.fases)) return { opcoes: [] };
  const i = correntes(x);
  const em = (re: number, im: number, angulo: number) => {
    const [cos, sen] = [Math.cos(angulo), Math.sin(angulo)];
    return { ativa: re * cos + im * sen, reativa: re * sen - im * cos };
  };
  const [re, im] = [0, 1].map((k) => i.A[k] + i.B[k] + i.C[k]);
  const nada = { ativa: 0, reativa: 0 };
  return [
    ...FASES.map((f) => ({ ...em(...i[f], ANGULO[f]), doNeutro: em(re, im, ANGULO[f]) })),
    ...FASES.map((f) => ({ ...em(i[f][0] - re / 3, i[f][1] - im / 3, ANGULO[f]), doNeutro: nada })),
    ...FASES.map((f) => {
      const [de, para] = LINHAS[f];
      return { ...em(i[de][0] - i[para][0], i[de][1] - i[para][1], ANGULO[f] + TRINTA), doNeutro: nada };
    }),
  ];
}

// Queda, em V com r e x em Ω, e as correntes que a formam: v = r · ativa + x · reativa.
export type Queda = { v: number; ativa: number; reativa: number };
type Impedancia = { r: number; x: number };

// Só entram as parcelas positivas de cada carga, para valer também com parte delas desligada; a do neutro, somada
// com o sinal, é a de tudo ligado. A conta é a linear, igual ou acima da exata em módulo.
function somar(projetadas: Projetada[], tensao: number, z: Impedancia, neutro: number): Queda {
  const total: Queda = { v: 0, ativa: 0, reativa: 0 };
  const juntar = (ativa: number, reativa: number) => {
    total.v += z.r * ativa + z.x * reativa;
    total.ativa += ativa;
    total.reativa += reativa;
  };
  for (const x of projetadas) {
    if (Array.isArray(x)) {
      const { ativa, reativa, doNeutro } = x[tensao];
      if (z.r * ativa + z.x * reativa > 0) juntar(ativa, reativa);
      if (neutro) juntar(neutro * doNeutro.ativa, neutro * doNeutro.reativa);
    } else if (x.opcoes.length) {
      const { ativa, reativa } = maior(x.opcoes.map((o) => somar(o, tensao, z, neutro)));
      juntar(ativa, reativa);
    }
  }
  return total;
}
const maior = <Q extends Queda>(quedas: Q[]) => quedas.reduce((a, b) => (b.v > a.v ? b : a));

type Opcoes = {
  trianguloAbaixo: boolean; // há um triângulo-estrela em qualquer nível abaixo, e a queda vai ser somada à dele
  neutro?: number; // impedância do condutor neutro em relação à da fase; sem ele, só a das fases
};
export type PiorQueda = Queda & { fases: Fase[]; neutro: boolean }; // a tensão: entre fases, ou de fase, com ou sem a parcela do neutro
// A pior das tensões, referida à de fase. As contas que não dependem da impedância se fazem uma vez só.
export function piorQueda(parcelas: Parcela[]): (z: Impedancia, opcoes: Opcoes) => PiorQueda {
  const projetadas = parcelas.map(projetar);
  return (z, { trianguloAbaixo, neutro = 0 }) => {
    const em = (grupo: number, escala = 1) => FASES.map((f, i): PiorQueda => {
      const { v, ativa, reativa } = somar(projetadas, grupo + i, z, neutro);
      return { v: v * escala, ativa: ativa * escala, reativa: reativa * escala, fases: grupo === GRUPOS.linha ? LINHAS[f] : [f], neutro: grupo === GRUPOS.fase };
    });
    return maior([...em(GRUPOS.fase), ...em(GRUPOS.linha, 1 / Math.sqrt(3)), ...(trianguloAbaixo ? em(GRUPOS.semNeutro) : [])]);
  };
}

// Um teto para `piorQueda`, sem projetar carga nenhuma: toda corrente no pior ângulo. A parcela do neutro e a média das três
// fases não passam da soma das linhas, e a tensão entre duas fases, sobre √3, não passa da maior linha mais um terço da soma.
export function tetoDaQueda(parcelas: Parcela[]): (z: Impedancia, neutro?: number) => number {
  const linhas = Object.values(correntesPorLinha(parcelas, true));
  const [maiorLinha, todas] = [Math.max(...linhas), linhas.reduce((a, b) => a + b, 0)];
  return (z, neutro = 0) => Math.hypot(z.r, z.x) * (maiorLinha + (1 / 3 + neutro) * todas) * (1 + TOLERANCIA);
}

// A maior queda entre as tensões de fase e entre as de linha, numa impedância série igual por fase: em V, com r e x
// em Ω. `semNeutro` é a de fase sem a parcela do neutro (a média das três fases): é dela que sai a tensão de linha
// depois de um triângulo-estrela mais abaixo. Sem corrente no neutro, é igual a `fase`.
export function maioresQuedas(parcelas: Parcela[], z: Impedancia): { fase: number; linha: number; semNeutro: number } {
  const projetadas = parcelas.map(projetar);
  const em = (grupo: number) => maior(FASES.map((_, i) => somar(projetadas, grupo + i, z, 0))).v;
  return { fase: em(GRUPOS.fase), linha: em(GRUPOS.linha), semNeutro: em(GRUPOS.semNeutro) };
}

// Em %: a maior das seis tensões do secundário, cada uma sobre a sua nominal. `trianguloAbaixo`: há um
// triângulo-estrela em qualquer nível abaixo deste, e a queda vai ser somada à dele.
export function quedaInterna(placa: Placa, parcelas: Parcela[], secundario: Tensoes, trianguloAbaixo: boolean): number {
  const { r, x } = resistenciaEReatancia(placa);
  const nominal = correnteNominal(placa.potencia, secundario);
  return piorQueda(parcelas)({ r: r / nominal, x: x / nominal }, { trianguloAbaixo }).v; // em % da tensão de fase
}

// O fator pelo qual as correntes do primário aumentam por causa das perdas, e o FP resultante. Sem carga não há o
// que aumentar: o fator é 1, e as perdas em vazio ficam por conta de quem chama. Uma linha sem corrente de carga
// continua em 0 depois do fator: a parcela em vazio só fica coberta na linha mais carregada.
export function comPerdas(kva: number, fp: number, p: { kw: number; kvar: number }): { fator: number; fp: number } {
  if (kva === 0) return { fator: 1, fp };
  const kw = kva * fp + p.kw;
  const total = Math.hypot(kw, kva * seno(fp) + p.kvar);
  return { fator: total / kva, fp: kw / total };
}

export function errosDaPlaca(x: { [campo in keyof Placa]: number | null }): Erro[] {
  const { potencia, impedancia, perdasVazio, perdasTotais } = x;
  const erros: Erro[] = [];
  const serve = (v: number | null, minimo: number): v is number => Number.isFinite(v) && v! >= minimo;
  const recusar = (campo: keyof Placa, mensagem: string) => erros.push({ campo, mensagem });

  const temPotencia = serve(potencia, 0.1);
  const temImpedancia = serve(impedancia, 0) && impedancia < 100;
  const temVazio = serve(perdasVazio, 0);
  const temTotais = serve(perdasTotais, 0);
  if (!temPotencia) recusar('potencia', 'Informe a potência do transformador, em kVA, a partir de 0,1.');
  if (!temImpedancia) recusar('impedancia', 'Informe a impedância do transformador, em %, zero ou maior e menor que 100.');
  if (!temVazio) recusar('perdasVazio', 'Informe as perdas em vazio do transformador, em W, zero ou maiores.');
  if (!temTotais) recusar('perdasTotais', 'Informe as perdas totais do transformador, em W, zero ou maiores.');
  if (!temVazio || !temTotais) return erros;
  if (perdasTotais < perdasVazio) {
    recusar('perdasTotais', 'As perdas totais do transformador não podem ser menores que as perdas em vazio.');
  } else if (temPotencia && temImpedancia) {
    const { r } = resistenciaEReatancia({ potencia, impedancia, perdasVazio, perdasTotais });
    if (r > impedancia * (1 + TOLERANCIA)) {
      const par = parComparado(r, impedancia, TOLERANCIA);
      recusar('impedancia', `As perdas do transformador dão uma resistência de ${par.a}%, maior que a impedância de ${par.b}%: confira a potência, a impedância e as perdas.`);
    }
  }
  return erros;
}
