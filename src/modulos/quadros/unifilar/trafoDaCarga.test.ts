// O circuito com transformador antes da carga, na folha e no desenho do Word.
import { comEmissao } from '../../../estudos/emissao';
import { detalharDivergenciasQuadros, novaEmissaoQuadros } from '../../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../../estudos/tipos';
import { ler, sobreposicoes } from '../../../testes/desenho';
import { carga, circuito, estudoQuadros, monofasico, projeto, projetoComTrafo, quadro, trafoDaCarga } from '../../../testes/quadros';
import type { Circuito, Projeto } from '../projeto';
import { calcularComRascunhos } from '../rascunhos';
import { areasDasSaidas, desenharDiagrama, desenharFolha, linhasOcupadas } from './desenho';
import { COLUNAS, LINHAS_POR_FOLHA, montarFolhas, type Folha, type Saida } from './folhas';

const folhasDe = (e: EstudoQuadros) => montarFolhas(e, calcularComRascunhos(e.projeto, e.rascunhos), new Date(2026, 11, 26));
const estudoDe = (p: Projeto, rascunhos: EstudoQuadros['rascunhos'] = {}) => estudoQuadros({ rascunhos, emissoes: [], projeto: p });
const torno = (dados: Parameters<typeof circuito>[4] = {}, fases = 'ABC', trafo = trafoDaCarga({ secundario: { comprimento: 3 } })): Circuito =>
  circuito('t', 'QDG', fases, [carga({ potencia: 10000, fp: 0.92 })], {
    numero: '2', nome: 'Torno', comNeutro: fases.length === 1, trecho: { comprimento: 20 }, transformador: trafo, ...dados,
  });
const comum = (id: string, numero: string) => circuito(id, 'QDG', 'A', [carga({ potencia: 600 })], { numero, nome: `Sala ${numero}` });
const de = (c: Circuito, dados: Partial<Projeto> = {}, rascunhos: EstudoQuadros['rascunhos'] = {}) => folhasDe(estudoDe(
  projeto({ tensaoLinha: 380, tensaoFase: 220, quadros: [quadro('QDG')], circuitos: [comum('a', '1'), c, comum('b', '3')], ...dados }), rascunhos,
));
const saidaDe = (f: Folha, id = 't') => f.saidas.find((s) => s.alvoId === id)!;
const textos = (svg: string) => [...ler(svg).querySelectorAll('text')].map((t) => t.textContent!);
const ditos = (s: Saida) => [...s.trafo!.antes, ...s.trafo!.depois, ...s.trafo!.dados].map((x) => x.texto);
const celula = (f: Folha, coluna: (typeof COLUNAS)[number]) => f.linhas.find((l) => l.alvoId === 't')!.celulas[COLUNAS.indexOf(coluna)];
const desenhos = (f: Folha) => [desenharFolha(f), desenharDiagrama(f)];
// O texto inteiro, mesmo quebrado em várias linhas.
const corrido = (svg: string) => textos(svg).join(' ').replace(/\s+/g, ' ');

describe('a saída com transformador', () => {
  const [f] = de(torno());

  test('os dois trechos com a tensão de cada um, o transformador e a carga', () => {
    const s = saidaDe(f);
    expect(s).toMatchObject({ destino: 'Torno', fases: 'ABC', marca: null, disjuntor: expect.stringMatching(/^3P \d+ A C$/) });
    expect(s.trafo).toMatchObject({ tipo: 'isolador', condutores: { fases: 3, neutro: false }, carga: '10.000 W · FP 0,92' });
    expect(ditos(s)).toEqual(expect.arrayContaining([
      '380 V · 20 m', '380 V para 220/127 V · Triângulo-estrela', '220 V · 3 m', 'TR1 · Isolador · 15 kVA · Z 4%',
      expect.stringMatching(/^queda \d,\d\d%$/), expect.stringMatching(/^queda interna [\d,]+% · do circuito [\d,]+% \(limite 4%\)$/),
      expect.stringMatching(/^3P \d+ A C$/),
    ]));
    for (const svg of desenhos(f)) {
      expect(ler(svg).querySelectorAll('[data-simbolo="transformador"]')).toHaveLength(1);
      expect(ler(svg).querySelectorAll('[data-alvo="t"] [data-simbolo="disjuntor"]')).toHaveLength(2);
    }
  });

  test('a tabela: a potência da carga, o trecho antes dele nas colunas, a acumulada até a carga e o resto embaixo', () => {
    const r = calcularComRascunhos(projeto({ tensaoLinha: 380, tensaoFase: 220, circuitos: [torno()] }), {});
    expect([celula(f, 'Pot. (W)'), celula(f, 'Tensão (V)'), celula(f, 'Fases')]).toEqual(['10.000', '380', 'ABC']);
    const acumulada = r.circuitos.t.secundario!.quedaAcumuladaPct;
    expect(Number(celula(f, 'ΔV acum. (%)').replace(',', '.'))).toBeGreaterThan(acumulada - 0.02);
    expect(f.linhas[1].extra).toMatch(/^via TR1, 15 kVA, 380 V para 220 V\. .*\(380 V\).*Depois dele \(220 V\): 3×.*Queda do circuito: [\d,]+% \(limite 4%\)\.$/);
    // A soma não muda de regra: a potência da carga, e nas fases a corrente do trecho que sai do quadro.
    expect(f.totais[0].rotulo).toBe('Soma total');
    expect(f.totais[0].celulas[COLUNAS.indexOf('Pot. (W)')]).toBe('11.200');
    expect(f.totais.map((t) => t.rotulo)).toContain('Perdas dos transformadores abaixo');
  });

  test('o botão da tela cobre a linha inteira, sem passar das vizinhas', () => {
    const [a, t, b] = areasDasSaidas(f);
    expect(t.altura).toBeGreaterThan(a.altura);
    expect(t.y).toBeCloseTo(a.y + a.altura);
    expect(b.y).toBeCloseTo(t.y + t.altura);
  });
});

const LONGO = 'Máquina de solda por resistência da linha de montagem final, célula três, lado oeste do galpão';
const OBS = 'Alimentação exclusiva por exigência do fabricante; conferir o aterramento do neutro antes da energização. '.repeat(3);

test.each<[string, string, Circuito]>([
  ['três fases', 'ABC', torno({ nome: LONGO, observacao: OBS }, 'ABC', trafoDaCarga({ nome: 'Transformador isolador da solda, TR-01', secundario: { comprimento: 3, eletroduto: 'Eletrocalha do fundo E12' } }))],
  ['uma fase', 'A', torno({ nome: LONGO, observacao: OBS }, 'A', monofasico({ tensaoLinha: 24, secundario: { comprimento: 3 } }))],
  ['duas fases', 'AB', torno({ nome: LONGO, observacao: OBS }, 'AB', monofasico({ tensaoLinha: 110, secundario: { comprimento: 3, condutoresPorFase: 2 } }))],
  ['autotransformador', 'ABC', torno({ numero: 'QF-12345' }, 'ABC', trafoDaCarga({ tipo: 'auto', ligacao: 'estrela-estrela', secundario: { comprimento: 3 } }))],
  ['sobrecarregado', 'ABC', torno({ nome: LONGO }, 'ABC', trafoDaCarga({ potencia: 9, perdasVazio: 50, perdasTotais: 200, secundario: { comprimento: 3 } }))],
  ['queda reprovada', 'ABC', torno({ trecho: { comprimento: 300, secao: 4 } }, 'ABC', trafoDaCarga({ secundario: { comprimento: 150, secao: 6 } }))],
  ['sem placa', 'ABC', torno({}, 'ABC', trafoDaCarga({ potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null, secundario: { comprimento: null } }))],
])('%s: sem sobreposição e sem texto cortado', (_, fases, c) => {
  const [f] = de(c);
  expect(saidaDe(f).fases).toBe(fases);
  for (const svg of desenhos(f)) {
    expect(sobreposicoes(svg)).toEqual([]);
    const doTorno = ler(svg).querySelector('[data-alvo="t"]')!.textContent!;
    expect(doTorno).not.toContain('…');
    for (const palavra of [...c.nome.split(' '), ...(c.observacao ?? '').split(' ')]) expect(corrido(svg)).toContain(palavra);
  }
  // As alturas acompanham o texto, e a tabela continua acima do carimbo.
  const raiz = ler(desenharFolha(f));
  const fundo = Math.max(...[...raiz.querySelectorAll('[data-parte="tabela"] rect')].map((r) => Number(r.getAttribute('y')) + Number(r.getAttribute('height'))));
  expect(fundo).toBeLessThanOrEqual(267);
});

test('monofásico: uma tensão depois dele, e o disjuntor com os polos da carga', () => {
  const [f] = de(torno({}, 'AB', monofasico({ tensaoLinha: 110, secundario: { comprimento: 3 } })));
  const s = saidaDe(f);
  expect(ditos(s)).toEqual(expect.arrayContaining(['380 V para 110 V · Monofásico', '380 V · 20 m', '110 V · 3 m']));
  expect(s.trafo!.depois[0].texto).toMatch(/^2P \d+ A C$/);
  expect(s.trafo!.condutores).toEqual({ fases: 2, neutro: false });
});

describe('o que falha ou está por terminar é dito no desenho e na tabela', () => {
  const caso = (dados: Parameters<typeof trafoDaCarga>[0], rascunhos = {}) =>
    de(torno({}, 'ABC', trafoDaCarga({ secundario: { comprimento: 3 }, ...dados })), {}, rascunhos)[0];
  const marcas = (f: Folha) => [saidaDe(f).marca, f.linhas.find((l) => l.alvoId === 't')!.marca];

  test('transformador sobrecarregado: o circuito não atende, e a marca vai também junto dele', () => {
    const f = caso({ potencia: 9, perdasVazio: 50, perdasTotais: 200 });
    expect(marcas(f)).toEqual(['NÃO ATENDE', 'NÃO ATENDE']);
    expect(saidaDe(f).trafo!.dados).toContainEqual({ texto: 'NÃO ATENDE', alerta: true });
    expect(f.situacao).toMatchObject({ alerta: true, texto: expect.stringContaining('NÃO ATENDE') });
    expect(corrido(desenharFolha(f))).not.toMatch(/(?<!NÃO )ATENDE/);
  });

  test.each(['potencia', 'impedancia', 'tensaoLinha'])('%s por terminar: pendente, sem o valor antigo', (campo) => {
    const f = caso({}, { 't:trafo': { [campo]: '7,' } });
    expect(marcas(f)).toEqual(['PENDENTE', 'PENDENTE']);
    expect(ditos(saidaDe(f)).join('|')).toContain({ potencia: '– kVA', impedancia: 'Z –%', tensaoLinha: 'para – V' }[campo]!);
    expect(ditos(saidaDe(f)).join('|')).toContain('do circuito – (limite 4%)');
    expect(celula(f, 'ΔV acum. (%)')).toBe('–');
  });

  test.each([['t', 'secao'], ['t:secundario', 'secao'], ['t:secundario', 'disjuntor']])('%s, %s por terminar: a queda do conjunto também não sai', (alvo, campo) => {
    const f = caso({}, { [alvo]: { [campo]: '7,' } });
    expect(marcas(f)).toEqual(['PENDENTE', 'PENDENTE']);
    expect(ditos(saidaDe(f)).join('|')).toContain('do circuito – (limite 4%)');
    expect(celula(f, 'ΔV acum. (%)')).toBe('–');
    for (const svg of desenhos(f)) expect(textos(svg)).toContain('PENDENTE');
  });
});

describe('quebra de folha', () => {
  const comuns = (n: number) => Array.from({ length: n }, (_, i) => comum(`c${i}`, String(i + 10)));
  const comTornos = (antes: number, depois: number) => de(torno(), { circuitos: [...comuns(antes), torno(), { ...torno(), id: 'u', cargas: [carga({ id: 'ku', potencia: 10000, fp: 0.92 })] }, ...comuns(depois).map((c) => ({ ...c, id: `d${c.id}`, cargas: c.cargas.map((x) => ({ ...x, id: `d${x.id}` })) }))] });

  test.each([[0, 0], [12, 3], [14, 0], [15, 4], [17, 1], [3, 20]])('%i circuitos antes e %i depois: nada passa da folha', (antes, depois) => {
    const folhas = comTornos(antes, depois);
    expect(folhas.flatMap((f) => f.saidas).filter((s) => s.alvoId !== null)).toHaveLength(antes + depois + 2);
    for (const f of folhas) {
      expect(f.saidas.reduce((n, s) => n + linhasOcupadas(s), 0)).toBeLessThanOrEqual(LINHAS_POR_FOLHA + 1e-9);
      for (const svg of desenhos(f)) expect(sobreposicoes(svg)).toEqual([]);
      const [, , largura, altura] = ler(desenharDiagrama(f)).getAttribute('viewBox')!.split(' ').map(Number);
      // Cabe na área de texto de uma A4 deitada, sem diminuir a largura.
      expect((altura / largura) * 257).toBeLessThanOrEqual(165);
    }
  });
});

test('com transformador também entre quadros: os dois na mesma folha, sem sobreposição', () => {
  const p = projetoComTrafo();
  p.circuitos.push({ ...torno({}, 'ABC'), quadroId: 'QD2' });
  p.circuitos.push({ ...torno({}, 'A', monofasico({ tensaoLinha: 24, secundario: { comprimento: 3 } })), id: 'm', numero: '9', cargas: [carga({ id: 'km', potencia: 500 })] });
  p.quadros[1].unifilar = { barramento: 225, dps: { quantidade: 4, tensao: 275, classe: 'II', corrente: 20 }, reservas: null, entrada: '' };
  const folhas = folhasDe(estudoDe(p));
  const qd2 = folhas.find((f) => f.quadroId === 'QD2')!;
  expect(saidaDe(qd2).trafo!.antes.map((x) => x.texto)).toContain('220 V · 20 m');
  for (const f of folhas) for (const svg of desenhos(f)) expect(sobreposicoes(svg)).toEqual([]);
});


test('com recomeço abaixo de um transformador entre quadros, a nota diz que o de circuito não recomeça', () => {
  const p = projetoComTrafo({ recomecarNoTransformador: { motivo: 'Exigência fictícia' } });
  const nota = (projetoDele: Projeto) => folhasDe(estudoDe(projetoDele)).find((x) => desenharFolha(x).includes('contada a partir'))!;
  expect(corrido(desenharFolha(nota(p)))).not.toContain('não recomeça');
  p.circuitos.push({ ...torno(), quadroId: 'QD2' });
  expect(corrido(desenharFolha(nota(p)))).toContain('Nos circuitos com transformador, a contagem não recomeça neles.');
});

// ---- Reprovação e limite ----

const comLimiteMenor = () => projeto({
  tensaoLinha: 380, tensaoFase: 220,
  quadros: [quadro('QDG', { alimentador: { comprimento: 60, secao: 4 } }), quadro('QD1', { paiId: 'QDG', alimentador: { comprimento: 40, secao: 4 } })],
  circuitos: [circuito('t', 'QD1', 'ABC', [carga({ potencia: 6000, fp: 0.92 })], {
    numero: '1', nome: 'Torno', comNeutro: false, trecho: { comprimento: 20, secao: 4 },
    transformador: trafoDaCarga({ potencia: 9, perdasVazio: 60, perdasTotais: 270, secundario: { comprimento: 6, secao: 6 } }),
  })],
});

test('o limite que o cálculo aplicou, menor que 4%, é o escrito e o que põe a queda em vermelho', () => {
  const p = comLimiteMenor();
  const r = calcularComRascunhos(p, {}).circuitos.t;
  expect(r.limiteDoConjuntoPct).toBeLessThan(3.9);
  expect(r.quedaTotalPct).toBeGreaterThan(r.limiteDoConjuntoPct!);
  expect(r.quedaTotalPct).toBeLessThan(4);
  const f = folhasDe(estudoDe(p)).find((x) => x.quadroId === 'QD1')!;
  const s = saidaDe(f);
  const frase = /\(limite \d,\d\d%: o que sobra dos 5% do total\)/;
  const queda = s.trafo!.dados.find((x) => x.texto.startsWith('queda interna'))!;
  expect(queda).toMatchObject({ alerta: true, texto: expect.stringMatching(frase) });
  expect(f.linhas[0].extra).toMatch(frase);
  expect(f.linhas[0].extra).not.toContain('limite 4%');
  expect(s.marca).toBe('NÃO ATENDE');
});

const porTerminar = (comTrafo: boolean): EstudoQuadros => {
  const c = comTrafo
    ? torno({}, 'ABC', trafoDaCarga({ secundario: { comprimento: 150, secao: 6 } }))
    : circuito('t', 'QDG', 'ABC', [carga({ potencia: 6000, fp: 0.92 })], { numero: '2', nome: 'Torno', comNeutro: false, trecho: { comprimento: 300, secao: 2.5 } });
  c.cargas[0].potencia = 6000;
  return estudoDe(projeto({ tensaoLinha: 380, tensaoFase: 220, quadros: [quadro('QDG')], circuitos: [c] }),
    { [comTrafo ? 't:secundario' : 't']: { disjuntor: '7,' } });
};

test.each([['com', true], ['sem', false]])('por terminar, o circuito %s transformador que reprova não vira só PENDENTE', (_, comTrafo) => {
  const e = porTerminar(comTrafo);
  const [f] = folhasDe(e);
  expect(saidaDe(f).marca).toBe('NÃO ATENDE, PENDENTE');
  expect(f.linhas[0].marca).toBe('NÃO ATENDE, PENDENTE');
  // Sem a queda por causa do que falta, segue só PENDENTE.
  const emOrdem = porTerminar(comTrafo);
  const [c] = emOrdem.projeto.circuitos;
  (c.transformador?.secundario ?? c.trecho).comprimento = 2;
  c.trecho.comprimento = 2;
  expect(saidaDe(folhasDe(emOrdem)[0]).marca).toBe('PENDENTE');
  // A marca não é do que se emite: a revisão recém-emitida não aparece como mudada.
  const emitido = comEmissao(e, novaEmissaoQuadros(e, 'Emissão inicial', new Date(2026, 0, 5), true));
  expect(detalharDivergenciasQuadros(emitido)).toEqual([]);
});

test('depois do transformador, o texto termina uma linha em branco antes da saída seguinte', () => {
  const [f] = de(torno({ observacao: 'Observação longa do circuito '.repeat(6) }));
  for (const svg of desenhos(f)) {
    const doc = ler(svg);
    const ys = (id: string) => [...doc.querySelectorAll(`[data-alvo="${id}"] text`)].map((t) => Number(t.getAttribute('y')));
    expect(Math.min(...ys('b')) - Math.max(...ys('t'))).toBeGreaterThanOrEqual(2 * 2.95);
  }
});

test('o circuito ligado sozinho: a folha diz quais perdas entram', () => {
  const p = projeto({
    tensaoLinha: 380, tensaoFase: 220, quadros: [quadro('QDG')],
    circuitos: [circuito('g', 'QDG', 'A', [carga({ potencia: 20000, fp: 0.8 })], { numero: '1', nome: 'Forno', comNeutro: true }), torno()],
  });
  p.quadros[0].ajuste = { fator: 0.1, motivo: 'fictício', daTabela: null };
  const [f] = folhasDe(estudoDe(p));
  // No desenho, e não só nos dados: o resumo tem uma linha por item e cortaria a frase.
  for (const svg of desenhos(f)) {
    expect(corrido(svg)).toContain('Corrente do alimentador: a de QDG, Circuito 1 “Forno”, ligado sozinho, mais as perdas em vazio dos transformadores dos outros circuitos.');
    expect(corrido(svg)).toMatch(/Corrente do alimentador: [\d,]+ A \(ver a nota abaixo\)/);
    expect(sobreposicoes(svg)).toEqual([]);
  }
});

test('por terminar, o Ib depois do transformador continua o que o cálculo tem', () => {
  const e = porTerminar(true);
  const [f] = folhasDe(e);
  const ib = calcularComRascunhos(e.projeto, e.rascunhos).circuitos.t.secundario!.ib;
  expect(ib).toBeGreaterThan(0);
  expect(f.linhas[0].extra).toContain(`Ib ${ib.toFixed(2).replace('.', ',')} A,`);
});

test.each([[300, 'NÃO ATENDE, PENDENTE'], [2, 'PENDENTE']])('entrada de quadro por terminar, com %d m: %s', (comprimento, marca) => {
  const p = projeto({
    quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG', alimentador: { comprimento, secao: 2.5 } })],
    circuitos: [circuito('c', 'QD1', 'ABC', [carga({ potencia: 3000 })], { comNeutro: false, trecho: { comprimento: 1 } })],
  });
  const f = folhasDe(estudoDe(p, { QD1: { disjuntor: '7,' } })).find((x) => x.quadroId === 'QD1')!;
  expect(f.entrada!.marca).toBe(marca);
});
