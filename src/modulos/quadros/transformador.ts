// As contas do transformador trifásico entre dois quadros. As da placa supõem que `errosDaPlaca` não achou nada.
import { parComparado } from '../../nucleo/numeros';
import type { Erro } from '../../nucleo/tipos';
import { TOLERANCIA } from '../queda-tensao/calculo';
import type { Fase } from './projeto';

export type Tensoes = { linha: number; fase: number }; // V
export type Ligacao = 'triangulo-estrela' | 'estrela-estrela'; // o autotransformador é estrela-estrela
export type Placa = { potencia: number; impedancia: number; perdasVazio: number; perdasTotais: number }; // kVA, %, W, W
export type PorFase = Record<Fase, number>; // A

// Uma carga vista por um trecho ou transformador: a corrente de linha, em A, as fases dela e o ângulo de atraso, em rad.
// Uma fase: atraso em relação à tensão de fase. Três: idem, equilibrada. Duas, sem neutro: em relação à tensão
// AB, BC ou CA, seja qual for a ordem em `fases`; pode sair negativo depois de um triângulo-estrela.
export type Elemento = { corrente: number; fases: Fase[]; atraso: number };

const FASES: Fase[] = ['A', 'B', 'C'];
const TRINTA = Math.PI / 6;
const ANGULO: Record<Fase, number> = { A: 0, B: -4 * TRINTA, C: 4 * TRINTA }; // da tensão de fase

// As tensões de linha AB, BC e CA, 30° à frente da fase que lhes dá o nome aqui. No triângulo-estrela, são também as
// linhas que alimentam o enrolamento de cada fase do secundário. É uma convenção: as linhas de verdade dependem do
// grupo da ligação (Dyn1, Dyn11...), que troca as linhas entre si, mas não os valores.
const LINHAS: Record<Fase, [Fase, Fase]> = { A: ['A', 'B'], B: ['B', 'C'], C: ['C', 'A'] };
const parOrientado = (fases: Fase[]) => LINHAS[FASES.find((f) => LINHAS[f].every((x) => fases.includes(x)))!];

// O mesmo elemento visto do primário, para transformadores em série e para os alimentadores acima.
export function elementosNoPrimario(e: Elemento, ligacao: Ligacao, primario: Tensoes, secundario: Tensoes): Elemento[] {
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

export function correnteNominal(potencia: number, t: Tensoes): number {
  return (potencia * 1000) / (Math.sqrt(3) * t.linha);
}

export function resistenciaEReatancia({ potencia, impedancia, perdasVazio, perdasTotais }: Placa): { r: number; x: number } { // %
  const r = ((perdasTotais - perdasVazio) / 1000 / potencia) * 100;
  return { r, x: Math.sqrt(Math.max(0, impedancia ** 2 - r ** 2)) }; // r = Z pode dar um resto negativo
}

// `corrente`: a da fase mais carregada do secundário, em A.
export function perdas(placa: Placa, corrente: number, secundario: Tensoes): { kw: number; kvar: number; carregamento: number } {
  const carregamento = corrente / correnteNominal(placa.potencia, secundario);
  const { x } = resistenciaEReatancia(placa);
  return {
    kw: (placa.perdasVazio + (placa.perdasTotais - placa.perdasVazio) * carregamento ** 2) / 1000,
    kvar: (x / 100) * placa.potencia * carregamento ** 2,
    carregamento,
  };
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

// A maior queda entre as tensões de fase e entre as de linha, numa impedância série igual por fase: em V, com r e x
// em Ω. `semNeutro` é a de fase sem a parcela do neutro (a média das três fases): é dela que sai a tensão de linha
// depois de um triângulo-estrela mais abaixo. Sem corrente no neutro, é igual a `fase`.
// Em cada tensão só entram as parcelas positivas, para valer também com parte das cargas desligada. A conta é a linear, igual ou acima da exata em módulo.
export function maioresQuedas(elementos: Elemento[], { r, x }: { r: number; x: number }): { fase: number; linha: number; semNeutro: number } {
  const fase: PorFase = { A: 0, B: 0, C: 0 };
  const semNeutro: PorFase = { A: 0, B: 0, C: 0 };
  const linha: PorFase = { A: 0, B: 0, C: 0 };
  // Re(I·z·conj(u)), com u o unitário da tensão.
  const parcela = (re: number, im: number, angulo: number) => {
    const [cos, sen] = [Math.cos(angulo), Math.sin(angulo)];
    return Math.max(0, r * (re * cos + im * sen) - x * (im * cos - re * sen));
  };
  for (const e of elementos) {
    const i = correntes(e);
    const media = [0, 1].map((k) => (i.A[k] + i.B[k] + i.C[k]) / 3);
    for (const f of FASES) {
      const [de, para] = LINHAS[f];
      fase[f] += parcela(...i[f], ANGULO[f]);
      semNeutro[f] += parcela(i[f][0] - media[0], i[f][1] - media[1], ANGULO[f]);
      linha[f] += parcela(i[de][0] - i[para][0], i[de][1] - i[para][1], ANGULO[f] + TRINTA);
    }
  }
  const maior = (v: PorFase) => Math.max(...Object.values(v));
  return { fase: maior(fase), linha: maior(linha), semNeutro: maior(semNeutro) };
}

// Em %: a maior das seis tensões do secundário, cada uma sobre a sua nominal. `trianguloAbaixo`: há um
// triângulo-estrela ligado depois deste, e a queda vai ser somada à dele.
export function quedaInterna(placa: Placa, elementos: Elemento[], secundario: Tensoes, trianguloAbaixo = false): number {
  const { r, x } = resistenciaEReatancia(placa);
  const nominal = correnteNominal(placa.potencia, secundario);
  const { fase, linha, semNeutro } = maioresQuedas(elementos, { r: r / nominal, x: x / nominal }); // em % da tensão de fase
  return Math.max(fase, linha / Math.sqrt(3), trianguloAbaixo ? semNeutro : 0);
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
