import { carga, circuito, corfio, projeto, quadro, trechoHepr } from '../../testes/quadros';
import { calcularComRascunhos } from './rascunhos';
import { situacaoDoTrecho } from './resumo';

const base = () => projeto({
  quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' })],
  circuitos: [circuito('c1', 'QD1', 'A', [carga({ id: 'k1' })])],
  cabos: corfio,
});

test('sem rascunhos, é o próprio calcularProjeto', () => {
  expect(calcularComRascunhos(base(), {}).atende).toBe(true);
});

test.each([
  ['comprimento', { c1: { comprimento: '12,' } }, 'Comprimento: “12,”'],
  ['condutores por fase', { c1: { condutoresPorFase: '' } }, 'Condutores por fase: em branco'],
  ['potência da carga', { k1: { potencia: '1.250' } }, 'Potência: “1.250”'],
])('%s por terminar: o circuito não atende com o valor antigo', (_, rascunhos, texto) => {
  const r = calcularComRascunhos(base(), rascunhos);
  expect(r.atende).toBe(false);
  expect(r.circuitos.c1.pendencias.join(' ')).toContain(texto);
  expect(r.circuitos.c1.dimensionado).toBeNull();
});

test('a carga por terminar também derruba os alimentadores acima', () => {
  const r = calcularComRascunhos(base(), { k1: { potencia: '' } });
  expect(r.quadros.QDG.dimensionado).toBeNull();
  expect(r.quadros.QDG.pendencias.length).toBeGreaterThan(0);
});

test('fator de parcela sem motivo: os alimentadores que o usam ficam pendentes', () => {
  const r = calcularComRascunhos(base(), { projeto: { 'fator:especifico-k1': '0,5', 'motivo:especifico-k1': '' } });
  expect(r.atende).toBe(false);
  expect(r.pendencias.some((x) => x.alvoId === null && x.mensagem.includes('por terminar'))).toBe(true);
  expect(r.quadros.QDG.pendencias.length).toBeGreaterThan(0);
  expect(r.demanda).toBeNull();
  // A tabela das parcelas continua à vista, com o que está gravado, para o fator ser terminado.
  expect(r.guardado.demanda!.parcelas.map((x) => x.id)).toEqual(['especifico-k1']);
});

test('rascunho de parcela que não existe mais não prende o projeto', () => {
  expect(calcularComRascunhos(base(), { projeto: { 'fator:d1': '0,5' } }).atende).toBe(true);
});

test('dados gerais por terminar são pendência do projeto', () => {
  const r = calcularComRascunhos(base(), { projeto: { quedaInicialPct: 'x' } });
  expect(r.atende).toBe(false);
  expect(r.pendencias.some((x) => x.alvoId === null && x.mensagem.includes('Queda inicial: “x”'))).toBe(true);
});

test('temperatura da instalação por terminar', () => {
  const p = base();
  p.circuitos[0].trecho = trechoHepr();
  const r = calcularComRascunhos(p, { c1: { temperatura: '' } });
  expect(r.circuitos.c1.dimensionado).toBeNull();
});

// Uma pendência por campo: a do texto, sem a que o cálculo daria pelo valor que falta.
test.each([
  ['c1', 'comprimento', 'Comprimento'],
  ['c1', 'circuitosInformados', 'Circuitos agrupados'],
  ['c1', 'condutoresPorFase', 'Condutores por fase'],
  ['k1', 'potencia', 'Potência'],
  ['k1', 'quantidade', 'Quantidade'],
  ['k1', 'fp', 'Fator de potência'],
])('%s.%s por terminar: uma pendência só', (alvo, campo, nome) => {
  const so = [`${nome}: “1,” não é um número claro. O resultado espera a correção.`];
  const r = calcularComRascunhos(base(), { [alvo]: { [campo]: '1,' } });
  expect(r.circuitos.c1.pendencias).toEqual(so);
  expect(r.pendencias.filter((x) => x.alvoId === 'c1').map((x) => x.mensagem)).toEqual(so);
});

test('o mesmo nos dados gerais e na carga a distribuir', () => {
  const p = base();
  p.aDistribuir = [carga({ id: 'k2' })];
  const doProjeto = (r: ReturnType<typeof calcularComRascunhos>) =>
    r.pendencias.filter((x) => x.alvoId === null && !x.mensagem.includes('a distribuir')).map((x) => x.mensagem);
  expect(doProjeto(calcularComRascunhos(p, { k2: { potencia: '' } })))
    .toEqual(['Potência: em branco. O resultado espera a correção.']);
  expect(doProjeto(calcularComRascunhos(p, { projeto: { tensaoLinha: '' } })))
    .toEqual(['Tensão de linha: em branco. O resultado espera a correção.']);
});

// Cada pendência se identifica pelo alvo e pelo campo, não pelo texto.
const duas = () => [carga({ id: 'k1', descricao: '' }), carga({ id: 'k2', descricao: '', potencia: 0 })];
const DO_K2 = 'Carga: informe uma potência maior que zero.';
const TEXTO = 'Potência: “1,” não é um número claro. O resultado espera a correção.';
const de = (r: ReturnType<typeof calcularComRascunhos>, alvoId: string | null) =>
  r.pendencias.filter((x) => x.alvoId === alvoId).map((x) => x.mensagem);

test('duas cargas sem descrição no circuito: o rascunho de uma não engole o problema da outra', () => {
  const p = base();
  p.circuitos[0].cargas = duas();
  const r = calcularComRascunhos(p, { k1: { potencia: '1,' } });
  expect(r.circuitos.c1.pendencias.sort()).toEqual([DO_K2, TEXTO].sort());
  expect(de(r, 'c1').sort()).toEqual([DO_K2, TEXTO].sort());
});

test('o mesmo nas cargas a distribuir', () => {
  const p = base();
  p.aDistribuir = duas().map((c, i) => ({ ...c, id: `d${i}` }));
  const r = calcularComRascunhos(p, { d0: { potencia: '1,' } });
  expect(de(r, null).filter((m) => !m.includes('a distribuir')).sort()).toEqual([DO_K2, TEXTO].sort());
});

const DO_FATOR = 'Há um fator de demanda por terminar: informe o fator, de 0 a 1, e o motivo.';
// O que um fator por terminar deixa na lista: a linha do texto e uma só com quem espera por ele.
function umFatorSo(r: ReturnType<typeof calcularComRascunhos>, alvoId: string | null) {
  expect(de(r, alvoId).filter((m) => m === DO_FATOR)).toHaveLength(1);
  expect(r.pendencias.filter((x) => x.mensagem !== DO_FATOR).map((x) => x.mensagem))
    .toEqual([expect.stringMatching(/^Esperam o campo por terminar em /)]);
  expect(r.atende).toBe(false);
}

test('fator de carga específica por terminar: uma linha do fator e uma do que espera', () => {
  const r = calcularComRascunhos(base(), { projeto: { 'fator:especifico-k1': '0,5', 'motivo:especifico-k1': '' } });
  umFatorSo(r, null);
  expect(r.quadros.QDG.pendencias).toEqual([expect.stringMatching(/^Espera o campo por terminar em /)]);
  expect(r.quadros.QD1.pendencias).toEqual(r.quadros.QDG.pendencias);
  expect(r.circuitos.c1.pendencias).toEqual(r.quadros.QDG.pendencias); // sem o alimentador, falta a queda acumulada
});

test('fator de parcela da instalação por terminar: só a linha do fator, porque nada espera por ele', () => {
  const p = base();
  p.circuitos[0].cargas[0].tipo = 'iluminacao';
  const r = calcularComRascunhos(p, { projeto: { 'fator:d1': '0,5', 'motivo:d1': '' } });
  expect(r.pendencias).toEqual([{ alvoId: null, mensagem: DO_FATOR }]);
  expect(r.atende).toBe(false);
});

test('fator do quadro por terminar', () => {
  const r = calcularComRascunhos(base(), { QD1: { fator: '0,5', motivo: '' } });
  umFatorSo(r, 'QD1');
  expect(r.quadros.QD1.pendencias).toEqual([DO_FATOR]);
});

test('disjuntores por terminar: uma pendência, sem repetir em cada trecho', () => {
  const r = calcularComRascunhos(base(), { projeto: { disjuntores: '10,16' } });
  expect(r.pendencias.map((x) => x.mensagem)).toEqual(['Disjuntores: “10,16” não é um número claro. O resultado espera a correção.']);
  expect([r.quadros.QDG, r.quadros.QD1, r.circuitos.c1].map((t) => [t.pendencias, t.dimensionado])).toEqual(Array(3).fill([[], null]));
});

test('carga por terminar: uma linha para os quadros que esperam, e cada trecho deles sem ATENDE', () => {
  const r = calcularComRascunhos(base(), { k1: { potencia: '1,' } });
  expect(r.pendencias.map((x) => x.mensagem)).toEqual([
    TEXTO, 'Esperam o campo por terminar em QD1, Circuito 1 “c1”: Alimentador de QDG, Alimentador de QD1.',
  ]);
  expect(r.quadros.QDG.pendencias).toEqual(['Espera o campo por terminar em QD1, Circuito 1 “c1”.']);
});

test('comprimento de um alimentador por terminar: os circuitos abaixo esperam, sem outra mensagem', () => {
  const r = calcularComRascunhos(base(), { QDG: { comprimento: '' } });
  expect(r.circuitos.c1.pendencias).toEqual(['Espera o campo por terminar em Quadro QDG.']);
  expect(r.pendencias).toHaveLength(2);
});

// ---- O que espera por um campo por terminar ----

const E1 = { eletroduto: 'E1', circuitosInformados: null };
const ATENDE = (t: Parameters<typeof situacaoDoTrecho>[1]) => situacaoDoTrecho({ origem: 'entrega-bt' }, t).classe === 'atende';
const ESPERA = expect.stringMatching(/^Espera o campo por terminar em /);

// c1 e c2 dividem o E1, em quadros diferentes; c3 está à parte, noutra origem.
const vizinhos = () => projeto({
  quadros: [quadro('QDG'), quadro('QD2'), quadro('QD3')],
  circuitos: [
    circuito('c1', 'QDG', 'ABC', [carga({ id: 'k1', potencia: 20000 })], { trecho: { ...E1, condutoresPorFase: 3 } }),
    circuito('c2', 'QD2', 'A', [carga({ id: 'k2', potencia: 3000 })], { trecho: { ...E1, eletroduto: 'e 1', secao: 4 } }),
    circuito('c3', 'QD3', 'A', [carga({ id: 'k3' })]),
  ],
  cabos: corfio,
});

test('condutores por fase por terminar: o vizinho de eletroduto não atende por uma contagem menor', () => {
  expect(calcularComRascunhos(vizinhos(), {}).circuitos.c2.dimensionado!.atende).toBe(false);
  const r = calcularComRascunhos(vizinhos(), { c1: { condutoresPorFase: '' } });
  expect(r.circuitos.c2).toMatchObject({ dimensionado: null, circuitosNoEletroduto: 0, pendencias: [ESPERA] });
  expect(r.circuitos.c1.circuitosNoEletroduto).toBe(0);
});

test.each([
  ['comprimento', { c1: { comprimento: '1,' } }],
  ['temperatura', { c1: { temperatura: '' } }],
  ['potência', { k1: { potencia: '1,' } }],
])('%s por terminar: a seção pode mudar, e o vizinho espera; o que está à parte segue', (_, rascunhos) => {
  const p = vizinhos();
  p.circuitos[1].trecho.secao = null;
  const r = calcularComRascunhos(p, rascunhos);
  expect(r.circuitos.c2).toMatchObject({ dimensionado: null, pendencias: [ESPERA] });
  // Quem espera muda de seção, não de corrente: o alimentador dele não depende disso.
  expect([r.quadros.QD2, r.quadros.QD3, r.circuitos.c3].map(ATENDE)).toEqual([true, true, true]);
});

test('a espera passa de um eletroduto a outro pelo alimentador e pelo que está abaixo dele', () => {
  const p = vizinhos();
  p.quadros[1].alimentador = { ...p.quadros[1].alimentador, ...E1 };
  p.circuitos[1].trecho = { ...p.circuitos[1].trecho, eletroduto: 'E2' };
  p.circuitos[2].trecho = { ...p.circuitos[2].trecho, eletroduto: 'E2', circuitosInformados: null };
  const r = calcularComRascunhos(p, { c1: { comprimento: '1,' } });
  expect([r.quadros.QD2, r.circuitos.c2, r.circuitos.c3].map((t) => t.pendencias)).toEqual(Array(3).fill([ESPERA]));
  expect([r.quadros.QDG, r.quadros.QD3].map(ATENDE)).toEqual([true, true]);
});

test('só reservas: não esperam nem passam a espera, a não ser pela contagem', () => {
  const p = vizinhos();
  p.circuitos[1].trecho.secao = null;
  p.circuitos[0].trecho.condutoresPorFase = 1;
  p.circuitos[0].cargas[0].reserva = true;
  const doComprimento = calcularComRascunhos(p, { QDG: { comprimento: '' }, c1: { comprimento: '1,' } });
  expect(ATENDE(doComprimento.circuitos.c2)).toBe(true);
  expect(calcularComRascunhos(p, { c1: { condutoresPorFase: '' } }).circuitos.c2.pendencias).toEqual([ESPERA]);
});

test('comprimento de um alimentador por terminar: espera o que está abaixo dele, e não os outros', () => {
  const p = projeto({
    quadros: [
      quadro('QDG', { alimentador: { comprimento: 30 } }), quadro('QD1', { paiId: 'QDG', alimentador: { comprimento: 150 } }),
      quadro('QD2', { paiId: 'QDG' }),
    ],
    circuitos: [
      circuito('c1', 'QD1', 'ABC', [carga({ id: 'k1', potencia: 15000 })]), circuito('c2', 'QD2', 'A', [carga({ id: 'k2' })]),
    ],
    cabos: corfio,
  });
  const r = calcularComRascunhos(p, { QD1: { comprimento: '1,' } });
  expect(r.circuitos.c1).toMatchObject({ dimensionado: null, pendencias: [ESPERA] });
  for (const t of [r.quadros.QDG, r.quadros.QD2, r.circuitos.c2]) expect(ATENDE(t)).toBe(true);
  // O do circuito não muda a queda admitida em alimentador nenhum.
  const doCircuito = calcularComRascunhos(p, { c1: { comprimento: '1,' } });
  expect([doCircuito.quadros.QDG, doCircuito.quadros.QD1, doCircuito.quadros.QD2, doCircuito.circuitos.c2].map((t) => t.pendencias))
    .toEqual([[], [], [], []]);
});

test('motor no circuito errado: só a quantidade por terminar cala a pendência que depende dela', () => {
  const p = base();
  const com = (tipo: 'motor-tri' | 'motor-mono', campo: string) => {
    p.circuitos[0].cargas[0].tipo = tipo;
    p.circuitos[0].fases = tipo === 'motor-tri' ? ['A'] : ['A', 'B', 'C'];
    return calcularComRascunhos(p, { k1: { [campo]: '1,' } }).circuitos.c1.pendencias.join(' ');
  };
  expect(com('motor-tri', 'potencia')).toContain('precisa das três fases');
  expect(com('motor-tri', 'quantidade')).toContain('precisa das três fases');
  expect(com('motor-mono', 'potencia')).toContain('múltipla de 3');
  expect(com('motor-mono', 'quantidade')).not.toContain('múltipla de 3');
});

test('rendimento por terminar: o circuito e os alimentadores acima não valem com o antigo', () => {
  const p = base();
  Object.assign(p.circuitos[0].cargas[0], { tipo: 'motor-mono', rendimento: 1 });
  expect(calcularComRascunhos(p, {}).atende).toBe(true);
  const r = calcularComRascunhos(p, { k1: { rendimento: '0,' } });
  expect(r.atende).toBe(false);
  expect(r.demanda).toBeNull();
  expect(r.circuitos.c1).toMatchObject({ dimensionado: null, pendencias: ['Rendimento: “0,” não é um número claro. O resultado espera a correção.'] });
  for (const id of ['QDG', 'QD1']) expect(r.quadros[id].dimensionado).toBeNull();
});
