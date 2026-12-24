import { nomeBackup, nomeEstudo } from './arquivos';

test.each([
  ['Alimentador QGBT', 'Alimentador QGBT.fengs.json'],
  ['Cliente & Cia <SA> / "x": a|b?*\\', 'Cliente & Cia -SA- - -x-- a-b---.fengs.json'],
  ['  ...  ', 'estudo.fengs.json'],
  ['CON', '_CON.fengs.json'],
  ['fim.', 'fim.fengs.json'],
])('nome de arquivo válido no Windows e no Android: %s', (nome, esperado) => {
  expect(nomeEstudo(nome)).toBe(esperado);
});

test('nome longo é cortado, e o backup leva a data local', () => {
  expect(nomeEstudo('ç'.repeat(300)).length).toBeLessThanOrEqual(92);
  expect(nomeBackup(new Date(2026, 0, 5, 23, 0))).toBe('backup-ferramentas-2026-01-05.fengs.json');
});
