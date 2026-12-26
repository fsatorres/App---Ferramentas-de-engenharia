import { comEmissao } from '../../estudos/emissao';
import { novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import { gerarWord } from '../../relatorio/modelo';
import { carga, circuito, estudoQuadros, projetoComTrafo } from '../../testes/quadros';
import { abrirDocx } from '../../testes/word';
import { calcularComRascunhos } from './rascunhos';
import { montarFolhas } from './unifilar/folhas';
import { conclusaoSugerida, montarConteudo } from './relatorio';
import { situacaoDoProjeto, situacaoDoQuadro } from './resumo';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { Projeto } from './projeto';

const PERFIL = { responsavel: 'Responsável fictício', registro: 'CREA 0', logotipo: null };
const gerar = async (e: EstudoQuadros) => {
  const emissao = novaEmissaoQuadros(e, 'Emissão inicial', new Date(2026, 0, 5));
  return abrirDocx(await gerarWord(montarConteudo(e, {}), comEmissao(e, emissao), PERFIL));
};
// O exemplo do projeto: o primeiro alimentador quase sem comprimento, para as quedas baterem com o documento.
function exemplo(mudar: (p: Projeto) => void = () => {}): EstudoQuadros {
  const p = projetoComTrafo();
  p.quadros[0].alimentador.comprimento = 0.01;
  mudar(p);
  return estudoQuadros({ nome: 'Obra fictícia', rascunhos: {}, emissoes: [], projeto: p });
}
type Doc = Awaited<ReturnType<typeof gerar>>;
const calcular = (e: EstudoQuadros) => calcularComRascunhos(e.projeto, e.rascunhos);
const linhas = (doc: Doc) => doc.tabelas.flat().map((l) => l.join(' | '));
const linhasCom = (doc: Doc, inicio: string) => linhas(doc).filter((l) => l.startsWith(inicio));

test('o exemplo: tabela de transformadores, os dois trechos com a tensão de cada um e a memória', async () => {
  const doc = await gerar(exemplo());
  const titulos = doc.paragrafos.filter((p) => p.estilo === 'Heading1').map((p) => p.texto);
  expect(titulos.slice(4, 7)).toEqual(['5 Demanda', '6 Transformadores', '7 Árvore de quadros']);
  expect(linhas(doc)).toContain('QD2 | TR1 | Isolador | Triângulo-estrela | 75 | 380/220 | 220/127 | 4 | 400 | 1800');
  expect(linhasCom(doc, 'QD2 | 50,00 | ')[0]).toMatch(/^QD2 \| 50,00 \| 66,\d+ \| 113,95 \| 196,82 \| [\d,]+ \| [\d,]+ \| 2,07 \| [\d,]+ \| ATENDE$/);
  expect(doc.corrido).toContain('somada desde a origem');
  // Cada trecho com o seu lado; a corrente de um não aparece na linha do outro.
  const antes = linhasCom(doc, 'QD2, antes do transformador TR1 (380 V) | ');
  const depois = linhasCom(doc, 'QD2, depois do transformador TR1 (220 V) | ');
  expect(antes[0]).toContain('| QDG |  | 78,11 |');
  expect(depois[0]).toContain('| transformador TR1 | 50,00 | 131,22 |');
  expect(antes.join()).not.toContain('131,22');
  expect(depois.join()).not.toContain('78,11');
  expect(linhas(doc)).toContain('Queda interna do transformador TR1 de QD2 |  |  |  | 2,07 |  | 3,02');
  const memorias = doc.paragrafos.filter((p) => /^Heading[23]$/.test(p.estilo)).map((p) => p.texto.replace(/^[\d.]+ /, ''));
  expect(memorias).toEqual(expect.arrayContaining([
    'Alimentador de QD2, antes do transformador TR1 (380 V)', 'Transformador TR1 de QD2', 'Alimentador de QD2, depois do transformador TR1 (220 V)',
  ]));
  expect(doc.corrido).toContain('Corrente do primário (380 V): 78,11 A; do secundário (220 V): 131,22 A.');
  expect(doc.corrido).toContain('QD2: disjuntor geral na entrada de 160 A, 3 polos');
  expect(doc.corrido).not.toContain('sem disjuntor geral na entrada');
});

test('a queda recomeçando no secundário diz o motivo', async () => {
  const doc = await gerar(exemplo((p) => { p.recomecarNoTransformador = { motivo: 'Exigência fictícia do cliente' }; }));
  expect(doc.corrido).toContain('a contagem recomeça no secundário de cada transformador. Motivo: Exigência fictícia do cliente');
  expect(linhas(doc)).toContain('Queda interna do transformador TR1 de QD2 |  |  |  | 2,07 |  | recomeça');
  const sem = await gerar(exemplo((p) => { p.recomecarNoTransformador = { motivo: ' ' }; }));
  expect(sem.corrido).toContain('marcado sem o motivo, e não vale');
});

test('sobrecarregado: nunca ATENDE sem ressalva', async () => {
  const doc = await gerar(exemplo((p) => { p.quadros[1].transformador!.potencia = 45; }));
  expect(linhasCom(doc, 'QD2 | 50,00 | ')[0]).toMatch(/\| NÃO ATENDE[^|]*$/);
  expect(doc.corrido).toContain('Transformador sobrecarregado: demanda de');
  expect(doc.corrido).toContain('Situação: NÃO ATENDE');
  expect(linhas(doc).filter((l) => l.startsWith('QD2') && /\| ATENDE$/.test(l))).toEqual([]);
});

test('sem a placa: traço e pendência, nunca zero nem o valor de antes', async () => {
  const doc = await gerar(exemplo((p) => { p.quadros[1].transformador!.impedancia = null; }));
  expect(linhas(doc)).toContain('QD2 | TR1 | Isolador | Triângulo-estrela | 75 | 380/220 | 220/127 | – | 400 | 1800');
  expect(linhas(doc)).toContain('QD2 | – | – | – | – | – | – | – | – | 1 pendência');
  expect(linhas(doc)).toContain('Queda interna do transformador TR1 de QD2 |  |  |  | – |  | –');
  expect(doc.corrido).toContain('Situação: 1 pendência (Informe a impedância');
});

test('campo por terminar no secundário aparece como pendente, com o mesmo texto da tela', async () => {
  const e = exemplo();
  e.rascunhos = { 'QD2:secundario': { comprimento: '5,' } };
  const doc = await gerar(e);
  const depois = linhasCom(doc, 'QD2, depois do transformador TR1 (220 V) | ');
  expect(depois.some((l) => l.endsWith('| 1 pendência'))).toBe(true);
  expect(depois.every((l) => !/\bATENDE\b/.test(l))).toBe(true);
});

test('com o grupo de ligação pior que as três fases, a fórmula do Ib mostra o termo', async () => {
  const { circuito, carga } = await import('../../testes/quadros');
  const va = (potencia: number) => [carga({ id: `k${potencia}`, potencia, unidade: 'VA' })];
  const doc = await gerar(exemplo((p) => { p.circuitos = [circuito('c1', 'QD2', 'A', va(12700)), circuito('g', 'QDG', 'C', va(11000))]; }));
  expect(doc.corrido).toContain('Ipior: a pior combinação');
});

test.each([
  ['o transformador', 'no transformador', (p: Projeto) => { p.quadros[1].transformador!.potencia = 45; p.quadros[1].transformador!.secundario.secao = null; }],
  ['o trecho depois dele', 'depois do transformador', (p: Projeto) => { p.quadros[1].transformador!.secundario.secao = 10; }],
])('na tabela do quadro de cima, a situação diz que o problema é %s', async (_, onde, mudar) => {
  const doc = await gerar(exemplo(mudar));
  const [, protecao] = linhasCom(doc, ' | Quadro QD2, antes do transformador TR1 (380 V) | ');
  expect(protecao).toContain(onde);
});

const resultadosDoTrafo = (doc: Doc) => linhasCom(doc, 'QD2 | 50,00 | ')[0];
// 100 m no primeiro trecho, fixado em 25 mm²: a saída do transformador passa do total.
const comQuedaAcima = (p: Projeto) => {
  p.quadros[0].alimentador.comprimento = 100;
  p.quadros[0].alimentador.secao = 25;
};

test('o transformador só diz ATENDE sem ressalva quando o quadro inteiro atende', async () => {
  const doc = await gerar(exemplo((p) => { p.quadros[1].transformador!.secundario.secao = 10; }));
  expect(resultadosDoTrafo(doc)).toMatch(/\| ATENDE \(só a potência\)$/);
  expect(doc.corrido).toContain('Situação: ATENDE (só a potência).');
});

test('queda na saída acima do total: o transformador NÃO ATENDE, com o motivo', async () => {
  const e = exemplo(comQuedaAcima);
  expect(situacaoDoQuadro(e.projeto, calcular(e), 'QD2').classe).toBe('nao-atende');
  const doc = await gerar(e);
  expect(resultadosDoTrafo(doc)).toMatch(/\| NÃO ATENDE: queda acumulada de [\d,]+% na saída, acima do total de 5%$/);
  expect(doc.corrido).toContain('Situação: NÃO ATENDE: queda acumulada de');
  // Recomeçando no secundário, o limite vale até o primário, onde o trecho já reprova.
  const recomeco = await gerar(exemplo((p) => { comQuedaAcima(p); p.recomecarNoTransformador = { motivo: 'Tap' }; }));
  expect(resultadosDoTrafo(recomeco)).not.toContain('queda acumulada');
  expect(resultadosDoTrafo(recomeco)).toMatch(/\| ATENDE$/);
});

test.each([
  ['isolador', 'estrela-estrela'], ['auto', 'estrela-estrela'],
] as const)('%s, fator 0,5: a memória diz o circuito que fez o Ib, e não o grupo de ligação', async (tipo, ligacao) => {
  const doc = await gerar(exemplo((p) => {
    Object.assign(p.quadros[1].transformador!, { tipo, ligacao });
    p.quadros[1].ajuste = { fator: 0.5, motivo: 'Medição', daTabela: null };
  }));
  expect(doc.corrido).toContain('Vale QD2, Circuito 1 “c1” ligado sozinho, a plena carga');
  expect(doc.corrido).not.toContain('cujo grupo de ligação não');
  expect(doc.corrido).not.toContain('Ipior');
});

test('as perdas usadas nas correntes por fase estão escritas, na memória e sob a tabela', async () => {
  const doc = await gerar(exemplo());
  expect(doc.corrido).toContain('as perdas dos transformadores abaixo (1,02 kW e 1,18 kvar)');
  expect(doc.corrido).toContain('Perdas somadas às correntes: QDG, 1,02 kW e 1,18 kvar, dos transformadores abaixo; '
    + 'QD2, antes do transformador TR1, 1,02 kW e 1,18 kvar, dele.');
  expect(doc.corrido).toContain('ou a do maior circuito');
});

test('sem a seção do trecho 2, o disjuntor geral não é escrito como “de –”', async () => {
  const doc = await gerar(exemplo((p) => { p.quadros[1].transformador!.secundario.comprimento = null; }));
  expect(doc.corrido).toContain('QD2: disjuntor geral na entrada não calculado, 3 polos');
});

test('sozinho no caminho sem transformador: a memória e a folha não dizem “perdas do caminho”', async () => {
  const e = exemplo((p) => {
    p.circuitos.push(circuito('g', 'QDG', 'ABC', [carga({ potencia: 90000, unidade: 'VA', fp: 1 })]));
    p.quadros[0].ajuste = { fator: 0.2, motivo: 'Medição', daTabela: null };
  });
  const doc = await gerar(e);
  expect(doc.corrido).not.toContain('perdas do caminho');
  expect(doc.corrido).toContain('“g” ligado sozinho, a plena carga, somado às perdas escritas acima (Isozinho).');
  const [qdg] = montarFolhas(e, calcular(e), new Date(2026, 11, 25));
  expect(qdg.resumo.join(' ')).toContain('“g”, ligado sozinho, mais as perdas dos transformadores)');
});

test('queda até a saída acima do total e o trecho depois sem conta: NÃO ATENDE, COM PENDÊNCIAS', async () => {
  const e = exemplo((p) => { comQuedaAcima(p); p.quadros[1].transformador!.secundario.comprimento = null; });
  const r = calcular(e);
  expect(r.quadros.QD2.secundario!.dimensionado).toBeNull();
  expect(situacaoDoQuadro(e.projeto, r, 'QD2').texto).toBe('NÃO ATENDE, COM PENDÊNCIAS');
  expect(situacaoDoProjeto(e.projeto, r)).toEqual({ texto: 'NÃO ATENDE, COM PENDÊNCIAS', naoAtendem: ['QD2:trafo'] });
  const doc = await gerar(e);
  expect(conclusaoSugerida(e)).toContain('Não atendem aos critérios: Quadro QD2, transformador TR1.');
  expect(resultadosDoTrafo(doc)).toContain('NÃO ATENDE: queda acumulada de');
});

const RECOMECO = 'a partir do secundário dele, por escolha do projeto; a queda até o transformador é suposta compensada pelo tap. Motivo: Tap ajustado';

test('recomeçando, a conclusão, o item das quedas e a premissa dizem de onde a queda se conta', async () => {
  const e = exemplo((p) => { p.recomecarNoTransformador = { motivo: 'Tap ajustado' }; });
  expect(conclusaoSugerida(e)).toContain(RECOMECO);
  const doc = await gerar(e);
  expect(doc.corrido).toContain('Total desde a origem ou, abaixo de um transformador, desde o secundário dele: 5%.');
  expect(doc.corrido).toContain('não chegar ao total desde a origem ou, abaixo de um transformador, desde o secundário dele.');
  e.textos.conclusao = 'Instalação conforme.';
  expect((await gerar(e)).corrido).toContain(RECOMECO);
});

test('somando desde a origem, nada muda nesses textos; e os critérios atendidos citam o transformador', async () => {
  const e = exemplo();
  expect(conclusaoSugerida(e)).not.toContain('a partir do secundário');
  expect(conclusaoSugerida(e)).toContain('queda de tensão, além da capacidade de cada transformador.');
  const doc = await gerar(e);
  expect(doc.corrido).toContain('Total desde a origem: 5%.');
  expect(doc.corrido).not.toContain('desde o secundário dele');
  delete e.projeto.quadros[1].transformador;
  expect(conclusaoSugerida(e)).not.toContain('capacidade de cada transformador');
});
