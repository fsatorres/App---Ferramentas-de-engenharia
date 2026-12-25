import { dicaDeAmpacidade } from './dica';
import { TABELA_36, TABELA_37 } from './tabelas';

const base = { material: 'cobre', classe: 70, isolacao: 'PVC', carregados: 2, secao: 2.5 } as const;
const FIM = ' Valores da tabela da norma, sem fatores de correção (30 °C no ar, 20 °C no solo, 1 circuito).';

test('PVC, cobre, 2,5 mm² com 2 e com 3 carregados: B1, B2 e D da Tabela 36', () => {
  const [, , , , , b1c2, b1c3, b2c2, b2c3, , , d2, d3] = TABELA_36.cobre.find(([s]) => s === 2.5)!;
  expect([b1c2, b2c2, d2, b1c3, b2c3, d3]).toEqual([24, 23, 29, 21, 20, 24]);
  expect(dicaDeAmpacidade(base)).toBe(`2,5 mm², cobre, PVC, 2 condutores carregados: B1 24 A · B2 23 A · D 29 A.${FIM}`);
  expect(dicaDeAmpacidade({ ...base, carregados: 3 })).toBe(`2,5 mm², cobre, PVC, 3 condutores carregados: B1 21 A · B2 20 A · D 24 A.${FIM}`);
});

test('90 °C vem da Tabela 37; 4 carregados usa a coluna de 3', () => {
  const hepr = { ...base, classe: 90, isolacao: 'HEPR' } as const;
  expect(TABELA_37.cobre.find(([s]) => s === 2.5)![5]).toBe(31);
  expect(dicaDeAmpacidade(hepr)).toBe(`2,5 mm², cobre, HEPR, 2 condutores carregados: B1 31 A · B2 30 A · D 34 A.${FIM}`);
  expect(dicaDeAmpacidade({ ...hepr, carregados: 4 })).toContain('4 condutores carregados (coluna de 3): B1 28 A · B2 26 A · D 29 A.');
  // Cabo de 90 °C usado a 70 °C: os valores são os de 70, e o texto não diz que são os do cabo.
  expect(dicaDeAmpacidade({ ...hepr, classe: 70 })).toContain('isolação de 70 °C, 2 condutores carregados: B1 24 A');
});

test('em paralelo diz "por condutor"; com o dimensionamento, o valor do circuito', () => {
  expect(dicaDeAmpacidade({ ...base, paralelos: 2 })).toContain('D 29 A, por condutor.');
  expect(dicaDeAmpacidade({ ...base, iz: 16.8 })).toBe(`${dicaDeAmpacidade(base)} Neste circuito, já com os fatores: 16,80 A.`);
});

test('seção fora da tabela ou classe por escolher: um traço', () => {
  expect(dicaDeAmpacidade({ ...base, material: 'aluminio' })).toBe('–');
  expect(dicaDeAmpacidade({ ...base, secao: 3 })).toBe('–');
  expect(dicaDeAmpacidade({ ...base, classe: null })).toBe('–');
});
