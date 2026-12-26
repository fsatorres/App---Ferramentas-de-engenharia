import { exportarEstudo, lerArquivo } from '../../estudos/arquivo';
import { detalharDivergenciasQuadros, novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import { versaoMinima } from '../../estudos/modulos';
import type { EstudoQuadros } from '../../estudos/tipos';
import { estudoComQuadroAbaixo } from '../../testes/jusante';
import { calcularProjeto } from './calculo';
import { montarConteudo } from './relatorio';
import { avisoDoBarramento, avisoDoGeral, avisosDo, geralDoQuadro, situacaoDoQuadro } from './resumo';
import { sanear } from './sanear';
import { desenharDiagrama, desenharFolha } from './unifilar/desenho';
import { montarFolhas } from './unifilar/folhas';

const textosDoSvg = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(([, t]) => t);

type Geral = EstudoQuadros['projeto']['quadros'][number]['geral'];
const com = (geral?: Geral, mudar: (e: EstudoQuadros) => void = () => {}) => {
  const e = estudoComQuadroAbaixo();
  if (geral !== undefined) e.projeto.quadros[1].geral = geral;
  mudar(e);
  return e;
};
const calcular = (e: EstudoQuadros) => calcularProjeto(e.projeto);
const folhaDe = (e: EstudoQuadros, id = 'QD1') => montarFolhas(e, calcular(e), new Date(2026, 0, 10)).find((f) => f.quadroId === id)!;
const doQD1 = (e: EstudoQuadros) => geralDoQuadro(e.projeto.quadros[1], calcular(e).quadros.QD1);

test('automático é a corrente do disjuntor do alimentador; fixado vale o fixado; retirado e no primeiro quadro não há', () => {
  const e = com();
  const doAlimentador = calcular(e).quadros.QD1.dimensionado!.in;
  expect(doQD1(e)).toEqual({ corrente: doAlimentador });
  expect(doQD1(com({ corrente: null }))).toEqual({ corrente: doAlimentador });
  expect(doQD1(com({ corrente: 100 }))).toEqual({ corrente: 100 });
  expect(doQD1(com(null))).toBeNull();
  expect(doQD1(com(undefined, (x) => { x.projeto.quadros[1].alimentador.disjuntor = 63; }))).toEqual({ corrente: 63 });
  e.projeto.quadros[0].geral = { corrente: 10 };
  expect(geralDoQuadro(e.projeto.quadros[0], calcular(e).quadros.QDG)).toBeNull();
});

test('o geral não muda resultado nem situação: só avisa quando menor que a corrente do quadro', () => {
  const antes = calcular(com());
  const e = com({ corrente: 10 });
  const r = calcular(e);
  expect(r).toEqual(antes);
  expect(situacaoDoQuadro(e.projeto, r, 'QD1').texto).toBe('ATENDE');
  const aviso = 'Disjuntor geral de 10 A menor que a corrente do quadro, de 18,72 A.';
  expect(avisoDoGeral(e.projeto.quadros[1], r)).toBe(aviso);
  expect(avisosDo(e.projeto, r)).toContainEqual({ alvoId: 'QD1', mensagem: aviso });
  expect(folhaDe(e).notas).toContainEqual({ texto: aviso, alerta: true });
  expect(avisoDoGeral(com().projeto.quadros[1], antes)).toBeNull();
});

test('o barramento se compara com o geral, se houver; senão, com o do alimentador', () => {
  const barramento = (geral?: Geral) => {
    const e = com(geral, (x) => { x.projeto.quadros[1].unifilar = { barramento: 16, dps: null, reservas: null, entrada: '' }; });
    return avisoDoBarramento(e.projeto.quadros[1], calcular(e));
  };
  const do_ = calcular(com()).quadros.QD1.dimensionado!.in;
  expect(barramento()).toBe(`Barramento de 16 A menor que o disjuntor geral de ${do_} A.`);
  expect(barramento({ corrente: 100 })).toBe('Barramento de 16 A menor que o disjuntor geral de 100 A.');
  expect(barramento({ corrente: 10 })).toBeNull();
  expect(barramento(null)).toBe(`Barramento de 16 A menor que o disjuntor do alimentador, de ${do_} A.`);
});

test('na folha do quadro a jusante o geral vai dentro do tracejado, além do disjuntor que fica no quadro de cima', () => {
  const e = com({ corrente: 100 });
  const f = folhaDe(e);
  expect(f.entrada).toMatchObject({ geral: '3P 100 A', disjuntorEm: 'no QDG' });
  for (const svg of [desenharFolha(f), desenharDiagrama(f)]) {
    expect(svg.match(/data-simbolo="disjuntor"/g)).toHaveLength(f.saidas.filter((s) => s.tipo !== 'reserva').length + 2);
    expect(textosDoSvg(svg)).toEqual(expect.arrayContaining(['3P 100 A', 'Geral', 'no QDG']));
  }
  expect(folhaDe(com(null)).entrada!.geral).toBeNull();
  expect(desenharFolha(folhaDe(com(null)))).not.toContain('>Geral<');
  expect(folhaDe(e, 'QDG').entrada!.geral).toBeNull();
});

test('o relatório diz o geral de cada quadro a jusante, ou que não há', () => {
  const texto = (e: EstudoQuadros) => JSON.stringify(montarConteudo(e).secoes);
  expect(texto(com({ corrente: 100 }))).toContain('QD1: disjuntor geral na entrada de 100 A, 3 polos.');
  expect(texto(com(null))).toContain('QD1: sem disjuntor geral na entrada.');
  expect(texto(com())).not.toContain('QDG: disjuntor geral');
});

test('só com o campo presente o arquivo pede a versão 6; ida e volta sem perder', () => {
  const semGeral = versaoMinima(com());
  expect(semGeral).toBeLessThan(6);
  for (const geral of [null, { corrente: null }, { corrente: 63 }]) {
    const e = com(geral);
    expect(versaoMinima(e)).toBe(6);
    const texto = exportarEstudo(e);
    expect(JSON.parse(texto).versao).toBe(6);
    const lido = lerArquivo(texto);
    expect(lido.ok && lido.conteudo.tipo === 'estudo' && lido.conteudo.estudo).toStrictEqual(e);
  }
  const ruim = JSON.parse(exportarEstudo(com({ corrente: 63 })));
  ruim.estudo.projeto.quadros[1].geral.corrente = 'x';
  expect(lerArquivo(JSON.stringify(ruim))).toMatchObject({ ok: false, mensagem: expect.stringContaining('disjuntor geral na entrada') });
});

test('sanear: ilegível vale o automático, com pendência; ausente e retirado ficam como estão', () => {
  const quadro = (geral: unknown) => {
    const { projeto, faltas } = sanear(com(geral as Geral).projeto);
    return [projeto.quadros[1].geral, faltas.length];
  };
  expect(quadro(undefined)).toEqual([undefined, 0]);
  expect(quadro(null)).toEqual([null, 0]);
  expect(quadro({ corrente: 63 })).toEqual([{ corrente: 63 }, 0]);
  expect(quadro({ corrente: '63' })).toEqual([{ corrente: null }, 1]);
  expect(quadro(5)).toEqual([{ corrente: null }, 1]);
});

test('retirar o geral depois de emitir aparece na comparação com a revisão', () => {
  const e = com();
  e.emissoes = [novaEmissaoQuadros(e, 'Inicial', new Date(2026, 0, 10), true)];
  expect(detalharDivergenciasQuadros(e)).toEqual([]);
  e.projeto.quadros[1].geral = null;
  expect(detalharDivergenciasQuadros(e)).toEqual([expect.objectContaining({ alvoId: 'QD1', campos: ['geral'] })]);
});

test('com o alimentador sem dimensionamento, o automático sai "–" como o do quadro de cima; o fixado aparece', () => {
  const semComprimento = (geral?: Geral) => com(geral, (x) => {
    Object.assign(x.projeto.quadros[1].alimentador, { comprimento: null, disjuntor: 63 });
  });
  const e = semComprimento();
  expect(doQD1(e)).toEqual({ corrente: null });
  expect(folhaDe(e).entrada).toMatchObject({ disjuntor: '3P –', geral: '3P –' });
  expect(JSON.stringify(montarConteudo(e).secoes)).toContain('QD1: disjuntor geral na entrada de –, 3 polos.');
  expect(folhaDe(semComprimento({ corrente: 100 })).entrada).toMatchObject({ disjuntor: '3P –', geral: '3P 100 A' });
});

test('revisão emitida antes da 0.4.2: o app diz que o geral não havia nela; retirá-lo, ou emitir de novo, encerra', () => {
  const emitidoEm = (versaoApp: string, comUnifilar: boolean) => {
    const e = com();
    const emissao = { ...novaEmissaoQuadros(e, 'Inicial', new Date(2026, 0, 10), comUnifilar), versaoApp };
    for (const q of emissao.unifilar?.quadros ?? []) if (versaoApp < '0.4.2') delete q.geral;
    e.emissoes = [emissao];
    return e;
  };
  for (const comUnifilar of [true, false]) {
    const e = emitidoEm('0.4.1', comUnifilar);
    expect(detalharDivergenciasQuadros(e)).toEqual([expect.objectContaining({ alvoId: 'QD1', campos: [], geralNovo: true })]);
    e.projeto.quadros[1].geral = null;
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
    expect(detalharDivergenciasQuadros(emitidoEm('0.4.2', comUnifilar))).toEqual([]);
  }
  expect(detalharDivergenciasQuadros(emitidoEm('0.10.0', true))).toEqual([]);
});
