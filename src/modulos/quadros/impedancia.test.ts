import { ORIGEM_PADRAO } from '../../catalogo/fabrica';
import type { Cabo } from '../../nucleo/tipos';
import { corfio } from '../../testes/quadros';
import {
  comprimentoPara, correnteDaFalta, daCorrente, daMediaTensao, estender, faltasDe, faltasNaMaxima, fatorKT, limitesDeCurto, modulo, naTemperatura, passarPeloTrafo, piorFalta,
  type Condutores, type Extremo, type Rede, type TipoDeCurto, type Z,
} from './impedancia';

const placa = (potencia: number, impedancia: number, perdas: number) => ({ potencia, impedancia, perdasVazio: 0, perdasTotais: perdas });
const secao = (s: number) => corfio.filter((c) => c.origem === ORIGEM_PADRAO && c.arranjo === '3 condutores em trifólio' && c.secao === s);
const condutores = (fase: number, neutro: number | null, porFase = 1): Condutores =>
  ({ fase: secao(fase), neutro: neutro === null ? null : secao(neutro), porFase, servico: 70 });
const fonte = (mva: number | null = null, extremo: Extremo = 'maxima') => daMediaTensao(placa(150, 3.5, 1850), mva, 380, extremo);
const QDG = estender(fonte(), condutores(70, 70), 15, 'maxima', 'fria');
const ik = (rede: Rede, tipo: TipoDeCurto, extremo: Extremo = 'maxima', fases = 3) =>
  correnteDaFalta(faltasDe(rede, { fases, neutro: tipo === 'fase-neutro' })!.find((f) => f.tipo === tipo)!, extremo);
const perto = (recebido: number, esperado: number) => expect(Math.abs(recebido - esperado), `${recebido} e não ${esperado}`).toBeLessThanOrEqual(0.5);

test('as faltas em cada ponto do exemplo', () => {
  perto(ik(fonte(), 'trifásica'), 6988.9);
  perto(ik(fonte(100), 'trifásica'), 6677.5);
  perto(ik(QDG, 'trifásica'), 6433.2);
  perto(ik(QDG, 'fase-neutro'), 5918.1);
  const antes = estender(QDG, condutores(25, null), 30, 'maxima', 'fria');
  const qd2 = estender(passarPeloTrafo(antes, 'triangulo-estrela', placa(75, 4, 1400), 220, 3, 'maxima')!, condutores(70, 70), 5, 'maxima', 'fria');
  perto(ik(qd2, 'trifásica'), 3077.1);
  perto(ik(qd2, 'fase-neutro'), 3440.9);
});

test('a média tensão: Zq = 1,1 · U²/Sk, com R = 0,1 X', () => {
  const [com, sem] = [fonte(100), fonte()].map((rede) => ('z1' in rede ? rede.z1 : null)!);
  const [r, x] = [com.r - sem.r, com.x - sem.x];
  expect(Math.hypot(r, x)).toBeCloseTo((1.1 * 380 ** 2) / 100e6, 12);
  expect(r / x).toBeCloseTo(0.1, 9);
});

test('o KT da IEC 60909 só na máxima, e nunca acima de 1; a rede de média tensão não o leva', () => {
  expect(fatorKT(placa(150, 3.5, 1850))).toBeCloseTo(0.978274, 6);
  expect(fatorKT(placa(150, 0, 0))).toBeLessThanOrEqual(1);
  const z = (rede: Rede) => ('z1' in rede ? rede.z1 : rede.laco);
  const [maxima, minima] = [z(fonte(null, 'maxima')), z(fonte(null, 'minima'))];
  expect(maxima.x / minima.x).toBeCloseTo(0.978274, 6);
  expect(maxima.r / minima.r).toBeCloseTo(0.978274, 6);
  expect(z(fonte(100, 'maxima')).x - maxima.x).toBeCloseTo(z(fonte(100, 'minima')).x - minima.x, 12);
  const NADA_ANTES: Rede = { u: 380, z1: { w: 0, r: 0, x: 0 }, z0: { w: 0, r: 0, x: 0 } };
  for (const ligacao of ['triangulo-estrela', 'estrela-estrela', 'monofasico'] as const) {
    const de = (extremo: Extremo) => z(passarPeloTrafo(NADA_ANTES, ligacao, placa(75, 4, 1400), 220, 3, extremo)!);
    expect(de('maxima').x / de('minima').x, ligacao).toBeCloseTo(fatorKT(placa(75, 4, 1400)), 9);
  }
});

test('a bifásica é √3/2 da trifásica', () => {
  expect(ik(QDG, 'fase-fase') / ik(QDG, 'trifásica')).toBeCloseTo(Math.sqrt(3) / 2, 12);
});

test('sem neutro no caminho, a fase-neutro não se conhece; o triângulo-estrela o refaz, a estrela-estrela não', () => {
  const sem = estender(QDG, condutores(25, null), 30, 'maxima', 'fria');
  expect(faltasDe(sem, { fases: 1, neutro: true })).toBeNull();
  expect(faltasDe(sem, { fases: 3, neutro: false })).toHaveLength(2);
  const passar = (rede: Rede, ligacao: 'triangulo-estrela' | 'estrela-estrela') => faltasDe(passarPeloTrafo(rede, ligacao, placa(75, 4, 1400), 220, 3, 'maxima')!, { fases: 3, neutro: true });
  expect(passar(sem, 'triangulo-estrela')).toHaveLength(3);
  expect(passar(sem, 'estrela-estrela')).toBeNull();
  expect(passar(QDG, 'estrela-estrela')).toHaveLength(3);
  expect(passarPeloTrafo(sem, 'monofasico', placa(5, 4, 100), 220, 1, 'maxima')).toBeNull();
});

test('monofásico entre fases com impedância só da placa', () => {
  const rede = passarPeloTrafo({ u: 380, z1: { w: 0, r: 0, x: 0 }, z0: null }, 'monofasico', placa(5, 4, 0), 220, 2, 'maxima')!;
  const [falta] = faltasDe(rede, { fases: 2, neutro: false })!;
  expect(correnteDaFalta(falta, 'maxima')).toBeCloseTo((1.05 * 5000) / 220 / 0.04 / (0.9975 / 1.024), 6);
});

test('paralelos dividem a impedância', () => {
  const nada: Rede = { u: 380, z1: { w: 0, r: 0, x: 0 }, z0: { w: 0, r: 0, x: 0 } };
  const de = (porFase: number) => ik(estender(nada, condutores(70, 70, porFase), 15, 'maxima', 'fria'), 'fase-neutro');
  expect(de(2)).toBeCloseTo(2 * de(1), 6);
});

test('fonte de ângulo desconhecido: a máxima nunca abaixo e a mínima nunca acima da de qualquer ângulo', () => {
  const b = { r: 0.03, x: 0.01 };
  for (const extremo of ['maxima', 'minima'] as const) {
    const z = modulo({ w: 0.02, ...b }, extremo);
    for (let grau = 0; grau <= 90; grau += 5) {
      const exato = Math.hypot(b.r + 0.02 * Math.cos((grau * Math.PI) / 180), b.x + 0.02 * Math.sin((grau * Math.PI) / 180));
      if (extremo === 'maxima') expect(z).toBeLessThanOrEqual(exato + 1e-12);
      else expect(z).toBeGreaterThanOrEqual(exato - 1e-12);
    }
  }
  expect(ik(daCorrente(10, 380, 'maxima'), 'trifásica')).toBeCloseTo(10000, 6);
  expect(ik(daCorrente(6, 380, 'minima'), 'trifásica', 'minima')).toBeCloseTo(6000, 6);
});

test('k e temperatura final por isolação, material e seção', () => {
  const de = (isolacao: string, material: Cabo['material'], s: number) => limitesDeCurto({ ...secao(70)[0], isolacao, material, secao: s });
  expect(['PVC', 'LSHF/A'].map((x) => de(x, 'cobre', 300))).toEqual(Array(2).fill({ temperatura: 160, k: 115 }));
  expect(de('PVC', 'cobre', 400)).toEqual({ temperatura: 140, k: 103 });
  expect(['EPR', 'HEPR', 'XLPE'].map((x) => de(x, 'cobre', 400))).toEqual(Array(3).fill({ temperatura: 250, k: 143 }));
  expect([de('PVC', 'aluminio', 300), de('PVC', 'aluminio', 400), de('XLPE', 'aluminio', 50)].map((x) => x!.k)).toEqual([76, 68, 94]);
  expect(de('outra', 'cobre', 50)).toBeNull();
});

test('a resistência na temperatura pedida', () => {
  const cabo = { ...secao(70)[0], r: 1, tempRef: 20 };
  expect(naTemperatura(cabo, 20)).toBe(1);
  expect(naTemperatura(cabo, 160)).toBeCloseTo(1 + 0.00393 * 140, 9);
});

test('o comprimento que dá a corrente, conferido de volta', () => {
  const linha = (l: number) => faltasDe(estender(QDG, condutores(2.5, 2.5), l, 'minima', 'curto'), { fases: 1, neutro: true })![0];
  const l = comprimentoPara(160, linha(0), linha(1))!.metros;
  expect(correnteDaFalta(linha(l), 'minima')).toBeCloseTo(160, 6);
  expect(comprimentoPara(1e6, linha(0), linha(1))).toBeNull();
  expect(piorFalta(faltasDe(QDG, { fases: 3, neutro: true })!, 'minima').falta.tipo).toBe('fase-fase');
});

test('duas fases ao neutro: igual às outras se Z0 = Z1, e a maior das fases no exemplo', () => {
  const dupla = (rede: Rede) => piorFalta(faltasNaMaxima(rede, { fases: 3, neutro: true })!.filter((f) => f.tipo === 'duas fases-neutro'), 'maxima').ik;
  perto(dupla(fonte()), 6988.9);
  perto(dupla(QDG), 6551.9);
  perto(dupla(fonte(100)), 6752.2);
  expect(dupla(daCorrente(10, 380, 'maxima'))).toBeCloseTo(10000, 6);
  expect(faltasNaMaxima(QDG, { fases: 1, neutro: true })).toHaveLength(1);
  expect(faltasNaMaxima(QDG, { fases: 3, neutro: false })).toHaveLength(2);
  expect(faltasNaMaxima(QDG, { fases: 2, neutro: true })!.at(-1)!.tipo).toBe('duas fases-neutro');
});

// Entre dois ângulos percorridos a corrente não passa do maior mais o maior salto: essa folga tem de estar no resultado.
test('duas fases ao neutro com a fonte só em kA: sempre acima do pior ângulo, com a folga do passo', () => {
  const dupla = (z1: Z, z0: Z) => correnteDaFalta({ tipo: 'duas fases-neutro', tensao: 380, z1, z0 }, 'maxima');
  // A mesma conta com o ângulo dado: a impedância da fonte entra em R e X.
  const em = (z: Z, graus: number): Z => ({ w: 0, r: z.r + z.w * Math.cos((graus * Math.PI) / 180), x: z.x + z.w * Math.sin((graus * Math.PI) / 180) });
  for (const [w, r1, x1, r0, x0] of [[0.02, 0.005, 0.002, 0.02, 0.006], [0.02, 0.01, 0.01, 0.002, 0.03], [0.05, 0.001, 0.02, 0.06, 0.001], [0.023, 0.004, 0.0015, 0.016, 0.006]]) {
    const [z1, z0] = [{ w, r: r1, x: x1 }, { w, r: r0, x: x0 }];
    const pior = Math.max(...Array.from({ length: 9001 }, (_, i) => dupla(em(z1, i / 100), em(z0, i / 100))));
    expect(dupla(z1, z0)).toBeGreaterThan(pior * (1 + 1e-6));
    expect(dupla(z1, z0) / pior).toBeLessThan(1.01);
  }
});
