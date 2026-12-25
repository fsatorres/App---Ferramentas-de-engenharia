// Circuitos colados do Excel: texto separado por tabulação, uma linha por circuito. Célula desconhecida recusa a
// linha; o cabo e a instalação vêm do circuito-modelo.
import { lerNumero, numeroAmbiguo } from '../../nucleo/numeros';
import { semCaixa } from '../../nucleo/nomes';
import { novoCircuito, type Circuito, type Fase, type Projeto } from './projeto';
import { ROTULOS_DE_CARGA, type TipoCarga } from './tiposDeCarga';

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

const DO_CABECALHO = new Set([
  ...COLUNAS, 'Nº', 'N°', 'No', 'Nome', 'Uso', 'Tipo', 'Qtd', 'Potência', 'Fator de potência', 'Fase', 'Comprimento',
  'Compr. (m)',
].map(chave));
// Três nomes de coluna não aparecem numa linha de dados; com dois, a linha inteira tem de ser de nomes.
function ehCabecalho(celulas: string[]): boolean {
  const cheias = celulas.filter(Boolean);
  const nomes = cheias.filter((c) => DO_CABECALHO.has(chave(c))).length;
  return nomes >= 3 || (nomes === 2 && cheias.length === 2);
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

function circuitoDaLinha(celulas: string[], modelo: Circuito): Dados {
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

  const { trecho } = modelo;
  return {
    numero: nro, nome, uso: uso ? USOS[chave(uso)] : doTipo === 'iluminacao' ? 'iluminacao' : 'forca', fases: ligadas,
    comNeutro: true,
    cargas: [{
      id: crypto.randomUUID(), descricao: nome, tipo: doTipo, quantidade: unidades, potencia: watts, unidade: 'W', fp: fator,
      reserva: false,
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
  return separarColagem(texto).flatMap((brutas, i): LinhaColada[] => {
    const celulas = brutas.map((c) => c.replace(/\s+/g, ' ').trim());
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
