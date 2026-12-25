// Quem divide o eletroduto com um trecho sem seção não pode atender: a seção que falta pode mudar o fator de todos.
import { novaEmissaoQuadros } from '../../estudos/emissao';
import { carga, circuito, estudoQuadros, projeto, quadro } from '../../testes/quadros';
import { calcularProjeto, type ResultadoTrecho } from './calculo';
import type { Trecho } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { situacaoDoTrecho } from './resumo';

const E1 = (dados: Partial<Trecho> = {}): Partial<Trecho> => ({ eletroduto: 'E1', circuitosInformados: null, ...dados });
const situacao = (r: ResultadoTrecho) => situacaoDoTrecho({ origem: 'entrega-bt' }, r).texto;
const ESPERA_O_MOTOR = 'Espera Q1, Circuito 1 “Motor”, no mesmo eletroduto E1, que ainda não tem seção.';

const caso = (rendimento: number | null, vizinho: Partial<Trecho> = { secao: 2.5, disjuntor: 16 }) => projeto({
  quadros: [quadro('Q1'), quadro('Q2')],
  circuitos: [
    circuito('m', 'Q1', 'ABC', [carga({ id: 'km', tipo: 'motor-tri', potencia: 15000, fp: 0.85, rendimento })], { numero: '1', nome: 'Motor', trecho: E1() }),
    circuito('v', 'Q2', 'A', [carga({ potencia: 1700 })], { numero: '2', nome: 'Vizinho', trecho: E1(vizinho) }),
  ],
});

test('motor sem rendimento: o vizinho de outro quadro espera, e não sai como ATENDE na emissão', () => {
  // Com a seção do motor, as do eletroduto se espalham: 24 A × 0,80 passa a 24 A × 1/√2.
  expect(calcularProjeto(caso(0.9)).circuitos.v.dimensionado!.iz).toBeCloseTo(24 / Math.sqrt(2), 6);
  const p = caso(null);
  const r = calcularProjeto(p);
  expect(r.circuitos.v).toMatchObject({ dimensionado: null, quedaAcumuladaPct: 0, pendencias: [ESPERA_O_MOTOR] });
  expect(r.pendencias).toContainEqual({ alvoId: 'v', mensagem: ESPERA_O_MOTOR });
  // A corrente do vizinho não depende disso: o alimentador dele segue.
  expect(situacao(r.quadros.Q2)).toBe('ATENDE');
  const { resultados } = novaEmissaoQuadros(estudoQuadros({ projeto: p, rascunhos: {} }), 'Emissão', new Date(2026, 0, 5));
  expect(resultados.find((x) => x.alvoId === 'v')!.atende).toBe(false);
});

test('vizinho automático: a seção que mudaria não aparece', () => {
  const com = (rendimento: number | null) => {
    const p = caso(rendimento, {});
    p.circuitos[1].cargas[0].potencia = 3000;
    return calcularProjeto(p).circuitos.v;
  };
  expect(com(0.9).dimensionado!.secao).toBe(6);
  expect(com(null)).toMatchObject({ dimensionado: null, pendencias: [ESPERA_O_MOTOR] });
});

test.each<[string, (p: ReturnType<typeof caso>) => void]>([
  ['potência', (p) => { p.circuitos[0].cargas[0].potencia = 0; }],
  ['comprimento', (p) => { p.circuitos[0].trecho.comprimento = null; }],
  ['carga', (p) => { p.circuitos[0].cargas = []; }],
  ['cabo', (p) => { p.circuitos[0].trecho.origemCabo = ''; }],
])('o mesmo com falta de %s', (_, tirar) => {
  const p = caso(0.9);
  tirar(p);
  expect(calcularProjeto(p).circuitos.v.pendencias).toEqual([ESPERA_O_MOTOR]);
});

test('três no eletroduto: uma pendência em cada um, mesmo com dois por preencher', () => {
  const p = caso(null);
  p.circuitos.push(circuito('t', 'Q2', 'B', [carga()], { numero: '3', nome: 'Terceiro', trecho: E1({ eletroduto: 'e 1' }) }));
  const um = calcularProjeto(p).circuitos;
  expect(um.v.pendencias).toEqual([ESPERA_O_MOTOR]);
  expect(um.t.pendencias).toEqual([ESPERA_O_MOTOR.replace('E1', 'e 1')]);
  p.circuitos[1].trecho.comprimento = null;
  const dois = calcularProjeto(p).circuitos;
  expect(dois.v.pendencias).toEqual(['Informe o comprimento, maior que zero.']); // já diz o que falta nele
  expect(dois.t.pendencias).toHaveLength(1);
});

test('alimentador sem seção segura o vizinho; alimentador que espera segura o que está abaixo e os vizinhos destes', () => {
  const p = caso(0.9);
  p.quadros[0].alimentador = { ...p.quadros[0].alimentador, ...E1(), comprimento: null };
  p.circuitos[0].trecho.eletroduto = 'E9';
  expect(calcularProjeto(p).circuitos.v.pendencias)
    .toEqual(['Espera o alimentador de Q1, no mesmo eletroduto E1, que ainda não tem seção.']);

  const q = caso(null);
  q.quadros[1].alimentador = { ...q.quadros[1].alimentador, ...E1() };
  q.circuitos[1].trecho.eletroduto = 'E2';
  q.quadros.push(quadro('Q3'));
  q.circuitos.push(circuito('w', 'Q3', 'A', [carga()], { trecho: E1({ eletroduto: 'E2' }) }));
  const r = calcularProjeto(q);
  expect(r.quadros.Q2.pendencias).toEqual([ESPERA_O_MOTOR]);
  expect(r.circuitos.v.pendencias).toEqual(['Queda acumulada não calculada: falta o resultado de um alimentador acima.']);
  expect(r.circuitos.w.pendencias).toEqual(['Espera Q2, Circuito 2 “Vizinho”, no mesmo eletroduto E2, cuja seção ainda pode mudar.']);
  expect(situacao(r.quadros.Q3)).toBe('ATENDE');
});

test('calculado e sem seção que sirva: o vizinho também espera; com seção que não atende, não', () => {
  const p = caso(0.9);
  p.circuitos[0].cargas[0].potencia = 900000; // nenhum disjuntor da lista
  expect(calcularProjeto(p).circuitos.v.pendencias).toEqual([ESPERA_O_MOTOR]);
  const fixado = caso(0.9);
  fixado.circuitos[0].trecho.secao = 4;
  const r = calcularProjeto(fixado).circuitos;
  expect(situacao(r.m)).toBe('NÃO ATENDE');
  expect(situacao(r.v)).toBe('ATENDE');
});

test('quem já não atende continua NÃO ATENDE', () => {
  const r = calcularProjeto(caso(null, { secao: 2.5, disjuntor: 10 }));
  expect(r.circuitos.v.dimensionado!.atende).toBe(false);
  expect(situacao(r.circuitos.v)).toBe('NÃO ATENDE, COM PENDÊNCIAS');
  const p = caso(null);
  p.quedaInicialPct = 6;
  p.quadros[1].alimentador = { ...p.quadros[1].alimentador, ...E1() };
  expect(situacao(calcularProjeto(p).quadros.Q2)).toMatch(/^NÃO ATENDE/);
});

test('só reservas não seguram ninguém, a não ser sem o que muda a conta dos outros', () => {
  const p = caso(null);
  p.circuitos[0].cargas[0].reserva = true;
  p.circuitos[0].trecho.comprimento = null;
  expect(situacao(calcularProjeto(p).circuitos.v)).toBe('ATENDE');
  p.circuitos[0].trecho.condutoresPorFase = NaN;
  expect(situacao(calcularProjeto(p).circuitos.v)).toBe('1 pendência');
});

test('com um campo por terminar, só a mensagem dele', () => {
  const r = calcularComRascunhos(caso(0.9), { km: { rendimento: '0,' } });
  expect(r.circuitos.v.pendencias).toEqual(['Espera o campo por terminar em Q1, Circuito 1 “Motor”.']);
  // O gravado também não tem o rendimento: ainda assim, uma só.
  expect(calcularComRascunhos(caso(null), { km: { rendimento: '0,' } }).circuitos.v.pendencias).toHaveLength(1);
});

test('comprimento de um alimentador ou carga em falta: o alimentador de cima não atende com a conta incompleta', () => {
  const p = projeto({
    quadros: [quadro('QDG', { alimentador: { comprimento: 30 } }), quadro('QD1', { paiId: 'QDG', alimentador: { comprimento: null } })],
    circuitos: [circuito('c1', 'QD1', 'ABC', [carga({ potencia: 15000 })]), circuito('c2', 'QDG', 'A', [carga()])],
  });
  expect(calcularProjeto(p).quadros.QDG.pendencias).toEqual(['Espera o comprimento do alimentador de QD1: a meta de queda se reparte por todo o caminho.']);
  p.quadros[1].alimentador.comprimento = 10;
  expect(situacao(calcularProjeto(p).quadros.QDG)).toBe('ATENDE');
  p.circuitos.push(circuito('c3', 'QD1', 'A', [], { numero: '3', nome: '' }));
  expect(calcularProjeto(p).quadros.QDG.pendencias).toEqual(['Espera QD1, Circuito 3, que ainda não tem a corrente calculada.']);
});
