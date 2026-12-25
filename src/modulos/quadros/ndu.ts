// Valores da NDU 001, versão 7.0 (novembro/2024), Tabelas 5 a 14, só números. Fatores em %.
import type { Atividade } from './tiposDeCarga';

// Faixas como [limite superior, fator]: até o limite, inclusive.
export type Faixas = [number, number][];

const UNICO: Faixas = [[Infinity, 86]];

// Tabela 5: limite acumulado em kW; cada fator vale só para a parte da carga dentro da faixa (nota III).
// A tabela da residência termina em 75 kW.
export const TABELA_5: Record<Atividade, Faixas> = {
  residencia: [
    [1, 86], [2, 75], [3, 66], [4, 59], [5, 52], [6, 45], [7, 40], [8, 35], [9, 31], [10, 27], [75, 24],
  ],
  restaurante: UNICO,
  loja: UNICO,
  igreja: UNICO,
  hospital: [[50, 40], [Infinity, 50]], // o fator maior no excedente é o que a tabela imprime
  hotel: [[20, 50], [100, 40], [Infinity, 30]],
  'area-comum': UNICO,
  escritorio: [[20, 86], [Infinity, 70]],
  escola: [[12, 86], [Infinity, 50]],
  clube: UNICO,
  salao: UNICO,
  banco: UNICO,
  obra: UNICO,
  auditorio: UNICO,
  quartel: [[15, 100], [Infinity, 40]],
};

// Tabelas 6 a 8, 10 e 11: faixas pelo número de aparelhos.
export const TABELA_6: Faixas = [
  100, 75, 70, 66, 62, 59, 56, 53, 51, 49, 47, 45, 43, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32, 31,
].map((fator, i): [number, number] => [i + 1, fator]).concat([[Infinity, 30]]);

export const TABELA_7: Faixas = [[1, 100], [4, 70], [6, 60], [9, 50], [Infinity, 45]];

export const TABELA_8: Faixas = [
  [1, 100], [2, 60], [3, 48], [4, 40], [5, 37], [6, 35], [7, 33], [8, 32], [9, 31], [11, 30], [15, 28], [20, 27],
  [25, 26], [Infinity, 25],
];

// Tabela 9: capacidade em BTU/h e potência em W dos aparelhos de janela e split (null: a tabela não traz).
export const TABELA_9: [number, number | null, number | null][] = [
  [5000, 625, null], [6000, 760, null], [7000, null, 740], [7100, 900, null], [8500, 1300, null],
  [9000, null, 990], [10000, 1400, null], [12000, 1600, 1260], [14000, 1900, null], [15000, 2000, null],
  [18000, 2600, 2180], [21000, 2800, null], [22000, null, 2430], [24000, null, 2890], [30000, 3600, 3380],
  [36000, null, 4195], [48000, null, 4990], [60000, null, 6710],
];

export const TABELA_10: Faixas = [
  [1, 100], [2, 88], [3, 82], [4, 78], [5, 76], [6, 74], [7, 72], [8, 71], [11, 70], [14, 68], [16, 67], [22, 66],
  [30, 65], [50, 64], [Infinity, 62],
];

export const TABELA_11: Faixas = [[10, 100], [20, 90], [30, 82], [40, 80], [50, 77], [Infinity, 75]];

export const fatorPorNumero = (tabela: Faixas, numero: number) => tabela.find(([ate]) => numero <= ate)![1];

// kVA e cos φ de um motor; `demanda` é o kVA de cada motor quando há 1, 2, 3 a 5 ou mais de 5 motores.
export type LinhaMotor = { kva: number; cos: number; demanda: [number, number, number, number] };

const motor = (kva: number, cos: number, dois: number, tresACinco: number, maisDeCinco: number): LinhaMotor =>
  ({ kva, cos, demanda: [kva, dois, tresACinco, maisDeCinco] });

// Tabela 12: monofásicos, por potência em cv.
export const TABELA_12: Record<string, LinhaMotor> = {
  '1/3': motor(0.74, 0.71, 0.59, 0.51, 0.44),
  '1/2': motor(0.91, 0.72, 0.73, 0.64, 0.55),
  '3/4': motor(1.24, 0.72, 0.99, 0.87, 0.74),
  '1': motor(1.48, 0.74, 1.19, 1.04, 0.89),
  '1.1/2': motor(1.92, 0.82, 1.54, 1.35, 1.15),
  '2': motor(2.44, 0.85, 1.95, 1.71, 1.46),
  '3': motor(3.19, 0.96, 2.56, 2.24, 1.92),
  '4': motor(4.14, 0.96, 3.32, 2.9, 2.49),
  '5': motor(5.22, 0.94, 4.18, 3.65, 3.13),
  '7.1/2': motor(7.94, 0.94, 6.35, 5.55, 4.76),
  '10': motor(10.04, 0.94, 8.03, 7.03, 6.02),
};

// Tabela 13: trifásicos, por potência em cv.
export const TABELA_13: Record<string, LinhaMotor> = {
  '1/6': motor(0.37, 0.67, 0.3, 0.26, 0.22),
  '1/4': motor(0.48, 0.69, 0.39, 0.34, 0.29),
  '1/3': motor(0.55, 0.74, 0.44, 0.39, 0.33),
  '1/2': motor(0.72, 0.79, 0.57, 0.5, 0.43),
  '2/3': motor(1.08, 0.76, 0.87, 0.76, 0.65),
  '1': motor(1.38, 0.82, 1.1, 0.97, 0.83),
  '1.1/2': motor(2.02, 0.78, 1.62, 1.42, 1.21),
  '2': motor(2.39, 0.81, 1.91, 1.67, 1.43),
  '3': motor(3.63, 0.8, 2.91, 2.54, 2.18),
  '4': motor(4.97, 0.77, 3.97, 3.48, 2.98),
  '5': motor(5.62, 0.85, 4.5, 3.94, 3.37),
  '6': motor(6.49, 0.84, 5.19, 4.54, 3.89),
  '7.1/2': motor(8.12, 0.85, 6.49, 5.68, 4.87),
  '10': motor(10.76, 0.9, 8.61, 7.53, 6.46),
  '12.1/2': motor(12.04, 0.98, 9.63, 8.42, 7.22),
  '15': motor(14.98, 0.91, 11.98, 10.48, 8.99),
  '20': motor(20.67, 0.89, 16.54, 14.47, 12.4),
  '25': motor(24.66, 0.91, 19.73, 17.26, 14.79),
  '30': motor(29.59, 0.91, 23.67, 20.71, 17.75),
};

// Tabela 14: fator do 1º maior, 2º maior... aparelho; o último vale para todos os demais.
export const TABELA_14: Record<'solda-arco' | 'solda-resistencia' | 'raios-x', number[]> = {
  'solda-arco': [100, 70, 40, 30],
  'solda-resistencia': [100, 60],
  'raios-x': [100, 70],
};
