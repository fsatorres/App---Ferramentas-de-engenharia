import pacote from '../../package.json';
import { cabo, comInstalacao, entrada, estudo } from '../testes/dados';
import { calcular } from '../modulos/queda-tensao/calculo';
import { nomeArquivo } from '../relatorio/modelo';
import { comEmissao, emissaoDaRevisao, novaEmissao, normalizarRevisao, proximaRevisao } from './emissao';

test('a emissão guarda o resultado de cada cenário, a data local e a versão', () => {
  const e = estudo({ cenarios: [{ id: 'c1', nome: 'A', entrada: entrada({ cabo: cabo() }), rascunho: null }] });
  const saida = calcular(e.cenarios[0].entrada!);
  expect(novaEmissao(e, ' Inicial ', new Date(2026, 0, 5, 23, 30))).toEqual({
    revisao: '01', data: '2026-01-05', descricao: 'Inicial', versaoApp: pacote.version,
    resultados: [{
      cenarioId: 'c1', quedaPct: saida.ok && saida.resultado.quedaPct, limitePct: 4, atende: true,
    }],
  });
});

test('reemitir a mesma revisão substitui o registro, que passa a ser o último', () => {
  const de = (revisao: string, descricao: string) => ({
    revisao, descricao, data: '2026-01-01', versaoApp: '1', resultados: [],
  });
  const e = estudo({ emissoes: [de('00', 'a'), de('01', 'b')] });
  expect(comEmissao(e, de('00', 'c')).emissoes.map((x) => x.descricao)).toEqual(['b', 'c']);
  expect(comEmissao(e, de('02', 'd')).emissoes.map((x) => x.descricao)).toEqual(['a', 'b', 'd']);
});

test.each([['00', '01'], ['9', '10'], ['09', '10'], ['A', 'B'], ['b', 'c'], ['Z', null], ['1A', null], ['', null]])(
  'depois da revisão %j vem %j', (atual, proxima) => {
    expect(proximaRevisao(atual)).toBe(proxima);
  });

test.each([['00', '00'], [' 00 ', '00'], ['R00', '00'], ['r 01', '01'], ['  A   1 ', 'A 1'], ['R', 'R'], ['Rev', 'Rev']])(
  'a revisão %j vale como %j', (escrita, vale) => {
    expect(normalizarRevisao(escrita)).toBe(vale);
  });

test('grafias da mesma revisão são uma só, inclusive contra registros antigos', () => {
  const antigo = { revisao: 'R00 ', descricao: 'a', data: '2026-01-01', versaoApp: '1', resultados: [] };
  const e = estudo({ revisao: ' r00', emissoes: [antigo] });
  expect(emissaoDaRevisao(e)).toBe(antigo);
  const nova = novaEmissao(e, 'b', new Date(2026, 0, 2));
  expect(nova.revisao).toBe('00');
  expect(comEmissao(e, nova).emissoes).toEqual([nova]);
  expect(proximaRevisao('R01 ')).toBe('02');
  expect(nomeArquivo(e)).toBe(nomeArquivo(estudo({ revisao: '00' })));
});

test('com instalação, a emissão guarda Iz e a situação geral', () => {
  const e = estudo({ cenarios: [{ id: 'c1', nome: 'A', entrada: comInstalacao(), rascunho: null }] });
  const [emitido] = novaEmissao(e, '', new Date(2026, 0, 5)).resultados;
  expect(emitido.atende).toBe(false);
  expect(emitido.iz).toBeCloseTo(10.8, 10);
});

test('sem instalação, a emissão não ganha o campo iz', () => {
  expect(novaEmissao(estudo(), '', new Date(2026, 0, 5)).resultados[0]).not.toHaveProperty('iz');
});
