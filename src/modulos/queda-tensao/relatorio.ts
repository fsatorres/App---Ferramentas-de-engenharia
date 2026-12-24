import type { Cenario, Estudo } from '../../estudos/tipos';
import { formatar, paraCampo } from '../../nucleo/numeros';
import { semIlegais } from '../../nucleo/nomes';
import type { Cabo } from '../../nucleo/tipos';
import type { ConteudoRelatorio, Tabela } from '../../relatorio/modelo';
import { ALFA, calcular, menorSecaoDaFamilia, type Entrada, type Resultado, type Sistema } from './calculo';
import * as formato from './formato';

// Miolo do relatório de queda de tensão. Nenhuma conta é feita aqui: tudo vem de `calcular`.

const VAZIO = '[preencher]';
const SISTEMAS: Record<Sistema, string> = {
  tri: 'Trifásico', bi: 'Bifásico (fase-fase)', mono: 'Monofásico', cc: 'CC',
};
const MATERIAIS = { cobre: 'Cobre', aluminio: 'Alumínio' };

export const OBJETIVO_SUGERIDO =
  'Verificar a queda de tensão em baixa tensão dos circuitos descritos neste relatório e compará-la com os limites adotados.';

type Calculado = {
  cenario: Cenario; nome: string; numero: number; entrada: Entrada; resultado: Resultado;
  confunde: boolean; // os nomes do estudo não bastam para dizer de qual cenário se fala
  citado: string; // como o texto corrido chama este cenário
};

// Há um rótulo "Cenário N" fora da posição N: um número solto apontaria para o cenário errado.
const numerosTrocados = (calculos: Calculado[]) => calculos.some(({ nome, numero }) =>
  (formato.numeroNoRotulo(nome) ?? numero) !== numero);

// Um cenário incompleto bloqueia a emissão, e a mensagem o nomeia.
export function calcularCenarios(e: Estudo): Calculado[] {
  const nomes = formato.nomesDosCenarios(e.cenarios);
  const confunde = formato.nomesConfundem(e.cenarios);
  return e.cenarios.map((cenario, i) => {
    const { entrada } = cenario;
    const nome = nomes[i];
    const saida = entrada ? calcular(entrada) : null;
    if (!entrada || !saida?.ok) {
      const motivo = saida && !saida.ok ? ` ${saida.erros[0].mensagem}` : '';
      throw new Error(`O ${formato.citarCenario(nome)} está incompleto e impede o relatório.${motivo}`);
    }
    const citado = confunde ? `${i + 1} – ${nome}` : nome;
    return { cenario, nome, numero: i + 1, entrada, resultado: saida.resultado, confunde, citado };
  });
}

function frase({ nome, citado, confunde, entrada, resultado }: Calculado): string {
  const grandeza = resultado.quedaV < 0 ? 'elevação' : 'queda';
  const sujeito = !formato.jaDizCenario(nome) ? `No cenário ${citado}` : `${confunde ? 'Em' : 'No'} ${citado}`;
  const inicio = `${sujeito}, a ${grandeza} de tensão calculada é de `
    + formato.quedaDe(resultado.quedaPct, entrada.limitePct);
  // Com o limite em 100% ou mais, "dentro do limite" e "não atende" se contradiriam.
  if (resultado.tensaoCarga <= 0) return `${inicio}, e a tensão na carga é nula ou negativa.`;
  return `${inicio}, ${resultado.atendeQueda ? 'inferior ou igual' : 'superior'} ao limite adotado de `
    + `${formato.limite(entrada.limitePct)}.`;
}

// Vazio enquanto houver cenário incompleto.
export function conclusaoSugerida(e: Estudo): string {
  try {
    return calcularCenarios(e).map(frase).join('\n');
  } catch {
    return '';
  }
}

// O que um texto sobre o estudo pode citar: se mudar, o texto precisa ser conferido.
export function resumoDosResultados(e: Estudo): string {
  try {
    return JSON.stringify(calcularCenarios(e).map(({ nome, entrada, resultado: { passos: _, ...valores } }) =>
      [nome, entrada.limitePct, valores]));
  } catch {
    return '';
  }
}

const enumerar = (itens: (string | number)[]) =>
  (itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : String(itens[0]));

// Valores distintos, cada um com os cenários em que aparece: pelo número ou, se ele confunde, pelo rótulo
// (com a posição junto quando o próprio rótulo não basta).
function porCenario(calculos: Calculado[], texto: (c: Calculado) => string): string[] {
  const grupos = new Map<string, Calculado[]>();
  for (const c of calculos) {
    const chave = texto(c);
    grupos.set(chave, [...(grupos.get(chave) ?? []), c]);
  }
  const trocados = numerosTrocados(calculos);
  const palavra = (quantos: number) => (quantos > 1 ? 'cenários' : 'cenário');
  return [...grupos].map(([chave, grupo]) => {
    if (!trocados && !grupo[0].confunde) {
      return `${chave} (${palavra(grupo.length)} ${enumerar(grupo.map((c) => c.numero))})`;
    }
    const rotulos = enumerar(grupo.map((c) => `“${c.citado}”`));
    const todosDizem = grupo.every((c) => formato.jaDizCenario(c.nome));
    return `${chave} (${todosDizem ? '' : `${palavra(grupo.length)} `}${rotulos})`;
  });
}

// Nos títulos de tabela o número acompanha o nome; quem não tem nome já se chama pelo número,
// a não ser que os números estejam trocados.
const numerado = ({ cenario, nome, numero, confunde }: Calculado, trocados: boolean) =>
  (trocados || confunde || semIlegais(cenario.nome).trim() ? `${numero} – ${nome}` : nome);

const normas = (calculos: Calculado[]) => [
  ...porCenario(calculos, ({ entrada }) =>
    `Limite de queda de tensão adotado: ${formato.limite(entrada.limitePct)} — ${entrada.limiteReferencia.trim() || VAZIO}`),
  ...porCenario(calculos, ({ entrada }) => `Dados do cabo: ${entrada.cabo.fonte.trim() || VAZIO}`),
];

function premissas(calculos: Calculado[]): string[] {
  const algum = (teste: (e: Entrada) => boolean) => calculos.some((c) => teste(c.entrada));
  const ca = algum((e) => e.sistema !== 'cc');
  const alfas = (['cobre', 'aluminio'] as const)
    .filter((m) => algum((e) => e.cabo.material === m))
    .map((m) => `${formatar(ALFA[m], 5)} por °C (${MATERIAIS[m].toLowerCase()})`);
  return [
    ...porCenario(calculos, ({ entrada }) => `Temperatura do condutor: ${paraCampo(entrada.tempCondutor)} °C`),
    'A resistência do cabo é corrigida da temperatura de referência para a do condutor, com o coeficiente '
      + `${alfas.join(' e ')}, referido a 20 °C.`,
    ca && 'Em corrente alternada, a queda é calculada pela fórmula aproximada, com R·cos φ + X·sen φ; '
      + 'φ é positivo para carga indutiva e negativo para capacitiva.',
    ca && 'A reatância X é usada como informada para o cabo.',
    algum((e) => e.sistema === 'tri') && 'Circuitos trifásicos considerados equilibrados.',
    algum((e) => e.sistema === 'bi') && 'Circuitos bifásicos considerados entre fases, sem neutro carregado.',
    algum((e) => e.sistema === 'cc')
      && 'Em corrente contínua, considera-se apenas a resistência dos condutores de ida e volta.',
    algum((e) => e.condutoresPorFase > 1)
      && 'Com condutores em paralelo, a corrente se divide igualmente entre eles.',
    'A queda percentual é referida à tensão nominal informada.',
  ].filter((t): t is string => typeof t === 'string');
}

// Uma coluna por cenário: cabem os quatro com nomes longos.
function comparativa(titulo: string, primeira: string, calculos: Calculado[],
  linhas: [string, (c: Calculado) => string][]): Tabela {
  return {
    titulo,
    colunas: [primeira, ...calculos.map((c) => numerado(c, numerosTrocados(calculos)))],
    linhas: linhas.map(([nome, valor]) => [nome, ...calculos.map(valor)]),
  };
}

const dados = (calculos: Calculado[]) => comparativa('Dados de entrada', 'Dado', calculos, [
  ['Sistema', ({ entrada }) => SISTEMAS[entrada.sistema]],
  ['Tensão', ({ entrada }) => `${paraCampo(entrada.tensao)} V`],
  ['Carga', ({ entrada: { carga } }) =>
    (carga.tipo === 'corrente' ? `${paraCampo(carga.a)} A` : formato.watts(carga.w))],
  ['Rendimento', ({ entrada: { carga } }) => (carga.tipo === 'potencia' ? paraCampo(carga.rendimento) : '—')],
  ['Fator de potência', ({ entrada }) =>
    (entrada.sistema === 'cc' ? '—' : `${paraCampo(entrada.fp)} (carga ${entrada.natureza})`)],
  ['Comprimento', ({ entrada }) => `${paraCampo(entrada.comprimento)} m`],
  ['Cabo', ({ entrada }) => entrada.cabo.nome],
  ['Seção', ({ entrada }) => `${paraCampo(entrada.cabo.secao)} mm²`],
  ['Condutores por fase', ({ entrada }) => paraCampo(entrada.condutoresPorFase)],
  ['Temperatura do condutor', ({ entrada }) => `${paraCampo(entrada.tempCondutor)} °C`],
  ['Limite de queda', ({ entrada }) => formato.limite(entrada.limitePct)],
]);

function menorSecao(entrada: Entrada, catalogo: Cabo[]): string {
  const menor = menorSecaoDaFamilia(entrada, catalogo);
  if (menor === undefined) return 'não avaliada';
  return menor ? `${paraCampo(menor.secao)} mm²` : 'nenhuma da família atende';
}

const resultados = (calculos: Calculado[], catalogo: Cabo[]) =>
  comparativa('Comparação dos cenários', 'Resultado', calculos, [
    ['Corrente', ({ resultado }) => formato.amperes(resultado.corrente)],
    ['Queda de tensão (V)', ({ resultado }) => formato.quedaV(resultado)],
    ['Queda de tensão (%)', ({ entrada, resultado }) => formato.quedaPct(resultado, entrada.limitePct)],
    ['Tensão na carga', ({ resultado }) => formato.volts(resultado.tensaoCarga)],
    ['Comprimento máximo', ({ resultado }) =>
      (resultado.comprimentoMax === null ? 'não se aplica' : formato.metros(resultado.comprimentoMax))],
    ['Limite adotado', ({ entrada }) => formato.limite(entrada.limitePct)],
    ['Situação', ({ resultado }) => formato.situacao(resultado)],
    ['Menor seção (só queda de tensão)', ({ entrada }) => menorSecao(entrada, catalogo)],
  ]);

function verificacao({ entrada, resultado }: Calculado): string {
  const grandeza = resultado.quedaV < 0 ? 'elevação' : 'queda';
  // Com ampacidade, a frase da queda não pode levar a situação geral como se fosse a dela.
  const situacao = resultado.ampacidade
    ? `Situação da queda de tensão: ${formato.veredito(resultado.atendeQueda)}. Situação geral: ${formato.situacao(resultado)}.`
    : `Situação: ${formato.situacao(resultado)}.`;
  return `Verificação: ${grandeza} calculada de ${formato.quedaDe(resultado.quedaPct, entrada.limitePct)}; limite adotado de `
    + `${formato.limite(entrada.limitePct)} (${entrada.limiteReferencia.trim() || VAZIO}). `
    + situacao;
}

function anexo(calculo: Calculado, trocados: boolean): Tabela {
  const { entrada } = calculo;
  const { cabo } = entrada;
  // Em CC, o X não digitado num cabo manual foi gravado como zero.
  const semX = entrada.sistema === 'cc' && cabo.id === 'manual' && cabo.x === 0;
  return {
    titulo: trocados || (calculo.confunde && formato.jaDizCenario(calculo.nome)) ? `Cabo: ${numerado(calculo, trocados)}`
      : formato.jaDizCenario(calculo.nome) ? `Cabo do ${calculo.nome}` : `Cabo do cenário ${numerado(calculo, trocados)}`,
    colunas: ['Item', 'Dado'],
    proporcoes: [1, 1],
    linhas: [
      ['Cabo', cabo.nome],
      ['Origem', cabo.origem || 'não informada'],
      ['Material', MATERIAIS[cabo.material]],
      ['Isolação', cabo.isolacao || 'não informada'],
      ['Arranjo', cabo.arranjo || 'não informado'],
      ['Seção', `${paraCampo(cabo.secao)} mm²`],
      ['Resistência (R)', `${paraCampo(cabo.r)} Ω/km`],
      ['Temperatura de referência de R', `${paraCampo(cabo.tempRef)} °C`],
      ['Reatância (X)', semX ? 'não informada (não entra no cálculo em CC)' : `${paraCampo(cabo.x)} Ω/km`],
      ['Fonte', cabo.fonte.trim() || VAZIO],
    ],
  };
}

// `catalogo` só serve para a menor seção; sem ele, ela sai como não avaliada.
export function montarConteudo(
  e: Estudo, graficos: ConteudoRelatorio['graficos'], catalogo: Cabo[] = [],
): ConteudoRelatorio {
  const calculos = calcularCenarios(e);
  const trocados = numerosTrocados(calculos);
  const escrito = e.textos.conclusao.trim();
  const conclusao = escrito || calculos.map(frase).join('\n');
  return {
    titulo: 'Queda de tensão em baixa tensão',
    objetivo: e.textos.objetivo.trim() || OBJETIVO_SUGERIDO,
    normas: normas(calculos),
    premissas: premissas(calculos),
    dados: [dados(calculos)],
    memoria: calculos.map((c) => ({
      titulo: trocados || c.confunde ? numerado(c, trocados) : c.nome,
      passos: c.resultado.passos, verificacao: verificacao(c),
    })),
    resultados: [resultados(calculos, catalogo)],
    graficos,
    // O aviso acompanha a conclusão, escrita ou sugerida.
    conclusao: conclusao.includes(formato.AVISO_CONCLUSAO) ? conclusao : `${conclusao}\n${formato.AVISO_CONCLUSAO}`,
    anexos: calculos.map((c) => anexo(c, trocados)),
  };
}
