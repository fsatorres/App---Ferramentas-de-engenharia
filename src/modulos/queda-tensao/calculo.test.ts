import type { Cabo } from '../../nucleo/tipos';
import { formatar } from '../../nucleo/numeros';
import { calcular, curva, menorSecao, menorSecaoDaFamilia, type Entrada, type Resultado } from './calculo';

function cabo(dados: Partial<Cabo> = {}): Cabo {
  return {
    id: 'c1', nome: 'Cabo de teste', origem: 'Fabricante X', material: 'cobre', isolacao: 'PVC',
    arranjo: 'trifólio', secao: 25, r: 0.9, tempRef: 70, x: 0.08, fonte: 'EXEMPLO FICTÍCIO', ...dados,
  };
}

// Caso "Tri" da tabela do plano; os demais partem dele.
function entrada(dados: Partial<Entrada> = {}): Entrada {
  return {
    sistema: 'tri', tensao: 380, carga: { tipo: 'corrente', a: 80 }, fp: 0.9, natureza: 'indutiva',
    comprimento: 60, cabo: cabo(), condutoresPorFase: 1, tempCondutor: 70, limitePct: 4,
    limiteReferencia: 'EXEMPLO FICTÍCIO, item 1', ...dados,
  };
}

const mono = () => entrada({ sistema: 'mono', tensao: 220, carga: { tipo: 'corrente', a: 20 }, fp: 1, comprimento: 30, cabo: cabo({ r: 7.4, x: 0.1 }) });
const cc = (dados: Partial<Entrada> = {}) => entrada({ sistema: 'cc', tensao: 48, carga: { tipo: 'corrente', a: 10 }, comprimento: 10, cabo: cabo({ r: 4 }), ...dados });
const capacitiva = () => entrada({ fp: 0.2, natureza: 'capacitiva', cabo: cabo({ r: 0.1, x: 0.3 }) });
const potencia = (dados: Partial<Entrada> = {}) => entrada({ carga: { tipo: 'potencia', w: 10000, rendimento: 0.92 }, ...dados });

function resultado(e: Entrada): Resultado {
  const s = calcular(e);
  if (!s.ok) throw new Error(JSON.stringify(s.erros));
  return s.resultado;
}
function campos(e: Entrada): string[] {
  const s = calcular(e);
  return s.ok ? [] : s.erros.map((erro) => erro.campo);
}
const passo = (r: Resultado, titulo: string) => r.passos.find((p) => p.titulo === titulo)!;

describe('exemplos resolvidos', () => {
  test('trifásico indutivo', () => {
    const r = resultado(entrada());
    expect(r.corrente).toBe(80);
    expect(r.quedaV).toBeCloseTo(7.02413, 4);
    expect(r.quedaPct).toBeCloseTo(1.84845, 4);
    expect(r.tensaoCarga).toBeCloseTo(372.97587, 4);
    expect(r.comprimentoMax).toBeCloseTo(129.838, 3);
    expect(r.atende).toBe(true);
  });
  test('monofásico não atende', () => {
    const r = resultado(mono());
    expect(r.quedaV).toBeCloseTo(8.88, 4);
    expect(r.quedaPct).toBeCloseTo(4.03636, 4);
    expect(r.atende).toBe(false);
  });
  test('bifásico', () => {
    const r = resultado(entrada({ sistema: 'bi', tensao: 220, carga: { tipo: 'corrente', a: 30 }, fp: 0.8, comprimento: 50, cabo: cabo({ r: 1.5, x: 0.1 }) }));
    expect(r.quedaV).toBeCloseTo(3.78, 4);
    expect(r.quedaPct).toBeCloseTo(1.71818, 4);
  });
  test('CC', () => {
    const r = resultado(cc());
    expect(r.quedaV).toBeCloseTo(0.8, 4);
    expect(r.quedaPct).toBeCloseTo(1.66667, 4);
  });
  test('CC ignora fp, natureza e X, mesmo inválidos', () => {
    const r = resultado(cc({ fp: NaN, natureza: 'capacitiva', cabo: cabo({ r: 4, x: -1 }) }));
    expect(r.quedaV).toBeCloseTo(0.8, 4);
  });
  test('capacitiva eleva a tensão e não tem comprimento máximo', () => {
    const r = resultado(capacitiva());
    expect(r.quedaV).toBeCloseTo(-2.27748, 4);
    expect(r.tensaoCarga).toBeGreaterThan(380);
    expect(r.comprimentoMax).toBeNull();
    expect(r.atende).toBe(true);
  });
  test('elevação acima do limite não atende', () => {
    expect(resultado({ ...capacitiva(), limitePct: 0.5 }).atende).toBe(false);
  });
  test('corrente a partir da potência trifásica', () => {
    expect(resultado(potencia()).corrente).toBeCloseTo(18.34955, 4);
  });
  test.each([
    ['cc', 10000 / (380 * 0.92)],
    ['mono', 10000 / (380 * 0.9 * 0.92)],
    ['bi', 10000 / (380 * 0.9 * 0.92)],
  ] as const)('corrente a partir da potência em %s', (sistema, esperada) => {
    expect(resultado(potencia({ sistema })).corrente).toBeCloseTo(esperada, 6);
  });
  test.each([['cobre', 1.1965], ['aluminio', 1.2015]] as const)('corrige a temperatura (%s)', (material, esperado) => {
    const r = resultado(entrada({ cabo: cabo({ material, r: 1, tempRef: 20 }) }));
    expect(r.rCorrigido).toBeCloseTo(esperado, 4);
  });
  test('dois condutores por fase dão metade da queda', () => {
    const r = resultado(entrada({ condutoresPorFase: 2 }));
    expect(r.quedaV).toBeCloseTo(7.02413 / 2, 4);
    expect(r.rCorrigido).toBeCloseTo(0.9, 10); // por condutor
  });
});

describe('limite', () => {
  test('queda exatamente no limite atende, apesar do ponto flutuante', () => {
    const pct = resultado(cc()).quedaPct;
    expect(resultado(cc({ limitePct: pct })).atende).toBe(true);
    expect(resultado(cc({ limitePct: pct * (1 - 1e-12) })).atende).toBe(true);
    expect(resultado(cc({ limitePct: pct * (1 - 1e-6) })).atende).toBe(false);
  });
  test('queda que consome toda a tensão nunca atende', () => {
    const r = resultado(cc({ comprimento: 600, limitePct: 200 }));
    expect(r.tensaoCarga).toBeLessThanOrEqual(0);
    expect(r.atende).toBe(false);
  });
});

describe('entradas inválidas', () => {
  test('tensão 0 e comprimento 0 devolvem dois erros', () => {
    expect(campos(entrada({ tensao: 0, comprimento: 0 }))).toEqual(['tensao', 'comprimento']);
  });
  test('devolve todos os erros juntos, com mensagem', () => {
    const e = entrada({
      tensao: NaN, carga: { tipo: 'potencia', w: 0, rendimento: 1.1 }, fp: 0, comprimento: -1,
      cabo: cabo({ secao: 0, r: -1, x: -0.1, tempRef: NaN }), condutoresPorFase: 1.5,
      tempCondutor: Infinity, limitePct: 0,
    });
    expect(campos(e).sort()).toEqual([
      'carga', 'comprimento', 'condutoresPorFase', 'fp', 'limitePct', 'r', 'rendimento',
      'secao', 'tempCondutor', 'tempRef', 'tensao', 'x',
    ]);
    const s = calcular(e);
    if (!s.ok) for (const erro of s.erros) expect(erro.mensagem).toMatch(/^(Informe|Use) /);
  });
  test.each([0, -5, NaN, Infinity])('corrente %s', (a) => {
    expect(campos(entrada({ carga: { tipo: 'corrente', a } }))).toEqual(['carga']);
  });
  test.each([0, 1.01, NaN])('fp %s', (fp) => expect(campos(entrada({ fp }))).toEqual(['fp']));
  test.each([0, -1, NaN])('condutores por fase %s', (n) => {
    expect(campos(entrada({ condutoresPorFase: n }))).toEqual(['condutoresPorFase']);
  });
  test('aceita fp, rendimento iguais a 1 e X igual a 0', () => {
    expect(campos(entrada({ fp: 1, carga: { tipo: 'potencia', w: 1000, rendimento: 1 }, cabo: cabo({ x: 0 }) }))).toEqual([]);
  });
  test('limite de tensão em CA e em CC', () => {
    expect(campos(entrada({ tensao: 1000 }))).toEqual([]);
    expect(campos(entrada({ tensao: 1001 }))).toEqual(['tensao']);
    expect(campos(cc({ tensao: 1500 }))).toEqual([]);
    expect(campos(cc({ tensao: 1501 }))).toEqual(['tensao']);
  });
  test('temperatura sem fator de correção positivo', () => {
    expect(campos(entrada({ tempCondutor: -300 }))).toEqual(['tempCondutor']);
    expect(campos(entrada({ cabo: cabo({ tempRef: -300 }) }))).toEqual(['tempRef']);
  });
});

describe('passos', () => {
  const titulos = (e: Entrada) => resultado(e).passos.map((p) => p.titulo);

  test('ordem com corrente informada', () => {
    expect(titulos(entrada())).toEqual(['Resistência corrigida', 'Queda de tensão', 'Queda percentual', 'Tensão na carga', 'Comprimento máximo']);
  });
  test('ordem com potência', () => {
    expect(titulos(potencia())[0]).toBe('Corrente de projeto');
    expect(titulos(potencia())).toHaveLength(6);
  });
  test('sem comprimento máximo na elevação', () => {
    expect(titulos(capacitiva())).not.toContain('Comprimento máximo');
  });
  test('guardam os mesmos valores do resultado', () => {
    const r = resultado(potencia({ condutoresPorFase: 2 }));
    expect(passo(r, 'Corrente de projeto').valor).toBe(r.corrente);
    expect(passo(r, 'Resistência corrigida').valor).toBe(r.rCorrigido);
    expect(passo(r, 'Queda de tensão').valor).toBe(r.quedaV);
    expect(passo(r, 'Queda percentual').valor).toBe(r.quedaPct);
    expect(passo(r, 'Tensão na carga').valor).toBe(r.tensaoCarga);
    expect(passo(r, 'Comprimento máximo').valor).toBe(r.comprimentoMax);
  });
  test('resistência mostra as temperaturas de referência e do condutor', () => {
    const p = passo(resultado(entrada({ cabo: cabo({ tempRef: 20 }) })), 'Resistência corrigida');
    expect(p.substituicao).toContain(`(${formatar(70, 1)} - 20)`);
    expect(p.substituicao).toContain(`(${formatar(20, 1)} - 20)`);
  });
  test('mostram a divisão pelos condutores somente quando há mais de um', () => {
    const um = passo(resultado(entrada()), 'Queda de tensão');
    const dois = passo(resultado(entrada({ condutoresPorFase: 2 })), 'Queda de tensão');
    expect(um.formula).toBe('ΔV = √3 · I · (L / 1000) · (R · cos φ + X · sen φ)');
    expect(um.substituicao).toBe('ΔV = √3 · 80,00 · (60,00 / 1000) · (0,900000 · 0,900 + 0,0800 · 0,435890)');
    expect(dois.formula).toBe('ΔV = √3 · I · (L / 1000) · (R / n · cos φ + X / n · sen φ)');
    expect(dois.substituicao).toBe('ΔV = √3 · 80,00 · (60,00 / 1000) · (0,900000 / 2 · 0,900 + 0,0800 / 2 · 0,435890)');
  });
  test('termo reativo negativo na carga capacitiva', () => {
    expect(passo(resultado(capacitiva()), 'Queda de tensão').substituicao).toContain('0,3000 · (-0,979796)');
  });
  test('levam a referência do limite', () => {
    const r = resultado(entrada());
    expect(passo(r, 'Queda percentual').referencia).toBe('EXEMPLO FICTÍCIO, item 1');
    expect(passo(r, 'Comprimento máximo').referencia).toBe('EXEMPLO FICTÍCIO, item 1');
    expect(passo(resultado(entrada({ limiteReferencia: '  ' })), 'Queda percentual').referencia).toBeUndefined();
  });
});

// Avalia o lado direito de uma substituição, como está escrita.
function avaliar(substituicao: string): number {
  const fichas = substituicao.slice(substituicao.indexOf('=') + 1).match(/√3|\d[\d.]*(,\d+)?|\S/g)!;
  let i = 0;
  const fator = (): number => {
    const ficha = fichas[i++];
    if (ficha === '-') return -fator();
    if (ficha === '√3') return Math.sqrt(3);
    if (ficha === '(') {
      const valor = soma();
      expect(fichas[i++]).toBe(')');
      return valor;
    }
    expect(ficha).toMatch(/^(\d{1,3}(\.\d{3})*|\d+)(,\d+)?$/);
    return Number(ficha.replaceAll('.', '').replace(',', '.'));
  };
  const produto = (): number => {
    let valor = fator();
    while (fichas[i] === '·' || fichas[i] === '/') valor = fichas[i++] === '·' ? valor * fator() : valor / fator();
    return valor;
  };
  const soma = (): number => {
    let valor = produto();
    while (fichas[i] === '+' || fichas[i] === '-') valor = fichas[i++] === '+' ? valor + produto() : valor - produto();
    return valor;
  };
  const valor = soma();
  expect(i).toBe(fichas.length);
  return valor;
}

const baixa = (tensao: number, a: number, comprimento: number, r: number) =>
  cc({ tensao, carga: { tipo: 'corrente', a }, comprimento, cabo: cabo({ r }) });

describe('substituições', () => {
  test.each([
    ['trifásico', entrada()],
    ['monofásico', mono()],
    ['bifásico', entrada({ sistema: 'bi', tensao: 220, carga: { tipo: 'corrente', a: 30 }, fp: 0.8, comprimento: 50, cabo: cabo({ r: 1.5, x: 0.1 }) })],
    ['CC', cc()],
    ['CC 12 V de baixo valor', baixa(12, 0.125, 5, 4.61)],
    ['CC 24 V de baixo valor', baixa(24, 0.5, 3, 7.41)],
    ['capacitiva', capacitiva()],
    ['potência', potencia()],
    ['potência em CC', potencia({ sistema: 'cc' })],
    ['condutores em paralelo', entrada({ condutoresPorFase: 3 })],
    ['temperatura', entrada({ cabo: cabo({ material: 'aluminio', r: 1, tempRef: 20 }) })],
    ['muitas casas e milhar', potencia({
      tensao: 380.125, carga: { tipo: 'potencia', w: 12345.6789, rendimento: 0.923456 }, fp: 0.912345,
      comprimento: 1234.5678, cabo: cabo({ r: 0.123456, x: 0.098765, tempRef: 20.25 }), tempCondutor: 70.55, limitePct: 4.125,
    })],
  ])('refazem o valor de cada passo: %s', (_, e) => {
    for (const p of resultado(e).passos) {
      expect(Math.abs(avaliar(p.substituicao) - p.valor), p.substituicao).toBeLessThanOrEqual(1e-4 * Math.abs(p.valor));
    }
  });
  test('mostram as entradas sem perda', () => {
    const r = resultado(potencia({
      tensao: 380.125, carga: { tipo: 'potencia', w: 12345.6789, rendimento: 0.923456 }, fp: 0.912345,
      comprimento: 1234.5678, cabo: cabo({ r: 0.123456, x: 0.098765, tempRef: 20.25 }), tempCondutor: 70.55, limitePct: 4.125,
    }));
    const texto = r.passos.map((p) => p.substituicao).join('\n');
    for (const n of ['380,125', '12.345,6789', '0,923456', '0,912345', '1.234,5678', '0,123456', '0,098765', '20,25', '70,55', '4,125']) {
      expect(texto).toContain(n);
    }
    expect(passo(resultado(baixa(12, 0.125, 5, 4.61)), 'Queda de tensão').substituicao).toContain('2 · 0,125 · (5,00 / 1000)');
  });
  test('valores intermediários pequenos levam seis algarismos significativos, sem notação científica', () => {
    const r = resultado(baixa(12, 0.125, 5, 4.61));
    expect(passo(r, 'Queda percentual').substituicao).toBe('ΔV% = 0,00576250 / 12,00 · 100');
    const minimo = resultado(baixa(12, 1e-7, 5, 4.61));
    expect(passo(minimo, 'Queda percentual').substituicao).toBe('ΔV% = 0,00000000461000 / 12,00 · 100');
  });
});

describe('menorSecao', () => {
  const pequeno = cabo({ id: 'p', secao: 4, r: 5 });
  const medio = cabo({ id: 'm', secao: 10, r: 1.8 });
  const grande = cabo({ id: 'g', secao: 25 });

  test('devolve a menor seção que atende, em qualquer ordem', () => {
    expect(menorSecao(entrada(), [grande, pequeno, medio])).toBe(medio);
  });
  test.each([
    { material: 'aluminio' }, { origem: 'Outro' }, { isolacao: 'EPR' }, { arranjo: 'plano' },
  ] as const)('ignora cabo diferente: %o', (diferente) => {
    expect(menorSecao(entrada(), [cabo({ secao: 6, r: 0.1, ...diferente }), grande])).toBe(grande);
  });
  test('ignora cabo com dados inválidos', () => {
    expect(menorSecao(entrada(), [cabo({ secao: 6, r: 0 }), grande])).toBe(grande);
  });
  test('a família ignora caixa e espaços nas pontas, como a chave do cabo', () => {
    const escrito = cabo({ id: 'm', secao: 10, r: 1.8, origem: ' FABRICANTE X ', isolacao: 'pvc', arranjo: 'Trifólio ' });
    expect(menorSecao(entrada(), [escrito, grande])).toBe(escrito);
    expect(menorSecaoDaFamilia(entrada(), [escrito])).toBe(escrito);
  });
  test('origem só com espaços é origem nenhuma', () => {
    expect(menorSecaoDaFamilia(entrada({ cabo: cabo({ origem: '  ' }) }), [cabo({ origem: '' })])).toBeUndefined();
  });
  test('devolve null se nenhum atende', () => {
    expect(menorSecao(entrada(), [pequeno])).toBeNull();
  });
});

describe('curva', () => {
  test('vai de 0 ao comprimento com 21 pontos', () => {
    const pontos = curva(entrada());
    expect(pontos).toHaveLength(21);
    expect(pontos[0]).toEqual({ comprimento: 0, quedaPct: 0 });
    expect(pontos[10].comprimento).toBe(30);
    expect(pontos[10].quedaPct).toBeCloseTo(1.84845 / 2, 4);
    expect(pontos[20]).toEqual({ comprimento: 60, quedaPct: resultado(entrada()).quedaPct });
  });
  test('aceita outra quantidade de pontos', () => {
    expect(curva(entrada(), 3).map((p) => p.comprimento)).toEqual([0, 30, 60]);
  });
  test('vazia para entrada ou quantidade inválida', () => {
    expect(curva(entrada({ tensao: 0 }))).toEqual([]);
    expect(curva(entrada(), 1)).toEqual([]);
    expect(curva(entrada(), 2.5)).toEqual([]);
  });
});
