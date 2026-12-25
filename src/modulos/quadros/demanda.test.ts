import { calcularDemanda, potenciaDaCarga } from './demanda';
import { DICAS_DE_CARGA } from './tiposDeCarga';
import type { Ajuste, Atividade, Carga, TipoCarga } from './tiposDeCarga';

let sequencia = 0;
const carga = (tipo: TipoCarga, potencia: number, extra: Partial<Carga> = {}): Carga => ({
  id: `c${++sequencia}`, descricao: `Carga ${sequencia}`, tipo, quantidade: 1, potencia, unidade: 'W', fp: 1,
  reserva: false, ...extra,
});
const motor = (tipo: 'motor-mono' | 'motor-tri', cv: string, extra: Partial<Carga> = {}) =>
  carga(tipo, 0, { cv, fp: 0, ...extra });

function calcula(cargas: Carga[], atividade: Atividade = 'escola', ajustes: Partial<Record<string, Ajuste>> = {}) {
  const r = calcularDemanda(cargas, atividade, ajustes);
  if (!r.ok) throw new Error(JSON.stringify(r.erros));
  return r;
}
const kw = (cargas: Carga[], atividade: Atividade = 'escola') => calcula(cargas, atividade).demanda.demandaKw;
const parcela = (r: ReturnType<typeof calcula>, id: string) => r.demanda.parcelas.find((p) => p.id === id)!;
const erros = (cargas: Carga[], ajustes: Partial<Record<string, Ajuste>> = {}) => {
  const r = calcularDemanda(cargas, 'escola', ajustes);
  return r.ok ? [] : r.erros.map((e) => e.campo);
};

describe('potência instalada', () => {
  test('em W, o kVA vem do FP; a quantidade entra no total', () => {
    expect(potenciaDaCarga(carga('tug', 600, { quantidade: 5, fp: 0.8 }))).toEqual({ kw: 3, kva: 3.75 });
  });

  test('TUG de 100 VA, FP 0,92, 120 unidades: 11,04 kW', () => {
    const p = potenciaDaCarga(carga('tug', 100, { unidade: 'VA', fp: 0.92, quantidade: 120 }));
    expect(p.kw).toBeCloseTo(11.04, 3);
    expect(p.kva).toBeCloseTo(12, 3);
  });

  test('motor com cv usa o kVA e o cos φ da tabela', () => {
    const p = potenciaDaCarga(motor('motor-tri', '10', { quantidade: 2 }));
    expect(p.kva).toBeCloseTo(21.52, 3);
    expect(p.kw).toBeCloseTo(19.368, 3);
  });
});

describe('d1, iluminação e tomadas (Tabela 5)', () => {
  test.each<[Atividade, number, number]>([
    ['escola', 23431, 16.0355],
    ['escritorio', 30000, 24.2],
    ['residencia', 3500, 2.565],
    ['hotel', 110000, 45],
    ['escola', 12000, 10.32],
    ['hospital', 60000, 25],
    ['quartel', 25000, 19],
    ['loja', 10000, 8.6],
  ])('%s com %d W: %d kW', (atividade, watts, esperado) => {
    expect(kw([carga('iluminacao', watts)], atividade)).toBeCloseTo(esperado, 3);
  });

  test('iluminação e TUG somam antes das faixas', () => {
    const r = calcula([carga('iluminacao', 8000), carga('tug', 100, { quantidade: 120 })], 'escola');
    expect(r.demanda.parcelas.map((p) => p.id)).toEqual(['d1']);
    expect(parcela(r, 'd1').instaladaKw).toBeCloseTo(20, 3);
    expect(parcela(r, 'd1').demandaKw).toBeCloseTo(14.32, 3);
    expect(parcela(r, 'd1').fator).toBeCloseTo(0.716, 6);
    expect(parcela(r, 'd1').quantidade).toBe(121);
    expect(parcela(r, 'd1').fonte).toBe('NDU 001, Tabela 5');
  });

  test('residência até 75 kW sem aviso; acima, 24% no excedente com aviso', () => {
    expect(calcula([carga('iluminacao', 75000)], 'residencia').demanda.avisos).toEqual([]);
    const r = calcula([carga('iluminacao', 100000)], 'residencia');
    // 5,16 kW nos primeiros 10 kW e 24% nos 90 kW seguintes
    expect(r.demanda.demandaKw).toBeCloseTo(26.76, 3);
    expect(r.demanda.avisos.join()).toContain('75 kW');
  });
});

describe('parcelas pelo número de aparelhos', () => {
  test('2 chuveiros de 7.200 W: 10,8 kW', () => {
    expect(kw([carga('agua', 7200, { quantidade: 2 })])).toBeCloseTo(10.8, 3);
  });

  test('o número de aparelhos é o total do tipo, somando as cargas', () => {
    const r = calcula([carga('agua', 5000), carga('agua', 7000)]);
    expect(parcela(r, 'd2')).toMatchObject({ grupo: 'd2', quantidade: 2, fatorTabela: 0.75, demandaKw: 9 });
  });

  test.each<[TipoCarga, string, number, number]>([
    ['lavanderia', 'd3', 2, 0.7], ['lavanderia', 'd3', 4, 0.7], ['lavanderia', 'd3', 5, 0.6],
    ['lavanderia', 'd3', 6, 0.6], ['lavanderia', 'd3', 7, 0.5], ['lavanderia', 'd3', 9, 0.5],
    ['lavanderia', 'd3', 10, 0.45], ['fogao', 'd4', 2, 0.6], ['fogao', 'd4', 26, 0.25], ['agua', 'd2', 25, 0.3],
  ])('%s em %s com %d aparelhos', (tipo, id, quantidade, fator) => {
    expect(parcela(calcula([carga(tipo, 1000, { quantidade })]), id).fator).toBeCloseTo(fator, 6);
  });

  test('14 splits, 20 kW: Tabela 11 na escola, Tabela 10 na residência', () => {
    const splits = [carga('ar-unitario', 1000, { quantidade: 12 }), carga('ar-unitario', 4000, { quantidade: 2 })];
    expect(kw(splits, 'escola')).toBeCloseTo(18, 3);
    expect(kw(splits, 'residencia')).toBeCloseTo(13.6, 3);
    expect(parcela(calcula(splits, 'escola'), 'd5-unitario').fonte).toBe('NDU 001, Tabela 11');
    expect(parcela(calcula(splits, 'residencia'), 'd5-unitario').fonte).toBe('NDU 001, Tabela 10');
  });

  test('ar central a 100%, separado do unitário e fora da contagem dele', () => {
    const r = calcula([carga('ar-central', 30000), carga('ar-unitario', 1000, { quantidade: 10 })]);
    expect(parcela(r, 'd5-central')).toMatchObject({ grupo: 'd5', fator: 1, demandaKw: 30 });
    expect(parcela(r, 'd5-unitario').fator).toBe(1);
  });
});

describe('motores (Tabelas 12 e 13)', () => {
  test('2 motores trifásicos de 10 cv: 15,498 kW', () => {
    const c = motor('motor-tri', '10', { quantidade: 2 });
    const r = calcula([c]);
    expect(r.demanda.demandaKw).toBeCloseTo(15.498, 3);
    expect(parcela(r, 'd6-tri').fatorTabela).toBeCloseTo(8.61 / 10.76, 6);
    expect(r.fatorPorCarga[c.id]).toBeCloseTo(8.61 / 10.76, 6);
  });

  test('monofásico e trifásico são contados em separado', () => {
    const r = calcula([motor('motor-mono', '1'), motor('motor-tri', '1')]);
    expect(r.demanda.demandaKw).toBeCloseTo(1.48 * 0.74 + 1.38 * 0.82, 3);
    expect(r.demanda.parcelas.map((p) => p.id)).toEqual(['d6-mono', 'd6-tri']);
  });

  test.each<[number, number]>([[1, 3.63], [2, 2.91], [3, 2.54], [5, 2.54], [6, 2.18]])(
    '%d motores de 3 cv: %d kVA cada',
    (quantidade, kva) => {
      expect(kw([motor('motor-tri', '3', { quantidade })])).toBeCloseTo(quantidade * kva * 0.8, 3);
    },
  );

  test('a coluna vem do total de motores; cada um é calculado na própria linha', () => {
    const [a, b] = [motor('motor-tri', '10'), motor('motor-tri', '1', { quantidade: 2 })];
    const r = calcula([a, b]);
    expect(r.demanda.demandaKw).toBeCloseTo(7.53 * 0.9 + 2 * 0.97 * 0.82, 3);
    expect(r.fatorPorCarga[a.id]).toBeCloseTo(7.53 / 10.76, 6);
    expect(r.fatorPorCarga[b.id]).toBeCloseTo(0.97 / 1.38, 6);
  });

  test('parcela ajustada: cada motor recebe exatamente o fator digitado', () => {
    const [a, b] = [motor('motor-tri', '10'), motor('motor-tri', '1')];
    const r = calcula([a, b], 'escola', { 'd6-tri': { fator: 0.5, motivo: 'Uso alternado', daTabela: null } });
    const p = parcela(r, 'd6-tri');
    expect(p.demandaKw).toBeCloseTo(p.instaladaKw * 0.5, 6);
    expect([r.fatorPorCarga[a.id], r.fatorPorCarga[b.id]]).toEqual([0.5, 0.5]);
  });

  test('motor sem cv: 100% com aviso, sem mudar a coluna dos outros', () => {
    const grande = carga('motor-tri', 45000, { fp: 0.9, rendimento: 1, descricao: 'Bomba de recalque' });
    const pequeno = motor('motor-tri', '1');
    const r = calcula([grande, pequeno]);
    expect(r.demanda.demandaKw).toBeCloseTo(45 + 1.38 * 0.82, 3);
    expect(r.fatorPorCarga[grande.id]).toBe(1);
    expect(r.fatorPorCarga[pequeno.id]).toBe(1);
    expect(r.demanda.avisos.join()).toMatch(/Bomba de recalque.*concessionária/);
  });

  test('cv que não existe na tabela é erro, mesmo com potência informada', () => {
    const c = carga('motor-mono', 1000, { cv: '15' });
    expect(erros([c])).toEqual([`${c.id}.cv`]);
  });
});

describe('soldas e raios X (Tabela 14)', () => {
  test('solda a arco 10, 8, 6 e 4 kVA: 19,2 kW, em qualquer ordem', () => {
    const cargas = [6000, 10000, 4000, 8000].map((w) => carga('solda-arco', w));
    const r = calcula(cargas);
    expect(r.demanda.demandaKw).toBeCloseTo(19.2, 3);
    expect(cargas.map((c) => r.fatorPorCarga[c.id])).toEqual([0.4, 1, 0.3, 0.7]);
  });

  test('a quantidade ocupa várias posições; a carga fica com a média delas', () => {
    const c = carga('solda-arco', 1000, { quantidade: 5 });
    const r = calcula([c]);
    expect(r.demanda.demandaKw).toBeCloseTo(1 + 0.7 + 0.4 + 0.3 + 0.3, 3);
    expect(r.fatorPorCarga[c.id]).toBeCloseTo(2.7 / 5, 6);
  });

  test.each<[TipoCarga, string, number]>([
    ['solda-resistencia', 'd7-resistencia', 10 + 0.6 * 8],
    ['raios-x', 'd7-raios-x', 10 + 0.7 * 8],
  ])('%s: o maior a 100%% e a soma dos demais reduzida', (tipo, id, esperado) => {
    const r = calcula([carga(tipo, 3000), carga(tipo, 10000), carga(tipo, 5000)]);
    expect(parcela(r, id).demandaKw).toBeCloseTo(esperado, 3);
  });

  test('solda ajustada para 100%: cada aparelho a exatamente 1', () => {
    const cargas = [10000, 8000, 6000, 4000].map((w) => carga('solda-arco', w));
    const r = calcula(cargas, 'escola', { 'd7-arco': { fator: 1, motivo: 'Uso simultâneo', daTabela: null } });
    expect(parcela(r, 'd7-arco').demandaKw).toBeCloseTo(28, 6);
    expect(r.demanda.demandaKw).toBeCloseTo(28, 6);
    expect(cargas.map((c) => r.fatorPorCarga[c.id])).toEqual([1, 1, 1, 1]);
  });

  test('o rótulo da solda a arco inclui a galvanização', () => {
    expect(parcela(calcula([carga('solda-arco', 1000)]), 'd7-arco').descricao).toContain('galvanização');
  });

  test('solda avisa sobre a ligação V-V invertida', () => {
    expect(calcula([carga('solda-arco', 1000)]).demanda.avisos.join()).toContain('V-V');
    expect(calcula([carga('raios-x', 1000)]).demanda.avisos).toEqual([]);
  });
});

test('escola: 23,431 kW em d1, 14 splits e 2 chuveiros dão 48,734 kVA', () => {
  const r = calcula([
    carga('iluminacao', 23431),
    carga('ar-unitario', 1000, { quantidade: 12 }),
    carga('ar-unitario', 4000, { quantidade: 2 }),
    carga('agua', 7200, { quantidade: 2 }),
  ]);
  expect(r.demanda.demandaKva).toBeCloseTo(48.734, 3);
  expect(r.demanda.instaladaKw).toBeCloseTo(57.831, 3);
});

describe('cargas específicas', () => {
  test('uma parcela por carga, a 100%', () => {
    const cargas = [carga('especifico', 2000), carga('especifico', 3000, { descricao: 'Elevador' })];
    const r = calcula(cargas);
    expect(r.demanda.parcelas.map((p) => p.id)).toEqual(cargas.map((c) => `especifico-${c.id}`));
    expect(r.demanda.parcelas[1]).toMatchObject({ grupo: 'outros', descricao: 'Elevador', fator: 1, demandaKw: 3 });
  });

  test('o ajuste vem na própria carga', () => {
    const c = carga('especifico', 2000, { ajuste: { fator: 0.4, motivo: 'Medição', daTabela: 1 } });
    const r = calcula([c]);
    expect(parcela(r, `especifico-${c.id}`)).toMatchObject({
      fatorTabela: 1, fator: 0.4, motivo: 'Medição', demandaKw: 0.8, tabelaMudou: false,
    });
    expect(r.fatorPorCarga[c.id]).toBeCloseTo(0.4, 6);
  });
});

describe('ajustes', () => {
  const ajuste = (fator: number, daTabela: number | null): Ajuste => ({ fator, motivo: 'Uso simultâneo', daTabela });

  test('substitui o fator da parcela e guarda o motivo', () => {
    const c = carga('agua', 4000, { quantidade: 2 });
    const r = calcula([c], 'escola', { d2: ajuste(1, 0.75) });
    expect(parcela(r, 'd2')).toMatchObject({
      fatorTabela: 0.75, fator: 1, motivo: 'Uso simultâneo', demandaKw: 8, tabelaMudou: false,
    });
    expect(r.fatorPorCarga[c.id]).toBe(1);
  });

  test('avisa quando o fator da tabela mudou depois do ajuste', () => {
    const r = calcula([carga('agua', 4000, { quantidade: 3 })], 'escola', { d2: ajuste(1, 0.75) });
    expect(parcela(r, 'd2').tabelaMudou).toBe(true);
    expect(parcela(r, 'd2').fator).toBe(1);
  });

  test('ajuste de parcela que não existe mais é ignorado', () => {
    expect(kw([carga('agua', 4000)])).toBe(4);
    expect(calcula([carga('agua', 4000)], 'escola', { d4: ajuste(9, null) }).demanda.demandaKw).toBe(4);
  });

  test.each([-0.1, 1.01, NaN])('fator %d é erro', (fator) => {
    expect(erros([carga('agua', 4000)], { d2: ajuste(fator, null) })).toEqual(['d2.ajuste']);
  });

  test('sem motivo é erro, na parcela e na carga', () => {
    const semMotivo = { fator: 0.5, motivo: '  ', daTabela: null };
    const c = carga('especifico', 1000, { ajuste: semMotivo });
    expect(erros([c])).toEqual([`${c.id}.ajuste`]);
    expect(erros([carga('agua', 4000)], { d2: semMotivo })).toEqual(['d2.ajuste']);
  });

  test('ajuste na carga só vale para específica', () => {
    const c = carga('tug', 1000, { ajuste: ajuste(0.5, null) });
    expect(erros([c])).toEqual([`${c.id}.ajuste`]);
  });
});

describe('dados inválidos e casos vazios', () => {
  test.each<[string, Partial<Carga>]>([
    ['quantidade', { quantidade: 0 }], ['quantidade', { quantidade: 1.5 }], ['quantidade', { quantidade: NaN }],
    ['potencia', { potencia: 0 }], ['potencia', { potencia: -1 }], ['potencia', { potencia: NaN }],
    ['potencia', { potencia: Infinity }], ['fp', { fp: 0 }], ['fp', { fp: 1.01 }], ['fp', { fp: NaN }],
  ])('erro em %s', (campo, extra) => {
    const c = carga('tug', 100, extra);
    expect(erros([c])).toEqual([`${c.id}.${campo}`]);
  });

  test.each<[string, Partial<Carga>]>([
    ['total infinito', { potencia: 1e306, quantidade: 1000 }],
    ['total zero', { potencia: 5e-324 }],
    ['kVA infinito', { potencia: 1e300, fp: 1e-20 }],
  ])('potência absurda (%s) é erro, não NaN', (_, extra) => {
    const c = carga('tug', 100, extra);
    expect(erros([c])).toEqual([`${c.id}.potencia`]);
  });

  test('motor com cv ignora potência e FP, mas confere a quantidade', () => {
    const c = motor('motor-tri', '1', { quantidade: 0 });
    expect(erros([c])).toEqual([`${c.id}.quantidade`]);
  });

  test('sem cargas: demanda zero', () => {
    expect(calcula([])).toEqual({
      ok: true,
      demanda: { parcelas: [], instaladaKw: 0, demandaKw: 0, demandaKva: 0, avisos: [] },
      fatorPorCarga: {},
    });
  });

  test('reserva incompleta não trava a demanda', () => {
    const reserva = carga('agua', 0, { reserva: true, quantidade: 0, fp: 0 });
    const r = calcula([carga('agua', 4000), reserva]);
    expect(r.demanda.demandaKw).toBe(4);
    expect(r.fatorPorCarga[reserva.id]).toBe(0);
  });

  test('reserva não entra em nada, nem na contagem de aparelhos', () => {
    const reserva = carga('agua', 9000, { reserva: true });
    const r = calcula([carga('agua', 4000), reserva]);
    expect(r.demanda).toMatchObject({ instaladaKw: 4, demandaKw: 4 });
    expect(parcela(r, 'd2').quantidade).toBe(1);
    expect(r.fatorPorCarga[reserva.id]).toBe(0);
    expect(calcula([reserva]).demanda.parcelas).toEqual([]);
  });
});

test('dicas de classificação para o formulário de carga', () => {
  expect(DICAS_DE_CARGA.iluminacao).toMatch(/[Ll]etreiro.*vitrine.*Específic/);
  expect(DICAS_DE_CARGA['solda-arco']).toMatch(/motor.gerador.*motor/i);
});

describe('motor sem cv: a potência é a do eixo', () => {
  test('a potência elétrica é P/η, em W e em VA', () => {
    expect(potenciaDaCarga(carga('motor-tri', 7360, { fp: 0.8, rendimento: 0.92 })).kw).toBeCloseTo(8, 9);
    expect(potenciaDaCarga(carga('motor-tri', 7360, { fp: 0.8, rendimento: 0.92 })).kva).toBeCloseTo(10, 9);
    expect(potenciaDaCarga(carga('motor-mono', 7360, { fp: 0.8, unidade: 'VA', rendimento: 0.92, quantidade: 2 })).kva).toBeCloseTo(16, 9);
  });

  test.each([undefined, null, 0, -1, 1.01, 92, NaN])('rendimento %s: erro do campo', (rendimento) => {
    const c = carga('motor-tri', 7360, { rendimento });
    const r = calcularDemanda([c], 'escola', {});
    expect(r.ok ? [] : r.erros).toEqual([{ campo: `${c.id}.rendimento`, mensagem: expect.stringContaining('informe o rendimento, ou 1 se a potência já for a elétrica absorvida') }]);
  });

  test('rendimento não vale para o motor da tabela nem para outra carga, e a reserva não o pede', () => {
    expect(potenciaDaCarga(motor('motor-tri', '10', { rendimento: 0.5 }))).toEqual(potenciaDaCarga(motor('motor-tri', '10')));
    expect(potenciaDaCarga(carga('agua', 1000, { rendimento: 0.5 })).kw).toBe(1);
    expect(erros([carga('agua', 1000), carga('motor-tri', 1000, { reserva: true })])).toEqual([]);
  });
});
