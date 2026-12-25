// Circuitos colados do Excel: texto separado por tabulação, uma linha por circuito. Célula desconhecida recusa a
// linha; o cabo e a instalação vêm do circuito-modelo.
import { lerNumero, numeroAmbiguo } from '../../nucleo/numeros';
import { semCaixa } from '../../nucleo/nomes';
import { novoCircuito, type Circuito, type Fase, type Projeto } from './projeto';
import { eMotor, ROTULOS_DE_CARGA, type TipoCarga } from './tiposDeCarga';

type Dados = Omit<Circuito, 'id' | 'quadroId'>;
export type LinhaColada = { linha: number; ok: true; circuito: Dados } | { linha: number; ok: false; motivo: string };

export const COLUNAS = [
  'Número', 'Descrição', 'Uso (I ou F)', 'Tipo de carga', 'Quantidade', 'Potência (W)', 'FP', 'Fases', 'Eletroduto',
  'Comprimento (m)',
];
export const CABECALHO = COLUNAS.join('\t');

// O Excel põe entre aspas a célula com quebra de linha ou tabulação, e dobra as aspas de dentro. Aspas que não
// fecham a célula desse jeito são texto comum.
export function separarColagem(texto: string): string[][] {
  const entreAspas = /"((?:[^"]|"")*)"(?=[\t\r\n]|$)/y;
  const simples = /[^\t\r\n]*/y;
  const linhas: string[][] = [[]];
  const corpo = texto.replace(/(\r\n|\r|\n)$/, ''); // o Excel termina a cópia com uma quebra
  let i = 0;
  for (;;) {
    entreAspas.lastIndex = simples.lastIndex = i;
    const aspas = entreAspas.exec(corpo);
    linhas.at(-1)!.push(aspas ? aspas[1].replaceAll('""', '"') : simples.exec(corpo)![0]);
    i = aspas ? entreAspas.lastIndex : simples.lastIndex;
    if (i >= corpo.length) return linhas;
    if (corpo[i] !== '\t') linhas.push([]);
    i += corpo.startsWith('\r\n', i) ? 2 : 1;
  }
}

const chave = (texto: string) => semCaixa(texto).trim();

// Os nomes aceitos em cada posição, sem a unidade.
const NOMES_DE_COLUNA = [
  ['Número', 'Nº', 'N°', 'No'], ['Descrição', 'Nome'], ['Uso'], ['Tipo de carga', 'Tipo'], ['Quantidade', 'Qtd', 'Qtde'],
  ['Potência', 'Pot'], ['FP', 'Fator de potência'], ['Fases', 'Fase'], ['Eletroduto'], ['Comprimento', 'Compr', 'Distância'],
].map((nomes) => nomes.map(chave));
// As colunas com unidade: só W e m servem, porque nada é convertido.
const CERTAS: Record<number, RegExp> = { 5: /^(w|watts?)$/, 9: /^(m|metros?)$/ };
const ERRADAS: Record<number, RegExp> = {
  5: /^(kw|mw|va|kva|mva|cv|hp|btu|quilowatts?|kilowatts?)$/,
  9: /^(cm|mm|km|ft|pes|pol|centimetros?|milimetros?|quilometros?)$/,
};
const COM_UNIDADE = [5, 9];
const ehUnidade = (palavra: string) => COM_UNIDADE.some((i) => CERTAS[i].test(palavra) || ERRADAS[i].test(palavra));

const palavras = (texto: string) => chave(texto).split(/[^a-z0-9°º]+/).filter(Boolean);
// A posição da coluna que o texto nomeia, com ou sem unidade e observação entre parênteses; -1: nenhuma.
function colunaDe(texto: string): number {
  const nome = palavras(texto.replace(/\(.*?\)|\[.*?\]/g, ' ')).filter((p) => !ehUnidade(p) && p !== 'em').join(' ');
  return NOMES_DE_COLUNA.findIndex((nomes) => nomes.includes(nome));
}
const unidadeErrada = (texto: string, coluna: number) => palavras(texto).some((p) => ERRADAS[coluna]?.test(p));
// Na coluna da unidade, entre parênteses ou colchetes só pode vir ela.
const parentesesErrados = (texto: string, coluna: number) => coluna in CERTAS
  && [...chave(texto).matchAll(/[([]([^)\]]*)/g)].some(([, dentro]) => !CERTAS[coluna].test(dentro.replace(/\s/g, '')));

// Três nomes de coluna não aparecem numa linha de dados. Sem número nenhum (uma linha de dados tem a potência), bastam
// dois, ou uma potência ou um comprimento noutra unidade.
function ehCabecalho(celulas: string[]): boolean {
  const cheias = celulas.filter(Boolean);
  const nomes = cheias.filter((c) => colunaDe(c) >= 0).length;
  return nomes >= 3 || (cheias.every((c) => lerNumero(c) === null)
    && (nomes === 2 || cheias.some((c) => COM_UNIDADE.some((i) => colunaDe(c) === i && unidadeErrada(c, i)))));
}

const celulasDe = (texto: string) => separarColagem(texto).map((l) => l.map((c) => c.replace(/\s+/g, ' ').trim()));

export type Conferencia = {
  temCabecalho: boolean;
  recusa: { linha: number; motivo: string } | null; // recusa a colagem inteira
  avisos: string[];
};

const naColuna = (posicao: number, veio: string, coluna = posicao) => `coluna ${posicao + 1}: veio “${veio}”, `
  + (coluna === posicao ? `esperado “${COLUNAS[coluna]}”` : `mas “${COLUNAS[coluna]}” é a coluna ${coluna + 1}`);

// “30 kVA” ou “5 cv” num título ou numa descrição é uma quantidade: não diz a unidade das colunas.
const semQuantidades = (texto: string) => texto.replace(/\d[\d.,/]*\s*\p{L}+/gu, ' ');

// Antes da primeira linha aceita, um cabeçalho não reconhecido ou uma linha de unidades: outra unidade na posição da
// potência ou do comprimento e, na linha sem número nenhum, em qualquer célula que não traga só uma quantidade.
function unidadesForaDoCabecalho(celulas: string[]): string[] {
  const semNumero = celulas.every((c) => lerNumero(c) === null && !numeroAmbiguo(c));
  return celulas.flatMap((c, posicao) => COM_UNIDADE.filter((coluna) => (posicao === coluna
    ? unidadeErrada(c, coluna) || (semNumero && parentesesErrados(c, coluna))
    : semNumero && unidadeErrada(semQuantidades(c), coluna))).map((coluna) => naColuna(posicao, c, coluna)));
}

function aceita(celulas: string[]): boolean {
  try {
    lerCelulas(celulas);
    return true;
  } catch (e) {
    if (!(e instanceof Recusa)) throw e;
    return false;
  }
}

// Cada nome do cabeçalho contra a coluna da posição dele. Nada é reordenado.
export function conferirCabecalho(texto: string): Conferencia {
  const saida: Conferencia = { temCabecalho: false, recusa: null, avisos: [] };
  let antesDaPrimeira = true;
  for (const [i, celulas] of celulasDe(texto).entries()) {
    if (!celulas.some(Boolean)) continue;
    let erradas: string[] = [];
    if (ehCabecalho(celulas)) {
      saida.temCabecalho = true;
      celulas.slice(0, COLUNAS.length).forEach((nome, posicao) => {
        if (!nome) return;
        const nomeada = colunaDe(nome);
        if (unidadeErrada(nome, posicao) || parentesesErrados(nome, posicao) || (nomeada >= 0 && nomeada !== posicao)) {
          erradas.push(naColuna(posicao, nome));
        } else if (nomeada < 0) {
          saida.avisos.push(
            `Cabeçalho, coluna ${posicao + 1}: “${nome}” não é conhecido e foi lido como “${COLUNAS[posicao]}”. Confira.`,
          );
        }
      });
    } else if (antesDaPrimeira) {
      if (aceita(celulas)) antesDaPrimeira = false;
      else erradas = unidadesForaDoCabecalho(celulas);
    }
    if (erradas.length && !saida.recusa) {
      saida.recusa = {
        linha: i + 1,
        motivo: `As colunas não conferem, e nada foi lido (${erradas.join('; ')}). Ajuste a planilha e cole de novo.`,
      };
    }
  }
  return saida;
}

const USOS: Record<string, Circuito['uso']> = { i: 'iluminacao', iluminacao: 'iluminacao', f: 'forca', forca: 'forca' };
const TIPOS = new Map(Object.entries(ROTULOS_DE_CARGA)
  .flatMap(([id, rotulo]) => [[chave(id), id], [chave(rotulo), id]] as [string, TipoCarga][]));

function lerFases(texto: string): Fase[] | null {
  const letras = [...texto.toUpperCase().replace(/[\s/,;+-]/g, '')].sort();
  return letras.length && new Set(letras).size === letras.length && letras.every((f) => 'ABC'.includes(f))
    ? letras as Fase[] : null;
}

class Recusa extends Error {}

// Número de uma célula preenchida, dentro do que a coluna aceita.
function numero(coluna: string, texto: string, serve: (v: number) => boolean, pede: string): number {
  if (!texto) throw new Recusa(`${coluna}: preencha com ${pede}.`);
  if (numeroAmbiguo(texto)) {
    throw new Recusa(`${coluna}: “${texto}” é ambíguo. Escreva sem o ponto de milhar, ou com vírgula nos decimais.`);
  }
  const valor = lerNumero(texto);
  if (valor === null || !serve(valor)) throw new Recusa(`${coluna}: “${texto}” não serve. Informe ${pede}.`);
  return valor;
}

// Os valores de uma linha, ou a recusa dela.
function lerCelulas(celulas: string[]) {
  const [nro, nome, uso, tipo, quantidade, potencia, fp, fases, eletroduto, comprimento] =
    COLUNAS.map((_, i) => celulas[i] ?? '');
  if (celulas.slice(COLUNAS.length).some(Boolean)) {
    throw new Recusa(`Há colunas a mais: são ${COLUNAS.length}, na ordem do cabeçalho.`);
  }
  if (!nro) throw new Recusa('Número: informe o número do circuito.');
  const doTipo = TIPOS.get(chave(tipo));
  if (!doTipo) {
    throw new Recusa(`Tipo de carga: ${tipo ? `“${tipo}” não é conhecido` : 'em branco'}. `
      + `Use um destes: ${Object.values(ROTULOS_DE_CARGA).join('; ')}.`);
  }
  if (uso && !Object.hasOwn(USOS, chave(uso))) {
    throw new Recusa(`Uso: “${uso}” não é conhecido. Use I ou F (Iluminação ou Força).`);
  }
  const unidades = quantidade
    ? numero('Quantidade', quantidade, (v) => Number.isInteger(v) && v >= 1, 'um inteiro a partir de 1') : 1;
  const watts = numero('Potência', potencia, (v) => v > 0, 'a potência em W, maior que zero');
  const fator = numero('FP', fp, (v) => v > 0 && v <= 1, 'o fator de potência, maior que 0 e até 1');
  const ligadas = lerFases(fases);
  if (!ligadas) {
    throw new Recusa(`Fases: ${fases ? `“${fases}” não é conhecido` : 'em branco'}. Use A, B, C, AB, BC, CA, AC ou ABC.`);
  }
  const metros = comprimento
    ? numero('Comprimento', comprimento, (v) => v > 0, 'o comprimento em metros, maior que zero') : null;
  return { nro, nome, uso, doTipo, unidades, watts, fator, ligadas, eletroduto, metros };
}

function circuitoDaLinha(celulas: string[], modelo: Circuito): Dados {
  const { nro, nome, uso, doTipo, unidades, watts, fator, ligadas, eletroduto, metros } = lerCelulas(celulas);
  const { trecho } = modelo;
  return {
    numero: nro, nome, uso: uso ? USOS[chave(uso)] : doTipo === 'iluminacao' ? 'iluminacao' : 'forca', fases: ligadas,
    comNeutro: true,
    cargas: [{
      id: crypto.randomUUID(), descricao: nome, tipo: doTipo, quantidade: unidades, potencia: watts, unidade: 'W', fp: fator,
      ...(eMotor(doTipo) && { rendimento: null }), reserva: false,
    }],
    trecho: {
      ...trecho, comprimento: metros, eletroduto, secao: null, disjuntor: null, condutoresPorFase: 1,
      paralelosConferidos: false, neutroReduzido: false,
      // Com o modelo num eletroduto com nome, o número guardado por baixo não vale para outro circuito.
      circuitosInformados: trecho.eletroduto.trim() ? null : trecho.circuitosInformados,
      instalacao: { ...trecho.instalacao, ...(eletroduto && { agrupamento: 'feixe' }) },
    },
  };
}

// `linha` é a do texto colado, contando cabeçalho e vazias. Célula com quebra de linha não abre outra linha.
export function lerColagem(texto: string, modelo: Circuito): LinhaColada[] {
  const { recusa } = conferirCabecalho(texto);
  if (recusa) return [{ ...recusa, ok: false }];
  return celulasDe(texto).flatMap((celulas, i): LinhaColada[] => {
    if (!celulas.some(Boolean) || ehCabecalho(celulas)) return [];
    try {
      return [{ linha: i + 1, ok: true, circuito: circuitoDaLinha(celulas, modelo) }];
    } catch (e) {
      if (!(e instanceof Recusa)) throw e;
      return [{ linha: i + 1, ok: false, motivo: e.message }];
    }
  });
}

// O último circuito do quadro; `proprio` false: o quadro não tem circuito, e vale o de um circuito novo.
export function modeloDoQuadro(p: Projeto, quadroId: string): { modelo: Circuito; proprio: boolean } {
  const ultimo = p.circuitos.findLast((c) => c.quadroId === quadroId);
  return { modelo: ultimo ?? novoCircuito(p, quadroId), proprio: Boolean(ultimo) };
}

// Os números colados que o quadro já tem, ou que vêm mais de uma vez.
export function numerosRepetidos(p: Projeto, quadroId: string, linhas: LinhaColada[]): string[] {
  const vistos = new Set(p.circuitos.filter((c) => c.quadroId === quadroId).map((c) => c.numero.trim()));
  const repetidos = new Set<string>();
  for (const l of linhas) {
    if (!l.ok) continue;
    if (vistos.has(l.circuito.numero)) repetidos.add(l.circuito.numero);
    vistos.add(l.circuito.numero);
  }
  return [...repetidos];
}
