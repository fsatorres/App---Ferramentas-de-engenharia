import { carga, circuito, projeto, projetoComTrafo, quadro, transformador } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import { FONTE_AUTOMATICA, type FonteDeCurto, type Projeto } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { demandaNaOrigem, placaAdotada, resumoDaPlaca, TRAFOS_DE_TABELA, type PlacaAdotada } from './tabelaDeTrafos';
import { errosDaPlaca } from './transformador';

type DoTrafo = Extract<FonteDeCurto, { modo: 'transformador' }>;
const fonte = (dados: Partial<DoTrafo> = {}): DoTrafo => ({ ...FONTE_AUTOMATICA, ...dados });
const escolhida = (potencia: number | null, dados: Partial<DoTrafo> = {}) => fonte({ automatica: undefined, potencia, ...dados });
const digitada = (dados: Partial<DoTrafo> = {}) => escolhida(150, { deTabela: undefined, impedancia: 3.5, ...dados });
const adotar = (f: DoTrafo, demanda: number | null = 0): PlacaAdotada => {
  const placa = placaAdotada(f, demanda);
  if ('falta' in placa) throw new Error(placa.falta);
  return placa;
};
const faltaEm = (f: DoTrafo, demanda: number | null = 0) => {
  const placa = placaAdotada(f, demanda);
  return 'falta' in placa ? placa.falta : null;
};

test('a tabela, linha a linha', () => {
  expect(TRAFOS_DE_TABELA.map((x) => [x.tipo, x.kva, x.impedancia, x.perdasVazio, x.perdasTotais])).toEqual([
    ['oleo', 15, 3.5, 45, 265], ['oleo', 30, 3.5, 75, 445], ['oleo', 45, 3.5, 100, 610], ['oleo', 75, 3.5, 150, 895],
    ['oleo', 112.5, 3.5, 195, 1210], ['oleo', 150, 3.5, 245, 1500], ['oleo', 225, 4.5, 330, 2100], ['oleo', 300, 4.5, 410, 2610],
    ['oleo', 500, 5, 1200, 6500], ['oleo', 750, 5, 1350, 14000], ['oleo', 1000, 5, null, null], ['oleo', 1500, 5, null, null],
    ['seco', 75, 4.5, 480, 2170], ['seco', 112.5, 5, 600, 3150], ['seco', 225, 5.5, 1150, 5000], ['seco', 300, 5.5, 1300, 5800],
    ['seco', 500, 5.5, 1800, 9000], ['seco', 750, 6, 2400, 12000], ['seco', 1000, 6, 2900, 14600], ['seco', 1500, 6, 4000, 18000],
  ]);
  const documento = (tipo: string, kva: number) => TRAFOS_DE_TABELA.find((x) => x.tipo === tipo && x.kva === kva)!.citacao;
  expect(documento('oleo', 300)).toBe('ETU-109.6 da Energisa, v2.0 (12/2023), Tabela 9, nível A');
  expect(documento('oleo', 500)).toBe('ES.DT.PDN.01.05.015 da EDP, v02 (10/2019), Tabela 002');
  expect(documento('oleo', 1000)).toBe('estimativa: impedância de 750 kVA, a favor da segurança');
  expect(documento('seco', 75)).toBe('Especificação nº 88 da Enel, v03 (01/2021), Tabela 7 (115 °C)');
});

test.each(TRAFOS_DE_TABELA)('$tipo de $kva kVA: a placa adotada é a linha, e serve ao cálculo', (x) => {
  const { impedancia, perdasVazio, perdasTotais, citacao } = x;
  const placa = adotar(escolhida(x.kva, { tipo: x.tipo }));
  expect(placa).toEqual({ potencia: x.kva, impedancia, perdasVazio, perdasTotais, estimada: false, deTabela: true, citacao });
  expect(errosDaPlaca({ ...placa, perdasVazio: perdasVazio ?? 0, perdasTotais: perdasTotais ?? 0 })).toEqual([]);
  // A demanda igual à potência já a escolhe; logo acima, passa à seguinte.
  expect(adotar(fonte({ tipo: x.tipo }), x.kva)).toEqual({ ...placa, estimada: true });
  const seguinte = TRAFOS_DE_TABELA.find((y) => y.tipo === x.tipo && y.kva > x.kva);
  if (seguinte) expect(adotar(fonte({ tipo: x.tipo }), x.kva + 0.01).potencia).toBe(seguinte.kva);
  else expect(faltaEm(fonte({ tipo: x.tipo }), x.kva + 0.01)).toBe('A potência pedida na origem, 1.500,01 kVA, passa do maior transformador da tabela, de 1500 kVA: informe a potência do transformador.');
});

test('potência automática: sem carga, a menor; um resto de arredondamento não sobe de potência; sem a demanda, falta', () => {
  expect(adotar(fonte(), 0).potencia).toBe(15);
  expect(adotar(fonte({ tipo: 'seco' }), 0).potencia).toBe(75);
  expect(adotar(fonte(), 75 * (1 + 1e-12)).potencia).toBe(75);
  for (const alimenta of ['proprio', 'rua'] as const) {
    for (const demanda of [null, NaN]) expect(faltaEm(fonte({ alimenta }), demanda)).toMatch(/^A potência do transformador não foi estimada: a demanda da instalação ainda não está calculada/);
  }
});

test('rede da rua: 150 kVA ou o próximo acima da demanda, até 300, sempre a óleo', () => {
  const rua = (kva: number) => adotar(fonte({ alimenta: 'rua', tipo: undefined }), kva);
  expect([0, 100, 150, 200, 225.1, 300].map((kva) => rua(kva).potencia)).toEqual([150, 150, 150, 225, 300, 300]);
  expect(rua(0)).toMatchObject({ impedancia: 3.5, estimada: true, deTabela: true });
  expect(faltaEm(fonte({ alimenta: 'rua' }), 400)).toBe('A potência pedida na origem, 400,00 kVA, passa do maior transformador da rua que o app supõe, de 300 kVA: informe a potência do transformador da rua.');
  expect(adotar(escolhida(500, { alimenta: 'rua' }), 400)).toMatchObject({ potencia: 500, estimada: false });
});

test('abaixo da menor da tabela, a impedância é pedida: a real pode ser menor que a da menor; na rua, vale a da menor', () => {
  expect(faltaEm(escolhida(30, { tipo: 'seco' }))).toBe('Digite a impedância do transformador: a tabela a seco começa em 75 kVA.');
  expect(faltaEm(escolhida(10))).toBe('Digite a impedância do transformador: a tabela a óleo começa em 15 kVA.');
  expect(adotar(escolhida(30, { tipo: 'seco', deTabela: undefined, impedancia: 4 }))).toMatchObject({ potencia: 30, impedancia: 4 });
  expect(adotar(escolhida(10, { alimenta: 'rua' }))).toMatchObject({ potencia: 10, impedancia: 3.5, perdasVazio: null });
  // Sem a potência, ou com uma que não serve, só ela se pede.
  for (const potencia of [null, 0]) expect(faltaEm(escolhida(potencia))).toBe('Informe a potência do transformador, em kVA, a partir de 0,1.');
});

test('potência fora da tabela: a impedância da potência abaixo, sem perdas', () => {
  const de = (kva: number, tipo: DoTrafo['tipo'] = 'oleo') => {
    const { impedancia, perdasVazio, perdasTotais, citacao } = adotar(escolhida(kva, { tipo }));
    expect([perdasVazio, perdasTotais]).toEqual([null, null]);
    return [impedancia, citacao];
  };
  expect(de(200)).toEqual([3.5, 'estimativa: impedância de 150 kVA (ETU-109.6 da Energisa, v2.0 (12/2023), Tabela 9, nível A), a favor da segurança']);
  expect(de(400)[0]).toBe(4.5);
  expect(de(2000)).toEqual([5, 'estimativa: impedância de 750 kVA, a favor da segurança']);
  expect(de(700, 'seco')[0]).toBe(5.5);
});

test('valores digitados: perdas opcionais, mas as duas ou nenhuma; o que não serve é dito', () => {
  expect(adotar(digitada())).toEqual({ potencia: 150, impedancia: 3.5, perdasVazio: null, perdasTotais: null, estimada: false, deTabela: false, citacao: null });
  expect(adotar(digitada({ perdasVazio: 300, perdasTotais: 1800 }))).toMatchObject({ perdasVazio: 300, perdasTotais: 1800 });
  const UMA = 'Informe as duas perdas do transformador, em vazio e totais, em W, ou deixe as duas em branco.';
  expect([faltaEm(digitada({ perdasVazio: 300 })), faltaEm(digitada({ perdasTotais: 300 }))]).toEqual([UMA, UMA]);
  expect(faltaEm(digitada({ impedancia: null }))).toMatch(/^Informe a impedância/);
  expect(faltaEm(digitada({ impedancia: 0 }))).toMatch(/maior que zero\.$/);
  expect(faltaEm(digitada({ perdasVazio: 300, perdasTotais: 9000 }))).toMatch(/resistência/);
  expect(faltaEm(escolhida(null))).toBe('Informe a potência do transformador, em kVA, a partir de 0,1.');
  // Potência estimada com a impedância digitada.
  expect(adotar(digitada({ automatica: true, potencia: null, impedancia: 4 }), 100)).toMatchObject({ potencia: 112.5, impedancia: 4, estimada: true, deTabela: false, citacao: null });
});

test('fonte da 0.7.1, sem nenhuma das marcas: as perdas continuam pedidas, e os valores são os digitados', () => {
  const antiga: DoTrafo = { modo: 'transformador', potencia: 150, impedancia: 3.5, perdasVazio: 300, perdasTotais: 1800, potenciaDeCurto: null, cabo: null };
  expect(adotar(antiga, null)).toEqual({ potencia: 150, impedancia: 3.5, perdasVazio: 300, perdasTotais: 1800, estimada: false, deTabela: false, citacao: null });
  expect(faltaEm({ ...antiga, perdasVazio: null, perdasTotais: null })).toBe('Informe as perdas em vazio do transformador, em W, zero ou maiores. Informe as perdas totais do transformador, em W, zero ou maiores.');
});

describe('demanda na origem', () => {
  const deOnde = (p: Projeto) => demandaNaOrigem(p, calcularProjeto(p));
  const na = (p: Projeto) => deOnde(p)?.kva ?? null;
  const comReserva = (reservaPct: number) => projeto({
    quadros: [quadro('Q', { reservaPct })], circuitos: [circuito('c', 'Q', 'ABC', [carga({ potencia: 46000, fp: 1 })])],
  });

  test('um quadro na origem: a dele, com a reserva', () => {
    const semReserva = calcularProjeto(comReserva(0)).quadros.Q.demanda!.demandaKva;
    expect(semReserva).toBeGreaterThan(0);
    expect(na(comReserva(0))).toBeCloseTo(semReserva, 9);
    expect(na(comReserva(20))).toBeCloseTo(semReserva * 1.2, 9);
  });

  test('com transformador abaixo, ou no próprio quadro da origem, entram as perdas', () => {
    const p = projetoComTrafo();
    const r = calcularProjeto(p);
    expect(na(p)).toBeCloseTo(r.quadros.QDG.demanda!.demandaKva + Math.hypot(r.quadros.QD2.trafo!.perdas.kw, r.quadros.QD2.trafo!.perdas.kvar), 9);
    const direto = projetoComTrafo({ quadros: [quadro('QD2', { alimentador: { comprimento: 5 }, transformador: transformador({ secundario: { comprimento: 5 } }) })] });
    const { demanda, trafo } = calcularProjeto(direto).quadros.QD2;
    expect(na(direto)).toBeCloseTo(demanda!.demandaKva + Math.hypot(trafo!.perdas.kw, trafo!.perdas.kvar), 9);
    p.quadros[1].transformador!.potencia = null;
    expect(na(p)).toBeNull();
  });

  test('mais de um quadro na origem: a demanda total da instalação, com a reserva de cada um, e nunca abaixo da maior', () => {
    const p = projeto({
      quadros: [quadro('A', { reservaPct: 10 }), quadro('B')],
      circuitos: ['A', 'B'].map((q) => circuito(`c${q}`, q, 'ABC', [carga({ id: `k${q}`, tipo: 'ar-unitario', quantidade: 12, potencia: 2000 })])),
    });
    const r = calcularProjeto(p);
    const total = r.demanda!.demandaKva + r.quadros.A.demanda!.demandaKva * 0.1;
    // Com FP 1, as correntes dos dois, somadas sem a diversidade entre eles, ainda podem dar mais.
    expect(na(p)).toBeCloseTo(Math.max(total, (Math.sqrt(3) * p.tensaoLinha * (r.quadros.A.ib + r.quadros.B.ib)) / 1000), 9);
    p.ajustes = Object.fromEntries(r.demanda!.parcelas.map((x) => [x.id, { fator: 0.01, motivo: 'teste', daTabela: null }]));
    expect(na(p)).toBeGreaterThanOrEqual(r.quadros.A.demanda!.demandaKva * 1.1);
  });

  test('um quadro só, com fator alterado para menos: vale a total da instalação', () => {
    const p = comReserva(20);
    const cheia = calcularProjeto(p).demanda!.demandaKva;
    p.quadros[0].ajuste = { fator: 0.5, motivo: 'teste', daTabela: null };
    const r = calcularProjeto(p);
    expect(r.quadros.Q.demanda!.demandaKva).toBeCloseTo(cheia / 2, 9);
    expect(na(p)).toBeCloseTo(cheia + (cheia / 2) * 0.2, 9);
  });

  describe('pela corrente da fase mais carregada', () => {
    const cargas = (fases: string[], potencia: number, fp: number, unidade: 'W' | 'VA' = 'W', reservaPct = 0) => projeto({
      tensaoLinha: 380, tensaoFase: 220, quadros: [quadro('Q', { reservaPct })],
      circuitos: fases.map((f, i) => circuito(`c${i}`, 'Q', f, [carga({ potencia, unidade, fp })])),
    });
    const kvaDaCorrente = (p: Projeto) => (Math.sqrt(3) * 380 * calcularProjeto(p).quadros.Q.ib) / 1000;
    const placaDe = (p: Projeto, dados: Partial<DoTrafo> = {}) => adotar(fonte(dados), na(p)).potencia;

    test.each([0.8, 0.6])('quatro cargas de 20 kVA, FP %s: 80 kVA, e não a demanda com FP 0,92', (fp) => {
      const p = cargas(['ABC', 'ABC', 'ABC', 'ABC'], 20000, fp, 'VA');
      expect(deOnde(p)).toEqual({ kva: expect.closeTo(80, 6), de: 'corrente' });
      expect(placaDe(p)).toBe(112.5);
    });

    test('três cargas monofásicas de 20 kW na mesma fase: conta a fase, também na rede da rua', () => {
      const p = cargas(['A', 'A', 'A'], 20000, 1);
      expect(deOnde(p)).toEqual({ kva: expect.closeTo((Math.sqrt(3) * 380 * 60) / 220, 6), de: 'corrente' });
      expect([placaDe(p), placaDe(p, { alimenta: 'rua', tipo: undefined })]).toEqual([225, 225]);
    });

    test('equilibrada com FP 0,92: a demanda, como antes', () => {
      const p = cargas(['ABC'], 69000, 0.92);
      expect(deOnde(p)).toEqual({ kva: expect.closeTo(75, 9), de: 'demanda' });
      expect(placaDe(p)).toBe(75);
    });

    // √3 · 127 = 219,97: a corrente sobraria 0,01% numa instalação equilibrada.
    test.each([[220, 127], [440, 254]])('equilibrada em fase-neutro, %s/%s V: o arredondamento da tensão de fase não conta', (linha, fase) => {
      const p = cargas(['A', 'B', 'C'], 23000, 0.92);
      Object.assign(p, { tensaoLinha: linha, tensaoFase: fase });
      expect(deOnde(p)).toEqual({ kva: expect.closeTo(75, 9), de: 'demanda' });
      expect(placaDe(p)).toBe(75);
    });

    test('a reserva e as perdas entram uma vez só', () => {
      expect(na(cargas(['ABC'], 20000, 0.8, 'VA', 20))).toBeCloseTo(24, 6);
      const p = projetoComTrafo();
      p.circuitos[0].cargas[0].fp = 0.7;
      expect(deOnde(p)).toEqual({ kva: expect.closeTo((Math.sqrt(3) * 380 * calcularProjeto(p).quadros.QDG.ib) / 1000, 9), de: 'corrente' });
    });

    test('dois quadros na origem, em fases diferentes: soma por fase, e não as maiores', () => {
      const p = cargas(['A', 'B'], 20000, 1);
      p.quadros.push(quadro('R'));
      p.circuitos[1].quadroId = 'R';
      expect(na(p)).toBeCloseTo(kvaDaCorrente(p), 9);
    });

    test('sem as fases de um circuito, a corrente não se conhece, nem a potência', () => {
      const p = cargas(['ABC', 'A'], 20000, 1);
      p.circuitos[1].fases = [];
      expect(na(p)).toBeNull();
    });
  });

  test('sem carga, ou só com reserva: zero. Com o que falta em carga ou na reserva, não se conhece', () => {
    expect(na(projeto({ quadros: [quadro('Q')], circuitos: [] }))).toBe(0);
    const com = (mudar: (p: Projeto) => void) => { const p = comReserva(0); mudar(p); return na(p); };
    expect(com((p) => { p.circuitos[0].cargas[0].reserva = true; })).toBe(0);
    expect(com((p) => { p.circuitos[0].cargas[0].potencia = NaN; })).toBeNull();
    expect(com((p) => { (p.circuitos[0].cargas[0] as { tipo?: string }).tipo = undefined; })).toBeNull();
    expect(com((p) => { p.quadros[0].reservaPct = -1; })).toBeNull();
    const p = { ...comReserva(0), curto: { ligado: true, fonte: { ...FONTE_AUTOMATICA }, disjuntores: [], particulares: {} } };
    const r = calcularComRascunhos(p, { [p.circuitos[0].cargas[0].id]: { potencia: '4x' } });
    expect(r.curto).toMatchObject({ demandaKva: null, demandaDe: null, origem: { maxima: null } });
    expect(r.curto).not.toHaveProperty('fonte');
  });
});

describe('disjuntor principal fixado na origem', () => {
  const com = (disjuntor: number | null, potencia = 10000) => projeto({
    tensaoLinha: 380, tensaoFase: 220, quadros: [quadro('Q', { alimentador: { disjuntor } })],
    circuitos: [circuito('c', 'Q', 'ABC', [carga({ potencia })])],
  });
  const deOnde = (p: Projeto) => demandaNaOrigem(p, calcularProjeto(p));
  const doDisjuntor = (In: number) => (Math.sqrt(3) * 380 * In) / 1000;

  test('a potência não fica abaixo da dele; automático, ou menor que a demanda, não muda', () => {
    expect(deOnde(com(125))).toEqual({ kva: expect.closeTo(doDisjuntor(125), 9), de: 'disjuntor', in: 125 });
    expect(adotar(fonte(), deOnde(com(125))!.kva).potencia).toBe(112.5);
    expect(deOnde(com(null))).toMatchObject({ de: 'demanda' });
    expect(deOnde(com(63, 92000))).toMatchObject({ de: 'demanda' });
  });

  test('vários quadros na origem: o maior disjuntor, e não a soma', () => {
    const p = com(125);
    p.quadros.push(quadro('R', { alimentador: { disjuntor: 100 } }));
    expect(deOnde(p)).toEqual({ kva: expect.closeTo(doDisjuntor(125), 9), de: 'disjuntor', in: 125 });
  });

  test('o de um quadro abaixo não conta; com carga por terminar, a potência continua sem se conhecer', () => {
    const p = com(null);
    p.quadros.push(quadro('B', { paiId: 'Q', alimentador: { disjuntor: 250 } }));
    expect(deOnde(p)).toMatchObject({ de: 'demanda' });
    expect(deOnde(com(125, NaN))).toBeNull();
  });
});

test('o disjuntor fixado depois do transformador do quadro da origem também segura a potência, na tensão dele', () => {
  const p = projeto({
    tensaoLinha: 380, tensaoFase: 220,
    quadros: [quadro('Q', { alimentador: { comprimento: 5 }, transformador: transformador({ secundario: { comprimento: 5, disjuntor: 400 } }) })],
    circuitos: [circuito('c', 'Q', 'ABC', [carga({ potencia: 20000 })])],
  });
  const { tensaoLinha } = p.quadros[0].transformador!;
  expect(tensaoLinha).toBe(220);
  const demanda = demandaNaOrigem(p, calcularProjeto(p))!;
  expect(demanda).toEqual({ kva: expect.closeTo((Math.sqrt(3) * 220 * 400) / 1000, 9), de: 'disjuntor', in: 400 });
  expect(adotar(fonte(), demanda.kva).potencia).toBe(225);
});

test('sem carga, o resumo não fala em demanda de 0 kVA; na rua, segue a suposição', () => {
  const semCargas = { kva: 0, de: 'demanda' } as const;
  expect(resumoDaPlaca(adotar(fonte()), false, semCargas)).toBe('15 kVA, o menor da tabela: o projeto ainda não tem cargas · 3,5% (ETU-109.6)');
  expect(resumoDaPlaca(adotar(fonte({ alimenta: 'rua' })), true, semCargas)).toContain('suposição para o transformador da rua');
});
