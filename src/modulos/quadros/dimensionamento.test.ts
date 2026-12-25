import corfioCsv from '../../catalogo/dados/cabos-corfio-bt.csv?raw';
import { lerCsv } from '../../catalogo/csv';
import { cabo, instalacao } from '../../testes/dados';
import type { Cabo } from '../../nucleo/tipos';
import {
  AVISO_DIMENSIONAMENTO, dimensionar, DISJUNTORES, secaoDoNeutro, secaoDoTerra, secaoMinimaDoUso, type Dimensionado, type Pedido,
} from './dimensionamento';

const lido = lerCsv(corfioCsv);
if (!lido.ok) throw new Error('planilha de cabos');
const familiaDe = (origem: string, arranjo: string) => {
  const achados = lido.cabos.filter((c) => c.origem.includes(origem) && c.arranjo === arranjo);
  if (!achados.length) throw new Error(`sem cabos ${origem}, ${arranjo}`);
  return achados;
};
const bwf = familiaDe('BWF', '2 condutores justapostos');
const hepr = familiaDe('HEPR', '3 condutores em trifólio');

// Primeiro caso do plano: 4.000 W em 220 V, 15 circuitos no eletroduto.
const pedido = (dados: Partial<Pedido> = {}): Pedido => ({
  uso: 'forca', sistema: 'bi', tensao: 220, ib: 4000 / 220 / 0.92, fp: 0.92, natureza: 'indutiva', comNeutro: false,
  comprimento: 1, condutoresPorFase: 1, tempCondutor: 70, familia: bwf, instalacao: instalacao(),
  secao: null, disjuntor: null, disjuntores: DISJUNTORES, limiteQuedaPct: 4, limiteRigido: true,
  neutroReduzido: false, ...dados,
});
const sozinho = instalacao({ circuitos: 1 });
const mono = { sistema: 'mono', tensao: 127, comNeutro: true, instalacao: sozinho } as const;
const tri = (dados: Partial<Pedido> = {}) => pedido({
  sistema: 'tri', ib: 25000 / Math.sqrt(3) / 220 / 0.92, comNeutro: true, familia: hepr, tempCondutor: 90,
  instalacao: instalacao({ tipoCabo: 'unipolar', classe: 90, condutoresCarregados: 3, circuitos: 1 }), ...dados,
});

function dimensionado(p: Pedido): Dimensionado {
  const s = dimensionar(p);
  if (!s.ok) throw new Error(s.pendencias.join(' '));
  return s.resultado;
}
const recusa = (p: Pedido) => {
  const s = dimensionar(p);
  if (s.ok) throw new Error('deveria ser recusado');
  return s.pendencias;
};

describe('tabelas', () => {
  test('seção mínima por uso e material', () => {
    expect(secaoMinimaDoUso('iluminacao', 'cobre')).toBe(1.5);
    expect(secaoMinimaDoUso('forca', 'cobre')).toBe(2.5);
    expect(secaoMinimaDoUso('iluminacao', 'aluminio')).toBe(16);
    expect(secaoMinimaDoUso('forca', 'aluminio')).toBe(16);
  });

  test('condutor de proteção pela Tabela 58', () => {
    const pares = [[1.5, 1.5], [16, 16], [25, 16], [35, 16], [50, 25], [70, 35], [95, 50], [120, 70], [150, 95],
      [185, 95], [240, 120], [300, 150], [400, 240]];
    for (const [fase, terra] of pares) expect([fase, secaoDoTerra(fase)]).toEqual([fase, terra]);
  });

  test('neutro igual à fase, ou reduzido pela Tabela 48 só no trifásico acima de 25 mm²', () => {
    const reduzido = { sistema: 'tri', comNeutro: true, neutroReduzido: true } as const;
    const pares = [[16, 16], [25, 25], [35, 25], [50, 25], [70, 35], [95, 50], [120, 70], [150, 70], [185, 95],
      [240, 120], [300, 150], [400, 185], [500, 500]];
    for (const [fase, neutro] of pares) expect([fase, secaoDoNeutro(fase, reduzido)]).toEqual([fase, neutro]);
    expect(secaoDoNeutro(70, { ...reduzido, neutroReduzido: false })).toBe(70);
    expect(secaoDoNeutro(70, { ...reduzido, sistema: 'bi' })).toBe(70);
    expect(secaoDoNeutro(70, { ...reduzido, comNeutro: false })).toBeNull();
  });

  test('fase fora da série comercial: terra e neutro na seção comercial seguinte', () => {
    expect(secaoDoTerra(12)).toBe(16);
    expect(secaoDoNeutro(12, { sistema: 'mono', comNeutro: true, neutroReduzido: false })).toBe(16);
    expect(secaoDoNeutro(60, { sistema: 'tri', comNeutro: true, neutroReduzido: true })).toBe(35);
  });
});

describe('automático', () => {
  test('força com 15 circuitos: a ampacidade define 10 mm²', () => {
    const r = dimensionado(pedido());
    expect(r.calculo.corrente).toBeCloseTo(19.76, 2);
    expect(r).toMatchObject({
      secao: 10, in: 20, criterio: 'ampacidade', neutro: null, terra: 10, atende: true, pendencias: [], avisos: [],
    });
    expect(r.iz).toBeCloseTo(25.65, 10);
    expect(r.sugestao).toBeUndefined();
  });

  test('iluminação com 4 circuitos', () => {
    const r = dimensionado(pedido({
      ...mono, uso: 'iluminacao', ib: 1000 / 127 / 0.92, instalacao: instalacao({ circuitos: 4 }),
    }));
    expect(r).toMatchObject({ secao: 1.5, in: 10, criterio: 'secao-minima', neutro: 1.5, atende: true });
    expect(r.iz).toBeCloseTo(11.375, 10);
  });

  test('trifásico em HEPR', () => {
    const r = dimensionado(tri());
    expect(r.calculo.corrente).toBeCloseTo(71.31, 2);
    expect(r).toMatchObject({ secao: 16, in: 80, criterio: 'ampacidade', terra: 16, neutro: 16, atende: true });
    expect(r.iz).toBeCloseTo(88, 10);
  });

  test('seção mínima de iluminação e de força', () => {
    const luz = dimensionado(pedido({ ...mono, uso: 'iluminacao', ib: 11 }));
    expect(luz).toMatchObject({ in: 16, secao: 1.5 });
    expect(luz.iz).toBeCloseTo(17.5, 10);
    expect(dimensionado(pedido({ ...mono, ib: 5 }))).toMatchObject({ secao: 2.5, criterio: 'secao-minima' });
  });

  test('a corrente cabe na seção menor, mas o disjuntor não: critério proteção', () => {
    // 2,5 mm² conduz 24 A; Ib de 21 A pede disjuntor de 25 A.
    expect(dimensionado(pedido({ ib: 21, instalacao: sozinho }))).toMatchObject({ secao: 4, in: 25, criterio: 'protecao' });
  });

  test('comprimento longo: a queda define a seção', () => {
    const r = dimensionado(pedido({ ib: 10, comprimento: 100, instalacao: sozinho }));
    expect(r).toMatchObject({ criterio: 'queda', atende: true });
    expect(r.secao).toBeGreaterThan(2.5);
    expect(r.calculo.quedaPct).toBeLessThanOrEqual(4);
  });

  test('a ordem e as repetições das listas não mudam o resultado, e valores inválidos são ignorados', () => {
    const r = dimensionado(pedido({
      familia: [...bwf].reverse(), disjuntores: [50, NaN, 20, 0, -5, Infinity, 20, 63, 10],
    }));
    expect(r).toMatchObject({ secao: 10, in: 20, criterio: 'ampacidade' });
  });

  test('dois cabos da mesma seção: vale o de maior queda', () => {
    const pior = { ...bwf.find((c) => c.secao === 10)!, id: 'pior', r: 5 };
    for (const familia of [[pior, ...bwf], [...bwf, pior]]) {
      expect(dimensionado(pedido({ familia })).calculo.rCorrigido).toBe(5);
    }
  });
});

describe('limite de queda', () => {
  const longo = { comprimento: 5000, instalacao: sozinho };

  test('rígido e sem seção que cumpra: recusa com o motivo', () => {
    const [motivo, ...resto] = recusa(pedido(longo));
    expect(motivo).toMatch(/^Nenhuma seção desta família cumpre o limite de queda de tensão de 4,00%/);
    expect(resto).toEqual([]);
  });

  test('meta sem seção que cumpra: usa a menor que cumpre os demais e avisa', () => {
    const r = dimensionado(pedido({ comprimento: 30, instalacao: sozinho, limiteQuedaPct: 0.001, limiteRigido: false }));
    expect(r).toMatchObject({ secao: 2.5, in: 20, criterio: 'secao-minima', atende: true, pendencias: [] });
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toMatch(/meta de 0,00\d*%.*nenhuma seção/i);
  });

  test('a meta não aumenta a seção; o teto, sim, e só até onde alguma o evita', () => {
    const p = pedido({ ib: 10, comprimento: 100, instalacao: sozinho, limiteQuedaPct: 1, limiteRigido: false });
    const livre = dimensionado(p);
    expect(livre).toMatchObject({ secao: 2.5, criterio: 'secao-minima', atende: true });
    const comTeto = dimensionado({ ...p, tetoQuedaPct: livre.calculo.quedaPct });
    expect(comTeto).toMatchObject({ secao: 4, criterio: 'queda', atende: true }); // chegar ao teto já não serve
    expect(dimensionado({ ...p, tetoQuedaPct: 0.001 })).toMatchObject({ secao: 2.5, atende: true });
    // A sugestão de quem fixou também respeita o teto.
    expect(dimensionado({ ...p, secao: 1.5, tetoQuedaPct: livre.calculo.quedaPct }).sugestao).toEqual({ secao: 4, in: 10 });
  });

  test('meta que não se sabe: nada se compara', () => {
    const r = dimensionado(pedido({ limiteQuedaPct: null, limiteRigido: false }));
    expect(r).toMatchObject({ atende: true, avisos: [] });
    semLimiteInventado(r);
  });

  // Sem limite a cumprir, o cálculo não pode trazer nada que dependa de um.
  const semLimiteInventado = (r: Dimensionado) => {
    expect(r.calculo).toMatchObject({ atende: false, atendeQueda: false, comprimentoMax: null });
    expect(r.calculo.passos.map((p) => p.titulo)).not.toContain('Comprimento máximo');
    const queda = r.calculo.passos.find((p) => p.titulo === 'Queda percentual')!;
    expect(queda.valor).toBe(r.calculo.quedaPct);
    expect(queda).not.toHaveProperty('limite');
    expect(queda).not.toHaveProperty('comparacao');
    expect(JSON.stringify(r)).not.toMatch(/0,01%|-\d+,\d+%/);
  };

  test.each([0, -0.3])('meta de %d%, já consumida antes do trecho: avisa, sem recusar', (limiteQuedaPct) => {
    const r = dimensionado(pedido({ limiteQuedaPct, limiteRigido: false }));
    expect(r).toMatchObject({ secao: 10, atende: true });
    expect(r.avisos).toEqual([
      expect.stringMatching(/^Queda de tensão de [\d,]+% neste trecho: a queda até a origem dele já consome toda a meta\.$/),
    ]);
    semLimiteInventado(r);
    expect(recusa(pedido({ limiteQuedaPct })))
      .toEqual(['Não sobra queda de tensão para este trecho: a queda até a origem dele já consome todo o limite.']);
  });

  test('meta de 0% em trecho curto: a queda mínima também não a cumpre', () => {
    const r = dimensionado(pedido({
      ib: 2, comprimento: 0.2, instalacao: sozinho, limiteQuedaPct: 0, limiteRigido: false,
    }));
    expect(r.calculo.quedaPct).toBeLessThan(0.01);
    expect(r).toMatchObject({ atende: true, avisos: [expect.stringMatching(/já consome toda a meta/)] });
    semLimiteInventado(r);
  });

  test('seção fixada com limite rígido de -1%: pendência, sem sugestão', () => {
    const r = dimensionado(pedido({ ib: 5, instalacao: sozinho, secao: 4, limiteQuedaPct: -1 }));
    expect(r.atende).toBe(false);
    expect(r.pendencias).toEqual([expect.stringMatching(/neste trecho: a queda até a origem dele já consome todo o limite\.$/)]);
    expect(r.sugestao).toBeUndefined();
    semLimiteInventado(r);
  });

  test('meta: nunca aceita queda maior que a própria tensão', () => {
    const curta = bwf.filter((c) => c.secao <= 4);
    expect(recusa(pedido({ ...longo, familia: curta, limiteRigido: false }))[0]).toMatch(/queda de tensão/);
  });
});

describe('fixados', () => {
  test('2,5 mm² e 20 A: duas pendências, com os números, e a sugestão', () => {
    const r = dimensionado(pedido({ secao: 2.5, disjuntor: 20 }));
    expect(r).toMatchObject({ secao: 2.5, in: 20, criterio: 'fixada', atende: false, sugestao: { secao: 10, in: 20 } });
    expect(r.pendencias).toEqual([
      'Corrente de 19,76 A maior que a capacidade do cabo, 10,80 A.',
      'Disjuntor de 20 A maior que a capacidade do cabo, 10,80 A.',
    ]);
  });

  test('fixados que cumprem tudo atendem, sem sugestão', () => {
    const r = dimensionado(pedido({ secao: 16, disjuntor: 25 }));
    expect(r).toMatchObject({ secao: 16, in: 25, criterio: 'fixada', atende: true });
    expect(r.sugestao).toBeUndefined();
  });

  test('disjuntor fixado maior: a seção acompanha', () => {
    expect(dimensionado(pedido({ disjuntor: 32 }))).toMatchObject({ secao: 16, in: 32, criterio: 'protecao', atende: true });
  });

  test('disjuntor fixado menor que a corrente: pendência', () => {
    const r = dimensionado(pedido({ disjuntor: 16 }));
    expect(r).toMatchObject({ secao: 10, in: 16, atende: false, sugestao: { secao: 10, in: 20 } });
    expect(r.pendencias).toEqual(['Corrente de 19,76 A maior que o disjuntor de 16 A.']);
  });

  test('disjuntor fixado acima de toda a família: pendência sobre a seção automática', () => {
    const r = dimensionado(pedido({ disjuntor: 5000 }));
    expect(r).toMatchObject({ secao: 10, in: 5000, atende: false, sugestao: { secao: 10, in: 20 } });
    expect(r.pendencias).toEqual(['Disjuntor de 5000 A maior que a capacidade do cabo, 25,65 A.']);
  });

  test('seção fixada e disjuntor automático acima de Iz: pendência e sugestão', () => {
    const r = dimensionado(pedido({ ib: 21, instalacao: sozinho, secao: 2.5 }));
    expect(r).toMatchObject({ in: 25, atende: false, sugestao: { secao: 4, in: 25 } });
    expect(r.pendencias).toEqual(['Disjuntor de 25 A maior que a capacidade do cabo, 24,00 A.']);
  });

  test('seção abaixo da mínima do uso', () => {
    const r = dimensionado(pedido({ ib: 5, instalacao: sozinho, secao: 1.5 }));
    expect(r).toMatchObject({ atende: false, sugestao: { secao: 2.5, in: 10 } });
    expect(r.pendencias).toEqual(['Seção de 1,5 mm² menor que a mínima de 2,5 mm² para circuitos de força em cobre.']);
  });

  test('queda acima do limite rígido é pendência; acima da meta, aviso', () => {
    const p = pedido({ ib: 10, comprimento: 100, instalacao: sozinho, secao: 2.5 });
    const rigido = dimensionado(p);
    expect(rigido.atende).toBe(false);
    expect(rigido.pendencias).toEqual([expect.stringMatching(/^Queda de tensão de [\d,]+% acima do limite de 4,00%\.$/)]);
    const meta = dimensionado({ ...p, limiteRigido: false });
    expect(meta).toMatchObject({ atende: true, pendencias: [] });
    expect(meta.avisos).toEqual([expect.stringMatching(/acima da meta de 4,00%: a seção de 6 mm² a cumpriria\.$/)]);
  });

  test('sem solução automática, a pendência sai sem sugestão', () => {
    const r = dimensionado(pedido({ comprimento: 5000, instalacao: sozinho, secao: 2.5 }));
    expect(r.atende).toBe(false);
    expect(r.sugestao).toBeUndefined();
  });

  test('números quase iguais não saem iguais na pendência', () => {
    const r = dimensionado(pedido({ ib: 5, instalacao: sozinho, secao: 2.5, disjuntor: 24.001 }));
    expect(r.pendencias).toEqual(['Disjuntor de 24,001 A maior que a capacidade do cabo, 24,000 A.']);
    expect(dimensionado(pedido({ ib: 24, instalacao: sozinho, secao: 2.5, disjuntor: 24 })).atende).toBe(true);
  });
});

describe('avisos', () => {
  const doisPorFase = (paralelosConferidos: boolean, circuitos: number) => tri({
    ib: 150, condutoresPorFase: 2,
    instalacao: instalacao({
      tipoCabo: 'unipolar', classe: 90, condutoresCarregados: 3, circuitos, paralelosConferidos,
    }),
  });

  test('condutores em paralelo: terra e neutro por conjunto', () => {
    const r = dimensionado(doisPorFase(false, 2));
    expect(r.iz).toBeGreaterThanOrEqual(r.in);
    expect(r.avisos).toEqual([expect.stringMatching(/por conjunto/)]);
  });

  test('menos circuitos que condutores por fase: recusado, ou avisado depois de conferido', () => {
    expect(recusa(doisPorFase(false, 1))[0]).toMatch(/1 circuito para 2 condutores por fase/);
    expect(dimensionado(doisPorFase(true, 1)).avisos).toContainEqual(expect.stringMatching(/fora do grupo/));
  });

  test('alumínio: mínimo de 16 mm² e terra também em alumínio', () => {
    const familia: Cabo[] = [10, 16, 25].map((secao) => cabo({ id: `al-${secao}`, material: 'aluminio', secao, r: 30 / secao }));
    const r = dimensionado(pedido({ familia, ib: 5, instalacao: sozinho }));
    expect(r).toMatchObject({ secao: 16, terra: 16, criterio: 'secao-minima' });
    expect(r.avisos).toEqual([expect.stringMatching(/proteção.*alumínio/)]);
  });

  test('neutro carregado não é reduzido', () => {
    const com = (condutoresCarregados: 3 | 4) => dimensionado(tri({
      secao: 70, neutroReduzido: true,
      instalacao: instalacao({ tipoCabo: 'unipolar', classe: 90, condutoresCarregados, circuitos: 1 }),
    }));
    expect(com(3)).toMatchObject({ neutro: 35, avisos: [] });
    expect(com(4)).toMatchObject({ neutro: 70, avisos: [expect.stringMatching(/neutro/i)] });
  });
});

test('o aviso fixo diz onde o condutor de proteção é suposto e os mínimos fora dali', () => {
  expect(AVISO_DIMENSIONAMENTO).toMatch(/curto-circuito.*mesmo cabo ou eletroduto.*2,5 mm².*4 mm².*16 mm² em alumínio/);
});

describe('recusas', () => {
  test('duas fases com neutro contam 3 condutores carregados', () => {
    const p = (condutoresCarregados: 2 | 3) => pedido({
      ib: 28, comNeutro: true, instalacao: instalacao({ circuitos: 1, condutoresCarregados }),
    });
    expect(recusa(p(2))).toEqual(['Duas fases com neutro têm 3 condutores carregados: a instalação informa 2.']);
    expect(dimensionado(p(3))).toMatchObject({ secao: 6, in: 32, neutro: 6 });
  });

  test('trifásico com 2 carregados e monofásico sem neutro', () => {
    expect(recusa(tri({ instalacao: sozinho })))
      .toEqual(['Um circuito trifásico tem pelo menos 3 condutores carregados: a instalação informa 2.']);
    expect(recusa(pedido({ ...mono, comNeutro: false }))).toEqual(['Um circuito de uma fase precisa do neutro.']);
  });

  test.each([0, -1, NaN, Infinity])('corrente %d', (ib) => {
    expect(recusa(pedido({ ib }))).toHaveLength(1);
  });

  test('família vazia, ou só com seções abaixo da mínima', () => {
    expect(recusa(pedido({ familia: [] }))).toHaveLength(1);
    expect(recusa(pedido({ familia: bwf.filter((c) => c.secao < 2.5) }))[0]).toMatch(/mínima de 2,5 mm²/);
  });

  test('nenhum disjuntor da lista chega à corrente', () => {
    expect(recusa(pedido({ disjuntores: [16, 10] })))
      .toEqual(['Nenhum disjuntor da lista atende à corrente de 19,76 A: o maior é de 16 A.']);
    expect(recusa(pedido({ disjuntores: [NaN] }))).toEqual(['Informe os disjuntores disponíveis.']);
  });

  test('disjuntor fixado inválido e seção fixada fora da família', () => {
    expect(recusa(pedido({ disjuntor: 0 }))).toHaveLength(1);
    expect(recusa(pedido({ disjuntor: NaN }))).toHaveLength(1);
    expect(recusa(pedido({ secao: 12 }))[0]).toMatch(/12 mm²/);
  });

  test('nenhuma seção conduz a corrente do disjuntor', () => {
    expect(recusa(pedido({ familia: bwf.filter((c) => c.secao <= 6) })))
      .toEqual(['Nenhuma seção desta família tem capacidade para o disjuntor de 20 A: a de 6 mm² conduz 18,45 A.']);
  });

  test('o mesmo motivo em todas as seções sai uma vez só', () => {
    expect(recusa(pedido({ comprimento: NaN }))).toEqual(['Informe o comprimento, maior que zero.']);
    expect(recusa(pedido({ instalacao: instalacao({ metodo: '?' }) }))).toEqual(['Escolha o método de instalação da Tabela 33.']);
  });

  test('seção fora das tabelas é pulada; se nenhuma está nelas, a pendência o diz', () => {
    const estranha = (secao: number) => cabo({ id: `e-${secao}`, secao, r: 20 / secao });
    expect(dimensionado(pedido({ familia: [...bwf, estranha(8)] })).secao).toBe(10);
    expect(recusa(pedido({ familia: [estranha(8), estranha(12)] })))
      .toEqual(['Nenhuma seção desta família está nas tabelas de capacidade da norma.']);
  });
});
