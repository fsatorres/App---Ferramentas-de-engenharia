import { comInstalacao, estudo } from '../testes/dados';
import { estudoQuadros } from '../testes/quadros';
import { anotarPendente, lerPendentes, reterPendente } from './pendentes';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

test('se não couber a cópia nova, a antiga é apagada', () => {
  anotarPendente(estudo({ nome: 'Antiga' }));
  expect(lerPendentes().map((p) => p.estudo?.nome)).toEqual(['Antiga']);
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

test('um número que não é finito nunca vira null: a edição volta como ilegível, dizendo onde', () => {
  const e = estudoQuadros();
  e.projeto.circuitos[0].trecho.comprimento = NaN;
  anotarPendente(e);
  const [p] = lerPendentes();
  expect(p.estudo).toBeNull();
  expect(p.problema).toBe('circuito 1 “c1”: comprimento (valor inválido)');
  expect(localStorage.length).toBe(1);
});

test('o campo a mais que este app não gravaria também não vai para a cópia', () => {
  const e = estudoQuadros();
  Object.assign(e.projeto.circuitos[0].trecho.instalacao, { circuitos: 3 });
  anotarPendente(e);
  expect(lerPendentes().map((p) => p.estudo)).toEqual([estudoQuadros()]);
});

test('reter passa pela mesma limpeza de anotar', () => {
  const e = estudoQuadros();
  Object.assign(e.projeto.circuitos[0].trecho.instalacao, { circuitos: 3 });
  reterPendente(e, '2026-05-01T00:00:00.000Z');
  expect(lerPendentes()).toMatchObject([{ estudo: estudoQuadros(), retida: true }]);
});

test('na queda de tensão, o motivo diz o cenário e o campo', () => {
  const casos: [(e: any) => void, string][] = [
    [(e) => { e.cenarios[0].entrada.carga.a = NaN; }, '“Cenário 1”: corrente'],
    [(e) => { e.cenarios[1].nome = 'Bomba'; e.cenarios[1].entrada.cabo.r = Infinity; }, 'cenário “Bomba”: resistência'],
    [(e) => { e.cenarios[0].entrada = { ...comInstalacao(), instalacao: { ...comInstalacao().instalacao, circuitos: NaN } }; },
      '“Cenário 1”: circuitos agrupados'],
  ];
  for (const [mudar, onde] of casos) {
    const e = estudo();
    mudar(e);
    anotarPendente(e);
    expect(lerPendentes()).toMatchObject([{ estudo: null, problema: `${onde} (valor inválido)`, naoFinito: true }]);
  }
});
