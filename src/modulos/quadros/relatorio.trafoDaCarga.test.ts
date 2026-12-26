// O transformador dentro de um circuito no relatório Word.
import { comEmissao } from '../../estudos/emissao';
import { novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { gerarWord } from '../../relatorio/modelo';
import { carga, circuito, estudoQuadros, monofasico, projeto, projetoComTrafo, quadro, trafoDaCarga } from '../../testes/quadros';
import { abrirDocx } from '../../testes/word';
import type { Circuito, Projeto } from './projeto';
import { conclusaoSugerida, montarConteudo } from './relatorio';

const torno = (trafo = trafoDaCarga({ secundario: { comprimento: 3 } }), dados: Parameters<typeof circuito>[4] = {}, fases = 'ABC') =>
  circuito('t', 'QDG', fases, [carga({ id: 'kt', potencia: 10000, fp: 0.92 })], {
    numero: '2', nome: 'Torno', comNeutro: fases.length === 1, trecho: { comprimento: 20 }, transformador: trafo, ...dados,
  });
const de = (circuitos: Circuito[], dados: Partial<Projeto> = {}, rascunhos: EstudoQuadros['rascunhos'] = {}) => estudoQuadros({
  nome: 'Obra fictícia', rascunhos, emissoes: [], projeto: projeto({ tensaoLinha: 380, tensaoFase: 220, quadros: [quadro('QDG')], circuitos, ...dados }),
});
const gerar = async (e: EstudoQuadros, memoriaCompleta = false) => abrirDocx(await gerarWord(
  montarConteudo(e, { memoriaCompleta }), comEmissao(e, novaEmissaoQuadros(e, 'Emissão inicial', new Date(2026, 0, 5))),
  { responsavel: 'Responsável fictício', registro: 'CREA 0', logotipo: null },
));
type Doc = Awaited<ReturnType<typeof gerar>>;
const linhas = (doc: Doc) => doc.tabelas.flat().map((l) => l.join(' | '));
const com = (doc: Doc, trecho: string) => linhas(doc).filter((l) => l.includes(trecho));
const titulos = (doc: Doc) => doc.paragrafos.filter((p) => /^Heading/.test(p.estilo)).map((p) => p.texto.replace(/^[\d.]+ /, ''));
const ANTES = 'Torno, antes do transformador TR1 (380 V)';
const DEPOIS = 'Torno, depois do transformador TR1 (220 V)';

test('em ordem: transformador, os dois trechos com a tensão, a queda do conjunto e a memória', async () => {
  const doc = await gerar(de([torno()]));
  expect(titulos(doc)).toContain('Transformadores');
  expect(linhas(doc)).toContain('Alimenta | Transformador | Tipo | Ligação | Potência (kVA) | Primário (V) | Secundário (V) | Z (%) | Perdas em vazio (W) | Perdas totais (W)');
  expect(com(doc, ' | TR1 | ')[0]).toMatch(/Torno.* \| TR1 \| Isolador \| Triângulo-estrela \| 15 \| 380\/220 \| 220\/127 \| 4 \| 100 \| 450$/);
  expect(com(doc, ' | 10,87 | 72')[0]).toMatch(/Torno.* \| 10,87 \| 72,4\d \| 22,79 \| 39,36 \| .* \| ATENDE$/);
  // Na tabela de cargas, a potência vai no trecho que chega à carga.
  expect(com(doc, ` | ${ANTES} | `)[0]).toMatch(/^2 \| .* \| {2}\| {2}\| ABC \| /);
  expect(com(doc, ` | ${DEPOIS} | `)[0]).toMatch(/^2 \| .* \| 10\.000 \| 0,92 \| ABC \| /);
  // Quedas: trecho antes, interna, trecho depois e o total contra 4%.
  const q = linhas(doc);
  const i = q.findIndex((l) => l.startsWith('Total do circuito '));
  expect(q[i - 3]).toMatch(/antes do transformador TR1 \(380 V\) \| .* \| – \| [\d,]+$/);
  expect(q[i - 2]).toMatch(/^Queda interna do transformador TR1 de .*Torno/);
  expect(q[i - 1]).toMatch(/depois do transformador TR1 \(220 V\) \| /);
  expect(q[i]).toMatch(/\| [23],\d\d \| 4,00 \| [\d,]+$/);
  expect(q[i].split(' | ').at(-1)).toBe(q[i - 1].split(' | ').at(-1));
  expect(titulos(doc).filter((t) => /Torno|TR1/.test(t))).toEqual([
    expect.stringContaining('antes do transformador TR1 (380 V)'), expect.stringMatching(/^Transformador TR1 de .*Torno/),
    expect.stringContaining('depois do transformador TR1 (220 V)'),
  ]);
  expect(doc.corrido).toContain('Corrente nominal do primário (380 V): 22,79 A; do secundário (220 V): 39,36 A.');
  expect(doc.corrido).toContain('Potência de 15 kVA para a carga de 10,87 kVA');
  expect(doc.corrido).toContain('para o limite de 4%');
  expect(doc.corrido).toContain('Situação do transformador: ATENDE. Situação do circuito: ATENDE.');
  expect(doc.corrido).toContain('Tensão na chegada ao transformador');
  // Um trecho não passa a parte da queda como limite, nem o documento sugere recomeço.
  expect(doc.corrido).not.toMatch(/recomeça no secundário de cada/);
  expect(conclusaoSugerida(de([torno()]))).toContain('Foram dimensionados 1 alimentador e 1 circuito.');
});

test('monofásico em duas fases: uma tensão depois dele e dois condutores', async () => {
  const doc = await gerar(de([torno(monofasico({ tensaoLinha: 110, secundario: { comprimento: 3 } }), {}, 'AB')]));
  expect(com(doc, ' | TR1 | ')[0]).toContain('| Monofásico | 3 | 380 | 110 |');
  expect(com(doc, 'depois do transformador TR1 (110 V) | 10.000')[0]).toContain('| 2 cond. |');
  expect(com(doc, 'depois do transformador TR1 (110 V) | 2,')).toHaveLength(0);
  expect(com(doc, 'depois do transformador TR1 (110 V) | ').filter((l) => /\| \d+, C, 2P \|/.test(l))).toHaveLength(1);
  expect(com(doc, 'depois do transformador TR1 (110 V) | entre condutores')).toHaveLength(1);
});

test('transformador sobrecarregado: o circuito não atende, e um trecho em ordem diz que é só ele', async () => {
  const e = de([torno(trafoDaCarga({ potencia: 9, perdasVazio: 50, perdasTotais: 200, secundario: { comprimento: 3 } }))]);
  const doc = await gerar(e);
  expect(doc.corrido).toContain('Situação calculada: NÃO ATENDE.');
  expect(conclusaoSugerida(e)).toContain('Situação do projeto: NÃO ATENDE.');
  expect(doc.corrido).toContain('Situação do circuito: NÃO ATENDE.');
  expect(com(doc, 'antes do transformador').filter((l) => /\| ATENDE$/.test(l))).toEqual([]);
  expect(com(doc, 'antes do transformador').some((l) => l.endsWith('ATENDE (só este trecho)'))).toBe(true);
  expect(doc.corrido).toContain('Situação: ATENDE (só este trecho).');
  expect(conclusaoSugerida(e)).toContain('Não atendem aos critérios: ');
});

test('queda do conjunto acima de 4%: total contra o limite e NÃO ATENDE nos dois trechos', async () => {
  const doc = await gerar(de([torno(trafoDaCarga({ secundario: { comprimento: 150, secao: 6 } }), { trecho: { comprimento: 300, secao: 4 } })]));
  expect(com(doc, 'Total do circuito')[0]).toMatch(/\| 2\d,\d\d \| 4,00 \|/);
  expect(com(doc, 'antes do transformador').filter((l) => /ATENDE \(só/.test(l))).toEqual([]);
  expect(doc.corrido).toContain('Queda de tensão do circuito de');
});

test('por terminar: nunca o total nem a acumulada antigos, e a memória diz o que falta', async () => {
  const doc = await gerar(de([torno()], {}, { 't:secundario': { secao: '1x' } }));
  expect(com(doc, 'Total do circuito')[0]).toMatch(/\| – \| 4,00 \| –$/);
  expect(doc.corrido).not.toContain('Situação do circuito: ATENDE');
  const sem = await gerar(de([torno(trafoDaCarga({ potencia: null, secundario: { comprimento: 3 } }))]));
  expect(titulos(sem).some((t) => t.startsWith('Transformador TR1 de '))).toBe(true);
  expect(sem.corrido).toContain('Situação do transformador: 1 pendência (Informe a potência');
});

test('com recomeço marcado e os dois tipos: o recomeço é só dos transformadores entre quadros', async () => {
  const p = projetoComTrafo({ recomecarNoTransformador: { motivo: 'Exigência fictícia' } });
  p.circuitos.push({ ...torno(), quadroId: 'QD2' });
  const e = estudoQuadros({ rascunhos: {}, emissoes: [], projeto: p });
  const doc = await gerar(e);
  expect(doc.corrido).toContain('recomeça no secundário de cada transformador entre quadros. No transformador dentro de um circuito, a contagem não recomeça.');
  expect(doc.corrido).toContain('abaixo de um transformador entre quadros, desde o secundário dele');
  expect(conclusaoSugerida(e)).toContain('No transformador dentro de um circuito, a contagem não recomeça.');
});

test('o circuito ligado sozinho: o texto diz as perdas que a conta somou', async () => {
  const p = projetoComTrafo();
  // Um motor grande numa fase só decide o Ib; o outro circuito tem transformador parado ao lado.
  p.circuitos = [
    circuito('g', 'QD2', 'A', [carga({ id: 'kg', potencia: 20000, fp: 0.8 })], { numero: '1', nome: 'Forno', comNeutro: true }),
    { ...torno(), quadroId: 'QD2' },
  ];
  p.quadros[1].ajuste = { fator: 0.1, motivo: 'fictício', daTabela: null };
  const doc = await gerar(estudoQuadros({ rascunhos: {}, emissoes: [], projeto: p }));
  expect(doc.corrido).not.toContain('somado às perdas escritas acima');
  expect(doc.corrido).toMatch(/Forno[^.]* ligado sozinho, a plena carga, somado às perdas em vazio dos transformadores dos outros circuitos, que seguem energizados/);
});

test('só com reservas: sem ATENDE e sem número inventado', async () => {
  const so = circuito('t', 'QDG', 'ABC', [carga({ id: 'r', reserva: true })], { nome: 'Torno', comNeutro: false, transformador: trafoDaCarga() });
  const doc = await gerar(de([so]));
  expect(doc.corrido).not.toMatch(/NaN|Infinity|undefined/);
  expect(com(doc, 'Total do circuito')[0]).toMatch(/\| – \| 4,00 \| –$/);
});

test('o limite menor que 4% é o escrito, com de onde vem', async () => {
  const p = projeto({
    tensaoLinha: 380, tensaoFase: 220,
    quadros: [quadro('QDG', { alimentador: { comprimento: 60, secao: 4 } }), quadro('QD1', { paiId: 'QDG', alimentador: { comprimento: 40, secao: 4 } })],
    circuitos: [circuito('t', 'QD1', 'ABC', [carga({ potencia: 6000, fp: 0.92 })], {
      numero: '1', nome: 'Torno', comNeutro: false, trecho: { comprimento: 20, secao: 4 },
      transformador: trafoDaCarga({ potencia: 9, perdasVazio: 60, perdasTotais: 270, secundario: { comprimento: 6, secao: 6 } }),
    })],
  });
  const doc = await gerar(estudoQuadros({ rascunhos: {}, emissoes: [], projeto: p }));
  const [total] = com(doc, 'Total do circuito');
  expect(total).toMatch(/limite \d,\d\d%: o que sobra dos 5% do total/);
  expect(total).toMatch(/\| 3,\d\d \| 2,\d\d \|/);
  expect(doc.corrido).toMatch(/para o limite de \d,\d\d%: o que sobra dos 5% do total;/);
  expect(doc.corrido).toContain('ou o que sobrar do total');
  expect(doc.corrido).not.toContain('para o limite de 4%');
});
