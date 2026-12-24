import {
  TABELA_36, TABELA_37, TABELA_38, TABELA_39, TABELA_40, TABELA_41, TABELA_42, TABELA_44, TABELA_45,
  type TabelaCapacidade,
} from './tabelas';

const COBRE = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300, 400, 500, 630, 800, 1000];
const ALUMINIO = COBRE.slice(8);

// Primeira e última linha de cada material, digitadas a partir das páginas da norma.
const TABELAS: [string, TabelaCapacidade, number, number[][]][] = [
  ['36', TABELA_36, 12, [
    [7, 7, 7, 7, 9, 8, 9, 8, 10, 9, 12, 10], [767, 679, 698, 618, 1012, 906, 827, 738, 1125, 996, 792, 652],
    [48, 43, 44, 41, 60, 53, 54, 48, 66, 59, 62, 52], [607, 544, 552, 495, 790, 704, 643, 574, 878, 753, 607, 505],
  ]],
  ['37', TABELA_37, 12, [
    [10, 9, 10, 9, 12, 10, 11, 10, 12, 11, 14, 12], [1014, 908, 923, 826, 1332, 1173, 1088, 957, 1515, 1237, 916, 767],
    [64, 58, 60, 55, 79, 71, 72, 64, 84, 76, 73, 61], [812, 712, 739, 648, 1061, 955, 870, 780, 1108, 950, 706, 598],
  ]],
  ['38', TABELA_38, 7, [
    [11, 9, 11, 8, 9, 12, 10], [1292, 1073, 1346, 1079, 1296, 1528, 1448],
    [73, 61, 73, 62, 65, 84, 73], [948, 823, 1092, 965, 1015, 1213, 1161],
  ]],
  ['39', TABELA_39, 7, [
    [13, 12, 13, 10, 10, 15, 12], [1613, 1336, 1683, 1420, 1511, 1958, 1849],
    [91, 77, 90, 76, 79, 103, 90], [1186, 1012, 1347, 1226, 1285, 1565, 1472],
  ]],
];

describe.each(TABELAS)('Tabela %s', (nome, tabela, colunas, [cuMin, cuMax, alMin, alMax]) => {
  test('traz todas as seções, com todas as colunas', () => {
    expect(tabela.cobre.map(([s]) => s)).toEqual(COBRE);
    expect(tabela.aluminio.map(([s]) => s)).toEqual(ALUMINIO);
    for (const linha of [...tabela.cobre, ...tabela.aluminio]) expect(linha).toHaveLength(colunas + 1);
  });

  test('menor e maior seção de cada coluna', () => {
    expect(tabela.cobre[0].slice(1)).toEqual(cuMin);
    expect(tabela.cobre.at(-1)!.slice(1)).toEqual(cuMax);
    expect(tabela.aluminio[0].slice(1)).toEqual(alMin);
    expect(tabela.aluminio.at(-1)!.slice(1)).toEqual(alMax);
  });

  test('cada coluna cresce com a seção', () => {
    for (const material of ['cobre', 'aluminio'] as const) {
      const linhas = tabela[material];
      for (let i = 1; i < linhas.length; i++) {
        for (let c = 1; c <= colunas; c++) {
          // A norma repete 500 mm² em 630 mm² em três colunas do alumínio em PVC (Tabela 38).
          const repetido = nome === '38' && material === 'aluminio' && linhas[i][0] === 630 && c >= 5;
          if (repetido) expect(linhas[i][c]).toBe(linhas[i - 1][c]);
          else expect(linhas[i][c], `${material} ${linhas[i][0]} coluna ${c}`).toBeGreaterThan(linhas[i - 1][c]);
        }
      }
    }
  });

  test('2 condutores carregados conduzem ao menos o mesmo que 3', () => {
    const pares = colunas === 12 ? [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, 12]] : [[1, 2], [3, 4], [3, 5]];
    for (const linha of [...tabela.cobre, ...tabela.aluminio]) {
      for (const [dois, tres] of pares) expect(linha[dois]).toBeGreaterThanOrEqual(linha[tres]);
    }
  });
});

test('isolação de 90 °C conduz mais que a de 70 °C na mesma célula', () => {
  for (const [pvc, epr] of [[TABELA_36, TABELA_37], [TABELA_38, TABELA_39]]) {
    for (const material of ['cobre', 'aluminio'] as const) {
      pvc[material].forEach((linha, i) => linha.slice(1).forEach((v, c) => expect(epr[material][i][c + 1]).toBeGreaterThan(v)));
    }
  }
});

test('Tabela 40: temperaturas em ordem e fatores decrescentes', () => {
  for (const meio of ['ar', 'solo'] as const) {
    for (const classe of [70, 90] as const) {
      const linhas = TABELA_40[meio][classe];
      for (let i = 1; i < linhas.length; i++) {
        expect(linhas[i][0]).toBe(linhas[i - 1][0] + 5);
        expect(linhas[i][1]).toBeLessThan(linhas[i - 1][1]);
      }
      expect(linhas[0][0]).toBe(10);
      expect(linhas.at(-1)![0]).toBe(classe === 70 ? 60 : 80);
      expect(linhas.find(([t]) => t === (meio === 'ar' ? 30 : 20))![1]).toBe(1);
    }
  }
});

test('Tabela 41', () => {
  expect(TABELA_41).toEqual([[1, 1.18], [1.5, 1.1], [2, 1.05], [2.5, 1], [3, 0.96]]);
});

test('Tabela 42', () => {
  expect(TABELA_42[1]).toEqual([1, 0.8, 0.7, 0.65, 0.6, 0.57, 0.54, 0.52, 0.5, 0.5, 0.5, 0.45, 0.45, 0.45, 0.45, 0.41, 0.41, 0.41, 0.41, 0.38]);
  expect(TABELA_42[2]).toEqual([1, 0.85, 0.79, 0.75, 0.73, 0.72, 0.72, 0.71, 0.7]);
  expect(TABELA_42[3]).toEqual([0.95, 0.81, 0.72, 0.68, 0.66, 0.64, 0.63, 0.62, 0.61]);
  expect(TABELA_42[4]).toEqual([1, 0.88, 0.82, 0.77, 0.75, 0.73, 0.73, 0.72, 0.72]);
  expect(TABELA_42[5]).toEqual([1, 0.87, 0.82, 0.8, 0.8, 0.79, 0.79, 0.78, 0.78]);
});

test('Tabelas 44 e 45: linhas, limites e fator que não cresce com o número de circuitos', () => {
  for (const [linhas, colunas] of [[TABELA_44, 5], [TABELA_45.multipolar, 4], [TABELA_45.unipolar, 4]] as const) {
    expect(linhas[0][0]).toBe(2);
    expect(linhas.at(-1)![0]).toBe(20);
    for (let i = 0; i < linhas.length; i++) {
      expect(linhas[i]).toHaveLength(colunas + 1);
      // Mais distância nunca reduz.
      for (let c = 2; c <= colunas; c++) expect(linhas[i][c]).toBeGreaterThanOrEqual(linhas[i][c - 1]);
    }
    // Dentro de cada fonte, mais circuitos nunca aumenta; a emenda é tratada no cálculo.
    for (const fonte of [linhas.filter(([n]) => n <= 6), linhas.filter(([n]) => n > 6)]) {
      for (let i = 1; i < fonte.length; i++) {
        for (let c = 1; c <= colunas; c++) expect(fonte[i][c]).toBeLessThanOrEqual(fonte[i - 1][c]);
      }
    }
  }
  expect(TABELA_44.map(([n]) => n)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 12, 16, 20]);
  expect(TABELA_44[0]).toEqual([2, 0.75, 0.8, 0.85, 0.9, 0.9]);
  expect(TABELA_44[4]).toEqual([6, 0.5, 0.55, 0.6, 0.7, 0.8]);
  expect(TABELA_44.at(-1)).toEqual([20, 0.29, 0.35, 0.44, 0.53, 0.66]);
  expect(TABELA_45.multipolar[4]).toEqual([6, 0.6, 0.8, 0.8, 0.8]);
  expect(TABELA_45.multipolar[5]).toEqual([7, 0.57, 0.76, 0.8, 0.88]);
  expect(TABELA_45.multipolar.at(-1)).toEqual([20, 0.34, 0.63, 0.68, 0.82]);
  expect(TABELA_45.unipolar[1]).toEqual([3, 0.7, 0.8, 0.85, 0.9]);
  expect(TABELA_45.unipolar.at(-1)).toEqual([20, 0.29, 0.47, 0.63, 0.81]);
});
