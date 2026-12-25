import {
  TABELA_5, TABELA_6, TABELA_7, TABELA_8, TABELA_9, TABELA_10, TABELA_11, TABELA_12, TABELA_13, TABELA_14,
  fatorPorNumero,
} from './ndu';

// Valores digitados a partir das páginas 63 a 70 da NDU 001, versão 7.0 (em %).

test('Tabela 5: todas as atividades, com o limite acumulado de cada faixa', () => {
  const unico = [[Infinity, 86]];
  expect(TABELA_5).toEqual({
    residencia: [
      [1, 86], [2, 75], [3, 66], [4, 59], [5, 52], [6, 45], [7, 40], [8, 35], [9, 31], [10, 27], [75, 24],
    ],
    restaurante: unico,
    loja: unico,
    igreja: unico,
    hospital: [[50, 40], [Infinity, 50]], // é assim que a norma imprime
    hotel: [[20, 50], [100, 40], [Infinity, 30]],
    'area-comum': unico,
    escritorio: [[20, 86], [Infinity, 70]],
    escola: [[12, 86], [Infinity, 50]],
    clube: unico,
    salao: unico,
    banco: unico,
    obra: unico,
    auditorio: unico,
    quartel: [[15, 100], [Infinity, 40]],
  });
});

// Confere o fator de cada número de aparelhos, de 1 até o último da lista, e um bem acima.
function confere(tabela: [number, number][], esperados: number[], acima: number) {
  expect(esperados.map((_, i) => fatorPorNumero(tabela, i + 1))).toEqual(esperados);
  expect(fatorPorNumero(tabela, 1000)).toBe(acima);
}
const vezes = (n: number, valor: number) => Array<number>(n).fill(valor);

test('Tabela 6, de 1 a 24 aparelhos e acima', () => {
  confere(TABELA_6, [
    100, 75, 70, 66, 62, 59, 56, 53, 51, 49, 47, 45, 43, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32, 31, 30,
  ], 30);
});

test('Tabela 7 e os limites das faixas', () => {
  confere(TABELA_7, [100, 70, 70, 70, 60, 60, 50, 50, 50, 45], 45);
});

test('Tabela 8 e os limites das faixas', () => {
  confere(TABELA_8, [
    100, 60, 48, 40, 37, 35, 33, 32, 31, ...vezes(2, 30), ...vezes(4, 28), ...vezes(5, 27), ...vezes(5, 26), 25,
  ], 25);
});

test('Tabela 10 (residencial) e os limites das faixas', () => {
  confere(TABELA_10, [
    100, 88, 82, 78, 76, 74, 72, 71, ...vezes(3, 70), ...vezes(3, 68), ...vezes(2, 67), ...vezes(6, 66),
    ...vezes(8, 65), ...vezes(20, 64), 62,
  ], 62);
});

test('Tabela 11 (não residencial) e os limites das faixas', () => {
  confere(TABELA_11, [
    ...vezes(10, 100), ...vezes(10, 90), ...vezes(10, 82), ...vezes(10, 80), ...vezes(10, 77), 75,
  ], 75);
});

test('Tabela 9: potência dos aparelhos de janela e split, em W', () => {
  expect(TABELA_9).toEqual([
    [5000, 625, null], [6000, 760, null], [7000, null, 740], [7100, 900, null], [8500, 1300, null],
    [9000, null, 990], [10000, 1400, null], [12000, 1600, 1260], [14000, 1900, null], [15000, 2000, null],
    [18000, 2600, 2180], [21000, 2800, null], [22000, null, 2430], [24000, null, 2890], [30000, 3600, 3380],
    [36000, null, 4195], [48000, null, 4990], [60000, null, 6710],
  ]);
});

// cv: [kVA do motor, cos φ, kVA de 1, 2, 3 a 5 e mais de 5 motores]
const linhas = (tabela: typeof TABELA_12) =>
  Object.entries(tabela).map(([cv, l]) => [cv, l.kva, l.cos, ...l.demanda]);

test('Tabela 12: motores monofásicos', () => {
  const esperado = [
    ['1/3', 0.74, 0.71, 0.74, 0.59, 0.51, 0.44],
    ['1/2', 0.91, 0.72, 0.91, 0.73, 0.64, 0.55],
    ['3/4', 1.24, 0.72, 1.24, 0.99, 0.87, 0.74],
    ['1', 1.48, 0.74, 1.48, 1.19, 1.04, 0.89],
    ['1.1/2', 1.92, 0.82, 1.92, 1.54, 1.35, 1.15],
    ['2', 2.44, 0.85, 2.44, 1.95, 1.71, 1.46],
    ['3', 3.19, 0.96, 3.19, 2.56, 2.24, 1.92],
    ['4', 4.14, 0.96, 4.14, 3.32, 2.9, 2.49],
    ['5', 5.22, 0.94, 5.22, 4.18, 3.65, 3.13],
    ['7.1/2', 7.94, 0.94, 7.94, 6.35, 5.55, 4.76],
    ['10', 10.04, 0.94, 10.04, 8.03, 7.03, 6.02],
  ];
  expect(linhas(TABELA_12)).toHaveLength(esperado.length);
  expect(linhas(TABELA_12)).toEqual(expect.arrayContaining(esperado));
});

test('Tabela 13: motores trifásicos', () => {
  const esperado = [
    ['1/6', 0.37, 0.67, 0.37, 0.3, 0.26, 0.22],
    ['1/4', 0.48, 0.69, 0.48, 0.39, 0.34, 0.29],
    ['1/3', 0.55, 0.74, 0.55, 0.44, 0.39, 0.33],
    ['1/2', 0.72, 0.79, 0.72, 0.57, 0.5, 0.43],
    ['2/3', 1.08, 0.76, 1.08, 0.87, 0.76, 0.65],
    ['1', 1.38, 0.82, 1.38, 1.1, 0.97, 0.83],
    ['1.1/2', 2.02, 0.78, 2.02, 1.62, 1.42, 1.21],
    ['2', 2.39, 0.81, 2.39, 1.91, 1.67, 1.43],
    ['3', 3.63, 0.8, 3.63, 2.91, 2.54, 2.18],
    ['4', 4.97, 0.77, 4.97, 3.97, 3.48, 2.98],
    ['5', 5.62, 0.85, 5.62, 4.5, 3.94, 3.37],
    ['6', 6.49, 0.84, 6.49, 5.19, 4.54, 3.89],
    ['7.1/2', 8.12, 0.85, 8.12, 6.49, 5.68, 4.87],
    ['10', 10.76, 0.9, 10.76, 8.61, 7.53, 6.46],
    ['12.1/2', 12.04, 0.98, 12.04, 9.63, 8.42, 7.22],
    ['15', 14.98, 0.91, 14.98, 11.98, 10.48, 8.99],
    ['20', 20.67, 0.89, 20.67, 16.54, 14.47, 12.4],
    ['25', 24.66, 0.91, 24.66, 19.73, 17.26, 14.79],
    ['30', 29.59, 0.91, 29.59, 23.67, 20.71, 17.75],
  ];
  expect(linhas(TABELA_13)).toHaveLength(esperado.length);
  expect(linhas(TABELA_13)).toEqual(expect.arrayContaining(esperado));
});

test('Tabela 14: fator por posição, do maior para o menor; o último vale para os demais', () => {
  expect(TABELA_14).toEqual({
    'solda-arco': [100, 70, 40, 30],
    'solda-resistencia': [100, 60],
    'raios-x': [100, 70],
  });
});
