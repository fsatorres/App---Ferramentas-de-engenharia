import { carga, circuito, corfio, HEPR, projeto, quadro, trechoHepr } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import { potenciaDoCircuito, relacaoDeCarga, secoesDoTrecho, situacaoDoQuadro, situacaoDoTrecho, subarvore } from './resumo';

const dois = () => projeto({
  quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' }), quadro('QD2', { paiId: 'QD1' }), quadro('QD3', { paiId: 'QDG' })],
  circuitos: [
    circuito('c1', 'QD1', 'A', [carga({ descricao: 'Chuveiro', tipo: 'agua', potencia: 5000 })]),
    circuito('c2', 'QD2', 'B', [carga({ descricao: 'Chuveiro', tipo: 'agua', potencia: 5000, quantidade: 2 })]),
  ],
  aDistribuir: [carga({ descricao: 'Forno', tipo: 'fogao', potencia: 3000 })],
});

test('a relação de carga soma as cargas iguais dos circuitos e das a distribuir', () => {
  expect(relacaoDeCarga(dois()).map((x) => [x.descricao, x.quantidade, x.kw])).toEqual([['Chuveiro', 3, 15], ['Forno', 1, 3]]);
});

test('potência do circuito sem as reservas; carga inválida não vira número', () => {
  const c = circuito('c', 'QDG', 'A', [carga({ potencia: 1000, fp: 0.5 }), carga({ potencia: 1000, reserva: true })]);
  expect(potenciaDoCircuito(c)).toEqual({ w: 1000, fp: 0.5 });
  expect(potenciaDoCircuito(circuito('d', 'QDG', 'A', [carga({ fp: 0 })]))).toBeNull();
});

test('a subárvore leva os quadros abaixo e os circuitos deles', () => {
  expect(subarvore(dois(), 'QD1')).toEqual({ quadros: ['QD1', 'QD2'], circuitos: ['c1', 'c2'] });
});

test('seções da família, sem repetir e em ordem', () => {
  const secoes = secoesDoTrecho(trechoHepr(), corfio);
  expect(secoes.slice(0, 3)).toEqual([...secoes.slice(0, 3)].sort((a, b) => a - b));
  expect(new Set(secoes).size).toBe(secoes.length);
  expect(secoesDoTrecho({ ...trechoHepr(), origemCabo: HEPR.toUpperCase() }, corfio)).toEqual(secoes);
});

test('situação: atende, não atende, pendente e sem resultado', () => {
  const p = projeto({ circuitos: [circuito('c1', 'QDG', 'A', [carga()])], cabos: corfio });
  const ok = calcularProjeto(p).circuitos.c1;
  expect(situacaoDoTrecho(ok)).toEqual({ classe: 'atende', texto: 'ATENDE' });
  expect(situacaoDoTrecho({ ...ok, pendencias: ['a', 'b'] })).toEqual({ classe: 'pendente', texto: '2 pendências' });
  expect(situacaoDoTrecho({ ...ok, dimensionado: { ...ok.dimensionado!, atende: false } }).texto).toBe('NÃO ATENDE');
  expect(situacaoDoTrecho({ ...ok, dimensionado: null }).texto).toBe('–');
});

test('o quadro não atende se um circuito dele não atende, e soma as pendências deles', () => {
  const p = projeto({ circuitos: [circuito('c1', 'QDG', 'A', [carga()])], cabos: corfio });
  const situacao = () => situacaoDoQuadro(p, calcularProjeto(p), 'QDG').texto;
  expect(situacao()).toBe('ATENDE');
  p.circuitos[0].trecho.comprimento = null;
  expect(situacao()).toBe('1 pendência');
  p.circuitos[0].trecho = { ...p.circuitos[0].trecho, comprimento: 500, secao: 1.5 };
  expect(situacao()).toBe('NÃO ATENDE');
});

test('carga por terminar não tem potência a mostrar', () => {
  const c = circuito('c1', 'QDG', 'A', [carga({ id: 'k1' }), carga({ id: 'k2', descricao: 'Outra' })]);
  const semValor = new Set(['k1']);
  expect(potenciaDoCircuito(c, semValor)).toBeNull();
  const p = projeto({ circuitos: [c] });
  expect(relacaoDeCarga(p, semValor).map((l) => l.kw)).toEqual([NaN, 1]);
});

test('a relação separa motores de rendimentos diferentes e usa a potência elétrica', () => {
  const motor = (rendimento: number | null) => carga({ descricao: 'Bomba', tipo: 'motor-tri', potencia: 800, rendimento });
  const p = projeto({ circuitos: [circuito('c1', 'QDG', 'ABC', [motor(0.8), motor(0.8), motor(1), motor(null)])] });
  expect(relacaoDeCarga(p).map((x) => [x.rendimento, x.quantidade, x.kw])).toEqual([[0.8, 2, 2], [1, 1, 0.8], [null, 1, NaN]]);
});
