import pacote from '../../package.json';
import { estudo } from '../testes/dados';
import { abrirDocx } from '../testes/word';
import { gerarWord, nomeArquivo, type ConteudoRelatorio } from './modelo';

// PNG de 4x2 pixels, só para as dimensões.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGP4z8AARwzIHAAv2Af5/xqk1gAAAABJRU5ErkJggg==';
const png = () => Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0));

const conteudo = (dados: Partial<ConteudoRelatorio> = {}): ConteudoRelatorio => ({
  titulo: 'Título do relatório',
  objetivo: 'Primeira linha.\nSegunda linha.',
  normas: ['Norma de exemplo'],
  premissas: ['Premissa de exemplo'],
  dados: [{ titulo: 'Entradas', colunas: ['Dado', 'A'], linhas: [['Tensão', '380 V']] }],
  memoria: [{
    titulo: 'Cenário A',
    passos: [{ titulo: 'Passo', formula: 'y = a / b', substituicao: 'y = 1,00 / 2,00', valor: 0.5, unidade: 'V',
      referencia: 'EXEMPLO FICTÍCIO' }],
    verificacao: 'Verificação do cenário.',
  }],
  resultados: [{ titulo: 'Resultados', colunas: ['Item', 'A'], linhas: [['Valor', '0,50 V']] }],
  graficos: [{ legenda: 'Gráfico de exemplo', png: png() }],
  conclusao: 'Conclusão de exemplo.',
  anexos: [{ titulo: 'Cabo', colunas: ['Item', 'Dado'], linhas: [['Fonte', '[preencher]']] }],
  ...dados,
});

const PERFIL = { responsavel: 'Perfil', registro: '', logotipo: null };
const gerar = async (e = estudo(), c = conteudo(), perfil: Parameters<typeof gerarWord>[2] = PERFIL) =>
  abrirDocx(await gerarWord(c, e, perfil));

test('capa, revisões, sumário, as 7 seções em ordem com estilo de título e o responsável', async () => {
  const d = await gerar();
  expect(d.paragrafos.filter((p) => p.estilo === 'Heading1').map((p) => p.texto)).toEqual([
    '1 Objetivo', '2 Normas e premissas', '3 Dados de entrada', '4 Memória de cálculo', '5 Resultados',
    '6 Conclusões', '7 Anexos', 'Responsável técnico',
  ]);
  expect(d.paragrafos.filter((p) => p.estilo === 'Heading2').map((p) => p.texto)).toEqual(['4.1 Cenário A']);
  const posicao = (t: string) => d.paragrafos.findIndex((p) => p.texto === t);
  expect(posicao('Título do relatório')).toBe(d.paragrafos.findIndex((p) => p.texto !== ''));
  expect(posicao('Revisões')).toBeGreaterThan(posicao('Título do relatório'));
  expect(posicao('Sumário')).toBeGreaterThan(posicao('Revisões'));
  expect(posicao('1 Objetivo')).toBeGreaterThan(posicao('Sumário'));
  expect(d.paragrafos.map((p) => p.texto)).toEqual(expect.arrayContaining(['Primeira linha.', 'Segunda linha.']));
});

test('A4 com margens de 2,5 cm, Calibri, sumário como campo, equações, tabelas e imagem', async () => {
  const d = await gerar();
  const xml = d.texto('word/document.xml');
  expect(xml).toMatch(/<w:pgSz [^>]*w:w="11906"[^>]*w:h="16838"/);
  expect(xml).toMatch(/<w:pgMar [^>]*w:top="1417"[^>]*w:right="1417"[^>]*w:bottom="1417"[^>]*w:left="1417"/);
  expect(d.texto('word/styles.xml')).toContain('Calibri');
  expect(xml).toMatch(/<w:instrText[^>]*>\s*TOC /);
  expect(d.equacoes).toEqual(expect.arrayContaining(['y = a / b', 'y = 1,00 / 2,00', 'y = 0,50 V']));
  expect(d.tabelas.length).toBeGreaterThanOrEqual(4); // revisões, entradas, resultados, anexo
  expect(Object.keys(d.arquivos).filter((n) => n.startsWith('word/media/'))).toHaveLength(1);
});

test('rodapé com título, revisão, versão do app e página X de Y', async () => {
  const { rodape } = await gerar();
  expect(rodape).toContain('Alimentador QGBT');
  expect(rodape).toContain('Revisão 01');
  expect(rodape).toContain(pacote.version);
  expect(rodape).toMatch(/>\s*PAGE\s*</);
  expect(rodape).toMatch(/>\s*NUMPAGES\s*</);
});

test('a tabela de revisões lista as emissões com data brasileira', async () => {
  const emissoes = [
    { revisao: '00', data: '2026-01-10', descricao: 'Emissão inicial', versaoApp: '0.0.9', resultados: [] },
    { revisao: '01', data: '2026-02-03', descricao: 'Ajuste', versaoApp: '0.1.0', resultados: [] },
  ];
  const d = await gerar(estudo({ emissoes }));
  expect(d.tabelas[0].slice(1)).toEqual([['00', '10/01/2026', 'Emissão inicial'], ['01', '03/02/2026', 'Ajuste']]);
  expect(d.corrido).toContain('03/02/2026');
});

test('campos vazios saem como [preencher] com realce amarelo', async () => {
  const d = await gerar(estudo({ art: ' ', cliente: '', local: '', responsavel: '', registro: '', emissoes: [] }), conteudo(),
    { ...PERFIL, responsavel: '' });
  for (const rotulo of ['Cliente', 'Local', 'ART', 'Nome', 'Registro profissional']) {
    expect(d.corrido).toContain(`${rotulo}: [preencher]`);
  }
  const realcados = [...d.documento.getElementsByTagName('w:highlight')]
    .filter((h) => h.getAttribute('w:val') === 'yellow')
    .map((h) => h.parentElement!.parentElement!.textContent);
  expect(realcados.length).toBeGreaterThanOrEqual(7); // inclusive o do anexo
  expect(new Set(realcados)).toEqual(new Set(['[preencher]']));
});

test('texto do usuário com &, <, quebra de linha, emoji e caracteres de controle não estraga o arquivo', async () => {
  const sujo = 'Açúcar & Cia <MS> "1" 😀';
  const d = await gerar(
    estudo({ cliente: `${sujo}\u0000\u000b\ud800`, nome: `Obra\u0007 ${sujo}` }),
    conteudo({ conclusao: `linha\u0001 um\r\nlinha <dois> & 😀` }),
  );
  expect(d.paragrafos.map((p) => p.texto)).toEqual(expect.arrayContaining(
    [`Cliente: ${sujo}`, 'linha um', 'linha <dois> & 😀'],
  ));
  for (const nome of Object.keys(d.arquivos).filter((n) => n.endsWith('.xml'))) {
    expect(d.texto(nome)).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800](?![\udc00-\udfff])/);
    d.xml(nome);
  }
});

test('o logotipo entra na capa mantendo as proporções', async () => {
  const d = await gerar(estudo(), conteudo({ graficos: [] }), { ...PERFIL, logotipo: `data:image/png;base64,${PNG}` });
  const extensao = d.documento.getElementsByTagName('wp:extent')[0];
  expect(Number(extensao.getAttribute('cx')) / Number(extensao.getAttribute('cy'))).toBeCloseTo(2, 2);
});

test.each([
  ['a\\b/c:d*e?f"g<h>i|j', '01', 'a-b-c-d-e-f-g-h-i-j_R01.docx'],
  ['  .Obra Açúcar & Cia. ', '00', 'Obra Açúcar & Cia_R00.docx'],
  ['', '00', 'estudo_R00.docx'],
  ['CON', '00', '_CON_R00.docx'],
  ['x\u0000\ny', ' 2/A. ', 'x--y_R2-A.docx'],
])('nome do arquivo de %j', (nome, revisao, esperado) => {
  expect(nomeArquivo(estudo({ nome, revisao }))).toBe(esperado);
});

test('nome longo é cortado sem partir um caractere', () => {
  const nome = nomeArquivo(estudo({ nome: '😀'.repeat(300), revisao: '9'.repeat(300) }));
  expect(nome.length).toBeLessThanOrEqual(200);
  expect(nome).not.toMatch(/\p{Surrogate}/u);
});

test('nenhuma coluna fica mais estreita que a maior palavra, e a tabela ocupa a largura da página', async () => {
  const nome = 'Alimentador principal do quadro de distribuição da casa de bombas';
  const colunas = ['Resultado', nome, nome, nome, nome];
  const d = await gerar(estudo(), conteudo({
    resultados: [{ titulo: 'R', colunas, linhas: [['Comprimento máximo', '1 m', '1 m', '1 m', '1 m']] }],
  }));
  const larguras = [...d.documento.getElementsByTagName('w:tblGrid')]
    .map((g) => [...g.children].map((c) => Number(c.getAttribute('w:w'))));
  for (const l of larguras) expect(l.reduce((a, b) => a + b, 0)).toBe(11906 - 2 * 1417);
  expect(larguras[2][0]).toBeGreaterThanOrEqual(1400);
});

const dataUrl = (tipo: string, bytes: number[]) => `data:image/${tipo};base64,${btoa(String.fromCharCode(...bytes))}`;

test('logotipo JPEG também mantém as proporções', async () => {
  // Só os cabeçalhos: início, um segmento qualquer e o quadro de 200 x 100.
  const jpeg = dataUrl('jpeg', [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc2, 0, 11, 8, 0, 100, 0, 200, 1, 1, 0x11, 0]);
  const d = await gerar(estudo(), conteudo({ graficos: [] }), { ...PERFIL, logotipo: jpeg });
  const extensao = d.documento.getElementsByTagName('wp:extent')[0];
  expect(Number(extensao.getAttribute('cx')) / Number(extensao.getAttribute('cy'))).toBeCloseTo(2, 2);
});

test.each([
  ['png', [0x89, 0x50, 0x4e, 0x47]], ['jpeg', [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0]],
])('logotipo %s cortado é recusado em vez de estragar o documento', async (tipo, bytes) => {
  await expect(gerar(estudo(), conteudo(), { ...PERFIL, logotipo: dataUrl(tipo, bytes) }))
    .rejects.toThrow('Não foi possível ler uma imagem');
});

test('a revisão sai normalizada na capa, na tabela e no rodapé, também em registros antigos', async () => {
  const d = await gerar(estudo({ revisao: ' R01', emissoes: [
    { revisao: 'r00', data: '2026-01-10', descricao: 'a', versaoApp: '1', resultados: [] },
    { revisao: '01 ', data: '2026-02-10', descricao: 'b', versaoApp: '1', resultados: [] },
  ] }));
  expect(d.tabelas[0].slice(1).map((l) => l[0])).toEqual(['00', '01']);
  expect(d.corrido).toContain('Revisão: 01');
  expect(d.corrido).toContain('10/02/2026');
  expect(d.rodape).toContain('Revisão 01 ');
});

test('percentual sem espaço na equação, "Nome:" no responsável e colunas pedidas pelo módulo', async () => {
  const d = await gerar(estudo(), conteudo({
    memoria: [{ titulo: 'A', verificacao: 'v', passos: [
      { titulo: 'P', formula: 'q = a', substituicao: 'q = 1', valor: 1.5, unidade: '%' }] }],
    anexos: [{ titulo: 'X', colunas: ['Item', 'Um dado bem mais comprido que o nome da coluna'], linhas: [], proporcoes: [1, 1] }],
  }));
  expect(d.equacoes).toContain('q = 1,50%');
  expect(d.corrido).toContain('Nome: Responsável');
  expect(d.corrido).not.toContain('Responsável técnico: ');
  const grades = [...d.documento.getElementsByTagName('w:tblGrid')]
    .map((g) => [...g.children].map((c) => Number(c.getAttribute('w:w'))));
  const [a, b] = grades.at(-1)!;
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
});

test('bloco de imagem em página deitada: na largura da página, sem distorção, com texto alternativo e legenda', async () => {
  const d = abrirDocx(await gerarWord({
    titulo: 'T', objetivo: 'O', normas: [], premissas: [], conclusao: 'C', anexos: [],
    secoes: [
      { titulo: 'Desenho', deitada: true, blocos: [{ imagem: { bytes: png(), nome: 'Primeiro' } }, { imagem: { bytes: png(), nome: 'Segundo' } }] },
      { titulo: 'Depois', blocos: [{ texto: 'x' }] },
    ],
  }, estudo(), PERFIL));
  const { texto, paragrafos } = await d;
  const xml = texto('word/document.xml');
  // 4×2 pixels em 971 px de largura (257 mm), em EMU.
  const tamanhos = [...xml.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  expect(tamanhos).toEqual([[971 * 9525, 486 * 9525], [971 * 9525, 486 * 9525]]);
  expect(xml).toContain('descr="Primeiro"');
  expect(paragrafos.filter((p) => p.estilo === 'Legenda').map((p) => p.texto))
    .toEqual(['Figura 1 – Primeiro', 'Figura 2 – Segundo']);
  const orientacoes = [...xml.matchAll(/<w:sectPr.*?<\/w:sectPr>/gs)].map((s) => s[0].includes('w:orient="landscape"'));
  expect(orientacoes).toEqual([false, true, false]);
});
