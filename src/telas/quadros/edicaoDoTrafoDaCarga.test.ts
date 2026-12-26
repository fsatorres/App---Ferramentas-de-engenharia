import { salvarEstudo } from '../../estudos/estudos';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carga, circuito, corfio, estudoQuadros, projeto, quadro, trafoDaCarga, transformador } from '../../testes/quadros';
import {
  acertarFases, duplicarCircuito, escolherLigacao, escolherTipoDoTrafo, excluirCircuito, excluirQuadro, marcarTrafo, mudarCircuito,
  mudarTrecho, retirarTrafo, trafoAlterado, escreverNoTrafo, escreverNoTrecho, trechoDe,
} from './edicao';

const estudo = (fases = 'ABC', dados = {}): EstudoQuadros => estudoQuadros({
  rascunhos: {}, emissoes: [],
  projeto: projeto({
    quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG', transformador: transformador({ nome: 'TR3' }) })],
    circuitos: [circuito('c1', 'QDG', fases, [carga({ id: 'k1' })], {
      comNeutro: true, trecho: { comprimento: 20, secao: 6, eletroduto: 'E1' },
    })],
    cabos: corfio, ...dados,
  }),
});
const de = (e: EstudoQuadros, id = 'c1') => e.projeto.circuitos.find((c) => c.id === id)!;
const marcado = (fases = 'ABC') => marcarTrafo('c1')(estudo(fases));

test('marcar: TR seguinte ao maior, isolador, triângulo-estrela, placa vazia e o trecho 2 com o cabo e a instalação do 1', async () => {
  const e = marcado();
  const c = de(e);
  expect(c.transformador).toMatchObject({
    nome: 'TR4', tipo: 'isolador', ligacao: 'triangulo-estrela', tensaoLinha: null, tensaoFase: null, potencia: null,
    impedancia: null, perdasVazio: null, perdasTotais: null, comNeutro: true,
    secundario: { comprimento: null, secao: null, disjuntor: null, eletroduto: '', origemCabo: c.trecho.origemCabo },
  });
  expect(c.transformador!.secundario.instalacao).toEqual(c.trecho.instalacao);
  expect(c.transformador!.secundario.instalacao).not.toBe(c.trecho.instalacao);
  expect(c.comNeutro).toBe(false); // no triângulo não há
  expect(marcarTrafo('c1')(e)).toBe(e);
  await salvarEstudo(e);
});

test('marcar com uma ou duas fases: monofásico; com duas, o neutro sai; com uma, há neutro', () => {
  expect(de(marcado('AB'))).toMatchObject({ comNeutro: false, transformador: { ligacao: 'monofasico', comNeutro: false } });
  expect(de(marcado('A'))).toMatchObject({ comNeutro: true, transformador: { ligacao: 'monofasico', comNeutro: true } });
});

test('a temperatura por terminar vai junto para o trecho 2', () => {
  const e = marcarTrafo('c1')(escreverNoTrecho('c1', 'temperatura', '4x')(estudo()));
  expect(e.rascunhos['c1:secundario']).toEqual({ temperatura: '4x' });
});

test('o trecho 2 do circuito se edita pelo alvo dele', () => {
  const e = mudarTrecho('c1:secundario', (t) => ({ ...t, comprimento: 3 }))(marcado());
  expect(trechoDe(e.projeto, 'c1:secundario')!.comprimento).toBe(3);
  expect(de(e).trecho.comprimento).toBe(20);
});

test('só há o que perder com dado da placa, gravado ou por terminar', () => {
  const e = mudarTrecho('c1:secundario', (t) => ({ ...t, comprimento: 3 }))(marcado());
  expect(trafoAlterado(e, 'c1')).toBe(false);
  expect(trafoAlterado(escreverNoTrafo('c1', 'potencia', '15')(e), 'c1')).toBe(true);
  expect(trafoAlterado(escreverNoTrafo('c1', 'impedancia', '4x')(e), 'c1')).toBe(true);
});

test('desmarcar não deixa rascunho nem trecho 2, e devolve o neutro pedido', () => {
  let e = escreverNoTrafo('c1', 'potencia', '1x')(escreverNoTrecho('c1:secundario', 'comprimento', '3x')(marcado()));
  e = retirarTrafo('c1', true)(e);
  expect('transformador' in de(e)).toBe(false);
  expect(e.rascunhos).toEqual({});
  expect(de(e)).toEqual(de(estudo()));
});

test('copiar leva o transformador e o que está por terminar, com outro nome; excluir apaga', () => {
  let e = escreverNoTrafo('c1', 'potencia', '1x')(escreverNoTrecho('c1:secundario', 'comprimento', '3x')(marcado()));
  e = duplicarCircuito('c1', 'c2')(e);
  expect(de(e, 'c2').transformador!.nome).toBe('TR5');
  expect(e.rascunhos['c2:trafo']).toEqual({ potencia: '1x' });
  expect(e.rascunhos['c2:secundario']).toEqual({ comprimento: '3x' });
  e = excluirCircuito('c1')(e);
  expect(Object.keys(e.rascunhos).sort()).toEqual(['c2:secundario', 'c2:trafo']);
  expect(excluirQuadro('QDG')(e)).toBe(e); // o projeto nunca fica sem quadro
});

test('mudar as fases acerta a ligação e o neutro, e diz o que mudou', () => {
  let e = escreverNoTrafo('c1', 'tensaoLinha', '220')(marcado());
  e = escreverNoTrafo('c1', 'tensaoFase', '12x')(e);
  const acerto = acertarFases(de(e), ['A']);
  expect(acerto.aviso).toBe('As fases do circuito 1 mudaram: a ligação do transformador passou a monofásico; informe de novo a tensão '
    + 'depois dele e confira a placa. O circuito ganhou neutro.');
  e = mudarCircuito('c1', { fases: ['A'] })(e);
  expect(de(e)).toMatchObject({ fases: ['A'], comNeutro: true, transformador: { ligacao: 'monofasico', tensaoLinha: null, tensaoFase: null } });
  expect(e.rascunhos['c1:trafo']).toBeUndefined();
  e = mudarCircuito('c1', { fases: ['A', 'B'] })(e);
  expect(de(e)).toMatchObject({ comNeutro: false, transformador: { ligacao: 'monofasico' } });
  e = mudarCircuito('c1', { fases: ['A', 'B', 'C'] })(e);
  expect(de(e)).toMatchObject({ comNeutro: false, transformador: { ligacao: 'triangulo-estrela', comNeutro: true } });
  // Trocar só a fase não muda nada nem avisa.
  expect(acertarFases(de(marcado('A')), ['B']).aviso).toBeNull();
  // Sem transformador, só as fases.
  expect(acertarFases(de(estudo()), ['A'])).toEqual({ circuito: { ...de(estudo()), fases: ['A'] }, aviso: null, semTensao: false });
});

test('o autotransformador monofásico: a carga só tem neutro com uma fase', () => {
  const auto = circuito('c1', 'QDG', 'A', [], { transformador: trafoDaCarga({ tipo: 'auto', ligacao: 'monofasico', comNeutro: true }) });
  expect(acertarFases(auto, ['A', 'B']).circuito).toMatchObject({ comNeutro: false, transformador: { comNeutro: false } });
  expect(acertarFases(auto, ['A', 'B', 'C']).circuito).toMatchObject({ comNeutro: true, transformador: { ligacao: 'estrela-estrela' } });
});

test('tipo e ligação escolhidos à mão', () => {
  let e = escreverNoTrafo('c1', 'tensaoLinha', '220')(marcado('AB'));
  expect(de(escolherTipoDoTrafo('c1', 'auto')(e)).transformador).toMatchObject({ tipo: 'auto', ligacao: 'monofasico', tensaoLinha: 220 });
  e = escolherLigacao('c1', 'estrela-estrela')(e);
  expect(de(e).transformador).toMatchObject({ ligacao: 'estrela-estrela', tensaoLinha: null }); // outro sentido: se informa de novo
  expect(de(escolherTipoDoTrafo('c1', 'auto')(e)).transformador!.ligacao).toBe('estrela-estrela');
});
