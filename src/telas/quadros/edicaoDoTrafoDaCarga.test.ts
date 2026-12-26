import { salvarEstudo } from '../../estudos/estudos';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { Fase } from '../../modulos/quadros/projeto';
import { carga, circuito, corfio, estudoQuadros, HEPR, projeto, quadro, trafoDaCarga, transformador } from '../../testes/quadros';
import {
  acertarFases, duplicarCircuito, escolherLigacao, escolherTipoDoTrafo, excluirCircuito, excluirQuadro, marcarTrafo, mudarCircuito,
  mudarTrecho, retirarTrafo, trafoAlterado, escreverNoTrafo, escreverNoTrecho, trechoDe,
} from './edicao';
import { ajustar, textoDoAviso, type Acao, type Registros } from './registros';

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

test('há o que perder com dado da placa, gravado ou por terminar', () => {
  const e = marcado();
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
  e = mudarCircuito('c1', { fases: ['A'] })(e);
  expect(de(e)).toMatchObject({ fases: ['A'], comNeutro: true, transformador: { ligacao: 'monofasico', tensaoLinha: 220, tensaoFase: null } });
  expect(e.rascunhos['c1:trafo']).toBeUndefined();
  e = mudarCircuito('c1', { fases: ['A', 'B'] })(e);
  expect(de(e)).toMatchObject({ comNeutro: false, transformador: { ligacao: 'monofasico' } });
  e = mudarCircuito('c1', { fases: ['A', 'B', 'C'] })(e);
  expect(de(e)).toMatchObject({ comNeutro: false, transformador: { ligacao: 'triangulo-estrela', comNeutro: true } });
  // Trocar só a fase não muda nada nem avisa.
  expect(acertarFases(de(marcado('A')), ['B']).transformador).toEqual(de(marcado('A')).transformador);
  // Sem transformador, só as fases.
  expect(acertarFases(de(estudo()), ['A'])).toEqual({ ...de(estudo()), fases: ['A'] });
});

test('o autotransformador monofásico: a carga só tem neutro com uma fase', () => {
  const auto = circuito('c1', 'QDG', 'A', [], { transformador: trafoDaCarga({ tipo: 'auto', ligacao: 'monofasico', comNeutro: true }) });
  expect(acertarFases(auto, ['A', 'B'])).toMatchObject({ comNeutro: false, transformador: { comNeutro: false } });
  expect(acertarFases(auto, ['A', 'B', 'C'])).toMatchObject({ comNeutro: true, transformador: { ligacao: 'estrela-estrela' } });
});

test('tipo e ligação escolhidos à mão', () => {
  let e = escreverNoTrafo('c1', 'tensaoLinha', '220')(marcado('AB'));
  expect(de(escolherTipoDoTrafo('c1', 'auto')(e)).transformador).toMatchObject({ tipo: 'auto', ligacao: 'monofasico', tensaoLinha: 220 });
  e = escolherLigacao('c1', 'estrela-estrela')(e);
  expect(de(e).transformador).toMatchObject({ ligacao: 'estrela-estrela', tensaoLinha: 220, tensaoFase: 127 });
  expect(de(escolherTipoDoTrafo('c1', 'auto')(e)).transformador!.ligacao).toBe('estrela-estrela');
});

const emTensao = (fases: string, linha: number | null, fase: number | null) => {
  const e = marcado(fases);
  Object.assign(de(e).transformador!, { tensaoLinha: linha, tensaoFase: fase });
  return e;
};
const tensoes = (e: EstudoQuadros) => [de(e).transformador!.tensaoLinha, de(e).transformador!.tensaoFase];

test('a tensão depois do transformador não se perde ao trocar a ligação à mão', () => {
  const mono = escolherLigacao('c1', 'monofasico')(emTensao('ABC', 220, 127));
  expect(tensoes(mono)).toEqual([220, null]);
  expect(tensoes(escolherLigacao('c1', 'estrela-estrela')(mono))).toEqual([220, 127]);
  expect(tensoes(escolherLigacao('c1', 'triangulo-estrela')(escolherLigacao('c1', 'monofasico')(emTensao('ABC', 380, 220))))).toEqual([380, 220]);
  expect(tensoes(escolherLigacao('c1', 'triangulo-estrela')(emTensao('AB', 24, null)))).toEqual([null, null]);
  // Meio digitada, não se sabe qual era: fica por informar.
  const meio = escreverNoTrafo('c1', 'tensaoLinha', '2x')(emTensao('ABC', 220, 127));
  const depois = escolherLigacao('c1', 'monofasico')(meio);
  expect(tensoes(depois)).toEqual([null, null]);
  expect(depois.rascunhos['c1:trafo']).toBeUndefined();
});

test('o aviso diz a tensão que ficou ou que foi apagada', () => {
  const dizer = (e: EstudoQuadros, acao: Acao) => {
    const [mudanca, registros] = ajustar(e, 'c1', {}, acao);
    return textoDoAviso(mudanca(e), 'c1', registros);
  };
  const tri = emTensao('ABC', 220, 127);
  expect(dizer(tri, { fases: ['A', 'C'] })).toBe('O app ajustou o circuito 1: a ligação do transformador passou a monofásico; '
    + 'a tensão depois dele ficou em 220 V, entre os dois condutores (era 220/127 V); confira a placa. A carga ficou sem neutro.');
  expect(dizer(mudarCircuito('c1', { fases: ['A', 'C'] })(tri), { fases: ['A', 'B', 'C'] })).toContain('a tensão depois dele ficou em 220/127 V (era 220 V)');
  expect(dizer(emTensao('AB', 24, null), { ligacao: 'estrela-estrela' }))
    .toBe('O app ajustou o circuito 1: a tensão depois do transformador, de 24 V, foi apagada: informe de novo; confira a placa.');
  expect(dizer(tri, { ligacao: 'estrela-estrela' })).toBeNull();
});

test('voltar às fases de antes devolve tudo como era, o neutro da carga inclusive', () => {
  const inicio = emTensao('ABC', 220, 127);
  Object.assign(de(inicio).transformador!, { ligacao: 'estrela-estrela', comNeutro: false });
  let [e, registros] = [inicio, {} as Registros];
  for (const fases of ['AC', 'A', 'ABC']) {
    const [mudanca, depois] = ajustar(e, 'c1', registros, { fases: [...fases] as Fase[] });
    [e, registros] = [mudanca(e), depois];
  }
  expect(de(e)).toEqual(de(inicio));
});

test.each([
  ['comprimento', { comprimento: 3 }], ['eletroduto', { eletroduto: 'E9' }], ['circuitos agrupados', { circuitosInformados: 2 }],
  ['seção', { secao: 10 }], ['disjuntor', { disjuntor: 25 }], ['cabo', { origemCabo: HEPR }],
])('com %s do trecho 2 digitado, há o que perder', (_, parte) => {
  expect(trafoAlterado(mudarTrecho('c1:secundario', (t) => ({ ...t, ...parte }))(marcado()), 'c1')).toBe(true);
});

test('a instalação do trecho 2 alterada, ou um campo dele por terminar, também; o que só foi copiado, não', () => {
  expect(trafoAlterado(mudarTrecho('c1:secundario', (t) => ({ ...t, instalacao: { ...t.instalacao, temperatura: 40 } }))(marcado()), 'c1')).toBe(true);
  expect(trafoAlterado(escreverNoTrecho('c1:secundario', 'comprimento', '3x')(marcado()), 'c1')).toBe(true);
  expect(trafoAlterado(marcarTrafo('c1')(escreverNoTrecho('c1', 'temperatura', '4x')(estudo())), 'c1')).toBe(false);
});

test('a volta não repõe uma ligação que não serve para aquelas fases', () => {
  const e = marcado('AC');
  de(e).transformador!.ligacao = 'triangulo-estrela';
  const tri = mudarCircuito('c1', { fases: ['A', 'B', 'C'] })(e);
  expect(de(mudarCircuito('c1', { fases: ['A', 'C'] }, { ligacao: 'triangulo-estrela' })(tri)).transformador!.ligacao).toBe('monofasico');
});
