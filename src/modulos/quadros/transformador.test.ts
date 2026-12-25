import type { Fase } from './projeto';
import {
  comPerdas, correnteNominal, errosDaPlaca, noPrimario, perdas, quedaInterna, resistenciaEReatancia, type Placa, type PorFase, type Tensoes,
} from './transformador';

const V380: Tensoes = { linha: 380, fase: 220 };
const V220: Tensoes = { linha: 220, fase: 127 };
const PLACA: Placa = { potencia: 75, impedancia: 4, perdasVazio: 400, perdasTotais: 1800 };
const FASES: Fase[] = ['A', 'B', 'C'];
const triangulo = (corrente: number, fases: Fase[]) => noPrimario(corrente, fases, 'triangulo-estrela', V380, V220);

function perto(obtido: PorFase, esperado: [number, number, number], casas = 4) {
  FASES.forEach((f, i) => expect(obtido[f], f).toBeCloseTo(esperado[i], casas));
}

describe('exemplo do projeto: 75 kVA, 50 kVA de demanda, FP 0,92, 380/220 V', () => {
  const corrente = correnteNominal(50, V220);
  const p = perdas(PLACA, corrente, V220);

  test('correntes do secundário', () => {
    expect(corrente).toBeCloseTo(131.216, 3);
    expect(correnteNominal(75, V220)).toBeCloseTo(196.824, 3);
  });

  test('resistência, reatância, carregamento e queda interna', () => {
    const { r, x } = resistenciaEReatancia(PLACA);
    expect(r).toBeCloseTo(1.8667, 4);
    expect(x).toBeCloseTo(3.5377, 4);
    expect(p.carregamento).toBeCloseTo(0.66667, 5);
    expect(quedaInterna(PLACA, corrente, 0.92, V220)).toBeCloseTo(2.0692, 4);
  });

  test('perdas e o que passa ao primário', () => {
    expect(p.kw).toBeCloseTo(1.0222, 4);
    expect(p.kvar).toBeCloseTo(1.1792, 4);
    const { fator, fp } = comPerdas(50, 0.92, p);
    expect(50 * fator).toBeCloseTo(51.4072, 4);
    expect(fp).toBeCloseTo(0.9147, 5);
    const primario = triangulo(corrente, ['A', 'B', 'C']);
    for (const f of FASES) expect(primario[f] * fator, f).toBeCloseTo(78.105, 3);
  });
});

describe('passagem pelo triângulo-estrela', () => {
  test('trifásico: I ÷ a nas três linhas', () => {
    perto(triangulo(10, ['A', 'B', 'C']), [5.7895, 5.7895, 5.7895]);
  });

  test('fase e neutro: duas linhas', () => {
    perto(triangulo(10, ['A']), [3.3426, 3.3426, 0]);
    perto(triangulo(10, ['B']), [0, 3.3426, 3.3426]);
    perto(triangulo(10, ['C']), [3.3426, 0, 3.3426]);
  });

  test('fase e fase: o dobro em uma linha', () => {
    perto(triangulo(10, ['A', 'B']), [3.3426, 6.6851, 3.3426]);
    perto(triangulo(10, ['B', 'C']), [3.3426, 3.3426, 6.6851]);
    perto(triangulo(10, ['C', 'A']), [6.6851, 3.3426, 3.3426]);
  });

  test('a ordem das fases não muda o resultado', () => {
    for (const ligacao of ['triangulo-estrela', 'estrela-estrela'] as const) {
      for (const fases of [['A', 'B'], ['B', 'C'], ['A', 'C'], ['A', 'B', 'C'], ['B', 'A', 'C']] as Fase[][]) {
        expect(noPrimario(10, [...fases].reverse(), ligacao, V380, V220)).toEqual(noPrimario(10, fases, ligacao, V380, V220));
      }
    }
  });
});

test('estrela-estrela: fase a fase, I ÷ a', () => {
  const estrela = (fases: Fase[]) => noPrimario(10, fases, 'estrela-estrela', V380, V220);
  perto(estrela(['B']), [0, 5.7895, 0]);
  perto(estrela(['C', 'A']), [5.7895, 0, 5.7895]);
  perto(estrela(['A', 'B', 'C']), [5.7895, 5.7895, 5.7895]);
});

// Fasores, sem usar nada do módulo: [real, imaginário].
type Fasor = [number, number];
const polar = (modulo: number, angulo: number): Fasor => [modulo * Math.cos(angulo), modulo * Math.sin(angulo)];
const menos = (a: Fasor, b: Fasor): Fasor => [a[0] - b[0], a[1] - b[1]];
const mais = (a: Fasor, b: Fasor): Fasor => [a[0] + b[0], a[1] + b[1]];
const ANGULO: Record<Fase, number> = { A: 0, B: (-2 * Math.PI) / 3, C: (2 * Math.PI) / 3 };
type Sorteado = { corrente: number; fases: Fase[]; fp: number; comNeutro: boolean };

// As correntes que um circuito puxa das fases do secundário.
function noSecundario({ corrente, fases, fp, comNeutro }: Sorteado): Record<Fase, Fasor> {
  const atraso = Math.acos(fp);
  const i: Record<Fase, Fasor> = { A: [0, 0], B: [0, 0], C: [0, 0] };
  if (fases.length === 2 && !comNeutro) {
    const [de, para] = fases;
    const v = menos(polar(1, ANGULO[de]), polar(1, ANGULO[para]));
    i[de] = polar(corrente, Math.atan2(v[1], v[0]) - atraso);
    i[para] = menos([0, 0], i[de]);
  } else for (const f of fases) i[f] = polar(corrente, ANGULO[f] - atraso);
  return i;
}

// Enrolamento primário entre A e B para a fase A do secundário, B e C para B, C e A para C.
function linhasPorFasores(circuitos: Sorteado[]): PorFase {
  const espiras = 380 / (220 / Math.sqrt(3));
  const s = circuitos.map(noSecundario).reduce((a, b) => ({ A: mais(a.A, b.A), B: mais(a.B, b.B), C: mais(a.C, b.C) }));
  const modulo = (v: Fasor) => Math.hypot(...v) / espiras;
  return { A: modulo(menos(s.A, s.C)), B: modulo(menos(s.B, s.A)), C: modulo(menos(s.C, s.B)) };
}

test('a soma por linha nunca fica abaixo da calculada com fasores', () => {
  // Sorteio com semente fixa (mulberry32).
  let s = 20261225;
  const n = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const LIGACOES: Fase[][] = [['A'], ['B'], ['C'], ['A', 'B'], ['B', 'C'], ['C', 'A'], ['B', 'A'], ['A', 'B', 'C']];
  const falhas: string[] = [];
  let sozinhos = 0;
  for (let caso = 0; caso < 10000; caso++) {
    const circuitos = Array.from({ length: 1 + Math.floor(n() * 6) }, (): Sorteado => ({
      corrente: 1 + n() * 99, fases: LIGACOES[Math.floor(n() * LIGACOES.length)], fp: 0.6 + n() * 0.4, comNeutro: n() < 0.3,
    }));
    const real = linhasPorFasores(circuitos);
    const somado = circuitos.map((c) => triangulo(c.corrente, c.fases))
      .reduce((a, b) => ({ A: a.A + b.A, B: a.B + b.B, C: a.C + b.C }));
    // Um circuito sozinho dá o valor exato; duas fases com neutro ficam só do lado seguro.
    const exato = circuitos.length === 1 && !(circuitos[0].fases.length === 2 && circuitos[0].comNeutro);
    if (exato) sozinhos++;
    for (const f of FASES) {
      if (somado[f] < real[f] - 1e-9 || (exato && somado[f] > real[f] + 1e-9)) falhas.push(`${f}: ${JSON.stringify(circuitos)}`);
    }
  }
  expect(falhas).toEqual([]);
  expect(sozinhos).toBeGreaterThan(1000);
});

test('transformador neutro: mesma tensão, sem impedância nem perdas', () => {
  const placa: Placa = { potencia: 75, impedancia: 0, perdasVazio: 0, perdasTotais: 0 };
  expect(noPrimario(37, ['A', 'C'], 'estrela-estrela', V380, V380)).toEqual({ A: 37, B: 0, C: 37 });
  const p = perdas(placa, 37, V380);
  expect(p).toMatchObject({ kw: 0, kvar: 0 });
  expect(quedaInterna(placa, 37, 0.8, V380)).toBe(0);
  const { fator, fp } = comPerdas(24, 0.8, p);
  expect(fator).toBeCloseTo(1, 12);
  expect(fp).toBeCloseTo(0.8, 12);
});

test('sem carga: só as perdas em vazio, sem NaN', () => {
  const p = perdas(PLACA, 0, V220);
  expect(p).toEqual({ kw: 0.4, kvar: 0, carregamento: 0 });
  expect(quedaInterna(PLACA, 0, 0.92, V220)).toBe(0);
  expect(comPerdas(0, 0.92, p)).toEqual({ fator: 1, fp: 0.92 });
  expect(triangulo(0, ['A'])).toEqual({ A: 0, B: 0, C: 0 });
});

describe('erros da placa', () => {
  const campos = (x: Partial<Record<keyof Placa, number | null>>) => errosDaPlaca({ ...PLACA, ...x }).map((e) => e.campo);

  test('placa certa e os limites aceitos', () => {
    expect(campos({})).toEqual([]);
    expect(campos({ impedancia: 0, perdasVazio: 0, perdasTotais: 0 })).toEqual([]);
    expect(campos({ perdasVazio: 1800 })).toEqual([]);
    // R% igual a Z%, que na conta dá 3,0000000000000004.
    expect(campos({ potencia: 30, impedancia: 3, perdasVazio: 100, perdasTotais: 1000 })).toEqual([]);
  });

  test.each([
    ['potencia', 0], ['potencia', -75], ['potencia', NaN], ['potencia', Infinity],
    ['impedancia', -1], ['impedancia', 100], ['impedancia', NaN],
    ['perdasVazio', -1], ['perdasVazio', NaN],
    ['perdasTotais', -1], ['perdasTotais', 399], ['perdasTotais', Infinity],
  ] as [keyof Placa, number][])('%s = %s: um erro só, no campo', (campo, valor) => {
    expect(campos({ [campo]: valor })).toEqual([campo]);
  });

  test('perdas grandes demais para a impedância', () => {
    const erros = errosDaPlaca({ ...PLACA, impedancia: 1.8 });
    expect(erros.map((e) => e.campo)).toEqual(['impedancia']);
    expect(erros[0].mensagem).toContain('1,87%');
  });

  test('cada campo vazio com a sua mensagem, uma vez só', () => {
    for (const campo of Object.keys(PLACA) as (keyof Placa)[]) expect(campos({ [campo]: null })).toEqual([campo]);
    const erros = errosDaPlaca({ potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null });
    expect(erros.map((e) => e.campo)).toEqual(['potencia', 'impedancia', 'perdasVazio', 'perdasTotais']);
    expect(new Set(erros.map((e) => e.mensagem)).size).toBe(4);
  });
});
