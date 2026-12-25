import { estudo } from '../testes/dados';
import { circuito, estudoQuadros, projeto } from '../testes/quadros';
import { diferencas } from './diferencas';

const comNome = (id: string, nome: string) => ({ ...circuito(id, 'QDG', 'A', []), numero: id, nome });

test('nomeia o que difere, item a item, e o que só há na versão salva', () => {
  const minha = estudoQuadros({ nome: 'Meu', projeto: projeto({ circuitos: [comNome('1', 'Sala'), comNome('2', 'Copa nova')] }) });
  const salva = estudoQuadros({ nome: 'Dela', projeto: projeto({ circuitos: [comNome('2', 'Copa'), comNome('3', 'Forno')] }) });
  expect(diferencas(minha, salva)).toEqual(['nome', 'circuitos “1 Sala”, “2 Copa nova”', 'circuitos: 1 que só existe na versão salva']);
  expect(diferencas(minha, minha)).toEqual([]);
});

test('queda de tensão: dados, cenários e emissões; a lista longa é resumida', () => {
  const base = estudo();
  const minha = { ...base, cliente: 'X', emissoes: [], cenarios: base.cenarios.map((c, i) => (i ? c : { ...c, nome: 'Outro' })) };
  expect(diferencas(minha, base)).toEqual(['cliente', 'cenários “Outro”', ...(base.emissoes.length ? ['revisões emitidas'] : [])]);
  const muitos = estudoQuadros({ projeto: projeto({ circuitos: Array.from({ length: 8 }, (_, i) => comNome(`${i}`, 'c')) }) });
  expect(diferencas(muitos, estudoQuadros({ projeto: projeto() })).join()).toMatch(/“4 c” e mais 3/);
});
