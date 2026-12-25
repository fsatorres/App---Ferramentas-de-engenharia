import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, ImageRun, Math as Equacao, MathRun, Packer,
  PageNumber, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableLayoutType, TableOfContents, TableRow, TextRun, WidthType,
  type FileChild, type MathComponent,
} from 'docx';
import type { Estudo, Perfil } from '../estudos/tipos';
import { nomeSeguro, normalizarRevisao, semIlegais } from '../nucleo/nomes';
import { numeroDoPasso, sufixoDaUnidade } from '../nucleo/numeros';
import type { Passo } from '../nucleo/tipos';
import { versaoApp } from '../nucleo/versao';
import { equacao } from './equacao';

// Modelo Word comum a todos os módulos: aqui não se sabe o que foi calculado.

// `proporcoes` fixa as larguras relativas; sem ela, seguem o texto. `compacta`: letra de 8 pt.
export type Tabela = { titulo: string; colunas: string[]; linhas: string[][]; proporcoes?: number[]; compacta?: boolean };
export type Memoria = { titulo: string; passos: Passo[]; verificacao: string }[];
type Comum = { titulo: string; objetivo: string; normas: string[]; premissas: string[]; conclusao: string; anexos: Tabela[] };
export type ConteudoRelatorio = Comum & {
  dados: Tabela[]; memoria: Memoria; resultados: Tabela[]; graficos: { legenda: string; png: Uint8Array }[];
};
export type Bloco = { subtitulo: string } | { texto: string } | { topicos: string[] } | { tabela: Tabela } | { memoria: Memoria }
  // Na largura da página, sem distorção; `nome` é a legenda e o texto alternativo.
  | { imagem: { bytes: Uint8Array; nome: string } };
export type Secao = { titulo: string; deitada?: boolean; blocos: Bloco[] };
// O miolo livre, entre as premissas e as conclusões; `deitada` põe a seção em página deitada.
export type ConteudoEmSecoes = Comum & { secoes: Secao[] };

const VAZIO = '[preencher]';
const APP = 'Ferramentas de Engenharia';
// Medidas em twips (1/1440 pol). A4 com margens de 2,5 cm.
const PAGINA = { width: 11906, height: 16838 };
const MARGEM = 1417;
const LARGURA = PAGINA.width - 2 * MARGEM;
// Página deitada, com margens de 2 cm para caberem as colunas.
const MARGEM_DEITADA = 1134;
const LARGURA_DEITADA = PAGINA.height - 2 * MARGEM_DEITADA;
// A mesma largura útil em pixels de 96 ppp, para as imagens.
const LARGURA_PX = Math.floor(LARGURA / 15);
// Altura máxima de um bloco de imagem: deitada, 145 mm, que cabem na página com o título da seção e a legenda.
const ALTURA_DEITADA_PX = 548;
const ALTURA_PX = 780;

export function nomeArquivo(e: Pick<Estudo, 'nome' | 'revisao'>): string {
  const revisao = nomeSeguro(normalizarRevisao(e.revisao), 20);
  return `${nomeSeguro(e.nome) || 'estudo'}_R${revisao}.docx`;
}

// --- Texto ---

function limpar<T>(valor: T): T {
  if (typeof valor === 'string') return semIlegais(valor).replace(/\r\n?/g, '\n') as T;
  if (valor instanceof Uint8Array || typeof valor !== 'object' || valor === null) return valor;
  if (Array.isArray(valor)) return valor.map(limpar) as T;
  return Object.fromEntries(Object.entries(valor).map(([nome, v]) => [nome, limpar(v)])) as T;
}

type Estilo = { bold?: boolean; size?: number; italics?: boolean; color?: string };

// "[preencher]" sai sempre realçado.
const trechos = (texto: string, estilo: Estilo = {}) =>
  texto.split(/(\[preencher\])/).filter(Boolean).map((t) =>
    new TextRun({ ...estilo, text: t, highlight: t === VAZIO ? 'yellow' : undefined }));

const ou = (texto: string) => texto.trim() || VAZIO;
const emLinha = (texto: string) => texto.replace(/\s*\n\s*/g, ' ');

type Opcoes = Omit<ConstructorParameters<typeof Paragraph>[0] & object, 'children' | 'text'>;

const paragrafo = (texto: string, opcoes: Opcoes = {}, estilo?: Estilo) =>
  new Paragraph({ ...opcoes, children: trechos(emLinha(texto), estilo) });

// Uma quebra de linha do usuário vira um parágrafo.
const paragrafos = (texto: string, opcoes: Opcoes = {}) =>
  ou(texto).split('\n').filter((l) => l.trim()).map((l) => paragrafo(l, opcoes));

const titulo = (texto: string, opcoes: Opcoes = {}) =>
  paragrafo(texto, { heading: HeadingLevel.HEADING_1, ...opcoes });

const subtitulo = (texto: string) => paragrafo(texto, { style: 'Rotulo', keepNext: true });

function data(iso: string): string {
  const [, ano, mes, dia] = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso) ?? [];
  return ano ? `${dia}/${mes}/${ano}` : iso;
}

// --- Imagens ---

const ILEGIVEL = 'Não foi possível ler uma imagem do relatório. Troque o logotipo por outro PNG ou JPEG.';

// Largura e altura de um PNG ou JPEG, pelo cabeçalho.
function dimensoes(b: Uint8Array): { tipo: 'png' | 'jpg'; largura: number; altura: number } {
  const u16 = (i: number) => (b[i] << 8) | b[i + 1];
  if (b[0] === 0x89 && b[1] === 0x50) {
    return { tipo: 'png', largura: u16(16) * 65536 + u16(18), altura: u16(20) * 65536 + u16(22) };
  }
  // JPEG: percorre os segmentos até o quadro (SOF).
  for (let i = 2; i + 8 < b.length;) {
    if (b[i] !== 0xff) break;
    const marca = b[i + 1];
    if (marca === 0xff) {
      i += 1;
      continue;
    }
    if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
      return { tipo: 'jpg', altura: u16(i + 5), largura: u16(i + 7) };
    }
    i += 2 + u16(i + 2);
  }
  throw new Error(ILEGIVEL);
}

// Cabe na caixa sem distorcer.
function imagem(bytes: Uint8Array, maxLargura: number, maxAltura: number, nome: string): ImageRun {
  const { tipo, largura, altura } = dimensoes(bytes);
  if (!(largura > 0 && altura > 0)) throw new Error(ILEGIVEL);
  const escala = Math.min(maxLargura / largura, maxAltura / altura);
  return new ImageRun({
    type: tipo, data: bytes,
    transformation: { width: Math.round(largura * escala), height: Math.round(altura * escala) },
    altText: { name: nome, title: nome, description: nome },
  });
}

const deDataUrl = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));

// --- Tabelas ---

// Colunas proporcionais ao texto mais longo, sem nenhuma mais estreita que a sua maior palavra.
const POR_LETRA = 110; // twips por letra no corpo das tabelas
const FOLGA = 220; // margens da célula

function larguras({ colunas, linhas, proporcoes }: Tabela, largura: number): number[] {
  if (proporcoes) {
    const soma = proporcoes.reduce((a, b) => a + b, 0);
    const fixas = proporcoes.map((p) => Math.floor((largura * p) / soma));
    fixas[fixas.length - 1] += largura - fixas.reduce((a, b) => a + b, 0);
    return fixas;
  }
  const textos = colunas.map((c, i) => [c, ...linhas.map((l) => l[i] ?? '')]);
  const minimos = textos.map((coluna) => FOLGA + POR_LETRA
    * Math.min(14, Math.max(...coluna.flatMap((t) => t.split(/\s+/)).map((p) => p.length))));
  const pesos = textos.map((coluna) => Math.min(34, Math.max(9, ...coluna.map((t) => t.length))));
  const total = pesos.reduce((a, b) => a + b, 0);
  const sobra = largura - minimos.reduce((a, b) => a + b, 0);
  const saida = minimos.map((m, i) => m + Math.floor((sobra * pesos[i]) / total));
  saida[saida.length - 1] += largura - saida.reduce((a, b) => a + b, 0);
  return saida;
}

function tabela(t: Tabela, numero: number, largura = LARGURA): FileChild[] {
  const colunas = larguras(t, largura);
  const letra = t.compacta ? { size: 16 } : {};
  const lado = t.compacta ? 60 : 100;
  const linha = (celulas: string[], cabecalho: boolean, ultima: boolean) => new TableRow({
    cantSplit: true,
    tableHeader: cabecalho,
    children: celulas.map((texto, i) => new TableCell({
      width: { size: colunas[i], type: WidthType.DXA },
      shading: cabecalho ? { type: ShadingType.CLEAR, color: 'auto', fill: 'D9D9D9' } : undefined,
      // Tabelas curtas ficam inteiras numa página.
      children: [paragrafo(texto, { style: 'Celula', keepNext: !ultima }, { bold: cabecalho, ...letra })],
    })),
  });
  const borda = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
  return [
    paragrafo(`Tabela ${numero} – ${t.titulo}`, { style: 'Legenda', keepNext: true }),
    new Table({
      width: { size: largura, type: WidthType.DXA },
      columnWidths: colunas,
      layout: TableLayoutType.FIXED,
      borders: { top: borda, bottom: borda, left: borda, right: borda, insideHorizontal: borda, insideVertical: borda },
      margins: { top: 40, bottom: 40, left: lado, right: lado },
      rows: [t.colunas, ...t.linhas].map((c, i) => linha(c, i === 0, i === t.linhas.length)),
    }),
  ];
}

// --- Partes ---

function capa(c: Comum, e: Estudo, perfil: Perfil, emissao: Estudo['emissoes'][number] | undefined): FileChild[] {
  const centro = { alignment: AlignmentType.CENTER };
  const logotipo = perfil.logotipo
    ? [new Paragraph({ ...centro, children: [imagem(deDataUrl(perfil.logotipo), 260, 120, 'Logotipo')] })]
    : [];
  const campo = (rotulo: string, valor: string) =>
    new Paragraph({ ...centro, spacing: { after: 160 }, children: [
      new TextRun({ text: `${rotulo}: `, bold: true }), ...trechos(emLinha(ou(valor))),
    ] });
  return [
    ...logotipo,
    paragrafo(c.titulo, { style: 'Title', ...centro, spacing: { before: perfil.logotipo ? 1200 : 3000, after: 400 } }),
    paragrafo(ou(e.nome), { ...centro, spacing: { after: 2400 } }, { size: 28 }),
    campo('Cliente', e.cliente),
    campo('Local', e.local),
    campo('Data', emissao ? data(emissao.data) : ''),
    campo('Revisão', e.revisao),
  ];
}

function revisoes(e: Estudo): FileChild[] {
  const ordem = new Intl.Collator('pt-BR', { numeric: true });
  const linhas = [...e.emissoes]
    .sort((a, b) => ordem.compare(a.revisao, b.revisao))
    .map((x) => [ou(x.revisao), ou(data(x.data)), ou(x.descricao)]);
  if (!e.emissoes.some((x) => x.revisao === e.revisao)) linhas.push([ou(e.revisao), VAZIO, VAZIO]);
  const t = { titulo: '', colunas: ['Revisão', 'Data', 'Descrição'], linhas };
  return [
    paragrafo('Revisões', { style: 'TituloSemNumero', pageBreakBefore: true }),
    tabela(t, 0)[1], // sem legenda
  ];
}

function memoria(secao: Memoria, numero: number): FileChild[] {
  return secao.flatMap(({ titulo: nome, passos, verificacao }, i) => [
    paragrafo(`${numero}.${i + 1} ${nome}`, { heading: HeadingLevel.HEADING_2 }),
    // O último passo vai junto da verificação.
    ...passos.flatMap((p, j) => passo(p, j === passos.length - 1)),
    ...paragrafos(verificacao),
  ]);
}

// Fórmula, substituição, resultado e referência, sem separar entre páginas.
function passo(p: Passo, ultimo: boolean): Paragraph[] {
  const linha = (componentes: MathComponent[], juntar: boolean) =>
    new Paragraph({ style: 'Formula', keepNext: juntar, children: [new Equacao({ children: componentes })] });
  // Um valor tirado de tabela não tem conta: a substituição já é o resultado.
  const deTabela = !p.formula.includes('=');
  const simbolo = p.formula.split('=')[0].trim();
  const resultado = [
    ...equacao(simbolo), new MathRun('='), new MathRun(numeroDoPasso(p)),
    new MathRun({ text: sufixoDaUnidade(p.unidade), normalText: true }),
  ];
  return [
    subtitulo(p.titulo),
    ...(deTabela ? [] : [linha(equacao(p.formula), true), linha(equacao(p.substituicao), true)]),
    linha(deTabela ? equacao(p.substituicao) : resultado, ultimo || p.referencia !== undefined),
    ...(p.referencia === undefined ? []
      : [paragrafo(`Referência: ${p.referencia}`, { style: 'Nota', keepNext: ultimo })]),
  ];
}

function responsavel(e: Estudo, perfil: Perfil): FileChild[] {
  const campo = (rotulo: string, valor: string) => paragrafo(`${rotulo}: ${ou(valor)}`, { keepNext: true });
  return [
    titulo('Responsável técnico'),
    campo('Nome', e.responsavel || perfil.responsavel),
    campo('Registro profissional', e.registro || perfil.registro),
    campo('ART', e.art),
    paragrafo('_______________________________________', { keepNext: true, spacing: { before: 1000, after: 0 } }),
    paragrafo('Assinatura'),
  ];
}

const ESTILOS = (() => {
  const titulo = (size: number, before: number) => ({
    run: { font: 'Calibri', size, bold: true, color: '1F1F1F' },
    paragraph: { spacing: { before, after: 160 }, keepNext: true, keepLines: true },
  });
  const estilo = (id: string, run: Estilo, paragraph: Opcoes = {}) => ({
    id, name: id, basedOn: 'Normal', quickFormat: true, run, paragraph,
  });
  return {
    default: {
      document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { after: 120 } } },
      title: titulo(40, 0),
      heading1: titulo(28, 360),
      heading2: titulo(24, 240),
    },
    paragraphStyles: [
      estilo('TituloSemNumero', { bold: true, size: 28 }, { spacing: { before: 240, after: 160 }, keepNext: true }),
      estilo('Rotulo', { bold: true }, { spacing: { before: 160, after: 60 } }),
      estilo('Formula', {}, { spacing: { after: 80 } }),
      estilo('Nota', { size: 18, color: '404040' }),
      estilo('Legenda', { size: 18, bold: true }, { spacing: { before: 200, after: 80 } }),
      estilo('Celula', { size: 19 }, { spacing: { after: 0 } }),
      { id: 'TOC1', name: 'toc 1', basedOn: 'Normal', next: 'Normal', paragraph: { spacing: { after: 40 } } },
      { id: 'TOC2', name: 'toc 2', basedOn: 'Normal', next: 'Normal',
        paragraph: { spacing: { after: 40 }, indent: { left: 440 } } },
    ],
  };
})();

// Duas formas de miolo; a assinatura da queda de tensão fica por último, que é a que os espiões dos testes leem.
export function gerarWord(conteudo: ConteudoEmSecoes, estudo: Estudo, dono: Perfil): Promise<Blob>;
export function gerarWord(conteudo: ConteudoRelatorio, estudo: Estudo, dono: Perfil): Promise<Blob>;
export async function gerarWord(
  conteudo: ConteudoRelatorio | ConteudoEmSecoes, estudo: Estudo, dono: Perfil,
): Promise<Blob> {
  const c = limpar(conteudo);
  const limpo = limpar(estudo);
  // A revisão aparece numa grafia só, inclusive nos registros antigos.
  const e = {
    ...limpo,
    revisao: normalizarRevisao(limpo.revisao),
    emissoes: limpo.emissoes.map((x) => ({ ...x, revisao: normalizarRevisao(x.revisao) })),
  } as Estudo;
  const perfil = limpar(dono);
  const emissao = e.emissoes.findLast((x) => x.revisao === e.revisao);

  let tabelas = 0;
  let figuras = 0;
  const figura = (png: Uint8Array, nome: string, maxLargura: number, maxAltura: number) => [
    new Paragraph({
      alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 200 },
      children: [imagem(png, maxLargura, maxAltura, nome)],
    }),
    paragrafo(`Figura ${++figuras} – ${nome}`, { style: 'Legenda', alignment: AlignmentType.CENTER }),
  ];
  const numeradas = (lista: Tabela[], largura?: number) => lista.flatMap((t) => tabela(t, ++tabelas, largura));
  const topicos = (lista: string[]) => (lista.length > 0 ? lista : [VAZIO])
    .map((t) => paragrafo(t, { bullet: { level: 0 }, spacing: { after: 60 } }));

  const bloco = (b: Bloco, numero: number, largura: number): FileChild[] => {
    if ('subtitulo' in b) return [subtitulo(b.subtitulo)];
    if ('texto' in b) return paragrafos(b.texto);
    if ('topicos' in b) return topicos(b.topicos);
    if ('tabela' in b) return numeradas([b.tabela], largura);
    if ('imagem' in b) {
      return figura(b.imagem.bytes, b.imagem.nome, Math.floor(largura / 15), largura === LARGURA ? ALTURA_PX : ALTURA_DEITADA_PX);
    }
    return memoria(b.memoria, numero);
  };

  // O miolo em trechos de mesma orientação, cada um numa seção do Word.
  const partes: { deitada: boolean; filhos: FileChild[] }[] = [{ deitada: false, filhos: [
    ...capa(c, e, perfil, emissao),
    ...revisoes(e),
    paragrafo('Sumário', { style: 'TituloSemNumero' }),
    new TableOfContents('Sumário', { hyperlink: true, headingStyleRange: '1-2' }),
    titulo('1 Objetivo', { pageBreakBefore: true }),
    ...paragrafos(c.objetivo),
    titulo('2 Normas e premissas'),
    subtitulo('Normas e referências'),
    ...topicos(c.normas),
    subtitulo('Premissas'),
    ...topicos(c.premissas),
  ] }];
  const acrescentar = (deitada: boolean, filhos: FileChild[]) => {
    const ultima = partes[partes.length - 1];
    if (ultima.deitada === deitada) ultima.filhos.push(...filhos);
    else partes.push({ deitada, filhos });
  };

  let conclusoes: number;
  if ('secoes' in c) {
    c.secoes.forEach((secao, i) => {
      const deitada = secao.deitada === true;
      const largura = deitada ? LARGURA_DEITADA : LARGURA;
      acrescentar(deitada, [titulo(`${i + 3} ${secao.titulo}`), ...secao.blocos.flatMap((b) => bloco(b, i + 3, largura))]);
    });
    conclusoes = c.secoes.length + 3;
  } else {
    acrescentar(false, [
      titulo('3 Dados de entrada'),
      ...numeradas(c.dados),
      titulo('4 Memória de cálculo'),
      ...memoria(c.memoria, 4),
      titulo('5 Resultados'),
      ...numeradas(c.resultados),
      ...c.graficos.flatMap(({ legenda, png }) => figura(png, legenda, LARGURA_PX, ALTURA_PX)),
    ]);
    conclusoes = 6;
  }
  acrescentar(false, [
    titulo(`${conclusoes} Conclusões`),
    ...paragrafos(c.conclusao),
    titulo(`${conclusoes + 1} Anexos`),
    ...numeradas(c.anexos),
    ...responsavel(e, perfil),
  ]);

  const linhaRodape = (children: TextRun[]) =>
    new Paragraph({ style: 'Nota', alignment: AlignmentType.CENTER, spacing: { after: 0 }, children });
  const rodape = () => new Footer({
    // Duas linhas: um título longo não quebra a numeração das páginas.
    children: [
      linhaRodape(trechos(emLinha(ou(e.nome)))),
      linhaRodape([
        ...trechos(`Revisão ${emLinha(ou(e.revisao))} · ${APP} ${emissao?.versaoApp ?? versaoApp}`),
        new TextRun({ children: [' · Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES] }),
      ]),
    ],
  });

  const documento = new Document({
    title: `${c.titulo} – ${e.nome}`,
    creator: e.responsavel || perfil.responsavel || APP,
    styles: ESTILOS,
    sections: partes.map(({ deitada, filhos }, i) => {
      const margem = deitada ? MARGEM_DEITADA : MARGEM;
      return {
        properties: {
          ...(i === 0 && { titlePage: true }), // a capa fica sem rodapé
          page: {
            size: deitada ? { ...PAGINA, orientation: PageOrientation.LANDSCAPE } : PAGINA,
            margin: { top: margem, right: margem, bottom: margem, left: margem },
          },
        },
        footers: { default: rodape(), ...(i === 0 && { first: new Footer({ children: [new Paragraph('')] }) }) },
        children: filhos,
      };
    }),
  });
  return Packer.toBlob(documento);
}
