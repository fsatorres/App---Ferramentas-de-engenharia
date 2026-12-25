import { carga, circuito, projeto, quadro } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import { proporFases, sugerirFases } from './fases';
import type { Fase, Projeto } from './projeto';

const w = (potencia: number) => [carga({ potencia })];
const aplicar = (p: Projeto, fases: Record<string, Fase[]>): Projeto =>
  ({ ...p, circuitos: p.circuitos.map((c) => (fases[c.id] ? { ...c, fases: fases[c.id] } : c)) });
const desequilibrio = (p: Projeto, id = 'QDG') => calcularProjeto(p).quadros[id].desequilibrioPct;

test('do maior ao menor, na fase menos carregada', () => {
  const p = projeto({
    circuitos: [circuito('a', 'QDG', 'A', w(1000)), circuito('b', 'QDG', 'A', w(3000)), circuito('c', 'QDG', 'A', w(2000)),
      circuito('d', 'QDG', 'A', w(900))],
  });
  const s = sugerirFases(p, 'QDG');
  expect(s).toEqual({ b: ['A'], c: ['B'], a: ['C'], d: ['C'] });
  expect(desequilibrio(aplicar(p, s))).toBeLessThan(desequilibrio(p));
  expect(sugerirFases(p, 'QDG')).toEqual(s);
});

test('trifásico não muda, e duas fases vão para as duas menos carregadas', () => {
  const p = projeto({
    circuitos: [circuito('tri', 'QDG', 'ABC', w(9000)), circuito('mono', 'QDG', 'A', w(2540)), circuito('bi', 'QDG', 'AB', w(2200))],
  });
  expect(sugerirFases(p, 'QDG')).toEqual({ tri: ['A', 'B', 'C'], mono: ['A'], bi: ['B', 'C'] });
});

test('os quadros abaixo são fixos: só os circuitos do próprio quadro mudam', () => {
  const p = projeto({
    quadros: [quadro('QDG'), quadro('QDS', { paiId: 'QDG' })],
    circuitos: [circuito('abaixo', 'QDS', 'A', w(3000)), circuito('x', 'QDG', 'A', w(2000)), circuito('y', 'QDG', 'A', w(1900))],
  });
  expect(sugerirFases(p, 'QDG')).toEqual({ x: ['B'], y: ['C'] });
});

test('sem ganho, ou sem como calcular, devolve as fases atuais', () => {
  const equilibrado = projeto({
    circuitos: [circuito('a', 'QDG', 'C', w(1000)), circuito('b', 'QDG', 'B', w(1000)), circuito('c', 'QDG', 'A', w(1000))],
  });
  const atuais = { a: ['C'], b: ['B'], c: ['A'] };
  expect(sugerirFases(equilibrado, 'QDG')).toEqual(atuais);
  const comErro = { ...equilibrado, circuitos: [...equilibrado.circuitos, circuito('e', 'QDG', 'A', w(0))] };
  expect(sugerirFases(comErro, 'QDG')).toEqual({ ...atuais, e: ['A'] });
  const semFase = { ...equilibrado, circuitos: [...equilibrado.circuitos, circuito('v', 'QDG', '', w(500))] };
  expect(sugerirFases(semFase, 'QDG')).toEqual({ ...atuais, v: [] });
  expect(sugerirFases({ ...equilibrado, quadros: [quadro('QDG', { paiId: 'QDG' })] }, 'QDG')).toEqual(atuais);
  expect(sugerirFases(projeto(), 'QDG')).toEqual({});
});

test('mantém as fases quando o desequilíbrio cairia, mas a maior corrente de fase subiria', () => {
  const p = projeto({
    circuitos: ([['B', 11], ['CA', 6], ['AB', 12], ['C', 10], ['BC', 11], ['CA', 9]] as const).map(([fases, amperes], i) =>
      circuito(`c${i}`, 'QDG', fases, w(amperes * (fases.length === 1 ? 127 : 220)))),
  });
  // Atual: A 27, B 34, C 36. Do maior ao menor daria uma fase acima de 36 A, com diferença menor que 9 A.
  expect(sugerirFases(p, 'QDG')).toEqual(Object.fromEntries(p.circuitos.map((c) => [c.id, c.fases])));
});

test('nunca piora o desequilíbrio', () => {
  // Congruente linear, com semente fixa.
  let s = 7;
  const n = () => (s = (s * 48271) % 2147483647) / 2147483647;
  let melhoraram = 0;
  for (let i = 0; i < 150; i++) {
    const p = projeto({
      circuitos: Array.from({ length: 1 + Math.floor(n() * 9) }, (_, k) =>
        circuito(`c${k}`, 'QDG', ['A', 'B', 'C', 'AB', 'BC', 'CA', 'ABC'][Math.floor(n() * 7)], w(100 + n() * 5000))),
    });
    const depois = desequilibrio(aplicar(p, sugerirFases(p, 'QDG')));
    expect(depois).toBeLessThanOrEqual(desequilibrio(p) + 1e-9);
    if (depois < desequilibrio(p) - 1e-9) melhoraram++;
  }
  expect(melhoraram).toBeGreaterThan(50);
});

test('a proposta diz quem muda e as correntes de antes e depois', () => {
  const p = projeto({ circuitos: [circuito('a', 'QDG', 'A', w(1270)), circuito('b', 'QDG', 'A', w(1270))] });
  const proposta = proporFases(p, 'QDG')!;
  expect(proposta.mudancas).toMatchObject([{ circuito: { id: 'b' }, de: ['A'], para: ['B'] }]);
  expect(proposta.antes.correntePorFase.A).toBeCloseTo(20);
  expect(proposta.depois.correntePorFase).toMatchObject({ A: expect.closeTo(10), B: expect.closeTo(10), C: 0 });
  expect(proposta.depois.desequilibrioPct).toBeLessThan(proposta.antes.desequilibrioPct);
});

test('sem o que mudar, a lista vem vazia; sem corrente calculada, não há proposta', () => {
  expect(proporFases(projeto({ circuitos: [circuito('a', 'QDG', 'ABC', w(1000))] }), 'QDG')!.mudancas).toEqual([]);
  expect(proporFases(projeto(), 'QDG')).toBeNull();
  expect(proporFases(projeto({ circuitos: [circuito('a', 'QDG', '', w(1000))] }), 'QDG')).toBeNull();
});
