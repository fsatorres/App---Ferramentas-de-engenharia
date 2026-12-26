// Curto-circuito básico: a corrente em cada quadro e no fim de cada linha, e as três verificações: interrupção, disparo
// instantâneo e aquecimento do cabo. É uma conta à parte, depois do dimensionamento, e não o muda: reprova e diz o que
// resolveria. O que falta deixa pendente, nunca ATENDE.
import { computado, formatar, paraCampo, parComparado } from '../../nucleo/numeros';
import type { Cabo, Passo } from '../../nucleo/tipos';
import { classeDaIsolacao } from '../ampacidade/calculo';
import { TOLERANCIA } from '../queda-tensao/calculo';
import type { PorTerminar, ResultadoProjeto, ResultadoTrecho } from './calculo';
import { secaoDoNeutro, type Dimensionado } from './dimensionamento';
import { carregadosDe, familiaDoTrecho, indexarCabos } from './familias';
import {
  comprimentoPara, daCorrente, daMediaTensao, estender, FATOR_DE_TENSAO, faltasDe, limitesDeCurto, modulo, passarPeloTrafo, piorFalta,
  type Condutor, type Condutores, type Extremo, type Falta, type Rede, type TipoDeCurto,
} from './impedancia';
import {
  alimentadorComNeutro, alvoDoGeral, alvoDoSecundario, alvoDoTrafo, chaveDeTexto, geralDoQuadro, nomeDoAlvo, nomeDoQuadro, nomeDoTrafo, ordemDosQuadros,
  tensaoDaCarga, tensoesDaEntrada, tensoesDoQuadro, type Circuito, type Conferencia, type Curto, type FaixaDeCorrente, type FonteDeCurto,
  type LinhaDeDisjuntor, type PontoDeEnergia, type Projeto, type Quadro, type Trecho,
} from './projeto';
import { ativas, errosDoTrafo } from './rede';
import { errosDoTrafoDaCarga } from './trafoDoCircuito';
import { erroDasTensoes, errosDaPlaca, type Placa } from './transformador';

export type Verificacao = { classe: 'atende' | 'nao-atende' | 'pendente'; texto: string; passos: Passo[] };
export type CurtoNoPonto = { maxima: number | null; tipo: TipoDeCurto | null }; // A
export type CurtoNaLinha = {
  noInicio: CurtoNoPonto; // onde o disjuntor está: no trecho 2 de um quadro e no geral, o barramento do quadro
  minimaNoFim: number | null; tipoDaMinima: CurtoNoPonto['tipo'];
  interrupcao: Verificacao; disparo?: Verificacao; cabo?: Verificacao; // ausentes quando não se aplicam
  comprimentoMaximo?: number; // m, pelo disparo
  sugestoes: string[]; avisos: string[];
  linha: { id: string; nome: string; fonte: string } | null; // a de disjuntores usada
  capacidade: number | null; // kA
  aConferir?: Omit<Conferencia, 'referencia'>; // o que se guarda se o usuário conferir o cabo agora
};
export type ResultadoCurto = {
  origem: CurtoNoPonto; quadros: Record<string, CurtoNoPonto>;
  linhas: Record<string, CurtoNaLinha>; // pelo alvo, como em `particulares`
  pendencias: { alvoId: string | null; mensagem: string }[]; // as reprovações e o que falta, uma vez cada; quem só espera por outro não entra
  avisos: string[];
};

export const verificacoesDe = (x: CurtoNaLinha | undefined): Verificacao[] => (x ? [x.interrupcao, x.disparo ?? [], x.cabo ?? []].flat() : []);
export const reprovacoesDe = (x: CurtoNaLinha | undefined): string[] => verificacoesDe(x).filter((v) => v.classe === 'nao-atende').map((v) => v.texto);

// Os campos do curto por terminar: `curto.fonte...`, `curto.disjuntores...` e, de um disjuntor, `<alvo>.curto:...`.
export const estaDigitando = ({ campos }: PorTerminar, alvo: string) => campos.size > 0 && [...campos].some((c) => c.startsWith(`${alvo}.`));

const MULTIPLOS = { B: 5, C: 10, D: 20 }; // × In: o fim da faixa de disparo instantâneo de cada curva
const MAXIMO_DA_CURVA = 125; // A
const TEMPO = 0.1; // s, em que se supõe concluído o disparo instantâneo

const positivo = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const inteiro = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;
const cabe = (a: number, b: number): boolean => a <= b * (1 + TOLERANCIA);
const emKa = (a: number) => formatar(a / 1000, 2);
const mm2 = (secao: number) => `${paraCampo(secao)} mm²`;
// O curto pode chegar danificado: o que não é texto vale como vazio.
const escrito = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const citar = ({ nome, fonte }: Pick<LinhaDeDisjuntor, 'nome' | 'fonte'>) => [escrito(nome) || 'linha sem nome', escrito(fonte)].filter(Boolean).join(', ');

type SeHouver<T> = T | { falta: string };
const falta = <T extends object>(x: SeHouver<T>): x is { falta: string } => 'falta' in x;
type Ponto = Record<Extremo, SeHouver<{ rede: Rede }>>;
const EXTREMOS: Extremo[] = ['maxima', 'minima'];
const nosDois = (f: (extremo: Extremo) => SeHouver<{ rede: Rede }>) => Object.fromEntries(EXTREMOS.map((x) => [x, f(x)])) as Ponto;
const seguir = (ponto: Ponto, f: (rede: Rede, extremo: Extremo) => SeHouver<{ rede: Rede }>) =>
  nosDois((x) => { const antes = ponto[x]; return falta(antes) ? antes : f(antes.rede, x); });

type Corrente = { ik: number; pior: Falta };
function correnteEm(ponto: SeHouver<{ rede: Rede }>, condutor: Condutor, extremo: Extremo): SeHouver<Corrente> {
  if (falta(ponto)) return ponto;
  const faltas = faltasDe(ponto.rede, condutor);
  if (!faltas) return { falta: 'A corrente fase-neutro não se conhece: não há caminho do neutro até a fonte.' };
  const { ik, falta: pior } = piorFalta(faltas, extremo);
  return positivo(ik) ? { ik, pior } : { falta: 'Corrente de curto-circuito fora do que dá para calcular: confira a fonte, os cabos e os transformadores.' };
}
const DO_QUADRO: Condutor = { fases: 3, neutro: true };
const noPonto = (c: SeHouver<Corrente>): CurtoNoPonto => (falta(c) ? { maxima: null, tipo: null } : { maxima: c.ik, tipo: c.pior.tipo });

// ---- Memória ----

function passoDaIk(titulo: string, { ik, pior: { tipo, tensao, z, de } }: Corrente, extremo: Extremo): Passo {
  const c = FATOR_DE_TENSAO[extremo];
  const [u, zcc] = [de === 'Z1' ? tensao * Math.sqrt(3) : de === '2 · Z1 + Z0' ? tensao / Math.sqrt(3) : tensao, modulo(z, extremo)];
  const conta = (letra: string, tensaoDita: string, impedancia: string) => (de === 'Z1' ? `Ik = ${letra} · ${tensaoDita} / (√3 · ${impedancia})`
    : `Ik = ${de === '2 · Z1 + Z0' ? '√3 · ' : ''}${letra} · ${tensaoDita} / ${impedancia}`);
  return {
    titulo, formula: conta('c', 'U', 'Zcc'), substituicao: conta(formatar(c, 2), computado(u), computado(zcc)), valor: ik, unidade: 'A',
    referencia: `Falta ${tipo}. Zcc: módulo de ${de}, em Ω, com R = ${computado(z.r)} e X = ${computado(z.x)}`
      + `${z.w ? `, mais ${computado(z.w)} da fonte, no ângulo mais desfavorável` : ''}. c: fator de tensão da IEC 60909`,
  };
}

// ---- Disjuntores ----

type Disjuntor = { alvo: string; in: number; curva: Trecho['curva']; tensao: number };
type Achada = { linha: LinhaDeDisjuntor; faixa: FaixaDeCorrente };
const nomeDoDisjuntor = ({ in: corrente, curva }: Disjuntor) => `disjuntor de ${paraCampo(corrente)} A, curva ${curva}`;

const capacidadeEm = ({ capacidades }: LinhaDeDisjuntor, tensao: number) => (capacidades ?? [])
  .filter((x) => positivo(x?.ate) && cabe(tensao, x.ate)).reduce<{ ate: number; ka: number } | null>((a, b) => (a && a.ate <= b.ate ? a : b), null);

// A curva é uma das dela, ou ela não tem curva; a tensão está coberta; e o In está numa das faixas.
function serve(linha: LinhaDeDisjuntor, { in: corrente, curva, tensao }: Disjuntor): FaixaDeCorrente | undefined {
  if (linha.curvas !== null && !(Array.isArray(linha.curvas) && linha.curvas.includes(curva))) return undefined;
  if (!capacidadeEm(linha, tensao)) return undefined;
  return linha.correntes?.find((x) => positivo(x?.de) && positivo(x.ate) && cabe(x.de, corrente) && cabe(corrente, x.ate));
}

function linhaDoDisjuntor({ disjuntores, particulares }: Curto, d: Disjuntor): SeHouver<Achada> {
  const linhas = Array.isArray(disjuntores) ? disjuntores.filter(Boolean) : [];
  const quem = `ao ${nomeDoDisjuntor(d)}, em ${paraCampo(d.tensao)} V`;
  const { linhaId } = particulares?.[d.alvo] ?? {};
  if (linhaId !== undefined) {
    const linha = linhas.find((x) => x.id === linhaId);
    if (!linha) return { falta: 'A linha de disjuntores escolhida não está mais no projeto: escolha outra.' };
    const faixa = serve(linha, d);
    return faixa ? { linha, faixa } : { falta: `A linha ${escrito(linha.nome) || 'escolhida'} não serve ${quem}: escolha outra.` };
  }
  for (const linha of linhas) {
    const faixa = serve(linha, d);
    if (faixa) return { linha, faixa };
  }
  return { falta: linhas.length ? `Nenhuma linha de disjuntores do projeto serve ${quem}: acrescente uma ou informe os valores dele.`
    : `Informe a capacidade de interrupção do ${nomeDoDisjuntor(d)}: não há linha de disjuntores no projeto.` };
}

const PROPRIO = 'valor informado para este disjuntor';

function capacidadeDe(curto: Curto, d: Disjuntor, achada: SeHouver<Achada>): SeHouver<{ ka: number; de: string }> {
  const { capacidade } = curto.particulares?.[d.alvo] ?? {};
  if (capacidade !== undefined) return positivo(capacidade) ? { ka: capacidade, de: PROPRIO } : { falta: 'Informe a capacidade de interrupção deste disjuntor, em kA, maior que zero.' };
  if (falta(achada)) return achada;
  const ka = capacidadeEm(achada.linha, d.tensao)?.ka;
  return positivo(ka) ? { ka, de: citar(achada.linha) }
    : { falta: `Informe a capacidade de interrupção da linha ${escrito(achada.linha.nome) || 'sem nome'} em ${paraCampo(d.tensao)} V, em kA.` };
}

// A corrente que garante o disparo instantâneo. `daCurva`: veio do múltiplo da curva.
function disparoDe(curto: Curto, d: Disjuntor, achada: SeHouver<Achada>): SeHouver<{ corrente: number; de: string; daCurva: boolean }> {
  const { disparo, linhaId } = curto.particulares?.[d.alvo] ?? {};
  if (disparo !== undefined) {
    return positivo(disparo) ? { corrente: disparo, de: PROPRIO, daCurva: false } : { falta: 'Informe a corrente de disparo instantâneo deste disjuntor, em A, maior que zero.' };
  }
  if (!falta(achada) && achada.faixa.disparo !== null) {
    return positivo(achada.faixa.disparo) ? { corrente: achada.faixa.disparo, de: citar(achada.linha), daCurva: false }
      : { falta: `Informe a corrente de disparo instantâneo da linha ${escrito(achada.linha.nome) || 'sem nome'}, em A.` };
  }
  if (falta(achada) && linhaId !== undefined) return achada;
  // Quem não tem curva B, C ou D não dispara pelo múltiplo dela.
  const semCurva = !falta(achada) && achada.linha.curvas === null;
  const multiplo = Object.hasOwn(MULTIPLOS, d.curva) ? MULTIPLOS[d.curva] : undefined;
  if (semCurva || !multiplo || !cabe(d.in, MAXIMO_DA_CURVA)) {
    return { falta: `Informe a corrente de disparo instantâneo do disjuntor de ${paraCampo(d.in)} A: ${semCurva ? 'a linha dele não tem curva B, C ou D'
      : `o múltiplo da curva só vale até ${MAXIMO_DA_CURVA} A`}.` };
  }
  return { corrente: multiplo * d.in, de: `curva ${d.curva}, ${multiplo} × In`, daCurva: true };
}

// O I²t que vale nesta Ik: o do primeiro ponto com `ik` igual ou maior, sem interpolar.
function energiaDe(curto: Curto, d: Disjuntor, achada: SeHouver<Achada>, ik: number): SeHouver<PontoDeEnergia & { de: string }> {
  const ka = ik / 1000;
  const ditos = `${emKa(ik)} kA`;
  const { energia: propria } = curto.particulares?.[d.alvo] ?? {};
  const valida = (x: PontoDeEnergia | null | undefined): x is PontoDeEnergia => positivo(x?.ik) && positivo(x?.i2t);
  if (propria !== undefined) {
    if (!valida(propria)) return { falta: 'o I²t informado para este disjuntor está incompleto' };
    return cabe(ka, propria.ik) ? { ...propria, de: PROPRIO } : { falta: `o I²t informado para este disjuntor vale até ${paraCampo(propria.ik)} kA, abaixo da Ik de ${ditos}` };
  }
  if (falta(achada)) return { falta: 'não há linha de disjuntores que o traga' };
  const { linha, faixa: { energia } } = achada;
  const nome = `a linha ${escrito(linha.nome) || 'sem nome'}`;
  if (!energia) return { falta: `${nome} não o traz` };
  if (!positivo(energia.tensao) || !cabe(d.tensao, energia.tensao)) return { falta: `${nome} não o traz para ${paraCampo(d.tensao)} V` };
  if (!positivo(energia.desde)) return { falta: `o da ${nome.slice(2)} está incompleto` };
  if (!cabe(energia.desde, ka)) return { falta: `o da ${nome.slice(2)} só vale a partir de ${paraCampo(energia.desde)} kA, acima da Ik de ${ditos}` };
  const pontos = energia.pontos ?? [];
  if (!pontos.every(valida)) return { falta: `o da ${nome.slice(2)} está incompleto` };
  const ponto = pontos.filter((x) => cabe(ka, x.ik)).reduce<PontoDeEnergia | null>((a, b) => (a && a.ik <= b.ik ? a : b), null);
  return ponto ? { ...ponto, de: citar(linha) } : { falta: `o da ${nome.slice(2)} não chega à Ik de ${ditos}` };
}

// Por que a conferência deixou de valer; null: vale.
function conferenciaVencida(c: Conferencia, agora: Omit<Conferencia, 'referencia'>): string | null {
  if (!escrito(c.referencia)) return 'falta a referência do catálogo';
  if (!positivo(c.ik) || !positivo(c.secao) || (c.neutro !== null && !positivo(c.neutro))) return 'faltam a Ik ou as seções dela';
  if (!cabe(agora.ik, c.ik)) return `a Ik passou de ${emKa(c.ik)} para ${emKa(agora.ik)} kA`;
  if (agora.secao < c.secao) return `a seção diminuiu de ${mm2(c.secao)} para ${mm2(agora.secao)}`;
  if (agora.neutro !== null && c.neutro === null) return 'a linha ganhou neutro';
  if (agora.neutro !== null && agora.neutro < c.neutro!) return 'a seção do neutro diminuiu';
  if (typeof c.origemCabo !== 'string' || chaveDeTexto(c.origemCabo) !== chaveDeTexto(agora.origemCabo)) return 'o cabo mudou';
  if (c.in !== agora.in) return 'a corrente do disjuntor mudou';
  if (c.curva !== agora.curva) return 'a curva do disjuntor mudou';
  return c.linhaId !== agora.linhaId ? 'a linha do disjuntor mudou' : null;
}

// ---- Cabos ----

const daSecao = (familia: Cabo[], secao: number | null) => (secao === null ? [] : familia.filter((c) => c.secao === secao));

// Os condutores com a seção pedida e o neutro que o dimensionamento daria a ela.
function comSecao(familia: Cabo[], secao: number, neutro: number | null, resto: Pick<Condutores, 'porFase' | 'servico'>): Condutores | null {
  const c = { ...resto, fase: daSecao(familia, secao), neutro: neutro === null ? null : daSecao(familia, neutro) };
  return c.fase.length && c.neutro?.length !== 0 ? c : null;
}

// O que um só condutor suporta, k²S², em A²s: o menor entre fase e neutro. null: isolação fora da Tabela 30.
function suportavel({ fase, neutro }: Condutores): { k: number; secao: number; energia: number } | null {
  const cada = [...fase, ...(neutro ?? [])].map((c) => {
    const limites = limitesDeCurto(c);
    return limites && { k: limites.k, secao: c.secao, energia: (limites.k * c.secao) ** 2 };
  });
  return cada.reduce((a, b) => (a && b ? (b.energia < a.energia ? b : a) : null));
}

// ---- Fonte ----

type Fonte = { ponto: Ponto; pendencias: string[]; avisos: string[] };
const ESPERA_A_FONTE = 'Espera os dados da fonte do curto-circuito.';
const SEM_FONTE: Ponto = { maxima: { falta: ESPERA_A_FONTE }, minima: { falta: ESPERA_A_FONTE } };

function calcularFonte(p: Projeto, fonte: FonteDeCurto, indice: ReturnType<typeof indexarCabos>): Fonte {
  const u = p.tensaoLinha;
  if (fonte?.modo === 'corrente') {
    const { maxima, minima } = fonte;
    if (positivo(maxima) && positivo(minima) && !cabe(minima, maxima)) {
      return { ponto: SEM_FONTE, avisos: [], pendencias: ['Fonte do curto-circuito: a Ik mínima não pode ser maior que a máxima.'] };
    }
    const de = (ka: number | null, extremo: Extremo) => (positivo(ka) ? { rede: daCorrente(ka, u, extremo) } : SEM_FONTE[extremo]);
    return {
      ponto: { maxima: de(maxima, 'maxima'), minima: de(minima, 'minima') }, avisos: [],
      pendencias: [
        ...(positivo(maxima) ? [] : ['Fonte do curto-circuito: informe a Ik máxima na origem, em kA, maior que zero.']),
        ...(positivo(minima) ? [] : ['Fonte do curto-circuito: informe a Ik mínima na origem, em kA, maior que zero. Sem ela, o disparo dos disjuntores fica pendente.']),
      ],
    };
  }
  if (fonte?.modo !== 'transformador') return { ponto: SEM_FONTE, avisos: [], pendencias: ['Escolha a fonte do curto-circuito: transformador ou corrente conhecida.'] };

  const { impedancia, potenciaDeCurto: mva, cabo } = fonte;
  const faltas = errosDaPlaca(fonte).map((e) => e.mensagem);
  // Sem impedância, a corrente seria infinita.
  if (impedancia === 0) faltas.push('Informe a impedância do transformador, em %, maior que zero.');
  if (mva !== null && !positivo(mva)) faltas.push('Informe a potência de curto-circuito da média tensão, em MVA, maior que zero, ou deixe-a em branco.');
  let condutores: Condutores | null = null;
  if (cabo !== null) {
    const familia = familiaDoTrecho({ origemCabo: escrito(cabo?.origemCabo), arranjo: escrito(cabo?.arranjo) || null }, 3, indice);
    const doCabo = typeof familia === 'string' ? [familia] : [];
    const { secao = null, neutro = null, condutoresPorFase, comprimento } = cabo ?? {};
    const servico = typeof familia === 'string' ? null : classeDaIsolacao(familia[0].isolacao);
    if (typeof familia !== 'string') {
      if (servico === null) doCabo.push('a isolação do cabo não é reconhecida.');
      if (!positivo(secao) || !daSecao(familia, secao).length) doCabo.push('escolha a seção do cabo.');
      if (!positivo(neutro) || !daSecao(familia, neutro).length) doCabo.push('escolha a seção do neutro.');
    }
    if (!inteiro(condutoresPorFase)) doCabo.push('informe os condutores por fase, um inteiro a partir de 1.');
    if (!positivo(comprimento)) doCabo.push('informe o comprimento, maior que zero.');
    faltas.push(...doCabo.map((m) => `Cabo até a origem: ${m[0].toLowerCase()}${m.slice(1)}`));
    if (!doCabo.length) condutores = comSecao(familia as Cabo[], secao!, neutro, { porFase: condutoresPorFase!, servico: servico! });
  }
  if (faltas.length) return { ponto: SEM_FONTE, avisos: [], pendencias: faltas.map((m) => `Fonte do curto-circuito: ${m[0].toLowerCase()}${m.slice(1)}`) };
  const saida = daMediaTensao(fonte as Placa, mva, u);
  return {
    pendencias: [],
    ponto: nosDois((x) => ({ rede: condutores ? estender(saida, condutores, cabo!.comprimento!, x, x === 'maxima' ? 'fria' : 'servico') : saida })),
    avisos: mva === null ? ['Fonte do curto-circuito: sem a potência de curto-circuito da média tensão, a rede é considerada infinita. A Ik mínima '
      + 'pode ser menor que a mostrada: confira o disparo dos disjuntores que passam com pouca folga.'] : [],
  };
}

// ---- O percurso ----

// Uma linha: um trecho de cabo com o disjuntor dele.
type Linha = {
  alvo: string; trecho: Trecho; resultado: ResultadoTrecho | undefined; condutor: Condutor; carregados: number;
  tensao: number | undefined; // entre fases
  inicio: Ponto; onde: string; // onde o cabo começa
  noPonto: Condutor; // o que há ali: o disjuntor interrompe qualquer falta naquele ponto, e não só as dos condutores dele
};

const SEM_SECAO = 'Curto-circuito não calculado: o trecho está sem seção e sem disjuntor.';
const POR_TERMINAR = 'Curto-circuito não calculado: espera um campo por terminar.';

export function calcularCurto(p: Projeto, r: ResultadoProjeto, porTerminar: PorTerminar = { campos: new Set(), esperam: new Set() }): ResultadoCurto {
  const curto = p.curto!;
  const saida: ResultadoCurto = { origem: { maxima: null, tipo: null }, quadros: {}, linhas: {}, pendencias: [], avisos: [] };
  const listar = (alvoId: string | null, mensagem: string) => {
    if (!saida.pendencias.some((x) => x.alvoId === alvoId && x.mensagem === mensagem)) saida.pendencias.push({ alvoId, mensagem });
  };
  const digitando = (alvo: string) => estaDigitando(porTerminar, alvo);
  // Com erro nos dados gerais, o projeto já tem a pendência, e nenhum trecho tem resultado.
  const ordem = ordemDosQuadros(p);
  const semGerais = !ordem || erroDasTensoes({ linha: p.tensaoLinha, fase: p.tensaoFase }) !== null || digitando('projeto')
    || r.erros.some(({ campo }) => ['ids', 'quadros', 'tensaoLinha', 'quedaInicialPct', 'atividade', 'origem'].includes(campo));

  const indice = indexarCabos(p.cabos);
  const semDisjuntores = digitando('curto.disjuntores');
  let energiaNaoNormalizada = false;
  let comLshf = false;

  const pendente = (texto: string, passos: Passo[] = []): Verificacao => ({ classe: 'pendente', texto, passos });

  // Os condutores de um trecho, com a seção que o dimensionamento deu.
  function condutoresDe({ alvo, trecho, resultado, carregados, condutor }: Linha): SeHouver<{ c: Condutores; familia: Cabo[]; d: Dimensionado }> {
    if (semGerais) return { falta: 'Curto-circuito não calculado: corrija antes os dados gerais do projeto.' };
    if (digitando(alvo) || porTerminar.esperam.has(alvo)) return { falta: POR_TERMINAR };
    const d = resultado?.dimensionado;
    if (!d) {
      // Com pendência, o trecho já diz o que lhe falta; sem ela, só tem cargas de reserva.
      if (!resultado?.pendencias.length) listar(alvo, SEM_SECAO);
      return { falta: SEM_SECAO };
    }
    const recusar = (mensagem: string) => {
      listar(alvo, mensagem);
      return { falta: mensagem };
    };
    const familia = familiaDoTrecho(trecho, carregados, indice);
    if (typeof familia === 'string') return recusar(`Curto-circuito não calculado: ${familia[0].toLowerCase()}${familia.slice(1)}`);
    if (condutor.neutro && d.neutro === null) return recusar('Curto-circuito não calculado: o trecho está sem a seção do neutro.');
    // A temperatura de serviço nunca fica abaixo da classe: mais quente, a Ik mínima é menor.
    const servico = Math.max(trecho.tempCondutor, classeDaIsolacao(familia[0].isolacao) ?? trecho.instalacao.classe);
    const c = comSecao(familia, d.secao, condutor.neutro ? d.neutro : null, { porFase: trecho.condutoresPorFase, servico });
    if (!c) return recusar(`Curto-circuito não calculado: a família do cabo não tem a seção de ${mm2(d.neutro ?? d.secao)} do neutro.`);
    return { c, familia, d };
  }

  // O ponto no fim da linha, para quem vem depois dela.
  function fimDe(l: Linha): Ponto {
    const x = condutoresDe(l);
    if (falta(x)) return nosDois(() => ({ falta: `Espera ${nomeDoAlvo(p, l.alvo)}, sem resultado para o curto-circuito.` }));
    return seguir(l.inicio, (rede, extremo) => ({ rede: estender(rede, x.c, l.trecho.comprimento!, extremo, extremo === 'maxima' ? 'fria' : 'servico') }));
  }

  // Fecha uma linha: junta as reprovações e o que falta nela à lista do projeto. `daEspera`: a pendência é de outro.
  function fechar(alvo: string, linha: CurtoNaLinha, daEspera: ReadonlySet<Verificacao>) {
    saida.linhas[alvo] = linha;
    for (const v of verificacoesDe(linha)) if (v.classe !== 'atende' && !daEspera.has(v)) listar(alvo, v.texto);
  }

  const semResultado = (motivo: string, inicio: CurtoNoPonto, soInterrupcao: boolean, avisos: string[]): CurtoNaLinha => ({
    noInicio: inicio, minimaNoFim: null, tipoDaMinima: null, interrupcao: pendente(motivo),
    ...(!soInterrupcao && { disparo: pendente(motivo), cabo: pendente(motivo) }), sugestoes: [], avisos, linha: null, capacidade: null,
  });

  function interromper(d: Disjuntor, achada: SeHouver<Achada>, ik: SeHouver<Corrente>, onde: string, daEspera: Set<Verificacao>) {
    const capacidade = capacidadeDe(curto, d, achada);
    const passos = falta(ik) ? [] : [passoDaIk(`Ik máxima ${onde}`, ik, 'maxima')];
    const sugestoes: string[] = [];
    let v: Verificacao;
    if (falta(capacidade)) v = pendente(capacidade.falta, passos);
    else if (falta(ik)) {
      v = pendente(ik.falta);
      daEspera.add(v);
    } else {
      const atende = cabe(ik.ik / 1000, capacidade.ka);
      const par = parComparado(capacidade.ka, ik.ik / 1000, TOLERANCIA);
      const texto = `Capacidade de interrupção de ${par.a} kA (${capacidade.de}), ${atende ? 'maior ou igual à' : 'menor que a'} Ik máxima de ${par.b} kA ${onde}.`;
      v = { classe: atende ? 'atende' : 'nao-atende', texto, passos: [{ ...passos[0], limite: capacidade.ka * 1000, comparacao: texto }] };
      if (!atende) sugestoes.push(`Use um disjuntor com capacidade de interrupção de pelo menos ${formatar(Math.ceil(ik.ik / 10) / 100, 2)} kA em ${paraCampo(d.tensao)} V.`);
    }
    return { v, sugestoes, capacidade: falta(capacidade) ? null : capacidade.ka };
  }

  const disjuntorDe = (alvo: string, trecho: Trecho, corrente: number, tensao: number): Disjuntor => ({ alvo, in: corrente, curva: trecho.curva, tensao });
  const achar = (d: Disjuntor): SeHouver<Achada> => linhaDoDisjuntor(curto, d);
  const usada = (achada: SeHouver<Achada>) => (falta(achada) ? null : { id: achada.linha.id, nome: achada.linha.nome, fonte: achada.linha.fonte });
  const travado = (alvo: string) => (semDisjuntores || digitando(alvo) ? POR_TERMINAR : null);

  // O disjuntor que fica no barramento: o geral e o do trecho 2 de um quadro. Só a interrupção.
  function noBarramento(alvo: string, trecho: Trecho, corrente: number | null, tensao: number | undefined, q: Quadro, chegada: Ponto, avisos: string[]) {
    const ik = correnteEm(chegada.maxima, DO_QUADRO, 'maxima');
    const motivo = travado(alvo) ?? (corrente === null || tensao === undefined ? `Espera ${nomeDoAlvo(p, q.id)}, sem disjuntor calculado.` : null);
    if (motivo !== null) {
      saida.linhas[alvo] = semResultado(motivo, noPonto(ik), true, avisos);
      return;
    }
    const daEspera = new Set<Verificacao>();
    const d = disjuntorDe(alvo, trecho, corrente!, tensao!);
    const achada = achar(d);
    const { v, sugestoes, capacidade } = interromper(d, achada, ik, `no quadro ${nomeDoQuadro(q)}`, daEspera);
    fechar(alvo, { noInicio: noPonto(ik), minimaNoFim: null, tipoDaMinima: null, interrupcao: v, sugestoes, avisos, linha: usada(achada), capacidade }, daEspera);
  }

  // A linha com o disjuntor no início: as três verificações.
  function verificar(l: Linha) {
    const { alvo, trecho, condutor, inicio, onde, tensao } = l;
    const ik = correnteEm(inicio.maxima, l.noPonto, 'maxima');
    const x = condutoresDe(l);
    const motivo = falta(x) ? x.falta : travado(alvo) ?? (tensao === undefined ? 'Espera a tensão do trecho.' : null);
    if (falta(x) || motivo !== null) {
      saida.linhas[alvo] = semResultado(motivo!, noPonto(ik), false, []);
      return;
    }
    const { c, familia, d: dimensionado } = x;
    const daEspera = new Set<Verificacao>();
    const d = disjuntorDe(alvo, trecho, dimensionado.in, tensao!);
    const achada = achar(d);
    const { v: interrupcao, sugestoes, capacidade } = interromper(d, achada, ik, onde, daEspera);

    // Disparo. O cabo da linha vai à temperatura final de curto; os de cima, à de serviço.
    const limites = suportavel(c);
    const FORA_DA_TABELA = `A isolação ${c.fase[0].isolacao.trim() || 'do cabo'} não está na Tabela 30 da NBR 5410: escolha um cabo de PVC, LSHF/A, EPR, HEPR ou XLPE.`;
    const noFimCom = (condutores: Condutores, comprimento: number) => (falta(inicio.minima) ? inicio.minima
      : correnteEm({ rede: estender(inicio.minima.rede, condutores, comprimento, 'minima', 'curto') }, condutor, 'minima'));
    const minima = limites ? noFimCom(c, trecho.comprimento!) : { falta: FORA_DA_TABELA };
    const deDisparo = disparoDe(curto, d, achada);
    let comprimentoMaximo: number | undefined;
    let disparo: Verificacao;
    const neutroPara = (secao: number) => (c.neutro === null ? null : secaoDoNeutro(secao, {
      sistema: condutor.fases === 3 ? 'tri' : 'mono', comNeutro: true, neutroReduzido: dimensionado.neutro! < dimensionado.secao,
    }));
    const maiores = [...new Set(familia.map((k) => k.secao))].filter((s) => s > dimensionado.secao).sort((a, b) => a - b)
      .flatMap((secao) => comSecao(familia, secao, neutroPara(secao), c) ?? []);
    if (falta(minima) || falta(deDisparo)) {
      const passos = falta(minima) ? [] : [passoDaIk('Ik mínima no fim da linha', minima, 'minima')];
      const proprio = !limites ? FORA_DA_TABELA : falta(deDisparo) ? deDisparo.falta : null;
      disparo = pendente(proprio ?? (minima as { falta: string }).falta, passos);
      if (proprio === null) daEspera.add(disparo);
    } else {
      const { corrente, de, daCurva } = deDisparo;
      const atende = cabe(corrente, minima.ik);
      const par = parComparado(minima.ik, corrente, TOLERANCIA);
      const rede = (inicio.minima as { rede: Rede }).rede;
      const comUm = faltasDe(estender(rede, c, 1, 'minima', 'curto'), condutor)!;
      // No início, só as faltas que estes condutores permitem.
      const comprimentos = faltasDe(rede, condutor)!.map((f, i) => comprimentoPara(corrente, f, comUm[i]));
      if (comprimentos.every((v) => v !== null)) comprimentoMaximo = Math.min(...comprimentos);
      const texto = `Ik mínima de ${par.a} A no fim da linha, ${atende ? 'maior ou igual aos' : 'menor que os'} ${par.b} A que garantem o disparo instantâneo (${de}).`;
      disparo = {
        classe: atende ? 'atende' : 'nao-atende', texto,
        passos: [
          { ...passoDaIk('Ik mínima no fim da linha', minima, 'minima'), limite: corrente, comparacao: texto },
          {
            titulo: 'Disparo instantâneo', formula: daCurva ? 'Id = m · In' : 'Id',
            substituicao: daCurva ? `Id = ${MULTIPLOS[d.curva]} · ${paraCampo(d.in)}` : `Id = ${paraCampo(corrente)}`, valor: corrente, unidade: 'A', referencia: de,
          },
          ...(comprimentoMaximo === undefined ? [] : [{
            titulo: 'Comprimento máximo pelo disparo', formula: 'Ik(Lmax) = Id', substituicao: `Ik(Lmax) = ${paraCampo(corrente)}`,
            valor: comprimentoMaximo, unidade: 'm', paraBaixo: true,
          }]),
        ],
      };
      if (!atende) {
        const outra = daCurva && (['C', 'B'] as const).find((q) => MULTIPLOS[q] < MULTIPLOS[d.curva] && cabe(MULTIPLOS[q] * d.in, minima.ik));
        if (outra) sugestoes.push(`Use um disjuntor de ${paraCampo(d.in)} A de curva ${outra}, que dispara com ${paraCampo(MULTIPLOS[outra] * d.in)} A.`);
        if (!daCurva) sugestoes.push(`Use um disjuntor de disparo instantâneo garantido até ${formatar(Math.floor(minima.ik), 0)} A ou, se for ajustável, informe o ajuste, com a tolerância.`);
        const resolve = maiores.find((m) => { const i = noFimCom(m, trecho.comprimento!); return !falta(i) && cabe(corrente, i.ik); });
        sugestoes.push(resolve ? `Aumente a seção para ${mm2(resolve.fase[0].secao)}: a Ik mínima passa a garantir o disparo.`
          : `Nenhuma seção maior desta família garante o disparo com ${paraCampo(trecho.comprimento!)} m.`);
        if (comprimentoMaximo !== undefined) sugestoes.push(`Com esta seção e este disjuntor, o comprimento máximo é de ${formatar(Math.floor(comprimentoMaximo * 10) / 10, 1)} m.`);
      }
    }

    // Cabo, com a Ik máxima no início da linha.
    const aConferir = falta(ik) ? undefined : {
      ik: ik.ik, secao: dimensionado.secao, neutro: condutor.neutro ? dimensionado.neutro : null, origemCabo: trecho.origemCabo, in: d.in, curva: d.curva,
      linhaId: usada(achada)?.id ?? null,
    };
    let cabo: Verificacao;
    if (!limites) {
      cabo = pendente(FORA_DA_TABELA);
    } else if (falta(ik)) {
      cabo = pendente(ik.falta);
      daEspera.add(cabo);
    } else {
      const { k, secao, energia: suporta } = limites;
      energiaNaoNormalizada ||= secao < 10;
      comLshf ||= c.fase[0].isolacao.trim().toUpperCase() === 'LSHF/A';
      const passoDoCabo: Passo = {
        titulo: 'Energia que o cabo suporta', formula: 'k² · S²', substituicao: `${paraCampo(k)}² · ${paraCampo(secao)}²`, valor: suporta, unidade: 'A²s',
        referencia: 'NBR 5410, Tabela 30; S é a de um só condutor, a menor entre fase e neutro',
      };
      const em100ms = ik.ik ** 2 * TEMPO;
            const comparar = (energia: number, titulo: string, de: string, passo: Passo): Verificacao => {
        const atende = cabe(energia, suporta);
        const par = parComparado(energia, suporta, TOLERANCIA);
        const texto = `${titulo} de ${par.a} A²s (${de}), ${atende ? 'dentro dos' : 'acima dos'} ${par.b} A²s que o cabo de ${mm2(secao)} suporta.`;
        return { classe: atende ? 'atende' : 'nao-atende', texto, passos: [passoDoCabo, { ...passo, limite: suporta, comparacao: texto }] };
      };
      const energia = energiaDe(curto, d, achada, ik.ik);
      const conferido = curto.particulares?.[alvo]?.conferido;
      const vencida = conferido && conferenciaVencida(conferido, aConferir!);
      if (cabe(em100ms, suporta) && disparo.classe === 'atende') {
        cabo = comparar(em100ms, 'Energia em 0,1 s', 'disparo instantâneo', {
          titulo: 'Energia em 0,1 s', formula: 'I² · t', substituicao: `${computado(ik.ik)}² · 0,1`, valor: em100ms, unidade: 'A²s',
          referencia: 'Supõe o disparo instantâneo concluído em até 0,1 s; I é a Ik máxima no início da linha',
        });
      } else if (!falta(energia)) {
        cabo = comparar(energia.i2t, 'I²t do disjuntor', energia.de, {
          titulo: 'I²t do disjuntor', formula: 'I²t', substituicao: `I²t em ${paraCampo(energia.ik)} kA`, valor: energia.i2t, unidade: 'A²s', referencia: energia.de,
        });
        if (cabo.classe === 'nao-atende') {
          const resolve = maiores.find((m) => { const s = suportavel(m); return s !== null && cabe(energia.i2t, s.energia); });
          sugestoes.push(resolve ? `Aumente a seção para ${mm2(resolve.fase[0].secao)}, que suporta o I²t deste disjuntor, ou use um disjuntor com I²t menor.`
            : 'Nenhuma seção maior desta família suporta o I²t deste disjuntor: use um com I²t menor.');
        }
      } else if (conferido && !vencida) {
        cabo = { classe: 'atende', texto: `Conferido no catálogo do fabricante: ${conferido.referencia.trim()}.`, passos: [passoDoCabo] };
      } else {
        cabo = pendente(`${vencida ? `A conferência do cabo no catálogo não vale mais: ${vencida}. ` : ''}Informe o I²t do ${nomeDoDisjuntor(d)}, para ${emKa(ik.ik)} kA: `
          + `${energia.falta}. O cabo suporta ${formatar(suporta, 0)} A²s. Ou confira no catálogo e escreva a referência.`, [passoDoCabo]);
      }
    }
    fechar(alvo, {
      noInicio: noPonto(ik), minimaNoFim: falta(minima) ? null : minima.ik, tipoDaMinima: falta(minima) ? null : minima.pior.tipo, interrupcao, disparo, cabo,
      ...(comprimentoMaximo !== undefined && { comprimentoMaximo }), sugestoes, avisos: [], linha: usada(achada), capacidade, ...(aConferir && { aConferir }),
    }, daEspera);
  }

  // ---- Fonte, quadros e circuitos ----

  const semFonte = semGerais || digitando('curto.fonte');
  const fonte: Fonte = semFonte ? { ponto: SEM_FONTE, pendencias: [], avisos: [] } : calcularFonte(p, curto.fonte, indice);
  fonte.pendencias.forEach((m) => listar(null, m));
  saida.origem = noPonto(correnteEm(fonte.ponto.maxima, DO_QUADRO, 'maxima'));

  const semTrafo = (dono: Quadro | Circuito) => nosDois(() => ({ falta: `Espera os dados do ${nomeDoTrafo(dono)}.` }));
  const chegadas = new Map<string, Ponto>();
  const NENHUM = nosDois(() => ({ falta: 'Espera o quadro de cima.' }));
  for (const q of ordem ?? p.quadros) {
    const { transformador: trafo, paiId } = q;
    const doQuadro = r.quadros[q.id];
    const tensoes = tensoesDoQuadro(p, q.id);
    const pai = p.quadros.find((x) => x.id === paiId);
    const inicio = paiId === null ? fonte.ponto : chegadas.get(paiId) ?? NENHUM;
    const primeiro: Linha = {
      alvo: q.id, trecho: q.alimentador, resultado: doQuadro, condutor: { fases: 3, neutro: alimentadorComNeutro(q) }, carregados: 3,
      tensao: tensoesDaEntrada(p, q.id)?.linha, inicio, noPonto: DO_QUADRO, onde: pai ? `no quadro ${nomeDoQuadro(pai)}` : 'na origem',
    };
    verificar(primeiro);
    let chegada = fimDe(primeiro);
    if (trafo) {
      const saiu = errosDoTrafo(trafo).length || digitando(alvoDoTrafo(q.id)) || !tensoes ? semTrafo(q) : seguir(chegada, (rede) => {
        const depois = passarPeloTrafo(rede, trafo.ligacao, trafo as Placa, tensoes.linha, 3);
        return depois ? { rede: depois } : { falta: `Espera os dados do ${nomeDoTrafo(q)}.` };
      });
      const segundo = alvoDoSecundario(q.id);
      chegada = fimDe({
        alvo: segundo, trecho: trafo.secundario, resultado: doQuadro?.secundario, condutor: DO_QUADRO, carregados: 3, tensao: tensoes?.linha,
        inicio: saiu, noPonto: DO_QUADRO, onde: `na saída do ${nomeDoTrafo(q)}`,
      });
      noBarramento(segundo, trafo.secundario, doQuadro?.secundario?.dimensionado?.in ?? null, tensoes?.linha, q, chegada, [
        `A linha entre o ${nomeDoTrafo(q)} e o quadro fica antes do disjuntor dela: depende da condição do item 5.3.5.3 a) da NBR 5410, que o app não verifica.`,
      ]);
    } else {
      const geral = geralDoQuadro(q, doQuadro ?? { dimensionado: null });
      if (geral) noBarramento(alvoDoGeral(q.id), q.alimentador, geral.corrente, tensoes?.linha, q, chegada, []);
    }
    chegadas.set(q.id, chegada);
    saida.quadros[q.id] = noPonto(correnteEm(chegada.maxima, DO_QUADRO, 'maxima'));
  }

  for (const c of p.circuitos) {
    const { transformador: trafo } = c;
    const doCircuito = r.circuitos[c.id];
    const quadro = p.quadros.find((q) => q.id === c.quadroId);
    const n = c.fases.length;
    const primeiro: Linha = {
      alvo: c.id, trecho: c.trecho, resultado: doCircuito, condutor: { fases: n, neutro: c.comNeutro },
      carregados: trafo?.ligacao === 'triangulo-estrela' ? 3 : carregadosDe(n, c.comNeutro, c.trecho.neutroCarregado),
      tensao: tensoesDoQuadro(p, c.quadroId)?.linha, inicio: chegadas.get(c.quadroId) ?? NENHUM, noPonto: DO_QUADRO, onde: `no quadro ${quadro ? nomeDoQuadro(quadro) : 'sem nome'}`,
    };
    verificar(primeiro);
    if (!trafo) continue;
    const monofasico = trafo.ligacao === 'monofasico';
    const tensoes = tensaoDaCarga(p, c);
    const segundo = alvoDoSecundario(c.id);
    const SEM_RETORNO = 'Corrente fase-neutro não calculada: na ligação estrela-estrela, sem o neutro antes do transformador, o caminho dela não se conhece. Ponha o neutro no circuito.';
    const semDados = errosDoTrafoDaCarga(c).length > 0 || digitando(alvoDoTrafo(c.id)) || !tensoes;
    const semRetorno = !semDados && !monofasico && trafo.ligacao === 'estrela-estrela' && trafo.comNeutro && !c.comNeutro;
    if (semRetorno) listar(segundo, SEM_RETORNO);
    const condutor: Condutor = { fases: monofasico ? 2 : 3, neutro: trafo.comNeutro };
    verificar({
      alvo: segundo, trecho: trafo.secundario, resultado: doCircuito?.secundario, condutor, noPonto: condutor,
      carregados: monofasico ? 2 : 3, tensao: tensoes?.linha, onde: `na saída do ${nomeDoTrafo(c)}`,
      inicio: semDados ? semTrafo(c) : semRetorno ? nosDois(() => ({ falta: SEM_RETORNO })) : seguir(fimDe(primeiro), (rede) => {
        const depois = passarPeloTrafo(rede, trafo.ligacao, trafo as Placa, tensoes!.linha, n);
        return depois ? { rede: depois } : { falta: SEM_RETORNO };
      }),
    });
  }

  const motores = p.circuitos.some((c) => ativas(c.cargas).some((x) => x.tipo === 'motor-tri' || x.tipo === 'motor-mono'));
  saida.avisos = [
    ...fonte.avisos,
    ...(motores ? ['Há motores no projeto: a contribuição deles para o curto-circuito não entra na conta e aumenta a Ik máxima.'] : []),
    ...(comLshf ? ['Isolação LSHF/A: não está na Tabela 30 da NBR 5410; o k e a temperatura final são os do PVC, como no guia da Prysmian.'] : []),
    ...(energiaNaoNormalizada ? ['Cabos abaixo de 10 mm²: o k da NBR 5410 ainda não está normalizado para essas seções.'] : []),
  ];
  return saida;
}
