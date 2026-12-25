import { estudo } from '../testes/dados';
import { estudoQuadros } from '../testes/quadros';
import { anotarPendente, lerPendentes } from './pendentes';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

test('se não couber a cópia nova, a antiga é apagada', () => {
  anotarPendente(estudo({ nome: 'Antiga' }));
  expect(lerPendentes().map((p) => p.estudo.nome)).toEqual(['Antiga']);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('cheio', 'QuotaExceededError');
  });
  expect(() => anotarPendente(estudo({ nome: 'Nova' }))).not.toThrow();
  expect(lerPendentes()).toEqual([]);
});

test('a edição pendente de um projeto de quadros volta inteira, com os textos por terminar', () => {
  anotarPendente(estudoQuadros());
  expect(lerPendentes().map((p) => p.estudo)).toEqual([estudoQuadros()]);
});
