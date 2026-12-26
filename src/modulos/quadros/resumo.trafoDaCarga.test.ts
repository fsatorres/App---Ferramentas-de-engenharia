// A situação de quem tem transformador dentro de um circuito: a mesma em todo lugar, e nunca ATENDE pela metade.
import { carga, circuito, projeto, projetoComTrafo, trafoDaCarga } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import { calcularComRascunhos } from './rascunhos';
import { alvoDoSecundario, type Circuito, type Projeto, type TrafoDaCarga, type Trecho } from './projeto';
import { avisosDo, situacaoDoAlimentador, situacaoDoCircuito, situacaoDoProjeto, situacaoDoQuadro, passosDaMemoria, tensoesDoCircuito, viaDoTrafo } from './resumo';

const tri = (trafo: Parameters<typeof trafoDaCarga>[0] = {}, trecho: Partial<Trecho> = { comprimento: 20 }, w = 10000): Circuito =>
  circuito('c1', 'QDG', 'ABC', [carga({ id: 'k1', potencia: w, fp: 0.92 })], {
    comNeutro: false, trecho, transformador: trafoDaCarga({ secundario: { comprimento: 3 }, ...trafo }),
  });
const de = (c: Circuito, dados: Partial<Projeto> = {}) => projeto({ tensaoLinha: 380, tensaoFase: 220, circuitos: [c], ...dados });
const ver = (p: Projeto) => {
  const r = calcularProjeto(p);
  return { r, projeto: situacaoDoProjeto(p, r), circuito: situacaoDoCircuito(p, r.circuitos.c1), quadro: situacaoDoQuadro(p, r, 'QDG') };
};

test('em ordem, tudo atende', () => {
  const v = ver(de(tri()));
  expect([v.projeto.texto, v.circuito.texto, v.quadro.texto]).toEqual(['ATENDE', 'ATENDE', 'ATENDE']);
});

test('transformador sobrecarregado: NÃO ATENDE no projeto, no circuito e no quadro', () => {
  const v = ver(de(tri({ potencia: 9, perdasVazio: 50, perdasTotais: 200 })));
  expect(v.projeto).toEqual({ texto: 'NÃO ATENDE', naoAtendem: ['c1:trafo'] });
  expect([v.circuito.texto, v.quadro.texto, v.quadro.onde]).toEqual(['NÃO ATENDE', 'NÃO ATENDE', 'no quadro']);
});

test('trecho 2 subdimensionado: NÃO ATENDE, mesmo com o trecho do quadro em ordem', () => {
  const v = ver(de(tri({ secundario: { comprimento: 3, secao: 1.5, disjuntor: 63 } })));
  expect(v.r.circuitos.c1.dimensionado!.atende).toBe(true);
  expect(v.projeto.texto).toBe('NÃO ATENDE');
  expect(v.projeto.naoAtendem).toEqual([alvoDoSecundario('c1')]);
  expect(v.quadro.classe).toBe('nao-atende');
});

test('reprovação pela queda, com os dois trechos fixados: uma vez, sem “com pendências”', () => {
  const v = ver(de(tri({ secundario: { comprimento: 150, secao: 6 } }, { comprimento: 300, secao: 4 })));
  expect(v.r.circuitos.c1.secundario).toMatchObject({ pendencias: [], dimensionado: { atende: false } });
  expect([v.projeto.texto, v.circuito.texto]).toEqual(['NÃO ATENDE', 'NÃO ATENDE']);
});

test('aviso do trecho depois do transformador entra na lista de avisos', () => {
  const p = de(tri());
  const r = calcularProjeto(p);
  r.circuitos.c1.secundario!.avisos.push('aviso do trecho 2');
  r.circuitos.c1.trafo!.avisos.push('aviso do transformador');
  expect(avisosDo(p, r)).toEqual(expect.arrayContaining([
    { alvoId: 'c1:secundario', mensagem: 'aviso do trecho 2' }, { alvoId: 'c1:trafo', mensagem: 'aviso do transformador' },
  ]));
});

test('tensões e linha “via”, com “–” no que está por terminar', () => {
  const c = tri();
  const p = de(c);
  expect(tensoesDoCircuito(p, c, {})).toEqual({ antes: '380 V', depois: '220 V' });
  expect(viaDoTrafo(p, c, {})).toBe('via TR1, 15 kVA, 380 V para 220 V');
  expect(viaDoTrafo(p, c, { 'c1:trafo': { potencia: '1x', tensaoLinha: '2x' } })).toBe('via TR1, – kVA, 380 V para – V');
  const mono = circuito('c1', 'QDG', 'A', [], {
    transformador: trafoDaCarga({ nome: ' ', ligacao: 'monofasico', tensaoLinha: 24, tensaoFase: null, potencia: null }) as TrafoDaCarga,
  });
  expect(viaDoTrafo(de(mono), mono, {})).toBe('via transformador, – kVA, 220 V para 24 V');
});

test('a pendência que espera um campo do próprio circuito não conta outra vez', () => {
  const contar = (rascunhos: Record<string, Record<string, string>>) => {
    const p = de(tri());
    const r = calcularComRascunhos(p, rascunhos);
    return [situacaoDoCircuito(p, r.circuitos.c1).texto, r.pendencias.length];
  };
  expect(contar({ c1: { comprimento: '1x' } })).toEqual(['1 pendência', 1]);
  expect(contar({ 'c1:secundario': { comprimento: '1x' } })).toEqual(['2 pendências', 2]);
  expect(contar({ 'c1:trafo': { potencia: '1x' } })).toEqual(['2 pendências', 2]);
});

test('na memória, a tensão na carga do trecho 1 é a da chegada ao transformador, e o trecho 2 não a repete', () => {
  const { c1 } = calcularProjeto(de(tri())).circuitos;
  const titulos = (parte?: 'antes' | 'depois') => passosDaMemoria(c1.dimensionado!, true, parte).map((x) => x.titulo);
  expect(titulos('antes')).toContain('Tensão na chegada ao transformador');
  expect(titulos('antes')).not.toContain('Tensão na carga');
  expect(titulos('depois').join()).not.toContain('Tensão na');
  expect(titulos()).toContain('Tensão na carga');
});

test('no alimentador de um quadro com transformador, a espera conta como na 0.5.0', () => {
  const p = projetoComTrafo();
  const r = calcularComRascunhos(p, { QD2: { comprimento: '1x' } });
  expect(situacaoDoAlimentador(p, r.quadros.QD2).texto).toBe('2 pendências');
});
