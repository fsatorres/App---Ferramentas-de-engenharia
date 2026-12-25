import type { Cenario, DescricoesMetodos, EstudoQueda } from '../../estudos/tipos';
import { dado, formatar, paraCampo } from '../../nucleo/numeros';
import { semIlegais } from '../../nucleo/nomes';
import type { Cabo } from '../../nucleo/tipos';
import type { ConteudoRelatorio, Tabela } from '../../relatorio/modelo';
import { citar, classeDaIsolacao, doGuia, NORMA, numeroDaTabela, type Instalacao } from '../ampacidade/calculo';
import { METODOS } from '../ampacidade/metodos';
import {
  AGRUPAMENTOS, CARREGADOS, CLASSES, comCondicao, DISPOSICOES, DISTANCIAS, explicarVao, TIPOS_CABO,
} from '../ampacidade/rotulos';
import {
  ALFA, calcular, menorSecaoDaFamilia, secaoMinima, type Entrada, type Resultado, type Sistema,
} from './calculo';
import * as formato from './formato';

// Miolo do relatório de queda de tensão. Nenhuma conta é feita aqui: tudo vem de `calcular`.

const VAZIO = '[preencher]';
const SISTEMAS: Record<Sistema, string> = {
  tri: 'Trifásico', bi: 'Bifásico (fase-fase)', mono: 'Monofásico', cc: 'CC',
};
const MATERIAIS = { cobre: 'Cobre', aluminio: 'Alumínio' };

export const OBJETIVO_SUGERIDO =
  'Verificar a queda de tensão em baixa tensão dos circuitos descritos neste relatório e compará-la com os limites adotados.';

const OBJETIVO_COM_AMPACIDADE =
  'Verificar a queda de tensão e a ampacidade, em baixa tensão, dos circuitos descritos neste relatório, comparando a '
  + 'queda com os limites adotados e a corrente de projeto com a capacidade de condução dos condutores.';
const OBJETIVO_MISTO = `${OBJETIVO_SUGERIDO.slice(0, -1)}; nos cenários com a instalação informada, verificar também a `
  + 'ampacidade, comparando a corrente de projeto com a capacidade de condução dos condutores.';

export function objetivoSugerido(e: EstudoQueda): string {
  const com = e.cenarios.filter((c) => c.entrada?.instalacao).length;
  if (com === 0) return OBJETIVO_SUGERIDO;
  return com === e.cenarios.length ? OBJETIVO_COM_AMPACIDADE : OBJETIVO_MISTO;
}

type Calculado = {
  cenario: Cenario; nome: string; numero: number; entrada: Entrada; resultado: Resultado;
  confunde: boolean; // os nomes do estudo não bastam para dizer de qual cenário se fala
  citado: string; // como o texto corrido chama este cenário
};

// Há um rótulo "Cenário N" fora da posição N: um número solto apontaria para o cenário errado.
const numerosTrocados = (calculos: Calculado[]) => calculos.some(({ nome, numero }) =>
  (formato.numeroNoRotulo(nome) ?? numero) !== numero);

// Um cenário incompleto bloqueia a emissão, e a mensagem o nomeia.
export function calcularCenarios(e: EstudoQueda): Calculado[] {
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

const comAmpacidade = (calculos: Calculado[]) => calculos.some((c) => c.resultado.ampacidade);

// Seção mínima e o critério que a define; vazio quando o catálogo não tem a família do cabo.
function minima({ entrada, resultado }: Calculado, catalogo: Cabo[]): { secao: string; criterio: string } | { nenhuma: string } | null {
  const achada = secaoMinima(entrada, catalogo);
  if (!achada) return null;
  const elevacao = formato.temElevacao(resultado);
  if (!achada.cabo) return { nenhuma: formato.nenhumaSecao(achada, elevacao) };
  return { secao: formato.secaoIndicada(achada.cabo.secao, entrada.condutoresPorFase), criterio: formato.definida(achada, elevacao) };
}

const comNota = ({ entrada }: Calculado) => {
  const nota = formato.notaDosParalelos(entrada);
  return nota && `, com o agrupamento de ${nota}`;
};

// Uma frase por critério e a seção mínima; com `verificaAmpacidade`, algum cenário a verifica, e os outros dizem que não.
function conclusaoDe(c: Calculado, catalogo: Cabo[], verificaAmpacidade: boolean): string {
  const { corrente, ampacidade } = c.resultado;
  if (!ampacidade) return verificaAmpacidade ? `${frase(c)} A ampacidade não foi verificada.` : frase(c);
  const par = formato.parDeAmpacidade(corrente, ampacidade.iz);
  const m = minima(c, catalogo);
  return [
    frase(c),
    `A corrente de projeto, de ${par.corrente}, é ${ampacidade.atende ? 'inferior ou igual' : 'superior'} à capacidade de `
      + `condução corrigida, de ${par.capacidade}: ${ampacidade.atende ? 'atende' : 'não atende'} ao critério de ampacidade${comNota(c)}.`,
    ...(!m ? [] : ['nenhuma' in m ? m.nenhuma : `A seção mínima pelos dois critérios é de ${m.secao}, ${m.criterio}.`]),
  ].join(' ');
}

const rascunho = (calculos: Calculado[], catalogo: Cabo[]) =>
  calculos.map((c) => conclusaoDe(c, catalogo, comAmpacidade(calculos))).join('\n');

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

// Vazio enquanto houver cenário incompleto. `catalogo` só serve para a seção mínima.
export function conclusaoSugerida(e: EstudoQueda, catalogo: Cabo[] = []): string {
  try {
    return rascunho(calcularCenarios(e), catalogo);
  } catch {
    return '';
  }
}

// Para quem escreveu a conclusão antes de informar a instalação; vazio sem ampacidade ou com cenário incompleto.
export function avisoDaAmpacidade(e: EstudoQueda): string {
  try {
    const calculos = calcularCenarios(e);
    const citados = (teste: (c: Calculado) => boolean) => calculos.filter(teste).map((c) => formato.citarCenario(c.citado));
    const semInstalacao = citados((c) => !c.resultado.ampacidade);
    const verificados = calculos.length - semInstalacao.length;
    if (verificados === 0) return '';
    const falham = citados((c) => c.resultado.ampacidade?.atende === false);
    const daInstalacao = semInstalacao.length > 0 ? ' com a instalação informada' : '';
    const situacao = falham.length > 0 ? `${falham.length > 1 ? 'Não atendem' : 'Não atende'} a ela: ${enumerar(falham)}.`
      : verificados === 1 ? `O cenário${daInstalacao} atende a ela.`
        : `${daInstalacao ? 'Os' : 'Todos os'} cenários${daInstalacao} atendem a ela.`;
    const resto = semInstalacao.length === 0 ? ''
      : ` Sem a instalação, ${semInstalacao.length > 1 ? 'não verificados' : 'não verificado'}: ${enumerar(semInstalacao)}.`;
    return `A ampacidade agora é verificada. ${situacao}${resto}`;
  } catch {
    return '';
  }
}

// O que um texto sobre o estudo pode citar: se mudar, o texto precisa ser conferido.
export function resumoDosResultados(e: EstudoQueda, catalogo: Cabo[] = []): string {
  try {
    return JSON.stringify(calcularCenarios(e).map((c) => {
      const { nome, entrada, resultado: { passos: _, ...valores } } = c;
      return [nome, entrada.limitePct, valores, ...(entrada.instalacao ? [minima(c, catalogo)] : [])];
    }));
  } catch {
    return '';
  }
}

const enumerar = (itens: (string | number)[]) =>
  (itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : String(itens[0]));

// Valores distintos, cada um com os cenários em que aparece: pelo número ou, se ele confunde, pelo rótulo
// (com a posição junto quando o próprio rótulo não basta). Um cenário pode ter vários valores, ou nenhum.
function porCenario(calculos: Calculado[], textos: (c: Calculado) => string | string[],
  juntar = (texto: string, cenarios: string) => `${texto} (${cenarios})`): string[] {
  const grupos = new Map<string, Calculado[]>();
  for (const c of calculos) {
    for (const chave of new Set([textos(c)].flat())) grupos.set(chave, [...(grupos.get(chave) ?? []), c]);
  }
  const trocados = numerosTrocados(calculos);
  const palavra = (quantos: number) => (quantos > 1 ? 'cenários' : 'cenário');
  return [...grupos].map(([chave, grupo]) => {
    if (!trocados && !grupo[0].confunde) {
      return juntar(chave, `${palavra(grupo.length)} ${enumerar(grupo.map((c) => c.numero))}`);
    }
    const rotulos = enumerar(grupo.map((c) => `“${c.citado}”`));
    const todosDizem = grupo.every((c) => formato.jaDizCenario(c.nome));
    return juntar(chave, `${todosDizem ? '' : `${palavra(grupo.length)} `}${rotulos}`);
  });
}

// Nos títulos de tabela o número acompanha o nome; quem não tem nome já se chama pelo número,
// a não ser que os números estejam trocados.
const numerado = ({ cenario, nome, numero, confunde }: Calculado, trocados: boolean) =>
  (trocados || confunde || semIlegais(cenario.nome).trim() ? `${numero} – ${nome}` : nome);

// Tabelas da norma que algum cenário usou; a 33 é a do método.
function tabelasDaNorma(calculos: Calculado[]): string {
  const usadas = calculos.flatMap(({ entrada: { instalacao }, resultado: { ampacidade } }) => (!instalacao || !ampacidade ? [] : [
    'Tabela 33', `Tabela ${numeroDaTabela(ampacidade.referencia, instalacao.classe)}`, ...ampacidade.fatores.map((f) => f.tabela),
  ]));
  const numeros = usadas.flatMap((t) => /^Tabela (\d+)/.exec(t)?.[1] ?? []);
  const itens = usadas.filter((t) => t.startsWith('item '));
  return [`Tabelas ${enumerar([...new Set(numeros)].sort())}`, ...new Set(itens)].join('; ');
}

const normas = (calculos: Calculado[]) => [
  ...porCenario(calculos, ({ entrada }) =>
    `Limite de queda de tensão adotado: ${formato.limite(entrada.limitePct)} — ${entrada.limiteReferencia.trim() || VAZIO}`),
  ...porCenario(calculos, ({ entrada }) => `Dados do cabo: ${entrada.cabo.fonte.trim() || VAZIO}`),
  ...(comAmpacidade(calculos) ? [`Ampacidade: ${NORMA}, ${tabelasDaNorma(calculos)}`] : []),
  ...porCenario(calculos, ({ resultado }) => (resultado.ampacidade?.fatores ?? [])
    .filter((f) => doGuia(f.tabela)).map((f) => `${f.nome}: ${f.tabela}, que cita a IEC 60364-5-52:2009`)),
];

const noSolo = ({ resultado }: Calculado) => resultado.ampacidade?.referencia === 'D';
const metodoDe = (i: Instalacao) => METODOS.find((m) => m.id === i.metodo)!;

// O que se supôs na ampacidade e o que o cálculo pede para conferir.
function premissasDaAmpacidade(calculos: Calculado[]): string[] {
  if (!comAmpacidade(calculos)) return [];
  const instalacoes = calculos.flatMap((c) => c.entrada.instalacao ?? []);
  const daInstalacao = (textos: (i: Instalacao, c: Calculado) => string | string[]) =>
    porCenario(calculos, (c) => (c.entrada.instalacao ? textos(c.entrada.instalacao, c) : []));
  return [
    ...porCenario(calculos, (c) =>
      (c.entrada.instalacao ? [] : 'Ampacidade não verificada, por falta dos dados da instalação')),
    ...daInstalacao((i, c) => `Temperatura ${noSolo(c) ? 'do solo' : 'ambiente'}: ${paraCampo(i.temperatura)} °C`),
    ...daInstalacao((i, c) => (noSolo(c) && i.resistividadeSolo !== undefined
      ? `Resistividade térmica do solo: ${paraCampo(i.resistividadeSolo)} K·m/W` : [])),
    ...daInstalacao((i) => `Agrupamento: ${AGRUPAMENTOS[i.agrupamento]}, `
      + (i.circuitos === 1 ? '1 circuito' : `${i.circuitos} circuitos no total`)),
    `A capacidade de condução é a da tabela multiplicada pelos fatores de correção${
      calculos.some((c) => c.entrada.instalacao && c.entrada.condutoresPorFase > 1) ? ' e pelo número de condutores por fase' : ''
    }. Entre duas linhas de uma tabela, `
      + 'usa-se a mais desfavorável, sem interpolar.',
    `${instalacoes.some((i) => i.circuitos > 1) ? `${formato.PREMISSA_DO_GRUPO} ` : ''}`
      + 'Não se consideram harmônicas nem cabos em mais de uma camada.',
    ...daInstalacao((i, c) => (i.classe === 70 && classeDaIsolacao(c.entrada.cabo.isolacao) === 90
      ? 'Cabo de 90 °C calculado na classe de 70 °C' : [])),
    ...(instalacoes.some((i) => i.condutoresCarregados === 4)
      ? ['Com 4 condutores carregados, usa-se a capacidade de 3 condutores com o fator 0,86.'] : []),
    ...daInstalacao((i) => {
      const metodo = metodoDe(i);
      const texto = explicarVao(metodo, i.tipoCabo);
      return texto ? `Método ${metodo.numero}: ${texto.replace(/\.$/, '')}` : [];
    }),
    ...porCenario(calculos, ({ entrada, resultado }) => formato.avisosDoCalculo(entrada, resultado),
      (aviso, cenarios) => `Atenção (${cenarios}): ${aviso}`),
  ];
}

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
    // Com o neutro carregado na ampacidade, a premissa vale só para a queda.
    algum((e) => e.sistema === 'tri') && (algum((e) => e.sistema === 'tri' && e.instalacao?.condutoresCarregados === 4)
      ? 'Na queda de tensão, circuitos trifásicos considerados equilibrados.' : 'Circuitos trifásicos considerados equilibrados.'),
    algum((e) => e.sistema === 'bi') && (algum((e) => e.sistema === 'bi' && (e.instalacao?.condutoresCarregados ?? 2) > 2)
      ? 'Na queda de tensão, circuitos bifásicos considerados entre fases, sem corrente no neutro.'
      : 'Circuitos bifásicos considerados entre fases, sem neutro carregado.'),
    algum((e) => e.sistema === 'cc')
      && 'Em corrente contínua, considera-se apenas a resistência dos condutores de ida e volta.',
    algum((e) => e.condutoresPorFase > 1)
      && 'Com condutores em paralelo, a corrente se divide igualmente entre eles.',
    'A queda percentual é referida à tensão nominal informada.',
    ...premissasDaAmpacidade(calculos),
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

// Só com ampacidade em algum cenário; as linhas que não valem para nenhum ficam de fora.
function instalacao(calculos: Calculado[], descricoes: DescricoesMetodos): Tabela {
  const linhas: [string, (i: Instalacao, c: Calculado) => string | undefined][] = [
    ['Método (Tabela 33)', (i) => metodoDe(i).numero],
    ['Descrição do método', (i) => {
      const metodo = metodoDe(i);
      const importada = descricoes[metodo.numero]?.trim();
      return importada ? comCondicao(importada, metodo) : `${comCondicao(metodo.rotulo, metodo)} (descrição resumida)`;
    }],
    ['Método de referência', (_, { resultado }) => resultado.ampacidade?.referencia],
    ['Tipo de cabo', (i) => TIPOS_CABO[i.tipoCabo]],
    ['Classe da isolação', (i) => CLASSES[i.classe]],
    ['Condutores carregados', (i) => CARREGADOS[i.condutoresCarregados]],
    ['Disposição dos cabos', (i) => i.disposicao && DISPOSICOES[i.disposicao]],
    ['Agrupamento', (i) => AGRUPAMENTOS[i.agrupamento]],
    ['Distância entre dutos ou cabos', (i) => i.distancia && DISTANCIAS[i.distancia]],
    ['Circuitos agrupados (contando este)', (i) => String(i.circuitos)],
    ['Temperatura', (i, c) => `${paraCampo(i.temperatura)} °C (${noSolo(c) ? 'solo' : 'ambiente'})`],
    ['Resistividade térmica do solo', (i, c) =>
      (noSolo(c) && i.resistividadeSolo !== undefined ? `${paraCampo(i.resistividadeSolo)} K·m/W` : undefined)],
  ];
  const valor = (texto: (typeof linhas)[number][1], c: Calculado) => c.entrada.instalacao && texto(c.entrada.instalacao, c);
  return comparativa('Instalação', 'Dado', calculos, linhas
    .filter(([, texto]) => calculos.some((c) => valor(texto, c)))
    .map(([nome, texto], i) => [nome, (c) =>
      valor(texto, c) ?? (i === 0 && !c.entrada.instalacao ? 'ampacidade não verificada' : '—')]));
}

function menorSecao(entrada: Entrada, catalogo: Cabo[]): string {
  const menor = menorSecaoDaFamilia(entrada, catalogo);
  if (menor === undefined) return 'não avaliada';
  return menor ? formato.secaoIndicada(menor.secao, entrada.condutoresPorFase) : 'nenhuma da família atende';
}

// Cada critério com a sua situação, e a geral com o nome dela.
function resultadosComAmpacidade(calculos: Calculado[], catalogo: Cabo[]): Tabela {
  const par = ({ resultado: { corrente, ampacidade } }: Calculado) =>
    ampacidade && formato.parDeAmpacidade(corrente, ampacidade.iz);
  const minimas = new Map(calculos.map((c) => {
    const m = minima(c, catalogo);
    if (!m) return [c, null];
    return [c, 'nenhuma' in m ? m.nenhuma : `${m.secao}${c.resultado.ampacidade ? `, ${m.criterio}` : ' (só queda de tensão)'}`];
  }));
  return comparativa('Comparação dos cenários', 'Resultado', calculos, [
    ['Corrente', (c) => par(c)?.corrente ?? formato.amperes(c.resultado.corrente)],
    ['Capacidade corrigida (Iz)', (c) => par(c)?.capacidade ?? 'não verificada'],
    ['Queda de tensão (V)', ({ resultado }) => formato.quedaV(resultado)],
    ['Queda de tensão (%)', ({ entrada, resultado }) => formato.quedaPct(resultado, entrada.limitePct)],
    ['Limite adotado', ({ entrada }) => formato.limite(entrada.limitePct)],
    ['Tensão na carga', ({ resultado }) => formato.volts(resultado.tensaoCarga)],
    ['Comprimento máximo (só queda de tensão)', ({ resultado }) =>
      (resultado.comprimentoMax === null ? 'não se aplica' : formato.metros(resultado.comprimentoMax))],
    ['Situação da queda de tensão', ({ resultado }) => formato.veredito(resultado.atendeQueda)],
    ['Situação da ampacidade', ({ entrada, resultado: { ampacidade } }) => {
      if (!ampacidade) return 'não verificada';
      const nota = formato.notaDosParalelos(entrada);
      return `${formato.veredito(ampacidade.atende)}${nota && ` (${nota})`}`;
    }],
    ['Situação geral', ({ resultado }) =>
      `${formato.situacaoComMotivo(resultado)}${resultado.ampacidade ? '' : ' (só a queda foi verificada)'}`],
    // Sem a família de nenhum cabo no catálogo, não há o que dizer da seção mínima.
    ...([...minimas.values()].some(Boolean)
      ? [['Seção mínima', (c) => minimas.get(c) ?? 'não avaliada'] as [string, (c: Calculado) => string]] : []),
  ]);
}

const resultados = (calculos: Calculado[], catalogo: Cabo[]) => (comAmpacidade(calculos)
  ? resultadosComAmpacidade(calculos, catalogo)
  : comparativa('Comparação dos cenários', 'Resultado', calculos, [
    ['Corrente', ({ resultado }) => formato.amperes(resultado.corrente)],
    ['Queda de tensão (V)', ({ resultado }) => formato.quedaV(resultado)],
    ['Queda de tensão (%)', ({ entrada, resultado }) => formato.quedaPct(resultado, entrada.limitePct)],
    ['Tensão na carga', ({ resultado }) => formato.volts(resultado.tensaoCarga)],
    ['Comprimento máximo', ({ resultado }) =>
      (resultado.comprimentoMax === null ? 'não se aplica' : formato.metros(resultado.comprimentoMax))],
    ['Limite adotado', ({ entrada }) => formato.limite(entrada.limitePct)],
    ['Situação', ({ resultado }) => formato.situacao(resultado)],
    ['Menor seção (só queda de tensão)', ({ entrada }) => menorSecao(entrada, catalogo)],
  ]));

// Os símbolos da fórmula de Iz, cada um com o valor e a tabela: um fator igual a 1 não tem passo próprio.
function fatores({ entrada: { instalacao, condutoresPorFase: n }, resultado: { ampacidade } }: Calculado): string {
  if (!instalacao || !ampacidade) return '';
  const { referencia, iTabela } = ampacidade;
  return `Fatores de Iz: ${[
    `Itab = ${dado(iTabela, 0)} A, capacidade da tabela (${citar(`Tabela ${numeroDaTabela(referencia, instalacao.classe)}`)})`,
    ...ampacidade.fatores.map((f) =>
      `${f.simbolo} = ${dado(f.valor, 2)}, ${f.nome[0].toLowerCase()}${f.nome.slice(1)} (${citar(f.tabela)})`),
    ...(n > 1 ? [`n = ${n}, condutores por fase`] : []),
  ].join('; ')}.`;
}

function verificacao(calculo: Calculado, verificaAmpacidade: boolean): string {
  const { entrada, resultado } = calculo;
  const { ampacidade } = resultado;
  const par = ampacidade && formato.parDeAmpacidade(resultado.corrente, ampacidade.iz);
  const grandeza = resultado.quedaV < 0 ? 'elevação' : 'queda';
  // Com ampacidade, a frase da queda não pode levar a situação geral como se fosse a dela.
  const situacao = verificaAmpacidade ? `Situação da ${grandeza} de tensão: ${formato.veredito(resultado.atendeQueda)}.`
    : `Situação: ${formato.situacao(resultado)}.`;
  const daQueda = `Verificação${verificaAmpacidade ? ` da ${grandeza} de tensão` : ''}: ${grandeza} calculada de `
    + `${formato.quedaDe(resultado.quedaPct, entrada.limitePct)}; limite adotado de `
    + `${formato.limite(entrada.limitePct)} (${entrada.limiteReferencia.trim() || VAZIO}). `
    + situacao;
  if (!verificaAmpacidade) return daQueda;
  if (!ampacidade || !par) return `${daQueda}\nAmpacidade não verificada.`;
  return [
    fatores(calculo),
    daQueda,
    `Verificação da ampacidade: corrente de projeto de ${par.corrente}; capacidade de condução corrigida (Iz) de `
      + `${par.capacidade}. Situação da ampacidade: ${formato.veredito(ampacidade.atende)}${comNota(calculo)}.`,
    `Situação geral: ${formato.situacaoComMotivo(resultado)}.`,
  ].join('\n');
}

// Os avisos que acompanham a conclusão, escrita ou sugerida; o que ela já traz não se repete.
function comAvisos(conclusao: string, calculos: Calculado[]): string {
  const avisos = !comAmpacidade(calculos) ? [formato.AVISO_CONCLUSAO] : [
    ...porCenario(calculos, (c) => (c.resultado.ampacidade ? [] : formato.AVISO_CONCLUSAO),
      (aviso, cenarios) => `Sem verificação de ampacidade (${cenarios}): ${aviso}`),
    formato.AVISO_CONCLUSAO_INSTALACAO,
  ];
  return [conclusao, ...avisos.filter((aviso) => !conclusao.includes(aviso))].join('\n');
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

// `catalogo` só serve para a menor seção; sem ele, ela sai como não avaliada. `descricoes` é o que o usuário importou.
export function montarConteudo(
  e: EstudoQueda, graficos: ConteudoRelatorio['graficos'], catalogo: Cabo[] = [],
  descricoes: DescricoesMetodos = {},
): ConteudoRelatorio {
  const calculos = calcularCenarios(e);
  const trocados = numerosTrocados(calculos);
  const verificaAmpacidade = comAmpacidade(calculos);
  return {
    titulo: `Queda de tensão${verificaAmpacidade ? ' e ampacidade' : ''} em baixa tensão`,
    objetivo: e.textos.objetivo.trim() || objetivoSugerido(e),
    normas: normas(calculos),
    premissas: premissas(calculos),
    dados: [dados(calculos), ...(verificaAmpacidade ? [instalacao(calculos, descricoes)] : [])],
    memoria: calculos.map((c) => ({
      titulo: trocados || c.confunde ? numerado(c, trocados) : c.nome,
      passos: c.resultado.passos, verificacao: verificacao(c, verificaAmpacidade),
    })),
    resultados: [resultados(calculos, catalogo)],
    graficos,
    conclusao: comAvisos(e.textos.conclusao.trim() || rascunho(calculos, catalogo), calculos),
    anexos: calculos.map((c) => anexo(c, trocados)),
  };
}
