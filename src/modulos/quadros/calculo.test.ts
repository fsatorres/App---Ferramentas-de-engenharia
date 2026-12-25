import { carga, circuito, corfio, HEPR, projeto, quadro, trechoHepr } from '../../testes/quadros';
import { calcularProjeto, fatorDaTabela, type ResultadoProjeto } from './calculo';
import { novoCircuito, novoProjeto, type Fase, type Projeto, type Trecho } from './projeto';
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
      circuitos: [{ ...circuito('c', 'QDG', 'ABC', [w(25000, { tipo: 'motor-tri', fp: 0.92 })]), trecho: trechoHepr() }],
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
  Dois quadros, conferidos à mão. 220/127 V, FP 1 (só a resistência conta), cargas específicas (fator 1).
  QDG (10 m, 10 mm², R = 2,285) alimenta o QDS e C3; QDS (10 m, 4 mm², R = 5,923) alimenta C1 e C2 (2,5 mm², R = 9,548).
  C1: 1.270 W em A = 1270 / 127 = 10 A.   C2: 4.400 W em BC = 4400 / 220 = 20 A.   C3: √3 · 220 · 30 W em ABC = 30 A.
  QDS: A 10, B 20, C 20 → Ib 20 A; média 50/3; desequilíbrio (20 - 10) / (50/3) = 60%.
  QDG: A 40, B 50, C 50 → Ib 50 A; média 140/3; desequilíbrio 10 / (140/3) = 21,43%.
  Quedas: QDG  √3 · 50 · 0,010 · 2,285 = 1,97887 V / 220 = 0,89949%
          QDS  √3 · 20 · 0,010 · 5,923 = 2,05179 V / 220 = 0,93263%  → acumulada 1,83212%
          C1   2 · 10 · 0,010 · 9,548  = 1,9096 V / 127  = 1,50362%  → acumulada 3,33574%
          C2   2 · 20 · 0,010 · 9,548  = 3,8192 V / 220  = 1,73600%  → acumulada 3,56812%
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
    expect(QDG.quedaPct).toBeCloseTo(0.89949, 5);
    expect(QDG.quedaAcumuladaPct).toBeCloseTo(0.89949, 5);
    expect(QDS.quedaPct).toBeCloseTo(0.93263, 5);
    expect(QDS.quedaAcumuladaPct).toBeCloseTo(1.83212, 5);
    expect(r.circuitos.C1.quedaAcumuladaPct).toBeCloseTo(3.33574, 5);
    expect(r.circuitos.C2.quedaAcumuladaPct).toBeCloseTo(3.56812, 5);
    expect(r.atende).toBe(true);
  });

  test('a queda inicial entra no acumulado e aperta o limite do terminal', () => {
    // C2 com 2,5 mm² chegaria a 5,07%: vai a 4 mm² (acumulado de 3,33 + 1,08).
    const r = calcularProjeto(doisQuadros({ quedaInicialPct: 1.5 }));
    expect(r.quadros.QDS.quedaAcumuladaPct).toBeCloseTo(3.33212, 5);
    expect(r.circuitos.C2.dimensionado).toMatchObject({ secao: 4, criterio: 'queda' });
    expect(r.circuitos.C2.quedaAcumuladaPct).toBeLessThan(5);
    // Com transformador próprio o total é de 7%, e o terminal fica com os 4%.
    expect(calcularProjeto(doisQuadros({ quedaInicialPct: 1.5, origem: 'trafo-ou-gerador' })).circuitos.C2.dimensionado)
      .toMatchObject({ secao: 2.5 });
  });

  test('acumulado no quadro acima do total: pendência no quadro e nos circuitos', () => {
    const r = calcularProjeto(doisQuadros({ quedaInicialPct: 4.5 }));
    expect(r.quadros.QDG.pendencias.join()).toMatch(/acumulada.*5,40%.*5(,00)?%/);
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
    expect(r.quadros.QDS.quedaAcumuladaPct).toBeCloseTo(0.5 + 0.93263, 5);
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
    expect(r.avisos.join()).not.toMatch(/tabela/);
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
    expect(mensagens(doFator, 'QDG').join()).toMatch(/Iluminação e tomadas/);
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

  test('menos circuitos informados que condutores por fase: calcula, com o aviso', () => {
    const r = um('ABC', [w(20000)], { trecho: { condutoresPorFase: 2, circuitosInformados: 1 } });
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

  test('seções fora de três consecutivas: aviso em todos', () => {
    const com = (secao: number) => calcularProjeto(projeto({
      circuitos: [
        circuito('a', 'QDG', 'A', [luz(100)], { uso: 'iluminacao', trecho: noE1({ secao: 1.5 }) }),
        circuito('b', 'QDG', 'A', [w(1000)], { trecho: noE1({ secao }) }),
      ],
    }));
    expect(com(4).circuitos.a.avisos).toEqual([]);
    for (const id of ['a', 'b']) expect(com(6).circuitos[id].avisos.join()).toMatch(/três seções consecutivas/);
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
    neutroCarregado: sim(0.2), neutroReduzido: sim(0.2), origemCabo: ruim(corfio[0].origem, '', 'Outro'),
  });
  const cargaSorteada = () => {
    const tipo = um<TipoCarga>(['iluminacao', 'tug', 'agua', 'ar-unitario', 'motor-tri', 'solda-arco', 'especifico']);
    return carga({
      tipo, potencia: ruim(50 + n() * 1500, 0, NaN, 1e308, 1e-320), quantidade: ruim(um([1, 1, 2]), 0, 1.5), fp: ruim(0.7 + n() * 0.3, 0, 2),
      unidade: um(['W', 'VA']), reserva: sim(0.1), ...(tipo === 'motor-tri' && sim(0.5) && { cv: ruim(um(['1', '3']), '99') }),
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
    const c = circuito(`c${i}`, um(quadros).id, ruim(fases, '', 'AA'), sim(sujo) ? [] : Array.from({ length: um([1, 1, 2]) }, cargaSorteada), {
      uso: um(['iluminacao', 'forca']), trecho: trecho(15), ...(fases.length === 2 && { comNeutro: sim(0.5) }),
    });
    return sim(0.2) ? { ...c, trecho: trechoHepr({ ...c.trecho, origemCabo: HEPR }) } : c;
  });
  // Todo quadro com ao menos um circuito, para que alguns projetos atendam.
  for (const q of quadros) {
    if (!sim(sujo) && !circuitos.some((c) => c.quadroId === q.id)) circuitos.push(circuito(`de-${q.id}`, q.id, 'A', [w(500)]));
  }
  return projeto({
    quadros, circuitos, desprezarLeves: sim(0.5), origem: um(['entrega-bt', 'trafo-ou-gerador']),
    atividade: um(['escritorio', 'residencia', 'loja', 'escola']), quedaInicialPct: ruim(sim(0.3) ? n() : 0, 6, NaN, -1),
    aDistribuir: sim(sujo) ? [cargaSorteada()] : [], ajustes: sim(sujo) ? { d1: ajuste(um([0.5, 7])) } : {},
  });
}

test('projetos sorteados: nada fora do finito, e ATENDE só com tudo cumprido', () => {
  const FOLGA = 1 + 1e-9;
  let atendem = 0;
  let recusados = 0;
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
});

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
