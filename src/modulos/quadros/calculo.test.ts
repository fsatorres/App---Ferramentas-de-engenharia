import { carga, circuito, corfio, estudoDoRoteiro, HEPR, projeto, quadro, trechoHepr } from '../../testes/quadros';
import { equacao } from '../../relatorio/equacao';
import { calcularProjeto, demandaDoQuadro, fatorDaTabela, type ResultadoProjeto } from './calculo';
import { potenciaDaCarga } from './demanda';
import { SERIE } from './dimensionamento';
import { novoCircuito, novoProjeto, type Circuito, type Fase, type Projeto, type Quadro, type Trecho } from './projeto';
import type { Ajuste, Carga, TipoCarga } from './tiposDeCarga';

const ajuste = (fator: number, daTabela: number | null = null): Ajuste => ({ fator, motivo: 'medição', daTabela });
const w = (potencia: number, dados: Partial<Carga> = {}) => carga({ potencia, ...dados });
const luz = (potencia: number, dados: Partial<Carga> = {}) => carga({ tipo: 'iluminacao', potencia, ...dados });
const mensagens = (r: ResultadoProjeto, alvoId: string | null) =>
  r.pendencias.filter((p) => p.alvoId === alvoId).map((p) => p.mensagem);

// Caminhos dos números que não são finitos.
function naoFinitos(valor: unknown, caminho = ''): string[] {
  if (typeof valor === 'number') return Number.isFinite(valor) ? [] : [caminho];
  if (!valor || typeof valor !== 'object') return typeof valor === 'string' && /NaN|∞|Infinity/.test(valor) ? [caminho] : [];
  return Object.entries(valor).flatMap(([k, v]) => naoFinitos(v, `${caminho}.${k}`));
}

describe('casos do plano', () => {
  test('alimentador de um circuito trifásico de 25 kW, FP 0,92, fator 1: 71,31 A', () => {
    const p = projeto({
      quadros: [{ ...quadro('QDG', { ajuste: ajuste(1) }), alimentador: trechoHepr() }],
      circuitos: [{ ...circuito('c', 'QDG', 'ABC', [w(25000, { tipo: 'motor-tri', fp: 0.92, rendimento: 1 })]), trecho: trechoHepr() }],
    });
    const r = calcularProjeto(p);
    expect(r.quadros.QDG.ib).toBeCloseTo(71.31, 2);
    expect(r.quadros.QDG.dimensionado).toMatchObject({ secao: 16, in: 80, neutro: 16 });
    expect(r.quadros.QDG.correntePorFase.B).toBeCloseTo(71.31, 2);
    expect(r).toMatchObject({ atende: true, pendencias: [], erros: [] });
  });

  test('loja: o piso é o maior circuito', () => {
    const r = calcularProjeto(projeto({
      atividade: 'loja', circuitos: [circuito('c', 'QDG', 'A', [luz(1000)], { uso: 'iluminacao' })],
    }));
    expect(r.quadros.QDG.ib).toBeCloseTo(7.87, 2);
    expect(r.quadros.QDG.correntePorFase.A).toBeCloseTo(6.77, 2);
    expect(r.quadros.QDG.correntePorFase.B).toBe(0);
    expect(r.quadros.QDG.desequilibrioPct).toBeCloseTo(300, 10);
    expect(r.demanda!.demandaKw).toBeCloseTo(0.86, 10);
  });

  const quinze = (desprezarLeves: boolean) => projeto({
    desprezarLeves,
    circuitos: Array.from({ length: 15 }, (_, i) =>
      circuito(`c${i}`, 'QDG', ['AB', 'BC', 'CA'][i % 3], [w(220 * (i < 11 ? 3.24 : 8))],
        // Mesmo nome, com outra caixa e outros espaços.
        { trecho: { eletroduto: i % 2 ? 'E1' : ' e 1', circuitosInformados: null } })),
  });

  test('15 circuitos no eletroduto E1: 10,80 A', () => {
    const r = calcularProjeto(quinze(false));
    for (let i = 0; i < 15; i++) {
      expect(r.circuitos[`c${i}`].circuitosNoEletroduto).toBe(15);
      expect(r.circuitos[`c${i}`].dimensionado).toMatchObject({ secao: 2.5 });
      expect(r.circuitos[`c${i}`].dimensionado!.iz).toBeCloseTo(10.8, 10);
      expect(r.circuitos[`c${i}`].avisos).toEqual([]);
    }
  });

  test('com 11 deles pouco carregados e desprezados: 15,60 A nos outros quatro', () => {
    const r = calcularProjeto(quinze(true));
    for (let i = 0; i < 15; i++) {
      const { circuitosNoEletroduto, dimensionado, avisos } = r.circuitos[`c${i}`];
      expect(circuitosNoEletroduto).toBe(i < 11 ? 15 : 4);
      expect(dimensionado!.iz).toBeCloseTo(i < 11 ? 10.8 : 15.6, 10);
      expect(avisos.join()).toMatch(i < 11 ? /tratado como pouco carregado/i : /11 circuitos pouco carregados/);
    }
    expect(r.atende).toBe(true);
  });

  test('metas dos alimentadores pelo comprimento: 0,25% e 0,75%', () => {
    const r = calcularProjeto(projeto({
      quadros: [quadro('QDG', { alimentador: { comprimento: 10, secao: 10 } }),
        quadro('QDS', { paiId: 'QDG', alimentador: { comprimento: 30, secao: 4 } })],
      circuitos: [circuito('c', 'QDS', 'ABC', [w(7000)])],
    }));
    const meta = (id: string) => r.quadros[id].dimensionado!.calculo.passos.find((p) => p.titulo === 'Queda percentual')!.limite;
    expect(meta('QDG')).toBeCloseTo(0.25, 12);
    expect(meta('QDS')).toBeCloseTo(0.75, 12);
    // A meta só avisa.
    expect(r.quadros.QDS.avisos.join()).toContain('acima da meta de 0,75%');
    expect(r.quadros.QDS.pendencias).toEqual([]);
  });

  test('ciclo entre quadros: erro, sem cálculo e sem laço', () => {
    const r = calcularProjeto(projeto({
      quadros: [quadro('a', { paiId: 'b' }), quadro('b', { paiId: 'a' })], circuitos: [circuito('c', 'a', 'A', [w(100)])],
    }));
    expect(r.atende).toBe(false);
    expect(r.erros.map((e) => e.campo)).toEqual(['quadros']);
    expect(mensagens(r, null)).toHaveLength(1);
    expect(r.quadros.a.dimensionado).toBeNull();
    expect(r.circuitos.c.pendencias).toHaveLength(1);
    expect(naoFinitos(r)).toEqual([]);
  });

  test('projeto novo, vazio ou sem quadros: sem NaN e sem atender', () => {
    const p = novoProjeto(corfio);
    const id = p.quadros[0].id;
    for (const caso of [p, novoProjeto([]), { ...p, quadros: [] }, { ...p, circuitos: [novoCircuito(p, id)] }]) {
      const r = calcularProjeto(caso);
      expect(naoFinitos(r)).toEqual([]);
      expect(r.atende).toBe(false);
    }
    const r = calcularProjeto({ ...p, circuitos: [novoCircuito(p, id)] });
    expect(Object.values(r.circuitos)[0].pendencias.join()).toMatch(/sem carga.*comprimento.*eletroduto/i);
    expect(r.quadros[id].pendencias.join()).toMatch(/sem carga/i);
  });
});

/*
  Dois quadros, conferidos à mão. 220/127 V, FP 1 (cos φ = 1, sen φ = 0), cargas específicas (fator 1).
  QDG (10 m, 10 mm², R = 2,285, X = 0,1017) alimenta o QDS e C3; QDS (10 m, 4 mm², R = 5,923, X = 0,109) alimenta C1 e C2 (2,5 mm², R = 9,548).
  C1: 1.270 W em A = 1270 / 127 = 10 A.   C2: 4.400 W em BC = 4400 / 220 = 20 A.   C3: √3 · 220 · 30 W em ABC = 30 A.
  QDS: A 10, B 20, C 20 → Ib 20 A; média 50/3; desequilíbrio (20 - 10) / (50/3) = 60%.
  QDG: A 40, B 50, C 50 → Ib 50 A; média 140/3; desequilíbrio 10 / (140/3) = 21,43%.
  Quedas dos alimentadores na fase B, com o retorno pelo neutro, no pior caso (QDG: a demanda; QDS: só o C2 ligado): L · (R · (2 · IB - (IA + IC) / 2) + X · √3/2 · |IA - IC|),
  sobre 220 / √3 = 127,0171 V. O cálculo equilibrado daria 0,89949% e 0,93263%.
          QDG  0,010 · (2,285 · (100 - 45) + 0,1017 · 0,866025 · 10) = 1,265557 V → 0,99637%
          QDS  0,010 · (5,923 · (40 - 10) + 0,109 · 0,866025 · 20)   = 1,795779 V → 1,41381%  → acumulada 2,41018%
               (a demanda do QDS daria 5,923 · (40 - 15) + 0,109 · 0,866025 · 10 → 1,17322%)
          C1   2 · 10 · 0,010 · 9,548  = 1,9096 V / 127  = 1,50362%  → acumulada 3,91380%
          C2   2 · 20 · 0,010 · 9,548  = 3,8192 V / 220  = 1,73600%  → acumulada 4,14618%
*/
const doisQuadros = (dados: Partial<Projeto> = {}) => projeto({
  quadros: [quadro('QDS', { paiId: 'QDG', alimentador: { comprimento: 10, secao: 4 } }),
    quadro('QDG', { alimentador: { comprimento: 10, secao: 10 } })],
  circuitos: [
    circuito('C1', 'QDS', 'A', [w(1270)], { trecho: { comprimento: 10 } }),
    circuito('C2', 'QDS', 'BC', [w(4400)], { trecho: { comprimento: 10 } }),
    circuito('C3', 'QDG', 'ABC', [w(Math.sqrt(3) * 220 * 30)]),
  ],
  ...dados,
});

describe('dois quadros', () => {
  test('correntes por fase, desequilíbrio e queda acumulada', () => {
    const r = calcularProjeto(doisQuadros());
    const { QDG, QDS } = r.quadros;
    const fases = (c: Record<Fase, number>) => (['A', 'B', 'C'] as const).map((f) => Number(c[f].toFixed(9)));
    expect(fases(QDS.correntePorFase)).toEqual([10, 20, 20]);
    expect(fases(QDG.correntePorFase)).toEqual([40, 50, 50]);
    expect([QDS.ib, QDG.ib].map((i) => Number(i.toFixed(9)))).toEqual([20, 50]);
    expect(QDS.desequilibrioPct).toBeCloseTo(60, 9);
    expect(QDG.desequilibrioPct).toBeCloseTo(21.4286, 4);
    expect(QDG.quedaPct).toBeCloseTo(0.99637, 5);
    expect(referenciaDaQueda(r, 'QDG')).toBe('Fase B, a mais desfavorável, com a demanda; retorno pelo neutro e o mesmo fator de potência nas fases');
    expect(QDG.quedaAcumuladaPct).toBeCloseTo(0.99637, 5);
    expect(QDS.quedaPct).toBeCloseTo(1.41381, 5);
    expect(QDS.quedaAcumuladaPct).toBeCloseTo(2.41018, 5);
    expect(r.circuitos.C1.quedaAcumuladaPct).toBeCloseTo(3.91380, 5);
    expect(r.circuitos.C2.quedaAcumuladaPct).toBeCloseTo(4.14618, 5);
    expect(r.atende).toBe(true);
  });

  test('a queda inicial entra no acumulado e aperta o limite do terminal', () => {
    // C2 com 2,5 mm² chegaria a 5,65%: vai a 4 mm² (acumulado de 3,91 + 1,08).
    const r = calcularProjeto(doisQuadros({ quedaInicialPct: 1.5 }));
    expect(r.quadros.QDS.quedaAcumuladaPct).toBeCloseTo(3.91018, 5);
    expect(r.circuitos.C2.dimensionado).toMatchObject({ secao: 4, criterio: 'queda' });
    expect(r.circuitos.C2.quedaAcumuladaPct).toBeLessThan(5);
    // Com transformador próprio o total é de 7%, e o terminal fica com os 4%.
    expect(calcularProjeto(doisQuadros({ quedaInicialPct: 1.5, origem: 'trafo-ou-gerador' })).circuitos.C2.dimensionado)
      .toMatchObject({ secao: 2.5 });
  });

  test('acumulado no quadro acima do total: pendência no quadro e nos circuitos', () => {
    const r = calcularProjeto(doisQuadros({ quedaInicialPct: 4.5 }));
    expect(r.quadros.QDG.pendencias.join()).toMatch(/acumulada.*5,50%.*5(,00)?%/);
    expect(r.circuitos.C1.pendencias.join()).toMatch(/não sobra queda/i);
    expect(r.atende).toBe(false);
  });

  test('alimentador pendente: o circuito abaixo mostra o próprio resultado, sem a acumulada', () => {
    const p = doisQuadros();
    p.quadros[1].alimentador.comprimento = null;
    const r = calcularProjeto(p);
    expect(r.quadros.QDG.dimensionado).toBeNull();
    expect(r.quadros.QDG.ib).toBeCloseTo(50, 9);
    expect(r.quadros.QDG.pendencias).toEqual(['Informe o comprimento, maior que zero.']);
    expect(r.quadros.QDS.pendencias.join()).toMatch(/queda acumulada não calculada/i);
    expect(r.circuitos.C1.dimensionado).toMatchObject({ secao: 2.5 });
    expect(r.circuitos.C1.quedaPct).toBeCloseTo(1.50362, 5);
    expect(r.circuitos.C1.quedaAcumuladaPct).toBe(0);
    expect(r.circuitos.C1.pendencias.join()).toMatch(/queda acumulada não calculada/i);
    expect(r.atende).toBe(false);
  });

  test('vários quadros ligados à origem', () => {
    const p = doisQuadros({ quedaInicialPct: 0.5 });
    p.quadros[0].paiId = null;
    const r = calcularProjeto(p);
    expect(r.quadros.QDG.ib).toBeCloseTo(30, 9);
    expect(r.quadros.QDS.quedaAcumuladaPct).toBeCloseTo(0.5 + 1.41381, 5);
  });
});

describe('alimentador', () => {
  const alimentador = (dados: Parameters<typeof quadro>[1], cargas: Carga[], fases = 'ABC', resto: Partial<Projeto> = {}) =>
    calcularProjeto(projeto({ quadros: [quadro('QDG', dados)], circuitos: [circuito('c', 'QDG', fases, cargas)], ...resto })).quadros.QDG;

  test('reserva sobre a corrente das cargas; o piso não leva reserva', () => {
    expect(alimentador({ reservaPct: 20 }, [w(1270)], 'A').ib).toBeCloseTo(12, 9);
    // 10 × 0,5 × 1,2 = 6: vale o circuito, de 10 A.
    const r = alimentador({ reservaPct: 20, ajuste: ajuste(0.5) }, [w(1270)], 'A');
    expect(r.correntePorFase.A).toBeCloseTo(6, 9);
    expect(r.ib).toBeCloseTo(10, 9);
  });

  test('piso do quadro diretamente abaixo', () => {
    const r = calcularProjeto(projeto({
      quadros: [quadro('QDG', { ajuste: ajuste(0.1) }), quadro('QDS', { paiId: 'QDG', reservaPct: 50 })],
      circuitos: [circuito('c', 'QDS', 'A', [w(1270)])],
    }));
    expect(r.quadros.QDS.ib).toBeCloseTo(15, 9);
    expect(r.quadros.QDG.ib).toBeCloseTo(15, 9);
  });

  test('fator próprio do quadro: vale para tudo, com a demanda e o aviso da tabela que mudou', () => {
    const cargas = [luz(1000), w(1000), carga({ tipo: 'motor-tri', cv: '10' })];
    const semFator = alimentador({}, cargas);
    const tabela = fatorDaTabela(semFator.demanda!);
    // Escritório: (0,86 + 1 + 10,76 × 0,9) / (1 + 1 + 9,684).
    expect(tabela).toBeCloseTo((0.86 + 1 + 9.684) / 11.684, 10);
    const r = alimentador({ ajuste: ajuste(0.5, tabela) }, cargas);
    expect(r.demanda!.demandaKw).toBeCloseTo(11.684 * 0.5, 10);
    expect(r.demanda!.demandaKva).toBeCloseTo(11.684 * 0.5 / 0.92, 10);
    expect(r.demanda!.parcelas.every((x) => x.fator === 0.5)).toBe(true);
    expect(fatorDaTabela(r.demanda!)).toBeCloseTo(tabela, 10);
    expect(r.avisos.join()).not.toMatch(/mudou/);
    expect(alimentador({ ajuste: ajuste(0.5, 0.7) }, cargas).avisos.join()).toMatch(/fator da tabela.*mudou/i);
  });

  test('fator próprio inválido ou reserva inválida: pendência', () => {
    for (const invalido of [{ fator: 1.2, motivo: 'x', daTabela: null }, { fator: 0.5, motivo: ' ', daTabela: null }]) {
      const r = alimentador({ ajuste: invalido }, [w(1000)]);
      expect(r.dimensionado).toBeNull();
      expect(r.pendencias.join()).toMatch(/entre 0 e 1.*motivo/);
    }
    for (const reservaPct of [-1, NaN]) {
      expect(alimentador({ reservaPct }, [w(1000)]).pendencias.join()).toMatch(/reserva/i);
    }
  });

  test('FP ponderado pelas cargas com fator', () => {
    const r = alimentador({}, [w(1000, { fp: 1 }), w(1000, { fp: 0.5 })]);
    // 2 kW / 3 kVA.
    const passo = r.dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda de tensão')!;
    expect(passo.substituicao).toContain('0,6666');
    // Fator zero em tudo: o piso mantém a corrente e o FP é o das cargas cheias.
    const zero = alimentador({ ajuste: ajuste(0) }, [w(1000, { fp: 0.8 })]);
    expect(zero.ib).toBeCloseTo(1000 / 0.8 / 220 / Math.sqrt(3), 9);
    expect(zero.dimensionado).not.toBeNull();
  });

  test('neutro carregado: 4 condutores', () => {
    const passos = (neutroCarregado: boolean) =>
      alimentador({ alimentador: { neutroCarregado } }, [w(5000)]).dimensionado!.calculo.ampacidade!.fatores.map((f) => f.simbolo);
    expect(passos(false)).not.toContain('fn');
    expect(passos(true)).toContain('fn');
  });

  test('demanda do projeto: todas as cargas juntas, e não a soma dos quadros', () => {
    const chuveiro = () => w(5000, { tipo: 'agua' });
    const p = projeto({
      quadros: [quadro('Q1'), quadro('Q2')],
      circuitos: [circuito('a', 'Q1', 'AB', [chuveiro()]), circuito('b', 'Q2', 'BC', [chuveiro()])],
    });
    const r = calcularProjeto(p);
    const soma = r.quadros.Q1.demanda!.demandaKw + r.quadros.Q2.demanda!.demandaKw;
    expect(soma).toBeCloseTo(10, 10);
    expect(r.demanda!.demandaKw).toBeLessThan(soma);
    const com = calcularProjeto({ ...p, aDistribuir: [w(3000)] });
    expect(com.demanda!.instaladaKw).toBeCloseTo(13, 10);
    expect(com.quadros).toEqual(r.quadros);
    expect(mensagens(com, null).join()).toMatch(/1 carga a distribuir/);
    expect(com.atende).toBe(false);
  });
});

describe('circuito', () => {
  const um = (fases: string, cargas: Carga[], dados: Parameters<typeof circuito>[4] = {}, resto: Partial<Projeto> = {}) => {
    const r = calcularProjeto(projeto({ circuitos: [circuito('c', 'QDG', fases, cargas, dados)], ...resto }));
    return { ...r.circuitos.c, projeto: r };
  };

  test('potência cheia, sem fator de demanda; o motor pelo kVA da tabela', () => {
    expect(um('A', [luz(1000)]).ib).toBeCloseTo(1000 / 127, 9);
    expect(um('AB', [w(4000, { fp: 0.92 })]).ib).toBeCloseTo(19.76, 2);
    expect(um('ABC', [carga({ tipo: 'motor-tri', cv: '10', quantidade: 2 })]).ib).toBeCloseTo(21520 / 220 / Math.sqrt(3), 9);
  });

  test('condutores carregados: duas fases com neutro contam três', () => {
    const iz = (comNeutro: boolean) => um('AB', [w(1000)], { comNeutro }).dimensionado!.iz;
    expect(iz(false)).toBe(24);
    expect(iz(true)).toBe(21);
  });

  test('carga de reserva não soma, e o que falta nela não impede', () => {
    const reserva = w(NaN, { reserva: true });
    const r = um('A', [w(1270), reserva]);
    expect(r.ib).toBeCloseTo(10, 9);
    expect(r.projeto.atende).toBe(true);
    const so = um('A', [reserva]);
    expect(so).toMatchObject({ ib: 0, dimensionado: null, pendencias: [] });
    expect(so.avisos.join()).toMatch(/reserva/);
    expect(so.projeto.quadros.QDG).toMatchObject({ dimensionado: null, pendencias: [] });
    expect(so.projeto).toMatchObject({ pendencias: [], atende: false });
  });

  test('carga com erro: pendência no circuito dela, e os outros quadros seguem', () => {
    const r = calcularProjeto(projeto({
      quadros: [quadro('Q1'), quadro('Q2')],
      circuitos: [circuito('ruim', 'Q1', 'A', [w(0, { descricao: 'Bomba' })]), circuito('bom', 'Q2', 'A', [w(1000)])],
    }));
    expect(r.circuitos.ruim.pendencias).toEqual(['Bomba: informe uma potência maior que zero.']);
    expect(r.quadros.Q1.pendencias.join()).toMatch(/corrija as cargas/);
    expect(r.quadros.Q1.demanda).toBeNull();
    expect(r.demanda).toBeNull();
    expect(r.erros).toHaveLength(1);
    expect(r.quadros.Q2.pendencias).toEqual([]);
    expect(r.circuitos.bom.dimensionado).not.toBeNull();
    expect(mensagens(r, 'ruim')).toHaveLength(1);
  });

  test('erro em carga a distribuir ou em fator do projeto: pendência do projeto', () => {
    const daLista = calcularProjeto(doisQuadros({ aDistribuir: [w(0, { descricao: 'Forno' })] }));
    expect(mensagens(daLista, null).join()).toContain('Forno: informe uma potência');
    expect(daLista.quadros.QDG.pendencias).toEqual([]);
    const doFator = um('A', [luz(1000)], {}, { ajustes: { d1: { fator: 2, motivo: 'x', daTabela: null } } }).projeto;
    expect(mensagens(doFator, null).join()).toMatch(/Iluminação e tomadas/);
    expect(mensagens(doFator, 'QDG')).toEqual([]); // o da instalação não chega ao alimentador
    expect(doFator.circuitos.c.dimensionado).not.toBeNull();
  });

  test.each<[string, Fase[], boolean, RegExp]>([
    ['sem fase', [], true, /fases/],
    ['fase repetida', ['A', 'A'], false, /fases/],
    ['uma fase sem neutro', ['A'], false, /neutro/],
  ])('%s: pendência legível', (_, fases, comNeutro, texto) => {
    const r = um('A', [w(1000)], { fases, comNeutro });
    expect(r.dimensionado).toBeNull();
    expect(r.pendencias.join()).toMatch(texto);
    expect(r.projeto.atende).toBe(false);
    // Sem saber a fase, o alimentador sairia menor que o real.
    if (fases.length !== 1) expect(r.projeto.quadros.QDG.dimensionado).toBeNull();
  });

  test.each<[string, Partial<Trecho>, RegExp]>([
    ['comprimento', { comprimento: null }, /comprimento/],
    ['comprimento zero', { comprimento: 0 }, /comprimento/],
    ['cabo por escolher', { origemCabo: ' ' }, /Escolha o cabo/],
    ['cabo que não está no projeto', { origemCabo: 'Outro' }, /“Outro” não está no projeto/],
    ['arranjo que o cabo não tem', { arranjo: 'cabo tripolar' }, /não tem o arranjo “cabo tripolar”/],
    ['número de circuitos', { circuitosInformados: null }, /eletroduto/],
    ['número de circuitos inválido', { circuitosInformados: 1.5 }, /eletroduto/],
    ['condutores por fase', { condutoresPorFase: 0 }, /condutores por fase/],
    ['instalação', { instalacao: undefined }, /instalação/],
  ])('falta ou erro em %s: pendência legível', (_, trecho, texto) => {
    const r = um('A', [w(1000)], { trecho });
    expect(r.dimensionado).toBeNull();
    expect(r.pendencias.join()).toMatch(texto);
    expect(r.ib).toBeCloseTo(1000 / 127, 9);
    expect(naoFinitos(r)).toEqual([]);
  });

  test('origem com dois materiais no mesmo arranjo: não escolhe por conta própria', () => {
    const cabos = [...corfio, { ...corfio[0], id: 'x', material: 'aluminio' as const }];
    expect(um('A', [w(1000)], {}, { cabos }).pendencias.join()).toMatch(/mais de um material ou isolação/);
  });

  test('menos circuitos informados que condutores por fase: pendência até conferir, e depois aviso', () => {
    const paralelos = { condutoresPorFase: 2, circuitosInformados: 1 };
    const sem = um('ABC', [w(20000)], { trecho: paralelos });
    expect(sem.dimensionado).toBeNull();
    expect(sem.pendencias.join()).toMatch(/1 circuito para 2 condutores por fase/);
    expect(sem.projeto.atende).toBe(false);
    const r = um('ABC', [w(20000)], { trecho: { ...paralelos, paralelosConferidos: true } });
    expect(r.pendencias).toEqual([]);
    expect(r.dimensionado).not.toBeNull();
    expect(r.avisos.join()).toMatch(/2 condutores por fase e 1 circuito informado/);
  });

  test('fixados que não atendem: pendência e sugestão', () => {
    const r = um('AB', [w(4000, { fp: 0.92 })], { trecho: { secao: 2.5, circuitosInformados: 15 } });
    expect(r.dimensionado!.atende).toBe(false);
    expect(r.pendencias).toEqual(r.dimensionado!.pendencias);
    expect(r.dimensionado!.sugestao).toEqual({ secao: 10, in: 20 });
    expect(r.projeto.atende).toBe(false);
  });

  test('dados gerais inválidos, circuito sem quadro e identificação repetida', () => {
    for (const [dados, texto] of [
      [{ tensaoFase: 0 }, /tensões/], [{ tensaoLinha: NaN }, /tensões/], [{ tensaoLinha: 380 }, /√3/],
      [{ quedaInicialPct: -1 }, /queda inicial/i], [{ quedaInicialPct: NaN }, /queda inicial/i],
    ] as const) {
      const r = calcularProjeto(doisQuadros(dados));
      expect(mensagens(r, null).join()).toMatch(texto);
      expect(r.erros).toHaveLength(1);
      expect(r.circuitos.C1.dimensionado).toBeNull();
      expect(r.circuitos.C1.pendencias).toHaveLength(1);
      expect(naoFinitos(r)).toEqual([]);
    }
    const c = circuito('c', 'QDG', 'A', [w(1000)]);
    expect(calcularProjeto(projeto({ circuitos: [{ ...c, quadroId: 'x' }] })).circuitos.c.pendencias.join()).toMatch(/quadro/);
    expect(mensagens(calcularProjeto(projeto({ circuitos: [c, { ...c, id: 'd' }] })), null).join()).toMatch(/repetida/);
  });
});

describe('eletroduto', () => {
  const noE1 = (dados: Partial<Trecho> = {}): Partial<Trecho> => ({ eletroduto: 'E1', circuitosInformados: null, ...dados });

  test('cada trecho conta pelos condutores por fase; pendente, só reserva e alimentador também', () => {
    const r = calcularProjeto(projeto({
      quadros: [quadro('QDG'), quadro('QDS', { paiId: 'QDG', alimentador: noE1({ condutoresPorFase: 2 }) })],
      circuitos: [
        circuito('a', 'QDG', 'A', [w(1000)], { trecho: noE1() }),
        circuito('pendente', 'QDG', 'A', [], { trecho: noE1() }),
        circuito('reserva', 'QDS', 'A', [w(1000, { reserva: true })], { trecho: noE1() }),
        circuito('fora', 'QDS', 'A', [w(1000)], { trecho: { eletroduto: 'E2', circuitosInformados: 9 } }),
      ],
    }));
    for (const id of ['a', 'pendente', 'reserva']) expect(r.circuitos[id].circuitosNoEletroduto).toBe(5);
    expect(r.quadros.QDS.circuitosNoEletroduto).toBe(5);
    expect(r.circuitos.fora.circuitosNoEletroduto).toBe(1);
    expect(r.circuitos.a.dimensionado!.calculo.ampacidade!.fatores.find((f) => f.simbolo === 'fa')!.valor).toBe(0.6);
  });

  test('isolações de 70 e 90 °C juntas: todos com 70 °C, a queda com a temperatura do próprio cabo', () => {
    const p = projeto({
      circuitos: [
        circuito('pvc', 'QDG', 'A', [w(1000)], { trecho: noE1() }),
        { ...circuito('hepr', 'QDG', 'A', [w(1000)]), trecho: trechoHepr(noE1()) },
      ],
    });
    const r = calcularProjeto(p);
    // Tabela 36, 2,5 mm²: 24 A × 0,80. Em 90 °C seriam 31 A.
    expect(r.circuitos.hepr.dimensionado!.iz).toBeCloseTo(19.2, 10);
    expect(r.circuitos.hepr.dimensionado!.calculo.rCorrigido).toBeCloseTo(corfio.find((c) => c.origem === HEPR && c.secao === 2.5)!.r, 10);
    for (const id of ['pvc', 'hepr']) expect(r.circuitos[id].avisos.join()).toMatch(/70 °C e de 90 °C/);
    // O PVC declarado como de 90 °C não disfarça a mistura.
    p.circuitos[0].trecho.instalacao.classe = 90;
    expect(calcularProjeto(p).circuitos.hepr.dimensionado!.iz).toBeCloseTo(19.2, 10);
  });

  test('seções fora de três consecutivas: fator 1/√n e aviso em todos', () => {
    const com = (secao: number) => calcularProjeto(projeto({
      circuitos: [
        circuito('a', 'QDG', 'A', [luz(100)], { uso: 'iluminacao', trecho: noE1({ secao: 1.5 }) }),
        circuito('b', 'QDG', 'A', [w(1000)], { trecho: noE1({ secao }) }),
      ],
    }));
    expect(com(4).circuitos.a.avisos).toEqual([]);
    for (const id of ['a', 'b']) {
      const { avisos, dimensionado } = com(6).circuitos[id];
      expect(avisos.join()).toMatch(/três seções consecutivas.*1\/√2/);
      const { fatores, passos } = dimensionado!.calculo.ampacidade!;
      expect(fatores.find((f) => f.simbolo === 'fa')!.valor).toBeCloseTo(1 / Math.sqrt(2), 12);
      expect(passos.find((x) => x.titulo === 'Fator de agrupamento')!.referencia).toMatch(/6\.2\.5\.5\.5.*1\/√2/);
    }
  });

  test('três circuitos de 3 kW e um de 45 kW juntos: refaz todos com 1/√4', () => {
    const pequenos = ['a', 'b', 'c'].map((id) => circuito(id, 'QDG', 'ABC', [w(3000)], { trecho: noE1() }));
    const grande = circuito('grande', 'QDG', 'ABC', [w(45000)], { trecho: noE1() });
    const r = calcularProjeto(projeto({ circuitos: [...pequenos, grande] }));
    // 118,1 A: 95 mm² conduz 207 × 0,65 = 134,6 A, mas 207 × 0,5 = 103,5 A.
    const d = r.circuitos.grande.dimensionado!;
    expect(d.secao).toBeGreaterThan(95);
    expect(d.iz).toBeGreaterThanOrEqual(125);
    for (const c of Object.values(r.circuitos)) {
      expect(c.dimensionado!.calculo.ampacidade!.fatores.find((f) => f.simbolo === 'fa')!.valor).toBe(0.5);
    }
    // A ordem não muda nada, e a opção dos pouco carregados não vale nesse eletroduto.
    expect(calcularProjeto(projeto({ circuitos: [grande, ...pequenos].reverse() })).circuitos).toEqual(r.circuitos);
    const leves = calcularProjeto(projeto({ desprezarLeves: true, circuitos: [...pequenos, grande] }));
    expect(leves.circuitos.grande.dimensionado).toEqual(d);
    expect(leves.circuitos.grande.circuitosNoEletroduto).toBe(4);
    expect(leves.circuitos.a.avisos.join()).toMatch(/pouco carregados não foi aplicada/);
  });

  // Seis circuitos trifásicos de 9 kW em HEPR, enterrados, todos no E1.
  const enterrados = (instalacao: Partial<Trecho['instalacao']>) => projeto({
    circuitos: Array.from({ length: 6 }, (_, i) => {
      const t = trechoHepr(noE1());
      return {
        ...circuito(`c${i}`, 'QDG', 'ABC', [w(9000)]),
        trecho: { ...t, instalacao: { ...t.instalacao, metodo: '61A', temperatura: 20, resistividadeSolo: 2.5, ...instalacao } },
      };
    }),
  });

  test('nome de eletroduto só vale com o agrupamento em feixe', () => {
    const espacados = calcularProjeto(enterrados({ agrupamento: 'eletrodutos-enterrados', distancia: '1,0' }));
    expect(espacados.circuitos.c0.dimensionado).toBeNull();
    expect(espacados.circuitos.c0.pendencias.join()).toMatch(/feixe.*apague o nome/i);
    const feixe = calcularProjeto(enterrados({ agrupamento: 'feixe' }));
    expect(feixe.circuitos.c0.pendencias).toEqual([]);
    expect(feixe.circuitos.c0.dimensionado!.secao).toBe(6);
    expect(feixe.circuitos.c0.avisos.join()).toMatch(/eletrodutos enterrados vizinhos/);
  });

  test.each([
    ['63', 'diretamente-enterrados', /não se aplica/], ['11', 'camada-parede', /feixe/],
  ] as const)('método %s em %s com nome de eletroduto: pendência, mesmo sozinho', (metodo, agrupamento, texto) => {
    const p = enterrados({ metodo, agrupamento, distancia: 'nula' });
    p.circuitos.length = 1;
    const r = calcularProjeto(p);
    expect(r.circuitos.c0.dimensionado).toBeNull();
    expect(r.circuitos.c0.pendencias.join()).toMatch(texto);
    expect(r.atende).toBe(false);
  });

  test('nomes iguais aos olhos são o mesmo eletroduto', () => {
    const r = calcularProjeto(projeto({
      circuitos: ['E1', 'Ｅ１', 'e\u200b1', ' é\u00ad 1'].map((eletroduto, i) =>
        circuito(`c${i}`, 'QDG', 'A', [w(100)], { trecho: noE1({ eletroduto }) })),
    }));
    expect(Object.values(r.circuitos).map((c) => c.circuitosNoEletroduto)).toEqual([4, 4, 4, 4]);
  });

  test('temperatura ou método diferentes no mesmo eletroduto: aviso', () => {
    const com = (instalacao: Partial<Trecho['instalacao']>) => {
      const p = projeto({ circuitos: ['a', 'b'].map((id) => circuito(id, 'QDG', 'A', [w(100)], { trecho: noE1() })) });
      Object.assign(p.circuitos[1].trecho.instalacao, instalacao);
      return calcularProjeto(p).circuitos.a.avisos.join();
    };
    expect(com({})).toBe('');
    expect(com({ temperatura: 40 })).toMatch(/temperaturas ambientes ou métodos/);
    expect(com({ metodo: '3' })).toMatch(/temperaturas ambientes ou métodos/);
  });

  test('pouco carregado não perde seção quando o limite de queda afrouxa', () => {
    // Catálogo com o cabo de 6 mm² pior que o de 4: sem os leves o alimentador cai para 4 e a queda dele diminui.
    const cabos = corfio.map((c) => (c.secao === 6 && c.arranjo.includes('trifólio') ? { ...c, r: 12 } : c));
    const r = (desprezarLeves: boolean) => calcularProjeto(projeto({
      cabos, desprezarLeves, quedaInicialPct: 1,
      quadros: [quadro('QDG', { ajuste: ajuste(0), alimentador: noE1({ comprimento: 10 }) })],
      circuitos: [
        circuito('tri', 'QDG', 'ABC', [w(24 * 220 * Math.sqrt(3))]),
        circuito('leve', 'QDG', 'A', [w(127 * 6)], { trecho: noE1({ comprimento: 25 }) }),
      ],
    }));
    const [antes, depois] = [r(false), r(true)];
    expect(antes.quadros.QDG.dimensionado!.secao).toBe(6);
    expect(depois.quadros.QDG.dimensionado!.secao).toBe(4);
    expect(depois.quadros.QDG.quedaPct).toBeLessThan(antes.quadros.QDG.quedaPct);
    expect(depois.circuitos.leve.avisos.join()).toMatch(/tratado como pouco/i);
    expect(depois.circuitos.leve.dimensionado!.secao).toBe(antes.circuitos.leve.dimensionado!.secao);
    expect(depois.circuitos.leve.ib).toBeLessThanOrEqual(0.3 * depois.circuitos.leve.dimensionado!.iz);
  });

  test('desprezar leves: o pendente continua contando, e sem nome de eletroduto não vale', () => {
    const r = calcularProjeto(projeto({
      desprezarLeves: true,
      circuitos: [
        circuito('leve', 'QDG', 'A', [w(127)], { trecho: noE1() }),
        circuito('cheio', 'QDG', 'A', [w(1270)], { trecho: noE1() }),
        circuito('pendente', 'QDG', 'A', [], { trecho: noE1() }),
        circuito('solto', 'QDG', 'A', [w(127)], { trecho: { circuitosInformados: 3 } }),
      ],
    }));
    expect(r.circuitos.leve.circuitosNoEletroduto).toBe(3);
    expect(r.circuitos.cheio.circuitosNoEletroduto).toBe(2);
    expect(r.circuitos.cheio.avisos.join()).toMatch(/1 circuito pouco carregado/);
    expect(r.circuitos.solto).toMatchObject({ circuitosNoEletroduto: 3, avisos: [] });
  });
});

// Pior queda, em %, entre as três fases e as duas sequências, por soma vetorial em relação à tensão da própria fase.
// `neutro`: impedância do neutro em relação à da fase.
function quedaPorFasores(correntes: number[], fp: number, r: number, x: number, metros: number, neutro: number): number {
  const quedas = [1, -1].flatMap((sequencia) => [0, 1, 2].map((fase) => {
    let re = 0;
    let im = 0;
    correntes.forEach((i, k) => {
      const angulo = -Math.acos(fp) + sequencia * (fase - k) * 2 * Math.PI / 3;
      const vezes = (k === fase ? 1 : 0) + neutro;
      re += vezes * i * Math.cos(angulo);
      im += vezes * i * Math.sin(angulo);
    });
    return (metros / 1000) * (r * re - x * im);
  }));
  return Math.max(...quedas) / (220 / Math.sqrt(3)) * 100;
}

const referenciaDaQueda = (r: ResultadoProjeto, id: string) =>
  r.quadros[id].dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda de tensão')!.referencia;

describe('cada circuito sozinho na queda do alimentador', () => {
  const doisDe3500 = (ligados: string[], secoes?: ResultadoProjeto) => projeto({
    atividade: 'residencia',
    quadros: [quadro('QDG', { alimentador: { comprimento: 20, secao: secoes?.quadros.QDG.dimensionado!.secao ?? null } })],
    circuitos: ['A', 'B'].map((fase, i) => circuito(`c${i}`, 'QDG', fase, [w(3500, { tipo: 'tug' })],
      { nome: `Tomadas ${i}`, trecho: { comprimento: 15, secao: secoes?.circuitos[`c${i}`].dimensionado!.secao ?? null } }))
      .filter((c) => ligados.includes(c.id)),
  });

  test('dois circuitos monofásicos: vale também com um só ligado', () => {
    const r = calcularProjeto(doisDe3500(['c0', 'c1']));
    expect(r.atende).toBe(true);
    // As mesmas seções, só com o c0: nada piora.
    const so = calcularProjeto(doisDe3500(['c0'], r));
    expect(so.atende).toBe(true);
    expect(so.circuitos.c0.quedaAcumuladaPct).toBeLessThanOrEqual(r.circuitos.c0.quedaAcumuladaPct * (1 + 1e-9));
    expect(referenciaDaQueda(r, 'QDG')).toBe('Fase A, a mais desfavorável, só com o circuito 1 “Tomadas 0” ligado; retorno pelo neutro e o mesmo fator de potência nas fases');
  });

  test('três níveis: um circuito de dois quadros abaixo define a queda do primeiro', () => {
    const r = calcularProjeto(projeto({
      quadros: [quadro('Q1', { alimentador: { comprimento: 10, secao: 16 }, ajuste: ajuste(0.2) }),
        quadro('Q2', { paiId: 'Q1', alimentador: { comprimento: 5, secao: 10 }, ajuste: ajuste(0.2) }),
        quadro('Q3', { paiId: 'Q2', alimentador: { comprimento: 5, secao: 10 }, ajuste: ajuste(0.2) })],
      circuitos: [circuito('neto', 'Q3', 'A', [w(2540)], { nome: 'Neto' }),
        ...['A', 'B', 'C'].map((f) => circuito(f, 'Q1', f, [w(1270)]))],
    }));
    // 2 · 20 A · 0,010 km · 1,448 Ω/km = 0,5792 V sobre 127,0171 V.
    expect(r.quadros.Q1.quedaPct).toBeCloseTo(0.5792 / 127.0171 * 100, 5);
    expect(referenciaDaQueda(r, 'Q1')).toMatch(/“Neto”/);
  });

  test('a demanda de um quadro abaixo também é um caso, e o fator de potência é o de cada caso', () => {
    const r = calcularProjeto(projeto({
      quadros: [quadro('Q1', { alimentador: { comprimento: 10, secao: 25 }, ajuste: ajuste(0.1) }),
        quadro('Q2', { paiId: 'Q1', reservaPct: 50, alimentador: { secao: 25 } })],
      circuitos: [circuito('a', 'Q2', 'A', [w(2540, { fp: 0.8 })]), circuito('b', 'Q1', 'B', [w(1270)])],
    }));
    expect(referenciaDaQueda(r, 'Q1')).toBe('Fase A, a mais desfavorável, com a demanda do quadro Q2; retorno pelo neutro e o mesmo fator de potência nas fases');
    const x = corfio.find((c) => c.arranjo.includes('trifólio') && c.secao === 25)!.x;
    expect(r.quadros.Q1.quedaPct).toBeCloseTo(quedaPorFasores([2540 / 0.8 / 127 * 1.5, 0, 0], 0.8, r.quadros.Q1.dimensionado!.calculo.rCorrigido, x, 10, 1), 9);
  });

  test('só cargas trifásicas: o cálculo equilibrado, sem caso', () => {
    const r = calcularProjeto(projeto({
      quadros: [quadro('QDG', { alimentador: { comprimento: 20 } })],
      circuitos: [circuito('a', 'QDG', 'ABC', [w(9000)]), circuito('b', 'QDG', 'ABC', [w(4000)])],
    }));
    const { dimensionado, quedaPct, ib } = r.quadros.QDG;
    expect(quedaPct).toBeCloseTo(Math.sqrt(3) * ib * 0.02 * dimensionado!.calculo.rCorrigido / 220 * 100, 12);
    expect(referenciaDaQueda(r, 'QDG')).toBeUndefined();
  });
});

describe('cargas entre fases junto de cargas na outra fase', () => {
  // Valores mínimos, por fasores exatos na sequência A-B-C, num alimentador de 40 m; a conta por fase dava o que está em `antes`.
  const caso = (tensoes: Pick<Projeto, 'tensaoLinha' | 'tensaoFase'>, secao: number, cargas: [string, number, number][]) => calcularProjeto(projeto({
    ...tensoes, quadros: [quadro('QDG', { alimentador: { comprimento: 40, secao }, ajuste: ajuste(1) })],
    circuitos: cargas.map(([fases, potencia, fp], i) => circuito(`c${i}`, 'QDG', fases, [w(potencia, { fp })])),
  })).quadros.QDG;
  const EM_380 = { tensaoLinha: 380, tensaoFase: 220 };
  const EM_220 = { tensaoLinha: 220, tensaoFase: 127 };
  const tres = (x: [string, number, number]) => [x, x, x];
  const CHUVEIROS = [...tres(['AB', 5500, 1]), ...tres(['C', 3000, 0.92])];
  const MISTO: [string, number, number][] = [['A', 1000, 0.92], ['C', 2000, 0.92], ['C', 2000, 0.92], ['AB', 5500, 1], ['ABC', 4000, 0.85]];
  test.each([
    ['chuveiros, 380 V', EM_380, 10, CHUVEIROS, { antes: 1.86, minimo: 3.45, maximo: 3.6 }],
    ['chuveiros, 220 V', EM_220, 25, CHUVEIROS, { antes: 2.31, minimo: 4.34, maximo: 4.5 }],
    ['misto, 380 V', EM_380, 6, MISTO, { antes: 2.11, minimo: 2.79, maximo: 3.1 }],
    ['misto, 220 V', EM_220, 10, MISTO, { antes: 3.68, minimo: 4.89, maximo: 5.4 }],
  ])('%s', (_, tensoes, secao, cargas, { antes, minimo, maximo }) => {
    const { quedaPct, dimensionado } = caso(tensoes, secao, cargas);
    expect(quedaPct).toBeGreaterThan(minimo - 0.005);
    expect(quedaPct).toBeGreaterThan(antes);
    expect(quedaPct).toBeLessThan(maximo);
    const [queda, percentual] = dimensionado!.calculo.passos.filter((x) => x.titulo.startsWith('Queda'));
    expect(queda.referencia).toMatch(/^Tensão entre .* a mais prejudicada, com a demanda, na sequência de fases A-/);
    // A substituição escrita dá o valor do passo.
    const conta = (texto: string) => Function(`return ${texto.split('=')[1].replace(/\./g, '').replace(/,/g, '.').replace(/·/g, '*').replace(/√3/g, 'Math.sqrt(3)')}`)() as number;
    expect(conta(queda.substituicao)).toBeCloseTo(queda.valor, 3);
    expect(conta(percentual.substituicao)).toBeCloseTo(quedaPct, 3);
  });

  test('quadro do roteiro: Ia e Ir refeitos à mão, na fase C com a sequência A-C-B', () => {
    const q = calcularProjeto(estudoDoRoteiro().projeto).quadros.QDG;
    const passo = q.dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda de tensão')!;
    expect(passo.referencia).toContain('Tensão entre a fase C e o neutro, a mais prejudicada, com a demanda, na sequência de fases A-C-B.');
    // Fase C: tomadas (fator 0,86) e ar, a 220 V e FP 0,92, contam na fase e no neutro; a bomba só na fase; o chuveiro, em
    // A-B, fica de fora; a iluminação, em A, volta pelo neutro 120° à frente da tensão de C.
    const seno = (fp: number) => Math.sqrt(1 - fp * fp);
    const mono = (2000 * 0.86 + 2000) / 0.92 / (380 / Math.sqrt(3));
    const bomba = 3680 / 0.85 / 0.85 / (Math.sqrt(3) * 380);
    const luz = 1000 * 0.86 / 0.92 / (380 / Math.sqrt(3));
    const angulo = 2 * Math.PI / 3 - Math.acos(0.92);
    const ia = 2 * mono * 0.92 + bomba * 0.85 + luz * Math.cos(angulo);
    const ir = 2 * mono * seno(0.92) + bomba * seno(0.85) - luz * Math.sin(angulo);
    expect(passo.valor).toBeCloseTo(0.015 * (3.949 * ia + 0.1029 * ir), 1);
    const [, escritoIa, escritoIr] = /· ([\d,]+) \+ [\d,]+ · ([\d,]+)\)$/.exec(passo.substituicao)!.map((x) => Number(x.replace(',', '.')));
    expect(escritoIa).toBeCloseTo(ia, 0);
    expect(escritoIr).toBeCloseTo(ir, 0);
  });

  test('só trifásico: a conta de sempre, com o texto de sempre', () => {
    for (const [tensoes, secao, queda] of [[EM_380, 10, 1.93], [EM_220, 35, 1.74]] as const) {
      const r = caso(tensoes, secao, [['ABC', 30000, 0.92]]);
      expect(r.quedaPct).toBeCloseTo(queda, 2);
      expect(r.dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda de tensão')!.formula).toBe('ΔV = √3 · I · (L / 1000) · (R · cos φ + X · sen φ)');
    }
  });
});

describe('queda do alimentador desequilibrado', () => {
  const um = (dados: Partial<Trecho>, terminal: Partial<Trecho>, fases = 'A') => calcularProjeto(projeto({
    quadros: [quadro('QDG', { alimentador: { comprimento: 60, ...dados } })],
    circuitos: [circuito('c', 'QDG', fases, [w(4000)], { trecho: terminal })],
  }));
  const equilibrada = (r: ResultadoProjeto) => {
    const { calculo } = r.quadros.QDG.dimensionado!;
    return (Math.sqrt(3) * r.quadros.QDG.ib * 0.06 * calculo.rCorrigido) / 220 * 100;
  };

  test('equilibrado: exatamente o de antes, com os mesmos passos', () => {
    const r = um({ secao: 25 }, {}, 'ABC');
    expect(r.quadros.QDG.quedaPct).toBeCloseTo(equilibrada(r), 12);
    expect(r.quadros.QDG.dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda de tensão')!.formula).toContain('√3 · I ·');
  });

  test('uma fase só: o dobro da queda por fase, no resultado, nos passos e no limite do circuito', () => {
    // 35 mm² era a seção automática no cálculo equilibrado. O terminal, com 6 mm², tem 3,9% e caberia nos 5%.
    const r = um({ secao: 35 }, { comprimento: 20, secao: 6 });
    const { QDG } = r.quadros;
    expect(QDG.quedaPct).toBeCloseTo(2 * equilibrada(r), 2);
    expect(equilibrada(r) + r.circuitos.c.quedaPct).toBeLessThan(5);
    expect(r.circuitos.c.quedaAcumuladaPct).toBeGreaterThan(5);
    expect(r.circuitos.c.pendencias.join()).toMatch(/acima do limite/);
    expect(r.atende).toBe(false);
    const { calculo } = QDG.dimensionado!;
    const passo = (titulo: string) => calculo.passos.find((x) => x.titulo === titulo)!;
    expect(passo('Queda percentual').valor).toBe(QDG.quedaPct);
    expect(passo('Queda de tensão').formula).toContain('2 · IA - (IB + IC) / 2');
    expect(passo('Queda de tensão').valor).toBeCloseTo(calculo.quedaV, 12);
    expect(calculo.quedaV / (220 / Math.sqrt(3)) * 100).toBeCloseTo(QDG.quedaPct, 12);
    // Automáticas, o alimentador fica com a da capacidade, abaixo do total, e o circuito cresce com o que sobra.
    const automatico = um({ comprimento: 12 }, { comprimento: 20 });
    expect(automatico.quadros.QDG.dimensionado).toMatchObject({ criterio: 'ampacidade' });
    expect(automatico.circuitos.c.dimensionado).toMatchObject({ criterio: 'queda' });
    expect(automatico.atende).toBe(true);
  });

  test('a substituição escrita dá o valor do passo, e o Word a entende', () => {
    for (const dados of [{ secao: 50 }, { secao: 50, neutroReduzido: true }, { secao: 16, condutoresPorFase: 2, circuitosInformados: 2 }]) {
      for (const fp of [1, 0.95, 0.6]) {
        const p = projeto({
          quadros: [quadro('QDG', { alimentador: { comprimento: 60, ...dados } })],
          circuitos: [circuito('a', 'QDG', 'A', [w(4000, { fp })]), circuito('b', 'QDG', 'B', [w(1500, { fp })])],
        });
        const { passos } = calcularProjeto(p).quadros.QDG.dimensionado!.calculo;
        for (const titulo of ['Queda de tensão', 'Queda percentual', 'Tensão na carga']) {
          const passo = passos.find((x) => x.titulo === titulo)!;
          const conta = passo.substituicao.split(' = ')[1].replaceAll('.', '').replaceAll(',', '.').replaceAll('·', '*').replace(/√3/g, 'Math.sqrt(3)');
          expect(Number(new Function(`return ${conta}`)()), passo.substituicao).toBeCloseTo(passo.valor, 3);
          // Uma equação que o Word não entende sai como um texto só.
          expect(equacao(passo.formula).length).toBeGreaterThan(1);
          expect(equacao(passo.substituicao).length).toBeGreaterThan(1);
        }
      }
    }
  });

  test('neutro reduzido aumenta a parte dele', () => {
    const cheio = um({ secao: 50 }, {}).quadros.QDG;
    const reduzido = um({ secao: 50, neutroReduzido: true }, {}).quadros.QDG;
    // 50 mm² com neutro de 25: 1 + 2 no lugar de 1 + 1.
    expect(reduzido.dimensionado!.neutro).toBe(25);
    expect(reduzido.quedaPct / cheio.quedaPct).toBeCloseTo(1.5, 12);
    expect(reduzido.dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda de tensão')!.formula).toContain('Sfase / Sneutro');
  });

  test('igual à soma vetorial, com a sequência de fases mais desfavorável', () => {
    const p = projeto({
      quadros: [quadro('QDG', { reservaPct: 10, alimentador: { comprimento: 40, secao: 16 } })],
      circuitos: [['A', 5000], ['B', 2000], ['C', 700]].map(([f, pot]) =>
        circuito(String(f), 'QDG', String(f), [w(Number(pot), { fp: 0.8 })])),
    });
    const { QDG } = calcularProjeto(p).quadros;
    const { rCorrigido: r } = QDG.dimensionado!.calculo;
    const x = 0.09648;
    const correntes = [5000, 2000, 700].map((pot) => pot / 0.8 / 127 * 1.1);
    expect(QDG.quedaPct).toBeCloseTo(quedaPorFasores(correntes, 0.8, r, x, 40, 1), 9);
  });
});

test('motor trifásico fora das três fases e monofásico em trifásico: pendência', () => {
  const de = (fases: string, tipo: TipoCarga, quantidade = 1, reserva = false) => calcularProjeto(projeto({
    circuitos: [circuito('c', 'QDG', fases, [w(500), carga({ tipo, cv: '1', quantidade, reserva })])],
  })).circuitos.c;
  for (const fases of ['A', 'AB']) {
    expect(de(fases, 'motor-tri').dimensionado).toBeNull();
    expect(de(fases, 'motor-tri').pendencias.join()).toMatch(/motor trifásico.*três fases/i);
    expect(de(fases, 'motor-mono').pendencias).toEqual([]);
  }
  expect(de('ABC', 'motor-tri').pendencias).toEqual([]);
  expect(de('ABC', 'motor-mono', 2).pendencias.join()).toMatch(/múltipla de 3/);
  expect(de('ABC', 'motor-mono', 3).pendencias).toEqual([]);
  expect(de('A', 'motor-tri', 1, true).pendencias).toEqual([]);
});

test('campo ausente, null ou de outro tipo: pendência legível, sem exceção', () => {
  const caminhos = (valor: unknown, caminho: string[] = []): string[][] =>
    (valor && typeof valor === 'object' ? Object.entries(valor).flatMap(([k, v]) =>
      (caminho[0] === 'cabos' && caminho.length === 1 && Number(k) > 1 ? [] : [[...caminho, k], ...caminhos(v, [...caminho, k])])) : []);
  const usado = corfio.findIndex((c) => c.secao === 2.5 && c.arranjo === '2 condutores justapostos');
  const usado90 = corfio.findIndex((c) => c.origem === HEPR && c.secao === 2.5 && c.arranjo === '2 condutores justapostos');
  const original = doisQuadros({
    ajustes: { d1: ajuste(0.5) },
    cabos: [corfio[usado], corfio[usado90], ...corfio.filter((c, i) => i !== usado && i !== usado90 && [2.5, 4, 6, 10].includes(c.secao))],
  });
  // Dois cabos de 90 °C no mesmo eletroduto e um enterrado.
  for (const [id, eletroduto] of [['H1', 'E9'], ['H2', 'E9'], ['H3', '']]) {
    original.circuitos.push({ ...circuito(id, 'QDG', 'A', [w(100, { fp: 0.8 })]), trecho: trechoHepr({ eletroduto, circuitosInformados: 1 }) });
  }
  Object.assign(original.circuitos.at(-1)!.trecho.instalacao, { metodo: '61A', temperatura: 20, resistividadeSolo: 2.5 });
  original.quadros[0].ajuste = ajuste(0.5);
  original.quadros[1].ajustes = { d1: ajuste(0.9) };
  original.circuitos[0].cargas[0].ajuste = ajuste(0.5);
  original.circuitos[0].cargas.push(luz(100), w(100, { reserva: true }), carga({ tipo: 'motor-mono', cv: '1/3' }));
  original.circuitos[0].trecho.eletroduto = 'E1';
  const semTroca = calcularProjeto(original);
  expect(semTroca).toMatchObject({ atende: true });
  // Trocas que dão outro projeto válido, ou que só mudam um texto livre.
  const LIVRES = ['id', 'nome', 'local', 'numero', 'descricao', 'motivo', 'curva', 'tipoDisjuntor', 'fonte', 'daTabela'];
  const valida = (caminho: string[], antes: unknown, valor: unknown) => {
    const campo = caminho.at(-1)!;
    if (LIVRES.includes(campo)) return true;
    if (typeof valor === 'boolean') return typeof antes === 'boolean';
    if (Array.isArray(valor)) return false;
    if (campo === 'ajustes' && typeof valor === 'object') return valor !== null;
    if (valor === 7) return campo === 'disjuntor' || (typeof antes === 'number' && campo !== 'classe');
    if (valor === null) return ['paiId', 'secao', 'disjuntor', 'arranjo'].includes(campo) && caminho[0] !== 'cabos';
    if (valor === undefined) return ['ajuste', 'd1', 'cv'].includes(campo) || (campo === 'ajustes' && caminho[0] === 'quadros');
    return valor === 'x' && (campo === 'eletroduto' || (caminho[0] === 'cabos' && typeof antes === 'string' && campo !== 'material'));
  };
  const todos = caminhos(original);
  expect(todos.length).toBeGreaterThan(150);
  for (const caminho of todos) {
    for (const troca of [undefined, null, true, false, 7, 'x', [], [1], {}, 'o próprio valor numa lista']) {
      const p = structuredClone(original);
      const dono = caminho.slice(0, -1).reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, p);
      const antes = dono[caminho.at(-1)!];
      const valor = typeof troca === 'string' && troca !== 'x' ? [antes] : troca;
      dono[caminho.at(-1)!] = valor;
      const onde = `${caminho.join('.')} = ${JSON.stringify(valor)}`;
      const r = calcularProjeto(p);
      expect(naoFinitos(r), onde).toEqual([]);
      expect(r.pendencias.every((x) => x.mensagem && !/undefined|null|\[object/.test(x.mensagem)), onde).toBe(true);
      if (!valida(caminho, antes, valor) && !r.pendencias.length) expect(r, onde).toEqual(semTroca);
    }
  }
  const sem = (mudar: (p: Projeto) => void) => {
    const p = doisQuadros();
    mudar(p);
    return calcularProjeto(p);
  };
  const nada = null as never;
  expect(sem((p) => { p.circuitos[0].trecho = nada; }).circuitos.C1.pendencias.join()).toMatch(/comprimento.*cabo.*instalação/i);
  expect(sem((p) => { p.circuitos[0].cargas = nada; }).circuitos.C1.pendencias.join()).toMatch(/sem carga/);
  expect(sem((p) => { p.circuitos[0].fases = nada; }).circuitos.C1.pendencias.join()).toMatch(/fases/);
  expect(sem((p) => { p.disjuntores = nada; }).circuitos.C1.pendencias.join()).toMatch(/disjuntores/);
  expect(sem((p) => { p.quadros[1].alimentador = nada; }).quadros.QDG.pendencias.join()).toMatch(/comprimento/);
  expect(mensagens(sem((p) => { p.atividade = nada; }), null).join()).toMatch(/atividade/);
  expect(mensagens(sem((p) => { p.origem = nada; }), null).join()).toMatch(/origem/);
  // Sim ou não com outro tipo: pendência, e o lado seguro no cálculo.
  for (const estranho of [undefined, null, 'false', 1, {}] as never[]) {
    const carregado = sem((p) => { p.circuitos[2].trecho.neutroCarregado = estranho; }).circuitos.C3;
    expect(carregado.pendencias.join()).toMatch(/neutro.*carregado/i);
    expect(carregado.dimensionado!.calculo.ampacidade!.fatores.map((f) => f.simbolo)).toContain('fn');
    const reserva = sem((p) => { p.circuitos[0].cargas[0].reserva = estranho; }).circuitos.C1;
    expect(reserva.ib).toBeCloseTo(10, 9);
    expect(reserva.pendencias.join()).toMatch(/reserva/);
    const neutro = sem((p) => { p.circuitos[1].comNeutro = estranho; }).circuitos.C2;
    expect(neutro.dimensionado!.iz).toBe(21);
    expect(neutro.pendencias.join()).toMatch(/neutro/);
    const reduzido = sem((p) => { Object.assign(p.quadros[1].alimentador, { neutroReduzido: estranho, secao: 50 }); }).quadros.QDG;
    expect(reduzido.dimensionado!.neutro).toBe(50);
    expect(reduzido.pendencias.join()).toMatch(/redução do neutro/);
    const paralelos = sem((p) => { Object.assign(p.quadros[1].alimentador, { paralelosConferidos: estranho, condutoresPorFase: 2 }); }).quadros.QDG;
    expect(paralelos.dimensionado).toBeNull();
    const leves = sem((p) => { p.desprezarLeves = estranho; });
    expect(mensagens(leves, null).join()).toMatch(/pouco carregados/);
    expect(leves.circuitos).toEqual(sem(() => {}).circuitos);
  }
  // Números por coerção: true e [1] passariam por 1.
  for (const estranho of [true, [1]] as never[]) {
    expect(sem((p) => { p.circuitos[0].cargas[0].fp = estranho; }).circuitos.C1.pendencias.join()).toMatch(/fator de potência/);
    expect(sem((p) => { p.circuitos[0].trecho.instalacao.resistividadeSolo = estranho; }).circuitos.C1.pendencias.join()).toMatch(/resistividade/i);
  }
  expect(mensagens(sem((p) => { p.ajustes = [] as never; }), null).join()).toMatch(/fatores de demanda/);
  // Classe por escolher com cabo de 90 °C: é o que falta, e não uma mistura de isolações.
  for (const mudar of [(t: Trecho) => { t.instalacao.classe = nada; }, (t: Trecho) => { t.instalacao = nada; }]) {
    const p = structuredClone(original);
    mudar(p.circuitos.find((c) => c.id === 'H1')!.trecho);
    const { H1, H2 } = calcularProjeto(p).circuitos;
    expect(H1.pendencias.join()).toMatch(/classe da isolação|instalação/);
    expect(new Set(H1.pendencias).size).toBe(H1.pendencias.length);
    for (const c of [H1, H2]) expect(c.avisos.join()).not.toMatch(/70 °C e de 90 °C/);
  }
  // Sem o tipo, a carga ficaria fora da demanda; sem a unidade, W valeria como VA.
  expect(sem((p) => { p.circuitos[0].cargas[0].tipo = nada; }).circuitos.C1.pendencias.join()).toMatch(/tipo da carga/);
  expect(sem((p) => { p.circuitos[0].cargas[0].unidade = nada; }).circuitos.C1.pendencias.join()).toMatch(/unidade/);
}, 30000);

// Sorteio com semente fixa (mulberry32).
function sorteio(semente: number) {
  let s = semente;
  const n = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { n, um: <T,>(lista: readonly T[]): T => lista[Math.floor(n() * lista.length)], sim: (chance: number) => n() < chance };
}

// `sujo`: a chance de cada campo vir errado ou por preencher.
function projetoSorteado(semente: number, sujo: number): Projeto {
  const { n, um, sim } = sorteio(semente);
  const ruim = <T,>(bom: T, ...ruins: T[]) => (sim(sujo) ? um(ruins) : bom);
  const trecho = (metros: number): Partial<Trecho> => ({
    comprimento: ruim<number | null>(1 + n() * metros, null, 0, NaN, 1e308),
    condutoresPorFase: ruim(sim(0.1) ? 2 : 1, 0, 1.5, NaN),
    secao: sim(sujo) ? um([1.5, 4, 25, 77]) : null, disjuntor: sim(sujo) ? um([0, 10, 63]) : null,
    eletroduto: sim(0.6) ? um(['E1', 'e 1', 'E2', 'E3', 'E4']) : '', circuitosInformados: ruim<number | null>(um([1, 2, 3]), null, 0, NaN),
    neutroCarregado: sim(0.2), neutroReduzido: sim(0.2), paralelosConferidos: !sim(sujo), origemCabo: ruim(corfio[0].origem, '', 'Outro'),
  });
  const cargaSorteada = (fases: string) => {
    const tipo = um<TipoCarga>(['iluminacao', 'tug', 'agua', 'ar-unitario', 'solda-arco', 'especifico',
      ruim<TipoCarga>(fases.length === 3 ? 'motor-tri' : 'motor-mono', 'motor-tri', 'motor-mono')]);
    return carga({
      tipo, potencia: ruim(50 + n() * (sim(0.1) ? 9000 : 1500), 0, NaN, 1e308, 1e-320), quantidade: ruim(um([1, 1, 2]), 0, 1.5), fp: ruim(0.7 + n() * 0.3, 0, 2),
      unidade: um(['W', 'VA']), reserva: sim(0.1), ...(tipo.startsWith('motor') && sim(0.5) && { cv: ruim(um(['1', '3']), '99') }),
      ...(tipo.startsWith('motor') && { rendimento: ruim<number | null>(0.7 + n() * 0.3, null, 0, 90) }),
    });
  };
  const quadros = Array.from({ length: 1 + Math.floor(n() * 4) }, (_, i) => {
    const q = quadro(`q${i}`, {
      paiId: i && sim(0.8) ? `q${Math.floor(n() * i)}` : null, reservaPct: ruim(sim(0.3) ? 20 : 0, -5, NaN, 1e308),
      ...(sim(0.2) && { ajuste: ajuste(ruim(n(), 3, NaN)) }), alimentador: trecho(8),
    });
    return sim(0.4) ? { ...q, alimentador: { ...q.alimentador, ...trechoHepr(), comprimento: q.alimentador.comprimento } } : q;
  });
  const circuitos = Array.from({ length: Math.floor(n() * 14) }, (_, i) => {
    const fases = um(['A', 'B', 'C', 'AB', 'BC', 'CA', 'ABC']);
    const c = circuito(`c${i}`, um(quadros).id, ruim(fases, '', 'AA'), sim(sujo) ? [] : Array.from({ length: um([1, 1, 2]) }, () => cargaSorteada(fases)), {
      uso: um(['iluminacao', 'forca']), trecho: trecho(15), ...(fases.length === 2 && { comNeutro: sim(0.5) }),
    });
    if (sim(sujo)) Object.assign(c.trecho.instalacao, { metodo: '61A', tipoCabo: 'unipolar', agrupamento: 'eletrodutos-enterrados', distancia: '1,0', resistividadeSolo: 2.5 });
    return sim(0.2) ? { ...c, trecho: trechoHepr({ ...c.trecho, origemCabo: HEPR }) } : c;
  });
  // Todo quadro com ao menos um circuito, para que alguns projetos atendam.
  for (const q of quadros) {
    if (!sim(sujo) && !circuitos.some((c) => c.quadroId === q.id)) circuitos.push(circuito(`de-${q.id}`, q.id, 'A', [w(500)]));
  }
  return projeto({
    quadros, circuitos, desprezarLeves: sim(0.5), origem: um(['entrega-bt', 'trafo-ou-gerador']),
    atividade: um(['escritorio', 'residencia', 'loja', 'escola']), quedaInicialPct: ruim(sim(0.3) ? n() : 0, 6, NaN, -1),
    aDistribuir: sim(sujo) ? [cargaSorteada('A')] : [], ajustes: sim(sujo) ? { d1: ajuste(um([0.5, 7])) } : {},
  });
}

type Fasor = [number, number];
const polar = (modulo: number, graus: number): Fasor => [modulo * Math.cos(graus * Math.PI / 180), modulo * Math.sin(graus * Math.PI / 180)];
const SEQUENCIAS = [[0, -120, 120], [0, 120, -120]]; // os ângulos das tensões de fase A, B e C: não se sabe qual

// A maior queda exata entre as três tensões de fase e as três de linha, em %, com o neutro em série.
function quedaExata(correntes: Fasor[], angulos: number[], r: number, x: number, metros: number, neutro: number): number {
  const cai = ([a, b]: Fasor, k = 1): Fasor => [k * metros / 1000 * (r * a - x * b), k * metros / 1000 * (r * b + x * a)];
  const base = 220 / Math.sqrt(3);
  const doNeutro = cai([0, 1].map((k) => correntes[0][k] + correntes[1][k] + correntes[2][k]) as Fasor, neutro);
  const v = correntes.map((i, f) => polar(base, angulos[f]).map((e, k) => e - cai(i)[k] - doNeutro[k]));
  return 100 * Math.max(...v.flatMap((a, f) => {
    const b = v[(f + 1) % 3];
    return [1 - Math.hypot(a[0], a[1]) / base, 1 - Math.hypot(a[0] - b[0], a[1] - b[1]) / 220];
  }));
}

// As correntes de cada caso, pela árvore, sem usar as do cálculo. undefined: há algo abaixo sem corrente conhecida.
// `fasores`: com o ângulo de cada carga, e as de duas fases com neutro ligadas dos dois modos, nas duas sequências.
function casosAbaixo(p: Projeto, r: ResultadoProjeto, q: Quadro): { correntes: number[]; fp: number; fasores: { angulos: number[]; linhas: Fasor[] }[] }[] | undefined {
  const todos = (id: string): Circuito[] => [
    ...p.circuitos.filter((c) => c.quadroId === id), ...p.quadros.filter((x) => x.paiId === id).flatMap((x) => todos(x.id)),
  ];
  const deUm = (circuitos: Circuito[], fator: (c: Carga) => number, escala: number) => {
    let kw = 0;
    let kva = 0;
    const correntes = [0, 0, 0];
    const fasores = SEQUENCIAS.flatMap((angulos) => [false, true].map((entreFases) => ({ angulos, entreFases, linhas: correntes.map((): Fasor => [0, 0]) })));
    for (const c of circuitos) {
      for (const x of c.cargas.filter((y) => !y.reserva)) {
        const potencia = potenciaDaCarga(x);
        kw += potencia.kw * fator(x);
        kva += potencia.kva * fator(x);
        const n = c.fases.length;
        const i = potencia.kva * fator(x) * escala * 1000 / (n === 1 ? 127 : n === 2 ? 220 : 220 * Math.sqrt(3));
        for (const f of c.fases) correntes['ABC'.indexOf(f)] += i;
        const atraso = Math.acos(Math.min(1, potencia.kw / potencia.kva)) * 180 / Math.PI;
        fasores.forEach(({ angulos, entreFases, linhas }) => {
          const somar = (f: number, [a, b]: Fasor, sinal = 1) => { linhas[f] = [linhas[f][0] + sinal * a, linhas[f][1] + sinal * b]; };
          const ligadas = c.fases.map((f) => 'ABC'.indexOf(f));
          if (n === 2 && (entreFases || !c.comNeutro)) {
            // A tensão entre as fases, 30° à frente ou atrás da primeira.
            const [de, para] = ligadas;
            const [a, b] = [polar(1, angulos[de]), polar(1, angulos[para])];
            const angulo = Math.atan2(a[1] - b[1], a[0] - b[0]) * 180 / Math.PI - atraso;
            somar(de, polar(i, angulo));
            somar(para, polar(i, angulo), -1);
          } else for (const f of ligadas) somar(f, polar(n === 2 ? i * 220 / 2 / 127 : i, angulos[f] - atraso));
        });
      }
    }
    return { correntes, fp: Math.min(1, kw / kva), fasores };
  };
  const visitar = (x: Quadro): ReturnType<typeof deUm>[] | undefined => {
    const saida = demandaDoQuadro(p, x, todos(x.id));
    const temCarga = todos(x.id).some((c) => c.cargas.some((y) => !y.reserva));
    if (!temCarga) return [];
    if (!saida.ok || !(r.quadros[x.id].ib > 0)) return undefined;
    const filhos = p.quadros.filter((y) => y.paiId === x.id).map(visitar);
    if (filhos.includes(undefined)) return undefined;
    return [
      deUm(todos(x.id), (c) => saida.fatorPorCarga[c.id], 1 + x.reservaPct / 100),
      ...p.circuitos.filter((c) => c.quadroId === x.id && c.cargas.some((y) => !y.reserva)).map((c) => deUm([c], () => 1, 1)),
      ...filhos.flatMap((f) => f!),
    ];
  };
  return visitar(q);
}

test('projetos sorteados: nada fora do finito, e ATENDE só com tudo cumprido', () => {
  const FOLGA = 1 + 1e-9;
  let atendem = 0;
  let recusados = 0;
  let espalhados = 0;
  let conferidos = 0;
  let bifasicos = 0;
  let porCargas = 0;
  for (let semente = 1; semente <= 600; semente++) {
    const p = projetoSorteado(semente, [0, 0.01, 0.1][semente % 3]);
    const antes = structuredClone(p);
    const r = calcularProjeto(p);
    if (semente % 20 === 0) expect(p, `semente ${semente}`).toEqual(antes);
    expect(naoFinitos(r), `semente ${semente}`).toEqual([]);
    expect(Object.keys(r.quadros)).toHaveLength(p.quadros.length);
    expect(Object.keys(r.circuitos)).toHaveLength(p.circuitos.length);
    const trechos = [...Object.values(r.quadros), ...Object.values(r.circuitos)];
    // Nenhuma pendência de trecho se perde no caminho para o projeto.
    expect(r.pendencias.length).toBeGreaterThanOrEqual(trechos.flatMap((t) => t.pendencias).length);
    for (const t of trechos) if (!t.dimensionado) expect(t.pendencias.length + t.avisos.length, `semente ${semente}`).toBeGreaterThan(0);
    // A queda de cada alimentador: nunca abaixo da equilibrada nem da conta por fase, na demanda e em cada caso de baixo,
    // que supõem um FP só, nem da exata, com o ângulo de cada carga.
    for (const q of p.quadros) {
      const { dimensionado: d, quedaPct, ib, demanda } = r.quadros[q.id];
      if (!d || !demanda || quedaPct > 1000) continue;
      const casos = casosAbaixo(p, r, q);
      if (!casos) continue;
      const { origemCabo, condutoresPorFase: n, comprimento } = q.alimentador;
      const x = corfio.find((c) => c.origem === origemCabo && c.arranjo.includes('trifólio') && c.secao === d.secao)!.x / n;
      const resistencia = d.calculo.rCorrigido / n;
      const neutro = Math.max(1, d.secao / d.neutro!);
      const [{ fp }] = casos;
      const equilibrada = Math.sqrt(3) * ib * comprimento! / 1000 * (resistencia * fp + x * Math.sqrt(1 - fp * fp)) / 220 * 100;
      const maior = Math.max(equilibrada, ...casos.map((k) => quedaPorFasores(k.correntes, k.fp, resistencia, x, comprimento!, neutro)));
      const exata = Math.max(...casos.flatMap((k) => k.fasores.map((i) => quedaExata(i.linhas, i.angulos, resistencia, x, comprimento!, neutro))));
      const porCarga = d.calculo.passos.some((passo) => passo.referencia?.includes('a mais prejudicada'));
      expect(quedaPct / maior, `semente ${semente}, ${q.id}`).toBeGreaterThan(porCarga ? 1 : 1 - 1e-6);
      expect(quedaPct / exata, `semente ${semente}, ${q.id}`).toBeGreaterThan(1 - 1e-6);
      if (porCarga) porCargas++;
      else expect(quedaPct / maior, `semente ${semente}, ${q.id}`).toBeLessThan(1 + 1e-6);
      conferidos++;
    }
    // Duas fases com neutro: metade da carga entre cada fase e o neutro, por fasores.
    for (const c of p.circuitos) {
      const { dimensionado: d, quedaPct } = r.circuitos[c.id];
      if (!d || c.fases.length !== 2 || !c.comNeutro || quedaPct > 1000) continue;
      const [{ fp }] = [c.cargas.filter((y) => !y.reserva).map(potenciaDaCarga).reduce((t, y) => ({ kw: t.kw + y.kw, kva: t.kva + y.kva }))]
        .map((t) => ({ fp: Math.min(1, t.kw / t.kva) }));
      const kva = c.cargas.filter((y) => !y.reserva).reduce((t, y) => t + potenciaDaCarga(y).kva, 0);
      const { origemCabo, condutoresPorFase: n, comprimento } = c.trecho;
      const x = corfio.find((y) => y.origem === origemCabo && y.arranjo.includes('trifólio') && y.secao === d.secao)!.x / n;
      const porFase = kva * 1000 / 2 / 127;
      const esperada = quedaPorFasores([porFase, porFase, 0], fp, d.calculo.rCorrigido / n, x, comprimento!, 1);
      expect(Math.abs(quedaPct / esperada - 1), `semente ${semente}, ${c.id}`).toBeLessThan(1e-6);
      bifasicos++;
    }
    if (!r.atende) {
      recusados++;
      continue;
    }
    atendem++;
    const total = p.origem === 'entrega-bt' ? 5 : 7;
    expect(r.pendencias).toEqual([]);
    for (const t of trechos) {
      expect(t.pendencias).toEqual([]);
      if (!t.dimensionado) continue;
      expect(t.dimensionado.atende).toBe(true);
      expect(t.quedaAcumuladaPct).toBeLessThanOrEqual(total * FOLGA);
      expect(t.ib).toBeLessThanOrEqual(t.dimensionado.in * FOLGA);
      expect(t.dimensionado.in).toBeLessThanOrEqual(t.dimensionado.iz * FOLGA);
    }
    // Eletroduto com nome: sempre em feixe e, com seções espalhadas, no máximo 1/√n.
    const comNome = [...p.quadros.map((q) => ({ t: q.alimentador, r: r.quadros[q.id] })), ...p.circuitos.map((c) => ({ t: c.trecho, r: r.circuitos[c.id] }))]
      .filter(({ t }) => t.eletroduto);
    const nomeDe = (t: Trecho) => t.eletroduto.replace(' ', '').toUpperCase();
    for (const nome of new Set(comNome.map(({ t }) => nomeDe(t)))) {
      const membros = comNome.filter(({ t }) => nomeDe(t) === nome);
      const dimensionados = membros.filter((m) => m.r.dimensionado);
      expect(dimensionados.every(({ t }) => t.instalacao.agrupamento === 'feixe')).toBe(true);
      const posicoes = dimensionados.map((m) => SERIE.indexOf(m.r.dimensionado!.secao));
      if (Math.max(...posicoes) - Math.min(...posicoes) <= 2) continue;
      espalhados++;
      const quantos = membros.reduce((total, { t }) => total + t.condutoresPorFase, 0);
      for (const m of dimensionados) {
        expect(m.r.circuitosNoEletroduto, `semente ${semente}`).toBe(quantos);
        const { fatores } = m.r.dimensionado!.calculo.ampacidade!;
        expect(fatores.find((f) => f.simbolo === 'fa')!.valor).toBeLessThanOrEqual(FOLGA / Math.sqrt(quantos));
      }
    }
    for (const c of p.circuitos) {
      expect(r.quadros[c.quadroId].ib).toBeGreaterThanOrEqual(r.circuitos[c.id].ib / FOLGA);
      // Quem foi desprezado na contagem está mesmo com até 30% da capacidade final.
      if (r.circuitos[c.id].avisos.some((a) => /tratado como pouco/i.test(a))) {
        expect(r.circuitos[c.id].ib).toBeLessThanOrEqual(0.3 * r.circuitos[c.id].dimensionado!.iz * FOLGA);
      }
    }
  }
  // O sorteio cobre os dois lados.
  expect(atendem).toBeGreaterThan(60);
  expect(recusados).toBeGreaterThan(60);
  expect(espalhados).toBeGreaterThan(10);
  expect(conferidos).toBeGreaterThan(500);
  expect(porCargas).toBeGreaterThan(100);
  expect(bifasicos).toBeGreaterThan(100);
}, 30_000); // 600 projetos: com a suíte toda em paralelo, passa dos 5 s

test('80 circuitos: rápido o bastante para calcular a cada tecla', () => {
  const p = projeto({
    desprezarLeves: true,
    quadros: [quadro('QDG'), ...Array.from({ length: 7 }, (_, i) => quadro(`q${i}`, { paiId: 'QDG', alimentador: { comprimento: 10 } }))],
    circuitos: Array.from({ length: 80 }, (_, i) => circuito(`c${i}`, `q${i % 7}`, ['A', 'BC', 'ABC'][i % 3], [luz(300 + 20 * i)],
      { trecho: { comprimento: 15, eletroduto: `E${i % 12}` } })),
  });
  calcularProjeto(p);
  calcularProjeto(p);
  const tempos = Array.from({ length: 5 }, () => {
    const inicio = performance.now();
    calcularProjeto(p);
    return performance.now() - inicio;
  });
  // Medido: cerca de 11 ms. O menor dos cinco tempos evita falhar com a máquina ocupada.
  expect(Math.min(...tempos)).toBeLessThan(100);
});

describe('seção mínima pelo uso e pela carga', () => {
  const de = (cargas: Carga[], uso: Circuito['uso'] = 'iluminacao', trecho: Partial<Trecho> = {}) => calcularProjeto(projeto({
    circuitos: [circuito('c', 'QDG', 'A', cargas, { uso, trecho })],
  }));
  const AVISO = /uso é de iluminação.*2,5 mm²/i;

  test('1,5 mm² só com o uso de iluminação e todas as cargas ligadas de iluminação', () => {
    expect(de([luz(500), luz(100)]).circuitos.c).toMatchObject({ dimensionado: { secao: 1.5 }, avisos: [] });
    expect(de([luz(500)], 'forca').circuitos.c).toMatchObject({ dimensionado: { secao: 2.5 }, avisos: [] });
    for (const outra of [w(100, { tipo: 'tug' }), w(100), w(100, { tipo: 'agua' })]) {
      const { dimensionado, avisos } = de([luz(500), outra]).circuitos.c;
      expect(dimensionado!.secao).toBe(2.5);
      expect(avisos.join()).toMatch(AVISO);
    }
  });

  test('a carga de reserva não conta', () => {
    expect(de([luz(500), w(100, { reserva: true })]).circuitos.c).toMatchObject({ dimensionado: { secao: 1.5 }, avisos: [] });
  });

  test('1,5 mm² fixado para uma tomada em circuito de iluminação não atende', () => {
    const r = de([w(1000, { tipo: 'tug', quantidade: 1 })], 'iluminacao', { secao: 1.5 });
    expect(r.atende).toBe(false);
    expect(r.circuitos.c.pendencias.join()).toMatch(/menor que a mínima de 2,5/);
  });
});

describe('motor com a potência em W', () => {
  const motor = (dados: Partial<Carga>) => calcularProjeto(projeto({
    circuitos: [circuito('c', 'QDG', 'ABC', [w(7360, { tipo: 'motor-tri', fp: 0.9, descricao: 'Bomba', ...dados })], { trecho: { comprimento: 20 } })],
  }));

  test('sem o rendimento, nem o circuito nem o alimentador atendem', () => {
    for (const rendimento of [undefined, null]) {
      const r = motor({ rendimento });
      expect(r.atende).toBe(false);
      expect(r.circuitos.c.dimensionado).toBeNull();
      expect(r.circuitos.c.pendencias).toEqual(['Bomba: informe o rendimento, ou 1 se a potência já for a elétrica absorvida.']);
      expect(r.quadros.QDG.dimensionado).toBeNull();
      expect(r.demanda).toBeNull();
    }
  });

  test('P/η no Ib, na carga instalada, na demanda e no alimentador', () => {
    const r = motor({ rendimento: 0.8 });
    expect(r.circuitos.c.ib).toBeCloseTo(7360 / 0.8 / 0.9 / 220 / Math.sqrt(3), 9);
    expect(r.quadros.QDG.ib).toBeCloseTo(r.circuitos.c.ib, 9);
    expect(r.demanda).toMatchObject({ instaladaKw: 9.2, demandaKw: 9.2 });
    // Com 1, a potência já é a elétrica: 21,46 A.
    const eletrica = motor({ rendimento: 1 });
    expect(eletrica.circuitos.c.ib).toBeCloseTo(21.46, 2);
    expect(eletrica.circuitos.c.dimensionado).toMatchObject({ secao: 4, in: 25 });
  });

  test('o motor da tabela não muda: 10 cv, 28,24 A', () => {
    const r = motor({ cv: '10' });
    expect(r.circuitos.c.ib).toBeCloseTo(28.24, 2);
    expect(r.circuitos.c.dimensionado).toMatchObject({ secao: 6, in: 32 });
    expect(r.atende).toBe(true);
  });
});

describe('duas fases', () => {
  const de = (comNeutro: boolean, quantidade = 20, dados: Partial<Projeto> = {}) => calcularProjeto(projeto({
    circuitos: [circuito('c', 'QDG', 'AB', [w(200, { tipo: 'tug', quantidade, descricao: 'Tomadas' })], { comNeutro, trecho: { comprimento: 40, secao: 4 } })],
    ...dados,
  })).circuitos.c;

  test('com neutro, a queda é entre fase e neutro: 4,45%, e não 3,92%', () => {
    const r = de(true);
    expect(r.quedaPct).toBeCloseTo(4.453, 3);
    expect(r.dimensionado).toMatchObject({ atende: false, calculo: { faseNeutro: true } });
    expect(r.quedaPct).toBeCloseTo(quedaPorFasores([4000 / 254, 4000 / 254, 0], 1, 5.923, 0.109, 40, 1), 9);
    const passo = r.dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda de tensão')!;
    expect(passo.referencia).toMatch(/entre fase e neutro, metade em cada fase/);
    // A corrente do cabo e do disjuntor continua a de antes, a maior das duas.
    expect(r.ib).toBeCloseTo(4000 / 220, 9);
  });

  test('a automática sobe de seção, e a acumulada leva a mesma parcela', () => {
    const p = projeto({
      circuitos: [circuito('c', 'QDG', 'AB', [w(200, { tipo: 'tug', quantidade: 20 })], { comNeutro: true, trecho: { comprimento: 40 } })],
    });
    const r = calcularProjeto(p);
    expect(r.circuitos.c.dimensionado).toMatchObject({ secao: 6, criterio: 'queda' });
    expect(r.circuitos.c.quedaAcumuladaPct).toBeCloseTo(r.quadros.QDG.quedaPct + r.circuitos.c.quedaPct, 12);
  });

  test('sem neutro fica entre fases, como antes', () => {
    const r = de(false);
    expect(r.dimensionado!.calculo.faseNeutro).toBeUndefined();
    expect(r.quedaPct).toBeCloseTo(2 * (4000 / 220) * 0.04 * r.dimensionado!.calculo.rCorrigido / 220 * 100, 9);
  });

  test('quantidade ímpar de carga entre fase e neutro: aviso', () => {
    expect(de(true, 20).avisos).toEqual([]);
    expect(de(false, 21).avisos).toEqual([]);
    expect(de(true, 21).avisos.join()).toMatch(/Tomadas: 21 unidades não se dividem por igual entre as duas fases/);
    expect(de(true, 1).avisos.join()).toMatch(/1 unidade não se divide por igual entre as duas fases.*1,57 A.*0,91 A/);
  });

  test('chuveiro e split em duas fases só avisam com fase de 220 V', () => {
    const r = (tensoes: Partial<Projeto>) => calcularProjeto(projeto({
      circuitos: [circuito('c', 'QDG', 'AB', [w(4000, { tipo: 'agua' })], { comNeutro: true })], ...tensoes,
    })).circuitos.c.avisos;
    expect(r({})).toEqual([]);
    expect(r({ tensaoLinha: 380, tensaoFase: 220 }).join()).toMatch(/entre as duas fases/);
  });
});

describe('três fases com carga que costuma ser de uma', () => {
  const de = (dados: Partial<Carga>) => calcularProjeto(projeto({
    circuitos: [circuito('c', 'QDG', 'ABC', [w(4000, { tipo: 'tug', descricao: 'Forninho', ...dados })])],
  })).circuitos.c.avisos.join();

  test('uma unidade de 4.000 W: 31,50 A numa fase, contra 10,50 A', () => {
    expect(de({})).toMatch(/Forninho: 1 unidade não se divide por igual entre as três fases.*31,50 A.*10,50 A/);
  });
  test.each(['iluminacao', 'tug', 'lavanderia', 'agua', 'ar-unitario', 'fogao'] as const)('%s: só a quantidade fora de múltiplo de 3 avisa', (tipo) => {
    for (const quantidade of [1, 2, 4]) expect(de({ tipo, quantidade })).toMatch(/três fases/);
    for (const quantidade of [3, 6]) expect(de({ tipo, quantidade })).toBe('');
  });
  test.each(['ar-central', 'especifico', 'raios-x'] as const)('%s não avisa', (tipo) => expect(de({ tipo })).toBe(''));
  test('a reserva não avisa', () => expect(calcularProjeto(projeto({
    circuitos: [circuito('c', 'QDG', 'ABC', [w(300), w(100, { tipo: 'tug', reserva: true })])],
  })).circuitos.c.avisos).toEqual([]));
});

describe('temperatura do condutor abaixo da classe da isolação', () => {
  const de = (t: Trecho) => calcularProjeto(projeto({ circuitos: [{ ...circuito('c', 'QDG', 'A', [w(1000)]), trecho: t }] })).circuitos.c.avisos;
  const pvc = (tempCondutor: number) => ({ ...circuito('x', 'QDG', 'A', []).trecho, tempCondutor });

  test('avisa em 70 °C e em 90 °C, uma vez só', () => {
    for (const [t, texto] of [[pvc(69), /70 °C.*69 °C.*subestimada/], [trechoHepr({ tempCondutor: 80 }), /90 °C.*80 °C.*subestimada/],
      [trechoHepr({ tempCondutor: 70 }), /90 °C.*70 °C.*subestimada/]] as const) {
      expect(de(t)).toHaveLength(1);
      expect(de(t)[0]).toMatch(texto);
    }
    expect(de(pvc(70))).toEqual([]);
    expect(de(trechoHepr())).toEqual([]);
  });
});
