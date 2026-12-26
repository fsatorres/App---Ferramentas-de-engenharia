// Transformador entre quadros no cálculo do projeto. A conferência com fasores está em trafo.fasores.test.ts.
import { carga, circuito, projeto, projetoComTrafo, quadro, transformador } from '../../testes/quadros';
import { equacao } from '../../relatorio/equacao';
import { calcularProjeto, QUEDA_TERMINAL, type ResultadoProjeto } from './calculo';
import { proporFases, sugerirFases, trafoIncompleto } from './fases';
import { ondeNoEstudo } from './onde';
import { nomeDoAlvo, tensoesDaEntrada, tensoesDoQuadro, type Projeto, type Transformador, type Trecho } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { linhasComPerdas, nasDuas } from './rede';
import { avisoDoBarramento, avisosDo, geralDoQuadro, linhasDosQuadrosAbaixo, situacaoDoProjeto, situacaoDoQuadro, tensoesAoLado } from './resumo';
import { comPerdas, type Elemento } from './transformador';

const va = (potencia: number, fp = 1) => [carga({ potencia, unidade: 'VA', fp })];
const NEUTRO = { ligacao: 'estrela-estrela', impedancia: 0, perdasVazio: 0, perdasTotais: 0 } as const;
const mensagens = (r: ResultadoProjeto, alvoId: string | null) => r.pendencias.filter((x) => x.alvoId === alvoId).map((x) => x.mensagem);
const QD2 = (r: ResultadoProjeto) => r.quadros.QD2;

function naoFinitos(valor: unknown, caminho = ''): string[] {
  if (typeof valor === 'number') return Number.isFinite(valor) ? [] : [caminho];
  if (!valor || typeof valor !== 'object') return typeof valor === 'string' && /NaN|∞|Infinity/.test(valor) ? [caminho] : [];
  return Object.entries(valor).flatMap(([k, v]) => naoFinitos(v, `${caminho}.${k}`));
}

describe('exemplo do projeto', () => {
  // Sem o trecho do QDG, a acumulada é só a do exemplo.
  const daOrigem = (dados: Partial<Projeto> = {}) => {
    const p = projetoComTrafo(dados);
    return { ...p, quadros: [{ ...p.quadros[1], paiId: null }] };
  };

  test('correntes, disjuntores, seções e quedas dos dois trechos', () => {
    const r = calcularProjeto(daOrigem());
    expect(QD2(r).ib).toBeCloseTo(78.11, 2);
    expect(QD2(r).dimensionado).toMatchObject({ in: 80, secao: 25, neutro: null, terra: 16 });
    expect(QD2(r).quedaPct).toBeCloseTo(0.95, 2);
    expect(QD2(r).trafo!.quedaPct).toBeCloseTo(2.07, 2);
    expect(QD2(r).trafo!.carregamentoPct).toBeCloseTo(66.67, 2);
    expect(QD2(r).trafo!.correnteNominalPrimario).toBeCloseTo(113.95, 2);
    expect(QD2(r).trafo!.correnteNominalSecundario).toBeCloseTo(196.82, 2);
    expect(QD2(r).secundario!.ib).toBeCloseTo(131.22, 2);
    expect(QD2(r).secundario!.dimensionado).toMatchObject({ in: 160, secao: 70, neutro: 70 });
    expect(QD2(r).secundario!.quedaPct).toBeCloseTo(0.17, 2);
    expect(QD2(r).quedaAcumuladaPct).toBeCloseTo(0.95, 2);
    expect(QD2(r).trafo!.quedaAcumuladaPct).toBeCloseTo(3.02, 2);
    expect(QD2(r).secundario!.quedaAcumuladaPct).toBeCloseTo(3.20, 2);
    expect(QD2(r).correntePorFase.B).toBeCloseTo(131.22, 2);
    expect(r).toMatchObject({ atende: true, pendencias: [] });
  });

  test('com recomeço, só o trecho 2 conta depois do transformador', () => {
    const r = calcularProjeto(daOrigem({ recomecarNoTransformador: { motivo: 'Tap ajustado' }, quedaInicialPct: 0.5 }));
    expect(QD2(r).quedaAcumuladaPct).toBeCloseTo(1.45, 2);
    expect(QD2(r).trafo!.quedaAcumuladaPct).toBe(0);
    expect(QD2(r).secundario!.quedaAcumuladaPct).toBeCloseTo(0.17, 2);
    expect(r.circuitos.c1.quedaAcumuladaPct).toBeCloseTo(0.17 + r.circuitos.c1.quedaPct, 2);
    expect(r.atende).toBe(true);
  });

  test('o quadro de cima recebe a corrente e as perdas; a demanda da NDU não muda', () => {
    const r = calcularProjeto(projetoComTrafo());
    expect(r.quadros.QDG.ib).toBeGreaterThanOrEqual(QD2(r).ib);
    expect(r.quadros.QDG.ib).toBeCloseTo(78.34, 2);
    expect(r.quadros.QDG.perdasAbaixo!.kw).toBeCloseTo(1.0222, 4);
    expect(r.perdas).toEqual(QD2(r).trafo!.perdas);
    expect(QD2(r).perdasAbaixo).toBeUndefined();
    expect(r.quadros.QDG.demanda!.demandaKw).toBeCloseTo(46, 9);
  });

  test('os passos viram equação no Word', () => {
    const r = calcularProjeto(projetoComTrafo());
    const passos = QD2(r).trafo!.passos;
    expect(passos.map((x) => x.titulo)).toEqual(['Corrente nominal do secundário', 'Corrente nominal do primário', 'Carregamento', 'Resistência', 'Reatância',
      'Perdas ativas', 'Perdas reativas', 'Queda interna']);
    for (const { formula, substituicao } of passos) for (const texto of [formula, substituicao]) expect(equacao(texto).length, texto).toBeGreaterThan(1);
  });
});

test('transformador neutro: tudo igual ao projeto sem ele, menos o trecho 2', () => {
  const cargas = [
    circuito('a', 'QDG', 'A', va(3000, 0.8)), circuito('bi', 'QDG', 'AB', va(4000)), circuito('t', 'QD2', 'ABC', va(9000, 0.85)),
    circuito('m', 'QD2', 'B', va(5000, 0.9)), circuito('f', 'QD2', 'CA', va(6000, 0.7)), circuito('n', 'QD2', 'BC', va(2000), { comNeutro: true }),
    circuito('x', 'QD3', 'C', va(2500, 0.92)),
  ];
  const com = (trafo: boolean) => calcularProjeto(projeto({
    tensaoLinha: 380, tensaoFase: 220, circuitos: cargas, origem: 'trafo-ou-gerador',
    quadros: [quadro('QDG', { alimentador: { comprimento: 20 }, reservaPct: 10 }),
      quadro('QD2', {
        paiId: 'QDG', reservaPct: 20, alimentador: { comprimento: 25 },
        ...(trafo && { transformador: transformador({ ...NEUTRO, tensaoLinha: 380, tensaoFase: 220, secundario: { comprimento: 1e-6 } }) }),
      }),
      quadro('QD3', { paiId: 'QD2', alimentador: { comprimento: 15 } })],
  }));
  const [sem, neutro] = [com(false), com(true)];
  expect(neutro.pendencias).toEqual(sem.pendencias);
  for (const [id, a] of [...Object.entries(sem.quadros), ...Object.entries(sem.circuitos)]) {
    const b = neutro.quadros[id] ?? neutro.circuitos[id];
    expect(b.ib, id).toBeCloseTo(a.ib, 9);
    expect([b.dimensionado!.secao, b.dimensionado!.in, b.dimensionado!.neutro], id).toEqual([a.dimensionado!.secao, a.dimensionado!.in, a.dimensionado!.neutro]);
    expect(b.quedaPct, id).toBeCloseTo(a.quedaPct, 9);
    expect(b.quedaAcumuladaPct, id).toBeCloseTo(a.quedaAcumuladaPct, 5);
  }
  expect(QD2(neutro).secundario!.ib).toBeCloseTo(QD2(sem).ib, 9);
});

describe('dois transformadores', () => {
  // 380 -> TR1 -> 440 -> TR2 -> 220.
  const serie = () => projeto({
    tensaoLinha: 380, tensaoFase: 220, origem: 'trafo-ou-gerador',
    quadros: [quadro('QDG'), quadro('QA', { paiId: 'QDG', transformador: transformador({ tensaoLinha: 440, tensaoFase: 254 }) }), quadro('QM', { paiId: 'QA' }),
      quadro('QB', { paiId: 'QM', transformador: transformador({ nome: 'TR2', potencia: 45, perdasVazio: 200, perdasTotais: 1000 }) })],
    circuitos: [circuito('c', 'QB', 'ABC', va(30000, 0.9)), circuito('d', 'QM', 'ABC', va(8800, 0.9))],
  });

  test('em série: tensões, perdas e queda em cada nível', () => {
    const p = serie();
    const r = calcularProjeto(p);
    expect(['QDG', 'QA', 'QM', 'QB'].map((id) => tensoesDoQuadro(p, id)!.linha)).toEqual([380, 440, 440, 220]);
    expect(['QDG', 'QA', 'QM', 'QB'].map((id) => tensoesDaEntrada(p, id)!.linha)).toEqual([380, 380, 440, 440]);
    const [ta, tb] = [r.quadros.QA.trafo!, r.quadros.QB.trafo!];
    expect(r.circuitos.c.ib).toBeCloseTo(30000 / (Math.sqrt(3) * 220), 9);
    expect(r.circuitos.d.ib).toBeCloseTo(8800 / (Math.sqrt(3) * 440), 9);
    expect(r.quadros.QB.ib).toBeCloseTo((30000 * comPerdas(30, 0.9, tb.perdas).fator) / (Math.sqrt(3) * 440), 9);
    expect(r.quadros.QA.perdasAbaixo).toEqual(tb.perdas);
    expect(r.quadros.QM.perdasAbaixo).toEqual(tb.perdas);
    expect(r.quadros.QB.perdasAbaixo).toBeUndefined();
    expect(r.quadros.QDG.perdasAbaixo!.kw).toBeCloseTo(ta.perdas.kw + tb.perdas.kw, 12);
    expect(r.perdas!.kvar).toBeCloseTo(ta.perdas.kvar + tb.perdas.kvar, 12);
    // As perdas de baixo também passam pelo TR1: a carga dele é a dos circuitos mais elas.
    expect(ta.carregamentoPct).toBeCloseTo((38.8 + Math.hypot(tb.perdas.kw, tb.perdas.kvar)) / 75 * 100, 9);
    const { QDG, QA, QM, QB } = r.quadros;
    const ateQA = QDG.quedaPct + QA.quedaPct + ta.quedaPct + QA.secundario!.quedaPct;
    expect(QM.quedaAcumuladaPct).toBeCloseTo(ateQA + QM.quedaPct, 9);
    expect(r.circuitos.c.quedaAcumuladaPct).toBeCloseTo(
      ateQA + QM.quedaPct + QB.quedaPct + tb.quedaPct + QB.secundario!.quedaPct + r.circuitos.c.quedaPct, 9);
    expect(r.pendencias).toEqual([]);
  });

  test('sob o mesmo pai: cada um com a sua tensão, e o pai com a soma', () => {
    const p = projeto({
      tensaoLinha: 380, tensaoFase: 220, origem: 'trafo-ou-gerador',
      quadros: [quadro('QDG'), quadro('QA', { paiId: 'QDG', transformador: transformador({ tensaoLinha: 440, tensaoFase: 254 }) }),
        quadro('QB', { paiId: 'QDG', transformador: transformador() })],
      circuitos: [circuito('a', 'QA', 'ABC', va(30000, 0.9)), circuito('b', 'QB', 'ABC', va(20000, 0.9)), circuito('g', 'QDG', 'ABC', va(10000, 0.9))],
    });
    const r = calcularProjeto(p);
    expect(r.circuitos.a.ib).toBeCloseTo(39.36, 2);
    expect(r.circuitos.b.ib).toBeCloseTo(52.49, 2);
    const kva = (x: { kw: number; kvar: number }) => Math.hypot(x.kw, x.kvar);
    expect(r.quadros.QDG.ib * Math.sqrt(3) * 0.38).toBeCloseTo(60 + kva(r.perdas!), 9);
    expect(r.perdas!.kw).toBeCloseTo(r.quadros.QA.trafo!.perdas.kw + r.quadros.QB.trafo!.perdas.kw, 12);
    expect(r.pendencias).toEqual([]);
  });
});

describe('desequilíbrio', () => {
  const comUmaCarga = (fases: string, potencia: number, dados = {}) => projetoComTrafo({ circuitos: [circuito('c1', 'QD2', fases, va(potencia), dados)] });

  test('uma carga entre fase e neutro: nada some no primário nem no transformador', () => {
    const r = calcularProjeto(comUmaCarga('A', 12700));
    const { trafo, secundario, ib, dimensionado } = QD2(r);
    expect(secundario!.ib).toBeCloseTo(100, 9);
    expect(trafo!.carregamentoPct).toBeCloseTo((100 / 196.824) * 100, 3);
    // 100 ÷ (√3 · 380/220) nas duas linhas, mais as perdas.
    expect(ib).toBeGreaterThan(33.426);
    expect(ib).toBeLessThan(35.5);
    // A mesma corrente nas três fases daria a mesma queda interna; no cabo do primário, entre duas linhas, 2 em vez de √3.
    const z = dimensionado!.calculo.rCorrigido * 0.03;
    expect(QD2(r).quedaPct).toBeGreaterThan((2 * 33.426 * z) / 380 * 100);
  });

  test('100 A entre duas fases, FP 1: a queda do trecho 1 é a de fase, 1,52% com 0,05 Ω', () => {
    const p = comUmaCarga('AB', 22000);
    Object.assign(p.quadros[1].transformador!, { impedancia: 0, perdasVazio: 0, perdasTotais: 0 });
    const r = calcularProjeto(p);
    const { rCorrigido } = QD2(r).dimensionado!.calculo;
    const cabo = p.cabos.find((c) => c.origem === p.quadros[1].alimentador.origemCabo && c.secao === QD2(r).dimensionado!.secao && c.arranjo.includes('trifólio'))!;
    expect(QD2(r).ib).toBeCloseTo(66.85, 2);
    // A parte da reatância fica de fora: a corrente está em fase com a tensão mais prejudicada.
    expect(cabo.x).toBeGreaterThan(0);
    expect(QD2(r).quedaPct).toBeCloseTo((1.5235 * rCorrigido * 0.03) / 0.05, 3);
  });

  test('o grupo de ligação não é pedido: vale a pior combinação com as outras cargas do quadro de cima', () => {
    // No grupo suposto, a carga da fase A do secundário entra nas linhas A e B; em outro, em C também.
    const p = projetoComTrafo({ circuitos: [circuito('c1', 'QD2', 'A', va(12700)), circuito('g', 'QDG', 'C', va(11000))] });
    const { ib, correntePorFase, avisos } = calcularProjeto(p).quadros.QDG;
    expect(Math.max(...Object.values(correntePorFase))).toBeLessThan(53);
    expect(ib).toBeGreaterThan(50 + 33.4);
    expect(avisos.join()).toContain('grupo de ligação');
    expect(calcularProjeto(projetoComTrafo()).quadros.QDG.avisos.join()).not.toContain('grupo de ligação');
  });

  test('o aviso do grupo também olha o primário: o secundário pode não mudar, e o primário mudar', () => {
    const p = projetoComTrafo({
      circuitos: [circuito('c3', 'QD3', 'A', va(1000)), circuito('c2', 'QD2', 'BC', va(12700))],
    });
    p.quadros.push(quadro('QD3', { paiId: 'QD2', transformador: transformador({ nome: 'TR2', tensaoLinha: 380, tensaoFase: 220, potencia: 45 }) }));
    const r = QD2(calcularProjeto(p));
    expect(r.ib).toBeGreaterThan(Math.max(...Object.values(r.correntePorFaseNoPrimario!)) * 1.01);
    expect(r.avisos.join()).toContain('grupo de ligação');
  });

  test('linhas com FPs diferentes: as perdas entram linha a linha, e a soma das potências ficaria abaixo', () => {
    const t = { linha: 380, fase: 220 };
    const cargas: Elemento[] = [{ corrente: 10, fases: ['A'], atraso: 0 }, { corrente: 10, fases: ['B'], atraso: 0 }, { corrente: 10, fases: ['C'], atraso: Math.acos(0.3) }];
    const perdas = { kw: 0.1, kvar: 1 };
    const kva = (Math.sqrt(3) * 380 * 10) / 1000;
    const linhas = linhasComPerdas(nasDuas(cargas), true, perdas, t);
    // Exato na fase C: 10 A com atraso acos 0,3 mais a corrente das perdas.
    const das = (1000 * Math.hypot(0.1, 1)) / (Math.sqrt(3) * 380);
    const real = Math.hypot(10 * 0.3 + das * (0.1 / Math.hypot(0.1, 1)), 10 * Math.sqrt(0.91) + das * (1 / Math.hypot(0.1, 1)));
    expect(linhas.C).toBeCloseTo(real, 9);
    const [kw, kvar] = [(kva * 2.3) / 3, (kva * Math.sqrt(0.91)) / 3];
    const deUmaVez = 10 * comPerdas(Math.hypot(kw, kvar), kw / Math.hypot(kw, kvar), perdas).fator;
    expect(deUmaVez).toBeLessThan(real * 0.97);
    // A linha sem carga leva as perdas em vazio.
    expect(linhasComPerdas(nasDuas([cargas[0]]), true, perdas, t).B).toBeCloseTo(das, 9);
  });

  test('duas fases com neutro: a queda interna é a maior das duas formas de ligar', () => {
    const interna = (fases: string, potencia: number, fp: number, comNeutro: boolean) =>
      QD2(calcularProjeto(projetoComTrafo({ circuitos: [circuito('c1', 'QD2', fases, va(potencia, fp), { comNeutro })] }))).trafo!.quedaPct;
    for (const fp of [1, 0.8, 0.5]) {
      expect(interna('AB', 20000, fp, true)).toBeGreaterThanOrEqual(interna('AB', 20000, fp, false) - 1e-9);
      expect(interna('AB', 20000, fp, true)).toBeGreaterThanOrEqual(interna('A', 10000, fp, true) - 1e-9);
    }
  });
});

describe('sem carga', () => {
  test('só reservas: nada a dimensionar, só as perdas em vazio, e nada atende', () => {
    const r = calcularProjeto(projetoComTrafo({ circuitos: [circuito('c1', 'QD2', 'ABC', [carga({ reserva: true })])] }));
    expect(naoFinitos(r)).toEqual([]);
    expect(r.atende).toBe(false);
    expect(QD2(r)).toMatchObject({ ib: 0, dimensionado: null, trafo: { carregamentoPct: 0, quedaPct: 0, perdas: { kw: 0.4, kvar: 0 } }, secundario: { dimensionado: null } });
    expect(situacaoDoQuadro(projetoComTrafo(), r, 'QD2').classe).toBe('sem');
  });

  test('só reservas no QD2 e carga no QDG: as perdas em vazio sobem', () => {
    const circuitos = [circuito('c1', 'QD2', 'ABC', [carga({ reserva: true })]), circuito('g', 'QDG', 'ABC', va(10000))];
    const r = calcularProjeto(projetoComTrafo({ circuitos }));
    expect(r.quadros.QDG.perdasAbaixo).toEqual({ kw: 0.4, kvar: 0 });
    expect(r.quadros.QDG.ib).toBeCloseTo(10400 / (Math.sqrt(3) * 380), 9);
    // Sem a placa, nem isso se sabe.
    const p = projetoComTrafo({ circuitos });
    p.quadros[1].transformador!.perdasVazio = null;
    const sem = calcularProjeto(p);
    expect(sem.quadros.QDG).toMatchObject({ ib: 0, dimensionado: null });
    expect(sem.quadros.QDG.perdasAbaixo).toBeUndefined();
    expect(sem.perdas).toBeUndefined();
  });

  test('sem circuitos, ou com fator zero em tudo', () => {
    const vazio = calcularProjeto(projetoComTrafo({ circuitos: [] }));
    expect(naoFinitos(vazio)).toEqual([]);
    expect(vazio.atende).toBe(false);
    expect(mensagens(vazio, 'QD2').join()).toContain('Quadro sem carga');
    const p = projetoComTrafo();
    p.quadros[1].ajuste = { fator: 0, motivo: 'teste', daTabela: null };
    const zero = calcularProjeto(p);
    expect(naoFinitos(zero)).toEqual([]);
    // O piso, o maior circuito, também passa pelo transformador.
    expect(QD2(zero).ib).toBeCloseTo(78.11, 2);
    expect(QD2(zero).trafo!.quedaPct).toBeCloseTo(2.07, 2);
  });
});

describe('o que não atende ou falta', () => {
  test('sobrecarga pela demanda em kVA, com a reserva', () => {
    // 45 kW com FP 1: 45 kVA no secundário, mas 48,9 kVA na demanda da NDU, com FP 0,92.
    const p = projetoComTrafo({ circuitos: [circuito('c1', 'QD2', 'ABC', va(45000))] });
    p.quadros[1].transformador!.potencia = 46;
    p.quadros[1].transformador!.perdasTotais = 1200;
    const r = calcularProjeto(p);
    expect(QD2(r).trafo!.carregamentoPct).toBeLessThan(100);
    expect(mensagens(r, 'QD2:trafo')).toEqual(['Transformador sobrecarregado: demanda de 48,91 kVA, com a reserva para crescimento, acima da potência de 46,00 kVA.']);
    expect(r.atende).toBe(false);
    expect(situacaoDoProjeto(p, r)).toEqual({ texto: 'NÃO ATENDE', naoAtendem: ['QD2:trafo'] });
    expect(situacaoDoQuadro(p, r, 'QD2')).toMatchObject({ classe: 'nao-atende', texto: 'NÃO ATENDE', onde: null }); // o que falha é o alimentador dele
    expect(situacaoDoQuadro(p, r, 'QDG').classe).toBe('nao-atende');
    p.quadros[1].transformador!.potencia = 50;
    expect(calcularProjeto(p).atende).toBe(true);
    p.quadros[1].reservaPct = 10;
    expect(calcularProjeto(p).atende).toBe(false);
  });

  test('sobrecarga por fase, com a potência sobrando', () => {
    const p = projetoComTrafo({ circuitos: [circuito('c1', 'QD2', 'A', va(30000))] });
    const r = calcularProjeto(p);
    expect(QD2(r).demanda!.demandaKva).toBeLessThan(75);
    expect(mensagens(r, 'QD2:trafo')).toEqual(['Transformador sobrecarregado: 236,22 A na fase mais carregada do secundário, acima da corrente nominal de 196,82 A.']);
    expect(situacaoDoProjeto(p, r).texto).toContain('NÃO ATENDE');
  });

  test('disjuntor do trecho 2 maior que a corrente nominal: só avisa', () => {
    const p = projetoComTrafo();
    p.quadros[1].transformador!.potencia = 55;
    const r = calcularProjeto(p);
    expect(QD2(r).trafo!.avisos[0]).toContain('160 A depois do transformador é maior que a corrente nominal do secundário, de 144,34 A');
    expect(r.atende).toBe(true);
    expect(QD2(calcularProjeto(projetoComTrafo())).trafo!.avisos).toHaveLength(3);
  });

  test.each([
    ['fora de √3', { tensaoLinha: 220, tensaoFase: 220 }, '√3'], ['em branco', { tensaoFase: null }, 'nforme as tensões'],
    ['acima de 1000 V', { tensaoLinha: 1732, tensaoFase: 1000 }, 'até 1000 V'],
  ])('tensão do secundário %s: nada abaixo nem acima é calculado', (_, dados, texto) => {
    const p = projetoComTrafo();
    Object.assign(p.quadros[1].transformador!, dados);
    p.circuitos.push(circuito('g', 'QDG', 'A', va(1000)));
    const r = calcularProjeto(p);
    expect(mensagens(r, 'QD2:trafo').join()).toContain(texto);
    expect(tensoesDoQuadro(p, 'QD2')).toBeNull();
    for (const x of [r.quadros.QDG, QD2(r), QD2(r).secundario!, r.circuitos.c1]) {
      expect(x).toMatchObject({ ib: 0, dimensionado: null });
      expect(x.pendencias.length).toBeGreaterThan(0);
    }
    // O circuito do quadro de cima tem a tensão dele.
    expect(r.circuitos.g.ib).toBeCloseTo(1000 / 220, 9);
    expect(naoFinitos(r)).toEqual([]);
  });

  test.each(['potencia', 'impedancia', 'perdasVazio', 'perdasTotais'] as const)('sem %s: pendentes o transformador, os trechos e o quadro de cima', (campo) => {
    const p = projetoComTrafo();
    p.quadros[1].transformador![campo] = null;
    const r = calcularProjeto(p);
    expect(mensagens(r, 'QD2:trafo')).toHaveLength(1);
    for (const id of ['QDG', 'QD2']) {
      expect(r.quadros[id]).toMatchObject({ ib: 0, dimensionado: null });
      expect(mensagens(r, id).length).toBeGreaterThan(0);
    }
    // A corrente do secundário não depende da placa, mas a queda acumulada, sim.
    expect(QD2(r).secundario!.ib).toBeCloseTo(131.22, 2);
    expect(QD2(r).secundario!.quedaAcumuladaPct).toBe(0);
    expect(mensagens(r, 'QD2:secundario').join()).toContain('Queda acumulada não calculada');
    expect(mensagens(r, 'c1').join()).toContain('Queda acumulada não calculada');
    expect(situacaoDoProjeto(p, r).texto).toBe('COM PENDÊNCIAS');
    expect(situacaoDoQuadro(p, r, 'QD2').classe).toBe('pendente');
    expect(naoFinitos(r)).toEqual([]);
  });

  test('autotransformador em triângulo, ligação ou tipo que não existem', () => {
    for (const dados of [{ tipo: 'auto' }, { ligacao: 'x' }, { tipo: 'x' }]) {
      const p = projetoComTrafo();
      Object.assign(p.quadros[1].transformador!, dados);
      const r = calcularProjeto(p);
      expect(mensagens(r, 'QD2:trafo')).toHaveLength(1);
      expect(r.quadros.QDG.dimensionado).toBeNull();
    }
    const p = projetoComTrafo();
    (p.quadros[1] as { transformador: unknown }).transformador = null;
    expect(mensagens(calcularProjeto(p), 'QD2:trafo').length).toBeGreaterThan(4);
    expect(calcularProjeto(p).atende).toBe(false);
  });

  test('recomeçar sem motivo: pendência do projeto, e a queda soma desde a origem', () => {
    const r = calcularProjeto(projetoComTrafo({ recomecarNoTransformador: { motivo: ' ' } }));
    expect(mensagens(r, null)).toHaveLength(1);
    expect(r.atende).toBe(false);
    expect(QD2(r).secundario!.quedaAcumuladaPct).toBeGreaterThan(3);
    // Sem transformador, a opção não diz nada.
    const sem = projeto({ circuitos: [circuito('c', 'QDG', 'A', va(1000))] });
    expect(calcularProjeto({ ...sem, recomecarNoTransformador: { motivo: '' } })).toEqual(calcularProjeto(sem));
  });

  test('com recomeço, o primário continua sujeito ao total, e o circuito a 4%', () => {
    const p = projetoComTrafo({ recomecarNoTransformador: { motivo: 'tap' } });
    Object.assign(p.quadros[1].alimentador, { comprimento: 200, secao: 25 });
    const r = calcularProjeto(p);
    expect(mensagens(r, 'QD2').join()).toContain('Queda acumulada de');
    expect(situacaoDoProjeto(p, r).naoAtendem).toEqual(['QD2']);
    expect(r.circuitos.c1.dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda percentual')!.limite).toBe(QUEDA_TERMINAL);
  });

  test('circuito sem fases, ou só com fases repetidas, abaixo do transformador: pendente, sem exceção', () => {
    for (const fases of ['', 'AA', 'AAB']) {
      const r = calcularProjeto(projetoComTrafo({ circuitos: [circuito('c1', 'QD2', fases, va(1000)), circuito('c2', 'QD2', 'A', va(1000))] }));
      expect(r.quadros.QDG.dimensionado).toBeNull();
      expect(QD2(r).trafo!.carregamentoPct).toBe(0);
      expect(naoFinitos(r)).toEqual([]);
    }
  });
});

describe('meta de queda dos alimentadores', () => {
  const metas = (dados: Partial<Projeto>) => {
    const p = projetoComTrafo({ origem: 'trafo-ou-gerador', ...dados });
    const r = calcularProjeto(p);
    const meta = (x: { dimensionado: ResultadoProjeto['quadros'][string]['dimensionado'] }) =>
      x.dimensionado!.calculo.passos.find((passo) => passo.titulo === 'Queda percentual')!.limite!;
    return { r, metas: [meta(r.quadros.QDG), meta(QD2(r)), meta(QD2(r).secundario!)] };
  };

  test('somando tudo, desconta a queda interna e reparte pelos três trechos', () => {
    const { r, metas: [a, b, c] } = metas({});
    expect(a + b + c).toBeCloseTo(3 - QD2(r).trafo!.quedaPct, 9);
    expect(b / a).toBeCloseTo(6, 9);
  });

  test('com recomeço, separada antes e depois do transformador', () => {
    const { metas: [a, b, c] } = metas({ recomecarNoTransformador: { motivo: 'tap' }, quedaInicialPct: 1 });
    expect(a + b).toBeCloseTo(2, 9);
    expect(c).toBeCloseTo(3, 9);
  });

  test('a queda interna que não deixa meta é dita', () => {
    expect(QD2(calcularProjeto(projetoComTrafo())).avisos.join()).toContain('a queda interna dos transformadores do caminho, de 2,07%, já consome toda a meta');
  });
});

describe('trecho 2 como qualquer trecho', () => {
  test('conta no eletroduto e espera os vizinhos', () => {
    const p = projetoComTrafo();
    Object.assign(p.quadros[1].transformador!.secundario, { eletroduto: 'E1', circuitosInformados: null });
    Object.assign(p.circuitos[0].trecho, { eletroduto: 'e 1', circuitosInformados: null });
    expect(QD2(calcularProjeto(p)).secundario!.circuitosNoEletroduto).toBe(2);
    p.circuitos[0].trecho.comprimento = null;
    const r = calcularProjeto(p);
    expect(QD2(r).secundario!.dimensionado).toBeNull();
    expect(mensagens(r, 'QD2:secundario').join()).toContain('Espera QD2, Circuito');
    expect(QD2(r).dimensionado!.atende).toBe(true);
  });

  test('a falta de um dado no trecho 2 é dele, e o que está abaixo espera', () => {
    const p = projetoComTrafo();
    p.quadros[1].transformador!.secundario.comprimento = null;
    const r = calcularProjeto(p);
    expect(mensagens(r, 'QD2:secundario').join()).toContain('Informe o comprimento');
    expect(mensagens(r, 'c1').join()).toContain('Queda acumulada não calculada');
    expect(mensagens(r, 'QD2')).toEqual([]);
    expect(r.quadros.QDG.avisos.join()).toContain('falta o comprimento do alimentador de QD2, depois do transformador');
  });

  test('geral, barramento, nomes, avisos e identificações', () => {
    const p = projetoComTrafo();
    p.quadros[1].geral = { corrente: 100 };
    p.quadros[1].unifilar = { barramento: 125, dps: null, reservas: null, entrada: '' };
    const r = calcularProjeto(p);
    expect(geralDoQuadro(p.quadros[1], QD2(r))).toBeNull();
    expect(avisoDoBarramento(p.quadros[1], r)).toBe('Barramento de 125 A menor que o disjuntor depois do transformador, de 160 A.');
    expect(['QD2', 'QD2:trafo', 'QD2:secundario'].map((id) => nomeDoAlvo(p, id)))
      .toEqual(['Quadro QD2', 'Quadro QD2, transformador TR1', 'Quadro QD2, depois do transformador']);
    expect(avisosDo(p, r).filter((x) => x.alvoId === 'QD2:trafo')).toHaveLength(3);
    p.circuitos[0].id = 'QD2:trafo';
    expect(calcularProjeto(p).erros.map((e) => e.campo)).toEqual(['ids']);
  });

  test('sem neutro no triângulo-estrela; com neutro em estrela-estrela e no autotransformador', () => {
    const p = projetoComTrafo();
    p.quadros[1].alimentador.neutroCarregado = true;
    const iz = QD2(calcularProjeto(p)).dimensionado!.iz;
    expect(iz).toBe(89);
    for (const dados of [{ ligacao: 'estrela-estrela' }, { tipo: 'auto', ligacao: 'estrela-estrela' }]) {
      const outro = projetoComTrafo();
      Object.assign(outro.quadros[1].transformador!, dados);
      const r = calcularProjeto(outro);
      expect(QD2(r).dimensionado).toMatchObject({ secao: 25, neutro: 25 });
      expect(QD2(r).ib).toBeCloseTo(78.11, 2);
    }
  });
});

test('dados gerais errados: o transformador e o trecho 2 também saem sem resultado', () => {
  const r = calcularProjeto(projetoComTrafo({ tensaoLinha: 380, tensaoFase: 127 }));
  expect(QD2(r)).toMatchObject({ trafo: { passos: [], quedaPct: 0 }, secundario: { dimensionado: null } });
  expect(mensagens(r, 'QD2:trafo')).toHaveLength(1);
});

test('o lugar de um dado do transformador num estudo recusado', () => {
  const estudo = { projeto: projetoComTrafo() };
  const lugar = (campo: string) => ondeNoEstudo(estudo, `projeto.quadros[1].transformador.${campo}`);
  expect(lugar('potencia')).toBe('quadro 2 “QD2”, transformador: potência');
  expect(lugar('secundario.comprimento')).toBe('quadro 2 “QD2”, depois do transformador: comprimento');
});

describe('perdas dos transformadores abaixo', () => {
  const FATOR = (fator: number) => ({ fator, motivo: 'medição', daTabela: null });

  test('o maior circuito ligado sozinho também leva as perdas: o disjuntor não fica no limite', () => {
    const p = projetoComTrafo({ circuitos: [circuito('m', 'QDG', 'ABC', va(63 * Math.sqrt(3) * 380)), circuito('c1', 'QD2', 'ABC', va(2000))] });
    p.quadros[0].ajuste = FATOR(0.7);
    const { QDG } = calcularProjeto(p).quadros;
    expect(QDG.ib).toBeCloseTo(63 + 400 / (Math.sqrt(3) * 380), 1);
    expect(QDG.dimensionado!.in).toBeGreaterThan(63);
  });

  test('o maior circuito mais as perdas de outro transformador passam da potência: sobrecarga', () => {
    const p = projetoComTrafo({ circuitos: [circuito('m', 'QD2', 'ABC', va(74900)), circuito('r', 'QB', 'ABC', [carga({ reserva: true })])] });
    p.quadros[1].ajuste = FATOR(0.8);
    p.quadros.push(quadro('QB', { paiId: 'QD2', transformador: transformador({ potencia: 45, perdasVazio: 250, perdasTotais: 1000 }) }));
    const r = calcularProjeto(p);
    expect(QD2(r).trafo!.carregamentoPct).toBeCloseTo((75.15 / 75) * 100, 6);
    expect(mensagens(r, 'QD2:trafo').join()).toContain('Transformador sobrecarregado: ');
    expect(r.atende).toBe(false);
  });

  test('com reserva ou fator maior no quadro de cima, as perdas são as do carregamento que ele supõe', () => {
    const p = projetoComTrafo({ circuitos: [circuito('c1', 'QD2', 'ABC', va(60000, 0.92))] });
    p.quadros[0].reservaPct = 25;
    const r = calcularProjeto(p);
    // Exato, com os ângulos: 118,08 A. No barramento, as cargas e as perdas se somam sem eles.
    const kvar = Math.sqrt(4 ** 2 - (1400 / 750) ** 2) * 0.75;
    const exata = Math.hypot(75 * 0.92 + 1.8, 75 * Math.sqrt(1 - 0.92 ** 2) + kvar) / (Math.sqrt(3) * 0.38);
    expect(exata).toBeCloseTo(118.08, 1);
    expect(r.quadros.QDG.ib).toBeGreaterThanOrEqual(exata);
    expect(r.quadros.QDG.ib).toBeCloseTo((75 + Math.hypot(1.8, kvar)) / (Math.sqrt(3) * 0.38), 9);
    // A placa inteira: 1,8 kW. O transformador, com a demanda do quadro dele, fica com as suas.
    expect(r.quadros.QDG.perdasAbaixo!.kw).toBeCloseTo(1.8, 9);
    expect(QD2(r).trafo!.perdas.kw).toBeCloseTo(0.4 + 1.4 * 0.64, 9);
    // Menor em cima: valem as dele.
    p.quadros[0].reservaPct = 0;
    p.quadros[0].ajuste = FATOR(0.5);
    const menor = calcularProjeto(p);
    expect(menor.quadros.QDG.perdasAbaixo).toEqual(QD2(menor).trafo!.perdas);
  });
});

describe('corrente do primário por fase', () => {
  test('com carga equilibrada, a de projeto nas três; só com transformador', () => {
    const r = calcularProjeto(projetoComTrafo());
    for (const i of Object.values(QD2(r).correntePorFaseNoPrimario!)) expect(i).toBeCloseTo(QD2(r).ib, 9);
    expect(r.quadros.QDG).not.toHaveProperty('correntePorFaseNoPrimario');
  });

  test('uma carga na fase A do secundário: duas linhas do primário, e a outra só com as perdas', () => {
    const r = calcularProjeto(projetoComTrafo({ circuitos: [circuito('c1', 'QD2', 'A', va(12700))] }));
    const { A, B, C } = QD2(r).correntePorFaseNoPrimario!;
    expect(A).toBeCloseTo(B, 9);
    expect(Math.max(A, B, C)).toBeCloseTo(QD2(r).ib, 9);
    expect(A).toBeGreaterThan(12700 / 380);
    const { kw, kvar } = QD2(r).trafo!.perdas;
    expect(C).toBeCloseTo((1000 * Math.hypot(kw, kvar)) / (Math.sqrt(3) * 380), 9);
  });
});

describe('avisos dos dados do transformador', () => {
  const avisos = (dados: Partial<Transformador>, mudar: (p: Projeto) => void = () => {}) => {
    const p = projetoComTrafo();
    Object.assign(p.quadros[1].transformador!, dados);
    mudar(p);
    const r = calcularProjeto(p);
    return { texto: QD2(r).trafo!.avisos.join('\n'), pendencias: r.pendencias };
  };

  test('perdas que parecem estar em kW, impedância zero e tensões iguais: avisam e não reprovam', () => {
    const perdas = avisos({ perdasVazio: 0.4, perdasTotais: 1.8 });
    expect(perdas.texto).toContain('confira se as perdas estão em W');
    expect(perdas.pendencias).toEqual([]);
    expect(avisos({ perdasTotais: 225, perdasVazio: 100 }).texto).not.toContain('estão em W');
    expect(avisos({ impedancia: 0, perdasVazio: 400, perdasTotais: 400 }).texto).toContain('Impedância de 0%');
    expect(avisos({ tensaoLinha: 380, tensaoFase: 220 }).texto).toContain('A tensão é a mesma nos dois lados, 380 V');
    expect(avisos({}).texto).not.toMatch(/estão em W|Impedância de 0|mesma nos dois lados/);
  });

  test('o quadro muda para baixo de outro com a tensão do secundário dele: avisa', () => {
    const mudado = avisos({}, (p) => {
      p.quadros.push(quadro('QX', { paiId: 'QDG', transformador: transformador() }));
      p.quadros[1].paiId = 'QX';
    });
    expect(mudado.texto).toContain('A tensão é a mesma nos dois lados, 220 V');
  });
});

test('sugestão de fases que melhora o secundário e piora o primário: fica como está', () => {
  const cargas: [string, number, number][] = [
    ['BC', 4327, 0.67],
    ['AB', 5363, 0.55],
    ['C', 3896, 0.74],
    ['A', 5250, 0.99],
    ['AB', 4752, 0.76],
    ['CA', 5309, 0.79],
    ['C', 2252, 0.68],
    ['B', 2979, 0.96],
  ];
  const p = projetoComTrafo({ circuitos: cargas.map(([fases, potencia, fp], i) => circuito(`c${i}`, i % 3 ? 'QD2' : 'QB', fases, va(potencia, fp))) });
  p.quadros.push({ ...structuredClone(p.quadros[1]), id: 'QB', nome: 'QB', paiId: 'QD2' });
  const s = sugerirFases(p, 'QD2');
  expect(p.circuitos.filter((c) => s[c.id] && s[c.id].join() !== c.fases.join())).toEqual([]);
});

test('sugestão de fases no quadro do transformador: não aumenta a corrente do primário', () => {
  let [r, trocas] = [12345, 0];
  const n = () => (r = (r * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) {
    const p = projetoComTrafo({ circuitos: Array.from({ length: 2 + Math.floor(n() * 6) }, (_, k) =>
      circuito(`c${k}`, 'QD2', ['A', 'B', 'C', 'AB', 'BC', 'CA'][Math.floor(n() * 6)], va(500 + 6000 * n(), 0.5 + 0.5 * n()))) });
    const s = sugerirFases(p, 'QD2');
    if (p.circuitos.some((c) => c.fases.join() !== s[c.id].join())) trocas++;
    const antes = QD2(calcularProjeto(p));
    const depois = QD2(calcularProjeto({ ...p, circuitos: p.circuitos.map((c) => ({ ...c, fases: s[c.id] })) }));
    expect(depois.ib, `${i}`).toBeLessThanOrEqual(antes.ib * (1 + 1e-9));
  }
  expect(trocas).toBeGreaterThan(20);
});

test('sugestão de fases: um transformador incompleto só impede os quadros acima dele e o dele', () => {
  const p = projetoComTrafo({ circuitos: ['QDG', 'QD2', 'QX'].flatMap((q) => [1, 2, 3].map((i) => circuito(`${q}${i}`, q, 'A', va(2000)))) });
  p.quadros.push(quadro('QX', { paiId: 'QDG' }));
  p.quadros[1].transformador!.potencia = null;
  expect(['QDG', 'QD2', 'QX'].map((id) => trafoIncompleto(p, id)?.id)).toEqual(['QD2', 'QD2', undefined]);
  expect(proporFases(p, 'QX')!.mudancas).toHaveLength(2);
  expect(proporFases(p, 'QDG')).toBeNull();
  expect(sugerirFases(p, 'QD2')).toEqual({ QD21: ['A'], QD22: ['A'], QD23: ['A'] });
});

test('sugestão de fases no quadro de cima: não conta com o grupo de ligação', () => {
  const p = projetoComTrafo({ circuitos: [circuito('c1', 'QD2', 'A', va(20000)), circuito('x', 'QDG', 'A', va(2000)), circuito('y', 'QDG', 'A', va(1900))] });
  const s = sugerirFases(p, 'QDG');
  const q = { ...p, circuitos: p.circuitos.map((c) => ({ ...c, fases: s[c.id] ?? c.fases })) };
  expect(calcularProjeto(q).quadros.QDG.ib).toBeLessThanOrEqual(calcularProjeto(p).quadros.QDG.ib);
  p.quadros[1].transformador!.potencia = null;
  expect(sugerirFases(p, 'QDG')).toEqual({ x: ['A'], y: ['A'] });
});

describe('campo por terminar', () => {
  test.each(['tensaoLinha', 'tensaoFase', 'potencia', 'impedancia', 'perdasVazio', 'perdasTotais'])('%s do transformador: tudo o que depende espera', (campo) => {
    const p = projetoComTrafo();
    const r = calcularComRascunhos(p, { 'QD2:trafo': { [campo]: '1,' } });
    expect(mensagens(r, 'QD2:trafo').filter((m) => m.includes('“1,” não é um número claro'))).toHaveLength(1);
    expect(QD2(r).trafo!.pendencias).toHaveLength(1);
    for (const x of [r.quadros.QDG, QD2(r), QD2(r).secundario!, r.circuitos.c1]) {
      expect(x.dimensionado?.atende && !x.pendencias.length).toBeFalsy();
      expect(x.pendencias.join()).toContain('Espera o campo por terminar em Quadro QD2, transformador TR1.');
    }
    expect(r.atende).toBe(false);
    expect(naoFinitos({ ...r, guardado: null })).toEqual([]);
  });

  test('comprimento do trecho 2: ele e o que está abaixo; os de cima, não', () => {
    const r = calcularComRascunhos(projetoComTrafo(), { 'QD2:secundario': { comprimento: '5,' } });
    expect(QD2(r).secundario!.dimensionado).toBeNull();
    expect(r.circuitos.c1.pendencias.join()).toContain('Espera o campo por terminar em Quadro QD2, depois do transformador.');
    expect(QD2(r)).toMatchObject({ pendencias: [], dimensionado: { atende: true } });
    expect(mensagens(r, 'c1').join()).toContain('Esperam o campo por terminar em Quadro QD2, depois do transformador: 1 circuito.');
  });

  test('sobras de um transformador que já não existe não prendem nada', () => {
    const p = projetoComTrafo();
    delete p.quadros[1].transformador;
    p.origem = 'trafo-ou-gerador';
    const r = calcularComRascunhos(p, { 'QD2:trafo': { potencia: '7,' }, 'QD2:secundario': { comprimento: '5,' } });
    expect(r.pendencias).toEqual([]);
  });
});

// Como em rascunhos.propriedade.test.ts: o que aparece como ATENDE não depende do campo que falta.
test('o que atende com um dado do transformador ou do trecho 2 em falta, ou por terminar, atende igual com qualquer valor dele', () => {
  const projetos = (['triangulo-estrela', 'estrela-estrela'] as const).flatMap((ligacao) => [false, true].map((recomecar) => projeto({
    tensaoLinha: 380, tensaoFase: 220, origem: 'trafo-ou-gerador', ...(recomecar && { recomecarNoTransformador: { motivo: 'tap' } }),
    quadros: [quadro('QDG'), quadro('QD2', { paiId: 'QDG', transformador: transformador({ ligacao, secundario: { eletroduto: 'E1', circuitosInformados: null } }) }),
      quadro('QD3', { paiId: 'QD2' }), quadro('QD4', { paiId: 'QDG' }), quadro('OUTRO')],
    circuitos: [circuito('c2', 'QD2', 'A', va(9000, 0.8)), circuito('c3', 'QD3', 'AB', va(9000)), circuito('c4', 'QD4', 'ABC', va(9000)),
      circuito('cg', 'QDG', 'C', va(3000)), circuito('co', 'OUTRO', 'B', va(3000)),
      circuito('ce', 'OUTRO', 'B', va(3000), { trecho: { eletroduto: 'E1', circuitosInformados: null } })],
  })));
  type Campo = [string, string, (number | null)[], (p: Projeto, v: number | null) => void];
  const doTrafo = (campo: 'tensaoFase' | 'potencia' | 'impedancia' | 'perdasVazio' | 'perdasTotais', valores: number[]): Campo =>
    ['QD2:trafo', campo, valores, (p, v) => { p.quadros[1].transformador![campo] = v; }];
  const doTrecho = (campo: 'comprimento', valores: number[]): Campo =>
    ['QD2:secundario', campo, valores, (p, v) => { (p.quadros[1].transformador!.secundario as Trecho)[campo] = v; }];
  const campos = [doTrafo('potencia', [20, 45, 300]), doTrafo('impedancia', [2.5, 9]), doTrafo('perdasVazio', [0, 1700]), doTrafo('perdasTotais', [400, 2900]),
    doTrafo('tensaoFase', [126.5, 128]), doTrecho('comprimento', [1, 60, 300])];
  const resumo = (r: ResultadoProjeto) => new Map([
    ...Object.entries(r.quadros).flatMap(([id, x]) => [[id, x], ...(x.secundario ? [[`${id}:secundario`, x.secundario]] : [])] as [string, typeof x][]), ...Object.entries(r.circuitos),
  ].map(([id, { ib, dimensionado: d, pendencias }]) => [id, { atende: d?.atende === true && !pendencias.length, dados: [ib, d?.secao, d?.in, d?.atende] }]));
  let conferidos = 0;
  for (const p of projetos) {
    for (const [alvo, campo, valores, gravar] of campos) {
      const semDado = structuredClone(p);
      gravar(semDado, null);
      for (const r of [calcularProjeto(semDado), calcularComRascunhos(p, { [alvo]: { [campo]: '1,' } })]) {
        const antes = [...resumo(r)].filter(([, x]) => x.atende);
        for (const v of valores) {
          const completo = structuredClone(p);
          gravar(completo, v);
          const fim = resumo(calcularProjeto(completo));
          for (const [id, { dados }] of antes) {
            conferidos++;
            expect(fim.get(id)!.dados, `${campo} = ${v}: ${id}`).toEqual(dados);
          }
        }
      }
    }
  }
  expect(conferidos).toBeGreaterThan(50);
});

describe('o que a tela precisa saber de cada mensagem', () => {
  test('na linha do quadro de cima, o que é do transformador e do trecho 2 diz de onde vem, e nada igual se perde', () => {
    const p = projetoComTrafo();
    p.quadros[1].alimentador.comprimento = null;
    p.quadros[1].transformador!.secundario.comprimento = null;
    p.quadros[1].transformador!.potencia = null;
    const [linha] = linhasDosQuadrosAbaixo(p, calcularProjeto(p), 'QDG', {});
    const doComprimento = linha.pendencias.filter((m) => m.includes('Informe o comprimento'));
    expect(doComprimento).toHaveLength(2);
    expect(doComprimento[1]).toBe(`Depois do transformador: ${doComprimento[0]}`);
    expect(linha.pendencias.join('\n')).toContain('Transformador TR1: Informe a potência');
  });

  test('o que é do quadro inteiro vem à parte do que é do trecho 1', () => {
    const p = projetoComTrafo();
    p.quadros[1].alimentador.comprimento = null;
    p.quadros[1].reservaPct = NaN;
    const r = QD2(calcularProjeto(p));
    expect(r.doQuadroTodo).toContain('Informe a reserva para crescimento, em %, zero ou maior.');
    expect(r.doQuadroTodo!.join()).not.toContain('comprimento');
    const semCarga = QD2(calcularProjeto(projetoComTrafo({ circuitos: [] })));
    expect(semCarga.doQuadroTodo).toContain('Quadro sem carga: lance os circuitos dele.');
    const digitando = QD2(calcularComRascunhos(projetoComTrafo(), { QD2: { reservaPct: '1,', comprimento: '3,' } }));
    expect(digitando.doQuadroTodo!.join()).toContain('Reserva');
    expect(digitando.doQuadroTodo!.join()).not.toContain('Comprimento');
    const [dono] = projetoComTrafo().quadros;
    expect(calcularProjeto(projetoComTrafo()).quadros[dono.id].doQuadroTodo).toBeUndefined();
  });

  test('sem transformador, a tensão não vai ao lado de nome nenhum, nem com a do projeto por terminar', () => {
    const p = projetoComTrafo();
    delete p.quadros[1].transformador;
    for (const rascunhos of [{}, { projeto: { tensaoLinha: '3x', tensaoFase: '' } }] as Record<string, Record<string, string>>[]) {
      expect(p.quadros.map((q) => tensoesAoLado(p, rascunhos)(q.id))).toEqual(['', '']);
    }
  });
});

describe('a causa do Ib, dita pelo cálculo', () => {
  const causas = (mudar: (p: Projeto) => void) => {
    const p = projetoComTrafo();
    mudar(p);
    const r = calcularProjeto(p);
    return { qdg: r.quadros.QDG, qd2: r.quadros.QD2 };
  };
  const comFator = (p: Projeto) => {
    Object.assign(p.quadros[1].transformador!, { ligacao: 'estrela-estrela' });
    p.quadros[1].ajuste = { fator: 0.5, motivo: 'Medição', daTabela: null };
  };

  test.each(['isolador', 'auto'] as const)('estrela-estrela (%s) com fator 0,5: o circuito sozinho, e nunca o grupo', (tipo) => {
    const { qdg, qd2 } = causas((p) => { comFator(p); p.quadros[1].transformador!.tipo = tipo; });
    expect(qd2.causaDoIbNoPrimario).toEqual({ tipo: 'circuito', id: 'c1', sozinho: true });
    expect(qd2.causaDoIb).toEqual({ tipo: 'circuito', id: 'c1', sozinho: false });
    expect(qdg.causaDoIb!.tipo).not.toBe('grupo');
  });

  test('um circuito do quadro de cima, somado às perdas, é a causa lá, com o nome', () => {
    const { qdg } = causas((p) => { p.circuitos.push(circuito('g', 'QDG', 'ABC', va(90000))); p.quadros[0].ajuste = { fator: 0.2, motivo: 'Medição', daTabela: null }; });
    expect(qdg.causaDoIb).toEqual({ tipo: 'circuito', id: 'g', sozinho: true });
  });

  test('triângulo-estrela com o aviso de grupo: a causa é o grupo', () => {
    const { qdg } = causas((p) => { p.circuitos = [circuito('c1', 'QD2', 'A', va(12700)), circuito('g', 'QDG', 'C', va(11000))]; });
    expect(qdg.causaDoIb).toEqual({ tipo: 'grupo' });
    expect(qdg.avisos.join()).toContain('grupo de ligação');
  });

  test('sem nada acima das fases, é a demanda; sem transformador no quadro nem abaixo, nada se diz', () => {
    const { qd2 } = causas((p) => { p.circuitos = [circuito('c1', 'QD2', 'ABC', va(20000)), circuito('c2', 'QD2', 'ABC', va(20000))]; });
    expect(qd2.causaDoIb).toEqual({ tipo: 'demanda' });
    const sem = causas((p) => { delete p.quadros[1].transformador; });
    expect(sem.qdg).not.toHaveProperty('causaDoIb');
  });
});

test('sem o resultado do projeto, o campo por terminar do quadro inteiro ainda fica à parte, e só com transformador', () => {
  const p = projetoComTrafo({ quedaInicialPct: -1 });
  expect(calcularComRascunhos(p, { QD2: { reservaPct: '1,' } }).quadros.QD2.doQuadroTodo!.join()).toContain('Reserva');
  delete p.quadros[1].transformador;
  expect(calcularComRascunhos(p, { QD2: { reservaPct: '1,' } }).quadros.QD2).not.toHaveProperty('doQuadroTodo');
});
