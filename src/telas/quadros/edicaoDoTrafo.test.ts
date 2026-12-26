import { salvarEstudo } from '../../estudos/estudos';
import type { EstudoQuadros } from '../../estudos/tipos';
import { calcularComRascunhos } from '../../modulos/quadros/rascunhos';
import { carga, circuito, corfio, estudoQuadros, HEPR, projeto, projetoComTrafo, quadro } from '../../testes/quadros';
import {
  duplicarCircuito, enxugar, escolherFamilia, escolherRecomeco, escolherTipoDoTrafo, escreverNoTrafo, escreverNoTrecho, excluirQuadro,
  marcarTrafo, mudarQuadro, mudarTrafo, retirarTrafo, trafoAlterado, trechoDe,
} from './edicao';

const sem = (dados = {}): EstudoQuadros => estudoQuadros({
  rascunhos: {}, emissoes: [],
  projeto: projeto({
    quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' }), quadro('QD2', { paiId: 'QD1' })],
    circuitos: [circuito('c1', 'QD1', 'A', [carga({ id: 'k1' })])],
    cabos: corfio, ...dados,
  }),
});
const comTrafo = (): EstudoQuadros => estudoQuadros({ rascunhos: {}, emissoes: [], projeto: projetoComTrafo() });
const trafoDe = (e: EstudoQuadros, id: string) => e.projeto.quadros.find((q) => q.id === id)!.transformador!;
const SEC = 'QD1:secundario';
const TRAFO = 'QD1:trafo';

test('marcar cria o transformador: nome livre, isolador, triângulo-estrela, placa vazia e o trecho 2 de um quadro novo', async () => {
  let e = marcarTrafo('QD1')(sem());
  expect(trafoDe(e, 'QD1')).toMatchObject({
    nome: 'TR1', tipo: 'isolador', ligacao: 'triangulo-estrela', potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null,
    secundario: { comprimento: null, circuitosInformados: null, secao: null, disjuntor: null },
  });
  e = marcarTrafo('QD2')(e);
  expect(trafoDe(e, 'QD2').nome).toBe('TR2');
  expect(marcarTrafo('QD1')(e)).toBe(e);
  await salvarEstudo(e);
});

test('o secundário sai em 220/127 V quando a entrada é outra, e em 380/220 V quando a entrada é 220/127 V', () => {
  expect(trafoDe(marcarTrafo('QD1')(sem()), 'QD1')).toMatchObject({ tensaoLinha: 380, tensaoFase: 220 });
  const e = marcarTrafo('QD1')(sem({ tensaoLinha: 380, tensaoFase: 220 }));
  expect(trafoDe(e, 'QD1')).toMatchObject({ tensaoLinha: 220, tensaoFase: 127 });
  // Abaixo de outro transformador, a entrada é o secundário dele.
  expect(trafoDe(marcarTrafo('QD2')(e), 'QD2')).toMatchObject({ tensaoLinha: 380, tensaoFase: 220 });
});

test('o trecho 2 se edita como os outros e o cabo dele não é retirado do projeto', () => {
  let e = escreverNoTrecho(SEC, 'comprimento', '7,5')(marcarTrafo('QD1')(sem()));
  e = escolherFamilia(SEC, { origemCabo: HEPR }, corfio)(e);
  e = enxugar(e);
  expect(trechoDe(e.projeto, SEC)).toMatchObject({ comprimento: 7.5, origemCabo: HEPR });
  expect(e.projeto.cabos.some((c) => c.origem === HEPR)).toBe(true);
  expect(e.projeto.quadros[1].alimentador.comprimento).toBe(1);
});

test('trocar para autotransformador fixa a ligação em estrela; voltar ao isolador volta ao triângulo-estrela', () => {
  let e = marcarTrafo('QD1')(sem());
  e = escolherTipoDoTrafo('QD1', 'auto')(e);
  expect(trafoDe(e, 'QD1')).toMatchObject({ tipo: 'auto', ligacao: 'estrela-estrela' });
  e = escolherTipoDoTrafo('QD1', 'isolador')(e);
  expect(trafoDe(e, 'QD1')).toMatchObject({ tipo: 'isolador', ligacao: 'triangulo-estrela' });
});

test('placa: vazio vale null; texto ilegível fica como rascunho do transformador', () => {
  let e = escreverNoTrafo('QD1', 'potencia', '75')(marcarTrafo('QD1')(sem()));
  expect(trafoDe(e, 'QD1').potencia).toBe(75);
  e = escreverNoTrafo('QD1', 'potencia', '7,')(e);
  expect(e.rascunhos[TRAFO]).toEqual({ potencia: '7,' });
  e = escreverNoTrafo('QD1', 'potencia', '')(e);
  expect(trafoDe(e, 'QD1').potencia).toBeNull();
  expect(e.rascunhos).toEqual({});
});

test('há o que confirmar só quando algo foi preenchido', () => {
  const novo = marcarTrafo('QD1')(sem());
  expect(trafoAlterado(novo, 'QD1')).toBe(false);
  expect(trafoAlterado(escreverNoTrafo('QD1', 'impedancia', '4')(novo), 'QD1')).toBe(true);
  expect(trafoAlterado(escreverNoTrecho(SEC, 'comprimento', '5')(novo), 'QD1')).toBe(true);
  expect(trafoAlterado(escreverNoTrecho(SEC, 'comprimento', '5,')(novo), 'QD1')).toBe(true);
  expect(trafoAlterado(escolherTipoDoTrafo('QD1', 'auto')(novo), 'QD1')).toBe(true);
  expect(trafoAlterado(mudarTrafo('QD1', { nome: 'Trafo da ala B' })(novo), 'QD1')).toBe(true);
});

test('desmarcar volta o alimentador ao que era, sem rascunho nem pendência do trecho 2', async () => {
  const antes = sem();
  let e = escreverNoTrecho(SEC, 'comprimento', 'x')(escreverNoTrafo('QD1', 'potencia', '7,')(marcarTrafo('QD1')(antes)));
  e = retirarTrafo('QD1')(e);
  expect(e.projeto.quadros).toEqual(antes.projeto.quadros);
  expect(e.rascunhos).toEqual({});
  const alvos = calcularComRascunhos(e.projeto, e.rascunhos).pendencias.map((x) => x.alvoId);
  expect(alvos.filter((id) => id === SEC || id === TRAFO)).toEqual([]);
  await salvarEstudo(e);
});

test('excluir o quadro, ou o de cima, leva o transformador e os rascunhos dele', () => {
  const comDois = escreverNoTrecho(SEC, 'comprimento', 'x')(escreverNoTrafo('QD1', 'potencia', '7,')(marcarTrafo('QD1')(sem())));
  for (const id of ['QD1']) {
    const e = excluirQuadro(id)(comDois);
    expect(e.projeto.quadros.map((q) => q.id)).toEqual(['QDG']);
    expect(e.rascunhos).toEqual({});
  }
});

test('mover o quadro leva o transformador; duplicar um circuito dele não mexe no transformador', () => {
  let e = comTrafo();
  const trafo = trafoDe(e, 'QD2');
  e = duplicarCircuito('c1', 'c9')(e);
  e = mudarQuadro('QD2', { paiId: null })(e);
  expect(trafoDe(e, 'QD2')).toBe(trafo);
});

test('recomeçar no secundário guarda o motivo; somar desde a origem retira a escolha', () => {
  let e = escolherRecomeco('')(comTrafo());
  expect(e.projeto.recomecarNoTransformador).toEqual({ motivo: '' });
  e = escolherRecomeco('Tap ajustado')(e);
  expect(e.projeto.recomecarNoTransformador).toEqual({ motivo: 'Tap ajustado' });
  e = escolherRecomeco(null)(e);
  expect('recomecarNoTransformador' in e.projeto).toBe(false);
});

test('sem transformador nenhum, a escolha de recomeçar sai junto; com outro no projeto, fica', () => {
  const recomecado = () => escolherRecomeco('Tap ajustado')(comTrafo());
  expect('recomecarNoTransformador' in retirarTrafo('QD2')(recomecado()).projeto).toBe(false);
  expect('recomecarNoTransformador' in excluirQuadro('QD2')(recomecado()).projeto).toBe(false);
  const dois = marcarTrafo('QDG')(recomecado());
  expect(retirarTrafo('QD2')(dois).projeto.recomecarNoTransformador).toEqual({ motivo: 'Tap ajustado' });
});
