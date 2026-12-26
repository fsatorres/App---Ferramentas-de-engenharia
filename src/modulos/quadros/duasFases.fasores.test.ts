// Queda do próprio circuito com cargas de fatores de potência diferentes, conferida por uma conta com fasores que não usa
// nada do cálculo: só as cargas e os dados do cabo.
import { carga, circuito, corfio, projeto } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import type { Circuito } from './projeto';

type Fasor = [number, number];
const polar = (modulo: number, graus: number): Fasor => [modulo * Math.cos(graus * Math.PI / 180), modulo * Math.sin(graus * Math.PI / 180)];
const mais = (...fasores: Fasor[]): Fasor => [fasores.reduce((s, x) => s + x[0], 0), fasores.reduce((s, x) => s + x[1], 0)];
const menos = (a: Fasor, b: Fasor): Fasor => [a[0] - b[0], a[1] - b[1]];
const vezes = (a: Fasor, b: Fasor): Fasor => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const modulo = (a: Fasor) => Math.hypot(a[0], a[1]);

type Va = { va: number; fp: number };
type Cabo = { r: number; x: number; metros: number; neutro?: number }; // Ω/km de cada fase; `neutro`: vezes a impedância da fase
const NOMINAL = { linha: 220, fase: 127 };

// As correntes nas três linhas, cada carga dividida por igual entre as fases ligadas. Em duas fases com neutro, metade entre
// cada fase e o neutro.
function correntes(fases: string, comNeutro: boolean, cargas: Va[], angulos: number[]): Fasor[] {
  const { linha, fase } = NOMINAL;
  const linhas: Fasor[][] = [[], [], []];
  const ligadas = [...fases].map((f) => 'ABC'.indexOf(f));
  for (const { va, fp } of cargas) {
    const atraso = Math.acos(fp) * 180 / Math.PI;
    if (ligadas.length === 2 && !comNeutro) {
      const [de, para] = ligadas;
      const [a, b] = menos(polar(1, angulos[de]), polar(1, angulos[para]));
      const i = polar(va / linha, Math.atan2(b, a) * 180 / Math.PI - atraso);
      linhas[de].push(i);
      linhas[para].push(menos([0, 0], i));
    } else {
      const i = ligadas.length === 3 ? va / Math.sqrt(3) / linha : va / ligadas.length / fase;
      for (const f of ligadas) linhas[f].push(polar(i, angulos[f] - atraso));
    }
  }
  return linhas.map((x) => mais(...x));
}

// A maior queda em %, na sequência de fases mais desfavorável. `exata`: a diferença dos módulos das tensões na origem e na
// carga; `emFase`: só a parte em fase com a tensão da origem, que é o que a fórmula aproximada conta.
function porFasores(fases: string, comNeutro: boolean, cargas: Va[], { r, x, metros, neutro = 1 }: Cabo) {
  const z: Fasor = [r * metros / 1000, x * metros / 1000];
  const quedas = [[0, -120, 120], [0, 120, -120]].flatMap((angulos) => {
    const linhas = correntes(fases, comNeutro, cargas, angulos);
    const noNeutro = vezes(vezes(z, mais(...linhas)), [neutro, 0]);
    const base = fases.length === 1 ? NOMINAL.fase : NOMINAL.linha / Math.sqrt(3); // a tensão a que o app refere cada um
    const [origem, cai] = [angulos.map((g) => polar(base, g)), linhas.map((i) => mais(vezes(z, i), noNeutro))];
    const ligadas = [...fases].map((f) => 'ABC'.indexOf(f));
    const pares = fases.length === 2 && !comNeutro ? [[origem[ligadas[0]], cai[ligadas[0]], origem[ligadas[1]], cai[ligadas[1]]]]
      : ligadas.map((f) => [origem[f], cai[f], [0, 0], [0, 0]]);
    return (pares as Fasor[][]).map(([a, da, b, db]) => {
      const [v, d] = [menos(a, b), menos(da, db)];
      return { exata: 100 * (1 - modulo(menos(v, d)) / modulo(v)), emFase: 100 * (v[0] * d[0] + v[1] * d[1]) / modulo(v) ** 2 };
    });
  });
  return { exata: Math.max(...quedas.map((q) => q.exata)), emFase: Math.max(...quedas.map((q) => q.emFase)) };
}

// ---- O mesmo circuito no app ----

const PVC = 'Corfio BWF Flexível 750 V';
const ligar = (fases: string, comNeutro: boolean, cargas: Va[], trecho: Partial<Circuito['trecho']>) => circuito('c', 'QDG', fases,
  cargas.map(({ va, fp }) => carga({ potencia: va, unidade: 'VA', fp })), { comNeutro, trecho: { origemCabo: PVC, ...trecho } });
const calcular = (c: Circuito) => calcularProjeto(projeto({ circuitos: [c] })).circuitos.c;
// Na temperatura de referência do cabo, a resistência é a do catálogo. Dois condutores usam o arranjo de dois.
const cabo = (secao: number, metros: number, dois = false, paralelos = 1): Cabo => {
  const { r, x } = corfio.find((c) => c.origem === PVC && c.secao === secao && c.arranjo.includes(dois ? '2 condutores' : 'trifólio'))!;
  return { r: r / paralelos, x: x / paralelos, metros };
};
// Até a 0.5.0, a soma das potências aparentes com o FP médio era a única conta.
const comFpMedio = (cargas: Va[]): Va[] => {
  const va = cargas.reduce((s, c) => s + c.va, 0);
  return [{ va, fp: Math.min(1, cargas.reduce((s, c) => s + c.va * c.fp, 0) / va) }];
};
const passo = (r: ReturnType<typeof calcular>, titulo: string) => r.dimensionado!.calculo.passos.find((x) => x.titulo === titulo)!;
// A substituição como quem confere a faria na calculadora.
const aMao = (substituicao: string) => {
  const conta = substituicao.split('=')[1].replaceAll('.', '').replaceAll(',', '.').replaceAll('·', '*').replaceAll('√3', 'Math.sqrt(3)');
  return Function(`return ${conta}`)() as number;
};

describe('duas fases com neutro e cargas de FP diferentes', () => {
  const cargas = [{ va: 22930, fp: 1 }, { va: 677, fp: 0.5 }];
  const trecho = { comprimento: 100, secao: 70 };

  test('100 m em 70 mm²: 4,06%, e não 3,90%; deixa de atender aos 4%', () => {
    const r = calcular(ligar('AB', true, cargas, trecho));
    expect(porFasores('AB', true, comFpMedio(cargas), cabo(70, 100)).emFase).toBeCloseTo(3.905, 3);
    const real = porFasores('AB', true, cargas, cabo(70, 100));
    expect(real.exata).toBeCloseTo(4.056, 3);
    expect(real.emFase).toBeCloseTo(4.063, 3);
    expect(r.quedaPct).toBeCloseTo(real.emFase, 9);
    expect(r.dimensionado).toMatchObject({ atende: false, calculo: { atendeQueda: false, faseNeutro: true } });
  });

  test('a memória diz a soma usada, com a corrente e o FP dela, e fecha à mão; o Ib não muda', () => {
    const r = calcular(ligar('AB', true, cargas, trecho));
    const { substituicao, referencia, valor } = passo(r, 'Queda de tensão');
    expect(referencia).toContain('com as cargas entre fase e neutro, metade em cada fase, somadas com os ângulos;');
    const [kw, kvar] = [22930 + 677 * 0.5, 677 * Math.sqrt(0.75)];
    const s = Math.hypot(kw, kvar);
    const seis = (v: number) => v.toPrecision(6).replace(/0+$/, '').replace('.', ',');
    expect(substituicao).toContain(` ${seis(s / 254)} `);
    expect(substituicao).toContain(` · ${seis(kw / s)} + `);
    expect(aMao(substituicao!) / valor).toBeCloseTo(1, 5);
    expect(r.ib).toBeCloseTo(23607 / 220, 9);
    expect(r.dimensionado!.in).toBe(calcular(ligar('AB', true, comFpMedio(cargas), trecho)).dimensionado!.in);
  });

  test('com um FP só, uma soma só: a conta e os textos de sempre', () => {
    const iguais = [{ va: 15000, fp: 0.92 }, { va: 8607, fp: 0.92 }];
    const r = calcular(ligar('AB', true, iguais, trecho));
    expect(r.quedaPct).toBeCloseTo(porFasores('AB', true, iguais, cabo(70, 100)).emFase, 9);
    // Os da 0.5.0.
    expect(passo(r, 'Queda de tensão')).toMatchObject({
      substituicao: 'ΔV = (100,00 / 1000) · ((0,3269 · 0,92 + 0,08864 · 0,391918) · (2 · 92,9409 - (92,9409 + 0) / 2) + (0,3269 · 0,391918 - 0,08864 · 0,92) · √3 / 2 · (92,9409 - 0))',
      referencia: 'Fase A, a mais desfavorável, com as cargas entre fase e neutro, metade em cada fase; retorno pelo neutro e o mesmo fator de potência nas fases',
    });
  });

  test('a automática sobe quando só a soma com os ângulos passa do limite, e a nova atende na conta exata', () => {
    const c = ligar('AB', true, cargas, { comprimento: 100 });
    expect(porFasores('AB', true, comFpMedio(cargas), cabo(70, 100)).emFase).toBeLessThan(4);
    expect(porFasores('AB', true, cargas, cabo(70, 100)).exata).toBeGreaterThan(4);
    const r = calcular(c);
    expect(r.dimensionado).toMatchObject({ secao: 95, criterio: 'queda', atende: true });
    expect(porFasores('AB', true, cargas, cabo(95, 100)).exata).toBeLessThan(4);
  });
});

test('sorteio: nenhum circuito com queda abaixo da real; só duas fases com neutro e FP diferentes mudam desde a 0.5.0', () => {
  let s = 20261226;
  const n = () => { // mulberry32
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const um = <T,>(lista: readonly T[]): T => lista[Math.floor(n() * lista.length)];
  const conferidos = { uma: 0, duas: 0, 'duas com neutro': 0, tres: 0 };
  let mudaram = 0;
  for (let k = 0; k < 3000; k++) {
    const fases = um(['A', 'B', 'AB', 'BC', 'CA', 'AB', 'BC', 'CA', 'ABC']);
    const comNeutro = fases.length === 1 || n() < 0.6;
    const igual = n() < 0.2 ? um([1, 0.92, 0.6]) : undefined;
    const cargas = Array.from({ length: um([1, 2, 2, 3]) }, () => ({ va: um([200, 1000, 5000]) * (0.2 + n()), fp: igual ?? um([1, 1, 0.92, 0.2 + 0.8 * n()]) }));
    const [secao, metros, condutoresPorFase] = [um([10, 16, 25, 50, 95, 240]), 5 + 95 * n(), um([1, 1, 2])];
    const r = calcular(ligar(fases, comNeutro, cargas, {
      secao, comprimento: metros, condutoresPorFase, circuitosInformados: condutoresPorFase, paralelosConferidos: true, neutroReduzido: n() < 0.5,
    }));
    const doisCondutores = fases.length === 1 || (fases.length === 2 && !comNeutro);
    const daFase = cabo(secao, metros, doisCondutores, condutoresPorFase);
    const neutro = fases.length === 3 && comNeutro && r.dimensionado ? Math.max(1, secao / r.dimensionado.neutro!) : 1;
    const real = porFasores(fases, comNeutro, cargas, { ...daFase, neutro });
    const antiga = porFasores(fases, comNeutro, comFpMedio(cargas), { ...daFase, neutro }).emFase;
    const quem = `${k}: ${fases}${comNeutro ? 'N' : ''} ${secao} mm² ${JSON.stringify(cargas)}`;
    // A fórmula aproximada só conta a parte em fase com a tensão da origem, que nunca é menor que a exata.
    expect(real.emFase / real.exata, quem).toBeGreaterThan(1 - 1e-9);
    expect(r.quedaPct / real.exata, quem).toBeGreaterThan(1 - 1e-9);
    expect(r.quedaPct / real.emFase, quem).toBeGreaterThan(1 - 1e-9);
    expect(r.quedaPct / antiga, quem).toBeGreaterThan(1 - 1e-9);
    const mista = fases.length === 2 && comNeutro && new Set(cargas.map((c) => c.fp)).size > 1;
    expect(r.quedaPct / (mista ? Math.max(antiga, real.emFase) : antiga), quem).toBeCloseTo(1, 9);
    conferidos[fases.length === 1 ? 'uma' : fases.length === 3 ? 'tres' : comNeutro ? 'duas com neutro' : 'duas']++;
    if (r.quedaPct > antiga * (1 + 1e-9)) mudaram++;
  }
  expect(Math.min(...Object.values(conferidos))).toBeGreaterThan(200);
  expect(mudaram).toBeGreaterThan(50);
});
