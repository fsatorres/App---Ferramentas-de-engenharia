// Transformador dentro de um circuito, antes da carga. Dados fictícios.
import { carga, circuito, monofasico, projeto, quadro, trafoDaCarga, transformador } from '../../testes/quadros';
import { equacao } from '../../relatorio/equacao';
import { calcularProjeto, resultadoDoAlvo, type ResultadoProjeto } from './calculo';
import { sugerirFases } from './fases';
import { alvoDoSecundario, alvoDoTrafo, nomeDoAlvo, tensaoDaCarga, trechosDoProjeto, type Circuito, type Projeto, type TrafoDaCarga, type Trecho } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { situacaoDoCircuito, situacaoDoProjeto } from './resumo';
import { sanear } from './sanear';
import { correnteNominalDe } from './transformador';

const REDE = { tensaoLinha: 380, tensaoFase: 220 };
type Dados = Partial<Omit<Circuito, 'trecho'>> & { trecho?: Partial<Trecho> };
const tri = (dados: Dados = {}, trafo: Parameters<typeof trafoDaCarga>[0] = {}, id = 'c1', quadroId = 'QDG') =>
  circuito(id, quadroId, 'ABC', [carga({ id: `k-${id}`, potencia: 10000, fp: 0.92 })], { comNeutro: false, transformador: trafoDaCarga(trafo), ...dados });
const mono = (fases = 'AB', dados: Dados = {}, trafo: Parameters<typeof trafoDaCarga>[0] = {}, id = 'c1', quadroId = 'QDG') =>
  circuito(id, quadroId, fases, [carga({ id: `k-${id}`, potencia: 2000 })], { transformador: monofasico(trafo), ...dados });
const com = (circuitos: Circuito[], dados: Partial<Projeto> = {}) => projeto({ ...REDE, circuitos, ...dados });
const mensagens = (r: ResultadoProjeto, alvoId: string | null) => r.pendencias.filter((x) => x.alvoId === alvoId).map((x) => x.mensagem);
const doTrafo = (c: Circuito) => mensagens(calcularProjeto(com([c])), alvoDoTrafo(c.id));

function naoFinitos(valor: unknown, caminho = ''): string[] {
  if (typeof valor === 'number') return Number.isFinite(valor) ? [] : [caminho];
  if (!valor || typeof valor !== 'object') return typeof valor === 'string' && /NaN|∞|Infinity|undefined/.test(valor) ? [caminho] : [];
  return Object.entries(valor).flatMap(([k, v]) => naoFinitos(v, `${caminho}.${k}`));
}

describe('os dois exemplos', () => {
  test.each([
    ['trifásico', tri(), [22.79, 39.36], 72.46, 28.53, [0.2838, 0.2559], 17.06, 2.48],
    ['monofásico', mono(), [7.89, 13.64], 66.67, 9.09, [0.07, 0.0353], 5.45, 2],
  ] as const)('%s', (_, c, [in1, in2], carregamento, ib2, [kw, kvar], ib1, interna) => {
    const r = calcularProjeto(com([c]));
    const x = r.circuitos.c1;
    expect(x.trafo!.correnteNominalPrimario).toBeCloseTo(in1, 2);
    expect(x.trafo!.correnteNominalSecundario).toBeCloseTo(in2, 2);
    expect(x.trafo!.carregamentoPct).toBeCloseTo(carregamento, 2);
    expect(x.secundario!.ib).toBeCloseTo(ib2, 2);
    expect(x.trafo!.perdas.kw).toBeCloseTo(kw, 4);
    expect(x.trafo!.perdas.kvar).toBeCloseTo(kvar, 4);
    expect(x.ib).toBeCloseTo(ib1, 2);
    expect(x.trafo!.quedaPct).toBeCloseTo(interna, 2);
    expect(r).toMatchObject({ atende: true, pendencias: [] });
    // A soma dos três, e a acumulada em cada ponto.
    expect(x.quedaTotalPct).toBeCloseTo(x.quedaPct + x.trafo!.quedaPct + x.secundario!.quedaPct, 9);
    const antes = r.quadros.QDG.quedaAcumuladaPct;
    expect(x.quedaAcumuladaPct).toBeCloseTo(antes + x.quedaPct, 9);
    expect(x.trafo!.quedaAcumuladaPct).toBeCloseTo(antes + x.quedaPct + x.trafo!.quedaPct, 9);
    expect(x.secundario!.quedaAcumuladaPct).toBeCloseTo(antes + x.quedaTotalPct!, 9);
    // As perdas entram uma vez só: na corrente, nos totais e na fase certa.
    expect(r.quadros.QDG.ib).toBeCloseTo(x.ib, 9);
    expect(r.quadros.QDG.perdasAbaixo).toEqual(x.trafo!.perdas);
    expect(r.perdas).toEqual(x.trafo!.perdas);
    expect(naoFinitos(r)).toEqual([]);
    for (const { formula, substituicao } of x.trafo!.passos) for (const texto of [formula, substituicao]) expect(equacao(texto).length, texto).toBeGreaterThan(1);
    expect(x.trafo!.passos.at(-1)).toMatchObject({ titulo: 'Queda interna', valor: x.trafo!.quedaPct });
  });

  test('FP do trecho 1 e do alimentador com as perdas; o do trecho 2, o da carga', () => {
    const r = calcularProjeto(com([tri()]));
    const fpDe = (passos: { substituicao?: string }[]) => passos.map((x) => x.substituicao).join();
    const { ib, dimensionado } = r.circuitos.c1;
    const s = (Math.sqrt(3) * 380 * ib) / 1000;
    expect(fpDe(dimensionado!.calculo.passos)).toContain((10.2838 / s).toFixed(4).replace('.', ','));
    expect(fpDe(r.circuitos.c1.secundario!.dimensionado!.calculo.passos)).toContain('· 0,92 +');
  });

  test('corrente nominal pela ligação', () => {
    expect(correnteNominalDe(3, { linha: 220, fase: 220 }, 'monofasico')).toBeCloseTo(13.64, 2);
    expect(correnteNominalDe(15, { linha: 220, fase: 127 }, 'triangulo-estrela')).toBeCloseTo(39.36, 2);
  });

  test('tensão da carga', () => {
    const p = com([tri(), mono('A', {}, {}, 'c2'), circuito('c3', 'QDG', 'A', [])]);
    expect(p.circuitos.map((c) => tensaoDaCarga(p, c))).toEqual([{ linha: 220, fase: 127 }, { linha: 220, fase: 220 }, { linha: 380, fase: 220 }]);
    for (const tensaoLinha of [null, 0, 1200, NaN]) expect(tensaoDaCarga(p, mono('A', {}, { tensaoLinha }))).toBeNull();
  });

  test('alvos, nomes e trechos', () => {
    const p = com([tri({ numero: '1', nome: 'Torno' })]);
    const r = calcularProjeto(p);
    expect(nomeDoAlvo(p, alvoDoTrafo('c1'))).toBe('QDG, Circuito 1 “Torno”, transformador TR1');
    expect(nomeDoAlvo(p, alvoDoSecundario('c1'))).toBe('QDG, Circuito 1 “Torno”, depois do transformador');
    expect(resultadoDoAlvo(p, r, alvoDoTrafo('c1'))).toBe(r.circuitos.c1.trafo);
    expect(resultadoDoAlvo(p, r, alvoDoSecundario('c1'))).toBe(r.circuitos.c1.secundario);
    expect(trechosDoProjeto(p)).toContain(p.circuitos[0].transformador!.secundario);
  });
});

describe('nos quadros acima', () => {
  test('monofásico entre A e B só aumenta essas linhas', () => {
    const outro = circuito('c2', 'QDG', 'ABC', [carga({ potencia: 5000 })]);
    const sem = calcularProjeto(com([outro])).quadros.QDG.correntePorFase;
    const r = calcularProjeto(com([outro, mono()]));
    const { A, B, C } = r.quadros.QDG.correntePorFase;
    expect(A - sem.A).toBeCloseTo(r.circuitos.c1.ib, 9);
    expect(B - sem.B).toBeCloseTo(r.circuitos.c1.ib, 9);
    expect(C).toBe(sem.C);
  });

  test('neutro, sem perdas nem impedância: igual ao circuito sem ele', () => {
    const nulo = { potencia: 30, impedancia: 0, perdasVazio: 0, perdasTotais: 0, secundario: { secao: 240, comprimento: 0.001 } };
    const casos: [Circuito, TrafoDaCarga][] = [
      [circuito('c1', 'QD1', 'ABC', [carga({ potencia: 9000, fp: 0.8 }), carga({ potencia: 3000 })], { trecho: { comprimento: 30 } }),
        trafoDaCarga({ ...nulo, ligacao: 'estrela-estrela', tensaoLinha: 380, tensaoFase: 220, comNeutro: true })],
      [circuito('c1', 'QD1', 'BC', [carga({ potencia: 3000, fp: 0.8 })], { trecho: { comprimento: 30 } }), monofasico({ ...nulo, tensaoLinha: 380 })],
      [circuito('c1', 'QD1', 'A', [carga({ potencia: 3000, fp: 0.8 })], { trecho: { comprimento: 30 } }), monofasico({ ...nulo, comNeutro: true })],
    ];
    for (const [c, trafo] of casos) {
      const outros = { quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG', reservaPct: 20 })] };
      const [sem, r] = [c, { ...c, transformador: trafo }].map((x) => calcularProjeto(com([x, circuito('c2', 'QD1', 'AB', [carga({ potencia: 2000 })])], outros)));
      expect(r.atende).toBe(true);
      expect(r.circuitos.c1.ib).toBeCloseTo(sem.circuitos.c1.ib, 9);
      expect(r.circuitos.c1.quedaPct).toBeCloseTo(sem.circuitos.c1.quedaPct, 9);
      expect(r.circuitos.c1.dimensionado!.secao).toBe(sem.circuitos.c1.dimensionado!.secao);
      for (const id of ['QDG', 'QD1']) {
        expect(r.quadros[id].ib).toBeCloseTo(sem.quadros[id].ib, 9);
        expect(r.quadros[id].quedaPct).toBeCloseTo(sem.quadros[id].quedaPct, 9);
        for (const f of ['A', 'B', 'C'] as const) expect(r.quadros[id].correntePorFase[f]).toBeCloseTo(sem.quadros[id].correntePorFase[f], 9);
        expect(r.quadros[id].perdasAbaixo).toEqual({ kw: 0, kvar: 0 });
      }
    }
  });

  test('a reserva do quadro aumenta as perdas com o quadrado da corrente', () => {
    const r = calcularProjeto(com([tri()], { quadros: [quadro('QDG', { reservaPct: 20 })] }));
    expect(r.quadros.QDG.perdasAbaixo!.kw).toBeCloseTo(0.1 + 0.35 * (0.72464 * 1.2) ** 2, 4);
    expect(r.perdas).toEqual(r.quadros.QDG.perdasAbaixo);
    // 1,2 · (10 + j4,26) kVA e as perdas.
    const { kw, kvar } = r.quadros.QDG.perdasAbaixo!;
    const kva = Math.hypot(12 + kw, 12 * Math.tan(Math.acos(0.92)) + kvar);
    expect(r.quadros.QDG.ib).toBeCloseTo((kva * 1000) / (Math.sqrt(3) * 380), 6);
  });

  test('abaixo de um quadro com transformador: as perdas somam uma vez na placa e nos totais', () => {
    const quadros = (potencia: number) => [quadro('QDG'), quadro('QD2', { paiId: 'QDG', transformador: transformador({ potencia, perdasVazio: 100, perdasTotais: 450, tensaoLinha: 440, tensaoFase: 254 }) })];
    const r = calcularProjeto(com([tri({}, {}, 'c1', 'QD2')], { quadros: quadros(30) }));
    const { QD2, QDG } = r.quadros;
    expect(r.atende).toBe(true);
    expect(QD2.perdasAbaixo).toEqual(r.circuitos.c1.trafo!.perdas);
    expect(QDG.perdasAbaixo!.kw).toBeCloseTo(QD2.trafo!.perdas.kw + QD2.perdasAbaixo!.kw, 9);
    expect(r.perdas).toEqual(QDG.perdasAbaixo);
    const kva = Math.hypot(10 + r.perdas!.kw, 10 * Math.tan(Math.acos(0.92)) + r.perdas!.kvar);
    // A conta do transformador de quadro nunca fica abaixo da exata, e aqui passa dela por menos de 0,5%.
    const exata = (kva * 1000) / (Math.sqrt(3) * 380);
    expect(QDG.ib).toBeGreaterThanOrEqual(exata);
    expect(QDG.ib).toBeLessThan(exata * 1.005);
    // 10,87 kVA das cargas cabem em 11 kVA; com 0,38 kVA de perdas, não.
    expect(mensagens(calcularProjeto(com([tri({}, {}, 'c1', 'QD2')], { quadros: quadros(11) })), alvoDoTrafo('QD2'))[0]).toContain('demanda de 11,25 kVA');
  });

  test('o recomeço da queda não vale para ele', () => {
    const r = calcularProjeto(com([tri()], { recomecarNoTransformador: { motivo: '' }, quedaInicialPct: 0.5 }));
    expect(r.atende).toBe(true);
    const outro = calcularProjeto(com([tri()], { recomecarNoTransformador: { motivo: 'Tap' }, quedaInicialPct: 0.5 }));
    expect(outro.circuitos).toEqual(r.circuitos);
    expect(outro.circuitos.c1.trafo!.quedaAcumuladaPct).toBeGreaterThan(2.9);
  });

  test('a sugestão de fases conta as perdas e não muda com o transformador incompleto', () => {
    const circuitos = ['c1', 'c2', 'c3'].map((id) => mono('A', { comNeutro: true }, {}, id));
    expect(sugerirFases(com(circuitos), 'QDG')).toEqual({ c1: ['A'], c2: ['B'], c3: ['C'] });
    circuitos[0].transformador!.potencia = null;
    expect(sugerirFases(com(circuitos), 'QDG')).toEqual({ c1: ['A'], c2: ['A'], c3: ['A'] });
  });
});

describe('o que não atende ou fica pendente', () => {
  test('sobrecarga: 1% acima da placa reprova; na placa, não', () => {
    const kva = 10 / 0.92;
    expect(doTrafo(tri({}, { potencia: kva }))).toEqual([]);
    expect(doTrafo(tri({}, { potencia: kva / 1.01 }))).toEqual(['Transformador sobrecarregado: cargas de 10,87 kVA, acima da potência de 10,76 kVA.']);
  });

  test('a potência é a soma dos kVA, sem fator de demanda', () => {
    const ajuste = { fator: 0.5, motivo: 'Uso', daTabela: null };
    const c = tri({ cargas: [carga({ potencia: 16000, unidade: 'VA', ajuste })] });
    expect(calcularProjeto(com([c])).circuitos.c1.trafo!.carregamentoPct).toBeCloseTo(106.67, 2);
    expect(doTrafo(c)[0]).toContain('sobrecarregado');
  });

  test.each<[string, Circuito, string]>([
    ['trifásico em duas fases', tri({ fases: ['A', 'B'] }), 'fases A, B e C'],
    ['monofásico em três fases', mono('ABC', { comNeutro: false }), 'uma fase e neutro ou a duas fases'],
    ['triângulo com neutro', tri({ comNeutro: true }), 'não leva neutro'],
    ['monofásico em duas fases com neutro', mono('AB', { comNeutro: true }), 'duas fases não usa o neutro'],
    ['monofásico em uma fase sem neutro', mono('A', { comNeutro: false }), 'precisa do neutro'],
    ['auto com neutro só na carga', tri({}, { tipo: 'auto', ligacao: 'estrela-estrela', comNeutro: true }), 'também precisa do neutro'],
    ['auto monofásico em duas fases com neutro na carga', mono('AB', {}, { tipo: 'auto', comNeutro: true }), 'tire o neutro da carga ou use uma fase'],
    ['auto monofásico em uma fase, carga sem neutro', mono('A', {}, { tipo: 'auto', comNeutro: false }), 'marque o neutro na carga'],
    ['auto em triângulo', tri({}, { tipo: 'auto' }), 'ligado em estrela'],
    ['ligação desconhecida', tri({}, { ligacao: 'outra' as 'monofasico' }), 'Escolha a ligação'],
    ['tensão do secundário', tri({}, { tensaoLinha: null }), 'tensões de linha e de fase'],
    ['tensão do monofásico', mono('AB', {}, { tensaoLinha: null }), 'Secundário do transformador: informe a tensão'],
    ['impedância', tri({}, { impedancia: null }), 'impedância'],
    ['perdas', mono('AB', {}, { perdasTotais: null }), 'perdas totais'],
    ['potência', tri({}, { potencia: null }), 'potência'],
  ])('%s: pendentes o circuito e os quadros acima', (_, c, trecho) => {
    const r = calcularProjeto(com([c, circuito('c2', 'QDG', 'A', [carga()])]));
    expect(mensagens(r, alvoDoTrafo('c1'))).toHaveLength(1);
    expect(mensagens(r, alvoDoTrafo('c1'))[0]).toContain(trecho);
    expect(mensagens(r, 'c1').length).toBeGreaterThan(0);
    expect(mensagens(r, 'QDG')).toContain('Corrente não calculada: falta o resultado de um transformador abaixo deste quadro.');
    expect(r).toMatchObject({ atende: false, circuitos: { c1: { ib: 0, dimensionado: null, trafo: { carregamentoPct: 0 } } }, quadros: { QDG: { ib: 0 } } });
    expect(r.circuitos.c1.quedaTotalPct).toBeUndefined();
    expect(r.quadros.QDG.perdasAbaixo).toBeUndefined();
    expect(r.perdas).toBeUndefined();
    expect(naoFinitos(r)).toEqual([]);
  });

  test('ligações que servem', () => {
    const auto = { tipo: 'auto', ligacao: 'estrela-estrela' } as const;
    for (const c of [tri({ comNeutro: true }, { ...auto, comNeutro: true }), tri({}, auto), tri({}, { comNeutro: true }), mono('A'), mono('C', {}, { tipo: 'auto', comNeutro: true })]) {
      const r = calcularProjeto(com([c]));
      expect(r.pendencias).toEqual([]);
      expect(r.circuitos.c1.dimensionado!.neutro === null).toBe(!c.comNeutro);
      expect(r.circuitos.c1.secundario!.dimensionado!.neutro === null).toBe(!c.transformador!.comNeutro);
    }
  });

  test('o trecho 2 com um dado em falta deixa pendentes ele e o trecho 1, que divide a queda com ele', () => {
    const r = calcularProjeto(com([tri({}, { secundario: { comprimento: null } })]));
    expect(mensagens(r, alvoDoSecundario('c1'))).toEqual(['Informe o comprimento, maior que zero.']);
    expect(mensagens(r, 'c1')).toEqual(['Espera o trecho depois do transformador, com que divide a queda de tensão do circuito.']);
    expect(r.circuitos.c1.quedaTotalPct).toBeUndefined();
    const inverso = calcularProjeto(com([tri({ trecho: { comprimento: null } })]));
    expect(mensagens(inverso, 'c1')).toEqual(['Informe o comprimento, maior que zero.']);
    expect(mensagens(inverso, alvoDoSecundario('c1'))).toEqual(['Queda acumulada não calculada: falta o resultado de um trecho acima.']);
  });

  test('só reservas: nada é dimensionado, e as perdas em vazio sobem nas fases do circuito', () => {
    const reserva = mono('AB', { cargas: [carga({ reserva: true })] });
    const so = calcularProjeto(com([reserva]));
    expect(so).toMatchObject({ atende: false, perdas: { kw: 0.03, kvar: 0 }, circuitos: { c1: { ib: 0, dimensionado: null, trafo: { carregamentoPct: 0, perdas: { kw: 0.03, kvar: 0 } }, secundario: { dimensionado: null } } } });
    expect(so.quadros.QDG.perdasAbaixo).toEqual({ kw: 0.03, kvar: 0 });
    expect(naoFinitos(so)).toEqual([]);
    const outro = circuito('c2', 'QDG', 'ABC', [carga({ potencia: 5000 })]);
    const [sem, r] = [[outro], [outro, reserva]].map((x) => calcularProjeto(com(x)));
    expect(r.atende).toBe(true);
    expect(r.quadros.QDG.correntePorFase.A - sem.quadros.QDG.correntePorFase.A).toBeCloseTo(30 / 380, 9);
    expect(r.quadros.QDG.correntePorFase.C).toBe(sem.quadros.QDG.correntePorFase.C);
    reserva.transformador!.perdasVazio = null;
    expect(calcularProjeto(com([outro, reserva]))).toMatchObject({ atende: false, quadros: { QDG: { ib: 0 } } });
  });

  test('campo ausente num arquivo: pendência, sem erro nem número inválido', () => {
    const c = tri();
    c.transformador = { tipo: 'isolador', ligacao: 'triangulo-estrela' } as TrafoDaCarga;
    const r = calcularProjeto(com([c]));
    expect(r.atende).toBe(false);
    expect(mensagens(r, alvoDoTrafo('c1')).length).toBeGreaterThan(3);
    expect(mensagens(r, alvoDoSecundario('c1'))).toContain('Escolha o cabo.');
    expect(naoFinitos(r)).toEqual([]);
  });

  test('dados gerais inválidos: também o transformador e o trecho 2 ficam sem resultado', () => {
    const r = calcularProjeto(com([tri()], { tensaoLinha: 0 }));
    expect(r.circuitos.c1).toMatchObject({ dimensionado: null, trafo: { carregamentoPct: 0 }, secundario: { dimensionado: null } });
  });
});

describe('proteção e eletroduto', () => {
  test('Ib ≤ In ≤ Iz em cada trecho, com o disjuntor de cada um', () => {
    const r = calcularProjeto(com([tri({ trecho: { disjuntor: 16 } }, { secundario: { disjuntor: 25 } })]));
    expect(mensagens(r, 'c1')).toEqual([expect.stringContaining('maior que o disjuntor de 16 A')]);
    expect(mensagens(r, alvoDoSecundario('c1'))).toEqual([expect.stringContaining('maior que o disjuntor de 25 A')]);
  });

  test('os dois trechos no mesmo eletroduto contam como dois circuitos', () => {
    const E1 = { eletroduto: 'E1', circuitosInformados: null };
    const { c1 } = calcularProjeto(com([tri({ trecho: E1 }, { secundario: E1 })])).circuitos;
    expect([c1.circuitosNoEletroduto, c1.secundario!.circuitosNoEletroduto]).toEqual([2, 2]);
  });
});

describe('seções automáticas', () => {
  const total = (r: ResultadoProjeto) => r.circuitos.c1.quedaTotalPct!;
  const secoes = (r: ResultadoProjeto) => [r.circuitos.c1.dimensionado?.secao, r.circuitos.c1.secundario!.dimensionado?.secao];
  // Sem queda no alimentador que tome parte dos 4%.
  const caso = (l1: number, l2: number, s1: number | null = null, s2: number | null = null, trafo = {}) =>
    calcularProjeto(com([tri({ trecho: { comprimento: l1, secao: s1 } }, { ...trafo, secundario: { comprimento: l2, secao: s2 } })], { origem: 'trafo-ou-gerador' }));
  const SERIE = [2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240];
  const algumPar = (l1: number, l2: number, trafo = {}) => SERIE.some((a) => SERIE.some((b) => caso(l1, l2, a, b, trafo).atende));

  test('a divisão é pelo comprimento, e o trecho 2 recebe o que sobra', () => {
    const r = caso(60, 20);
    expect(r.pendencias).toEqual([]);
    const { c1 } = r.circuitos;
    const livre = 4 - c1.trafo!.quedaPct;
    const limite = (d: typeof c1.dimensionado) => d!.calculo.passos.find((x) => x.titulo === 'Queda percentual')!.limite;
    expect(limite(c1.dimensionado)).toBeCloseTo((livre * 60) / 80, 9);
    expect(limite(c1.secundario!.dimensionado)).toBeCloseTo(livre - c1.quedaPct, 9);
  });

  test('a divisão proporcional falha e outro par atende', () => {
    // A tensão da carga é baixa: na parte dele, o trecho 2 não cabe nem com a maior seção.
    const baixa = { tensaoLinha: 110, tensaoFase: 63.5 };
    const r = caso(100, 75, null, null, baixa);
    const { c1 } = r.circuitos;
    const livre = 4 - c1.trafo!.quedaPct;
    expect(r.pendencias).toEqual([]);
    expect(total(r)).toBeLessThanOrEqual(4);
    // O par saiu da segunda tentativa: o trecho 1 ficou com menos que a parte dele.
    expect(c1.dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda percentual')!.limite).toBeLessThan((livre * 100) / 175 - 1e-6);
  });

  test('um trecho fixado: o outro recebe o resto', () => {
    const livre = caso(60, 20);
    const [s1, s2] = secoes(livre);
    const um = caso(60, 20, 35);
    expect(um.atende).toBe(true);
    expect(secoes(um)[0]).toBe(35);
    expect(secoes(um)[1]!).toBeLessThanOrEqual(s2!);
    const dois = caso(60, 20, null, 70);
    expect(dois.atende).toBe(true);
    expect(secoes(dois)[0]!).toBeLessThanOrEqual(s1!);
  });

  test('fixado acima da parte dele, mas com o total cumprido: não reprova', () => {
    const l2 = 20;
    const r = caso(20, l2, null, 10);
    const { c1 } = r.circuitos;
    expect(c1.secundario!.quedaPct).toBeGreaterThan(((4 - c1.trafo!.quedaPct) * l2) / 40);
    expect(r.pendencias).toEqual([]);
    expect([c1.dimensionado!.atende, c1.secundario!.dimensionado!.atende]).toEqual([true, true]);
  });

  test('os dois fixados com a soma acima de 4%: uma reprovação, a do conjunto', () => {
    const r = caso(60, 20, 4, 10);
    expect(total(r)).toBeGreaterThan(4);
    expect(r.pendencias).toEqual([{ alvoId: 'c1', mensagem: expect.stringMatching(/^Queda de tensão do circuito de \d+,\d+%, acima do limite de 4,00%: /) }]);
    const { dimensionado, secundario } = r.circuitos.c1;
    expect([dimensionado!.atende, secundario!.dimensionado!.atende, r.atende]).toEqual([false, false, false]);
    expect(situacaoDoProjeto(com([tri()]), r)).toEqual({ texto: 'NÃO ATENDE', naoAtendem: ['c1'] });
  });

  test('nenhum par atende: diz isso, com o que a corrente e a proteção pedem', () => {
    const r = caso(800, 600);
    expect(algumPar(800, 600)).toBe(false);
    expect(mensagens(r, 'c1')).toEqual([expect.stringContaining('Nenhuma combinação de seções')]);
    expect(secoes(r)).toEqual(secoes(caso(1, 1)));
  });

  test('a queda interna sozinha já passa do limite', () => {
    const r = caso(1, 1, null, null, { impedancia: 12 });
    expect(r.circuitos.c1.trafo!.quedaPct).toBeGreaterThan(4);
    expect(mensagens(r, 'c1')).toEqual([expect.stringContaining('Queda de tensão do circuito')]);
    expect(naoFinitos(r)).toEqual([]);
  });

  test('a queda acima do quadro reduz o limite e explica a reprovação', () => {
    const r = calcularProjeto(com([tri()], { quedaInicialPct: 3 }));
    expect(mensagens(r, 'c1')).toEqual([expect.stringContaining('acima do limite de 1,')]);
    expect(r.circuitos.c1.avisos.join()).toContain('com 4% ele atenderia');
  });
});

// As tensões entre fases depois do triângulo saem das de fase antes dele, sem a média das três.
test('o triângulo-estrela de um circuito conta na queda do alimentador, como o de um quadro', () => {
  const curto = (secao: number) => ({ trecho: { comprimento: 1, secao } });
  const va = (id: string, fases: string, potencia: number, fp: number) => circuito(id, 'QDG', fases, [carga({ potencia, unidade: 'VA', fp })], curto(240));
  const placa = { potencia: 30, impedancia: 0.5, perdasVazio: 0, perdasTotais: 0, secundario: { comprimento: 1, secao: 50 } };
  const tres = [va('a', 'A', 12960, 0.2), va('b', 'BC', 18729, 1), va('c', 'BC', 8805, 0.92)];
  const dados = { origem: 'trafo-ou-gerador', quedaInicialPct: 5.4 } as const;
  const qdg = quadro('QDG', { alimentador: { comprimento: 150, secao: 95 } });
  const r = calcularProjeto(com([...tres, circuito('t', 'QDG', 'ABC', [carga({ potencia: 3000 })], { comNeutro: false, transformador: trafoDaCarga(placa), ...curto(50) })],
    { ...dados, quadros: [qdg] }));
  const noQuadro = calcularProjeto(com([...tres, circuito('t', 'Q1', 'ABC', [carga({ potencia: 3000 })])],
    { ...dados, quadros: [qdg, quadro('Q1', { paiId: 'QDG', transformador: transformador(placa) })] }));
  expect(r.quadros.QDG.quedaPct).toBeCloseTo(1.653, 3);
  expect(r.quadros.QDG.quedaPct).toBeCloseTo(noQuadro.quadros.QDG.quedaPct, 9);
  expect(r.circuitos.t.secundario!.quedaAcumuladaPct).toBeGreaterThan(7.05);
  expect(r.atende).toBe(false);
});

describe('ligados com a carga desligada', () => {
  const meio = { ajuste: { fator: 0.5, motivo: 'Uso', daTabela: null } };
  const parado = (id: string, quadroId = 'QDG', dados: Parameters<typeof trafoDaCarga>[0] = {}) => circuito(id, quadroId, 'ABC', [carga()], {
    comNeutro: false, transformador: trafoDaCarga({ potencia: 30, perdasVazio: 200, perdasTotais: 900, ...dados }),
  });
  const parados = (n: number, quadroId?: string) => Array.from({ length: n }, (_, i) => parado(`t${i}`, quadroId));
  const forno = (quadroId = 'QDG') => circuito('forno', quadroId, 'ABC', [carga({ potencia: 16300, unidade: 'VA' })]);
  const COM_TUDO = 17300 / Math.sqrt(3) / 380; // o forno e 5 · 200 W

  test('só com os fatores das tabelas: o motor sozinho e os quatro em vazio', () => {
    const p = com([circuito('M', 'QDG', 'ABC', [carga({ tipo: 'motor-tri', cv: '20' })]),
      ...parados(4).map((c) => ({ ...c, cargas: [carga({ tipo: 'motor-tri', cv: '1' })] }))]);
    const { QDG } = calcularProjeto(p).quadros;
    expect(QDG.ib).toBeGreaterThanOrEqual(32.49);
    expect(QDG.dimensionado!.in).toBeGreaterThan(32);
    expect(QDG.causaDoIb).toEqual({ tipo: 'circuito', id: 'M', sozinho: true });
  });

  test('fator alterado: vale o forno sozinho com os cinco em vazio', () => {
    const r = calcularProjeto(com([forno(), ...parados(5)], { quadros: [quadro('QDG', meio)] }));
    expect(r.quadros.QDG.ib).toBeCloseTo(COM_TUDO, 6);
    expect(r.quadros.QDG.ib).toBeGreaterThan(26.28);
    expect(r.quadros.QDG.dimensionado!.in).toBeGreaterThan(26.28);
    expect(r.quadros.QDG.causaDoIb).toEqual({ tipo: 'circuito', id: 'forno', sozinho: true });
  });

  test('num quadro irmão, com ou sem transformador de quadro, e no quadro de cima', () => {
    const placa = { potencia: 100, perdasVazio: 0, perdasTotais: 0, tensaoLinha: 380, tensaoFase: 220 };
    for (const [doForno, deles, transformado] of [['Q1', 'Q2', false], ['Q1', 'Q2', true], ['Q1', 'QDG', false], ['QDG', 'Q2', true]] as const) {
      const quadros = [quadro('QDG', meio), quadro('Q1', { ...meio, paiId: 'QDG' }),
        quadro('Q2', { ...meio, paiId: 'QDG', ...(transformado && { transformador: transformador(placa) }) })];
      const { QDG } = calcularProjeto(com([forno(doForno), ...parados(5, deles)], { quadros })).quadros;
      expect(QDG.ib, `${doForno} ${deles}`).toBeGreaterThanOrEqual(COM_TUDO * (1 - 1e-9));
      expect(QDG.ib, `${doForno} ${deles}`).toBeLessThan(COM_TUDO * 1.001);
    }
  });

  test('carregamento e queda interna do transformador de quadro', () => {
    const quadros = [quadro('QDG'), quadro('Q1', { ...meio, paiId: 'QDG', transformador: transformador({ potencia: 16.6, perdasVazio: 100, perdasTotais: 300 }) })];
    const de = (circuitos: Circuito[]) => calcularProjeto(com(circuitos, { quadros }));
    const r = de([forno('Q1'), ...parados(5, 'Q1')]);
    const { trafo } = r.quadros.Q1;
    expect(trafo!.carregamentoPct).toBeGreaterThanOrEqual(104.2);
    expect(mensagens(r, alvoDoTrafo('Q1')).join()).toContain('Transformador sobrecarregado');
    expect(r.atende).toBe(false);
    expect(trafo!.quedaPct).toBeCloseTo(de([forno('Q1')]).quadros.Q1.trafo!.quedaPct * (17.3 / 16.3), 6);
  });

  test('um monofásico em vazio só aumenta as fases dele', () => {
    const ib = (fases: string, perdasVazio: number) => calcularProjeto(com([
      circuito('c1', 'QDG', 'A', [carga({ potencia: 5000 })]), mono(fases, { comNeutro: fases.length === 1, cargas: [carga({ potencia: 1 })] }, { perdasVazio }, 'm'),
    ], { quadros: [quadro('QDG', meio)] })).quadros.QDG.ib;
    expect(ib('B', 100)).toBeCloseTo(5000 / 220, 6);
    expect(ib('BC', 100)).toBeCloseTo(5000 / 220, 6);
    expect(ib('A', 100)).toBeCloseTo(5100 / 220, 6);
    expect(ib('AB', 100)).toBeCloseTo(5000 / 220 + 100 / 380, 6);
  });

  test('o circuito com transformador não esconde o parecido sem ele', () => {
    // Sozinho, c2 pede mais que c1; com os outros em vazio, c1 leva 1000 W a mais e c2, nada.
    const c2 = circuito('c2', 'QDG', 'ABC', [carga({ potencia: 9950 })],
      { comNeutro: false, transformador: trafoDaCarga({ potencia: 30, impedancia: 0, perdasVazio: 1000, perdasTotais: 1000 }) });
    const { QDG } = calcularProjeto(com([circuito('c1', 'QDG', 'ABC', [carga({ potencia: 10900 })]), c2], { quadros: [quadro('QDG', meio)] })).quadros;
    expect(QDG.ib).toBeCloseTo(11900 / Math.sqrt(3) / 380, 6);
  });

  test('uma carga menor num quadro irmão alivia menos o neutro: não se perde', () => {
    // Em vazio na B do Q2; na A do Q1, 100 e 50 VA. A queda da B, a maior, é a do caso com os 50 VA.
    const parado = mono('B', { comNeutro: true, cargas: [carga({ reserva: true })] }, { perdasVazio: 1000, perdasTotais: 1000 }, 'm', 'Q2');
    const daA = (id: string, potencia: number) => circuito(id, 'Q1', 'A', [carga({ potencia })]);
    const queda = (...circuitos: Circuito[]) => calcularProjeto(com([...circuitos, parado], {
      quadros: [quadro('QDG', { alimentador: { comprimento: 100 } }), quadro('Q1', { paiId: 'QDG' }), quadro('Q2', { paiId: 'QDG' })],
    })).quadros.QDG.quedaPct;
    const [so50, as2] = [queda(daA('c50', 50)), queda(daA('c100', 100), daA('c50', 50))];
    expect(so50).toBeGreaterThan(queda(daA('c100', 100)));
    expect(as2).toBeGreaterThanOrEqual(so50 * (1 - 1e-9));
  });

  test('os iguais se juntam: vale o maior, com o nome dele e uma vez as perdas de cada um', () => {
    const igual = (id: string, potencia: number, perdasVazio = 1000) => circuito(id, 'QDG', 'ABC', [carga({ potencia })],
      { comNeutro: false, transformador: trafoDaCarga({ potencia: 30, impedancia: 0, perdasVazio, perdasTotais: perdasVazio }) });
    const ib = (...circuitos: Circuito[]) => {
      const { QDG } = calcularProjeto(com(circuitos, { quadros: [quadro('QDG', meio)] })).quadros;
      return [QDG.ib * Math.sqrt(3) * 0.38, QDG.causaDoIb];
    };
    expect(ib(igual('p', 2000), igual('g', 10000), igual('m', 4000))).toEqual([expect.closeTo(13, 9), { tipo: 'circuito', id: 'g', sozinho: true }]);
    // Perdas diferentes não se juntam: `g`, com 12,1 kW ao todo, tem corrente própria maior que a de `x`, que chega a 12,6 kW.
    expect(ib(igual('g', 9000, 3000), igual('x', 9500, 100))).toEqual([expect.closeTo(12.6, 9), { tipo: 'circuito', id: 'x', sozinho: true }]);
  });

  test('fator 0 no quadro não apaga as perdas em vazio', () => {
    const quadros = [quadro('QDG', { ajuste: { fator: 0, motivo: 'Uso', daTabela: null } })];
    const { QDG } = calcularProjeto(com([forno(), ...parados(5)], { quadros })).quadros;
    expect(QDG.perdasAbaixo!.kw).toBeCloseTo(1, 9);
    expect(QDG.correntePorFase.A).toBeCloseTo(1000 / Math.sqrt(3) / 380, 6);
    expect(QDG.ib).toBeCloseTo(COM_TUDO, 6);
  });
});

describe('campos por terminar', () => {
  const p = com([tri(), circuito('c2', 'QDG', 'A', [carga()])]);
  test('da placa: esperam o circuito, o quadro e o que está abaixo dele', () => {
    const r = calcularComRascunhos(p, { [alvoDoTrafo('c1')]: { potencia: '1,' } });
    expect(mensagens(r, alvoDoTrafo('c1'))).toEqual([expect.stringContaining('Potência')]);
    expect([r.quadros.QDG, r.circuitos.c1, r.circuitos.c1.secundario!, r.circuitos.c2].map((x) => x.dimensionado)).toEqual([null, null, null, null]);
    expect(r.atende).toBe(false);
  });

  test('do trecho 2: espera também o trecho 1; os outros, não', () => {
    const r = calcularComRascunhos(p, { [alvoDoSecundario('c1')]: { comprimento: '1,' } });
    expect(r.circuitos.c1.dimensionado).toBeNull();
    expect(r.circuitos.c1.pendencias.join()).toContain('Espera o campo por terminar');
    expect(r.circuitos.c2.dimensionado!.atende).toBe(true);
    expect(r.pendencias.map((x) => x.mensagem).join()).toContain('1 circuito.');
    // Do trecho 1 só depende o 2: do próprio circuito já se falou.
    const doPrimeiro = calcularComRascunhos(p, { c1: { comprimento: '1,' } });
    expect(doPrimeiro.pendencias).toEqual([{ alvoId: 'c1', mensagem: expect.stringContaining('Comprimento') }]);
    expect(doPrimeiro.circuitos.c1.secundario!.dimensionado).toBeNull();
  });

  test('do transformador que já não existe: não prende nada', () => {
    const sem = com([circuito('c1', 'QDG', 'A', [carga()])]);
    expect(calcularComRascunhos(sem, { [alvoDoTrafo('c1')]: { potencia: '1,' }, [alvoDoSecundario('c1')]: { comprimento: '' } }).atende).toBe(true);
  });
});

describe('transformador danificado: pendência nele, sem perder o resto do circuito', () => {
  const bom = () => trafoDaCarga({ comNeutro: true, ligacao: 'estrela-estrela' });
  const { secundario, comNeutro: _, ...placa } = bom();
  test.each<[string, unknown]>([
    ['nulo', null], ['texto', 'x'], ['lista', []], ['vazio', {}], ['ligação', { ...bom(), ligacao: 5 }], ['tipo', { ...bom(), tipo: null }],
    ['placa em texto', { ...bom(), potencia: '15', impedancia: '4' }], ['sem dizer o neutro', { ...placa, secundario }],
    ['sem o trecho 2', { ...bom(), secundario: null }], ['trecho 2 vazio', { ...bom(), secundario: {} }],
    ['comprimento em texto', { ...bom(), secundario: { ...secundario, comprimento: '3' } }], ['nome', { ...bom(), nome: 7, tensaoLinha: [220] }],
  ])('%s', (_, estragado) => {
    const c = tri({ comNeutro: true, numero: '1', nome: 'Torno', observacao: 'x' });
    const outro = circuito('c2', 'QDG', 'A', [carga({ id: 'k2' })]);
    const p = com([{ ...c, transformador: estragado as TrafoDaCarga }, outro]);
    const { transformador, ...resto } = sanear(p).projeto.circuitos[0];
    const { transformador: _t, ...original } = sanear(com([c])).projeto.circuitos[0];
    expect(resto).toEqual(original);
    expect(transformador!.secundario).toBeTruthy();
    const r = calcularProjeto(p);
    expect(r.atende).toBe(false);
    expect(situacaoDoCircuito(p, r.circuitos.c1).classe).not.toBe('atende');
    expect(r.pendencias.some((x) => x.alvoId?.startsWith('c1:'))).toBe(true);
    expect(r.circuitos.c2.ib).toBeCloseTo(1000 / 220, 9);
    expect(naoFinitos(r.circuitos)).toEqual([]);
  });
});
