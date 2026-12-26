// Curto-circuito básico: a corrente em cada quadro e no fim de cada linha, e as três verificações: interrupção, disparo
// instantâneo e aquecimento do cabo. É uma conta à parte, depois do dimensionamento, e não o muda: reprova e diz o que
// resolveria. O que falta deixa pendente, nunca ATENDE.
import { casasDoVeredito, computado, formatar, paraCampo, parComparado } from '../../nucleo/numeros';
import type { Cabo, Passo } from '../../nucleo/tipos';
import { classeDaIsolacao } from '../ampacidade/calculo';
import { TOLERANCIA } from '../queda-tensao/calculo';
import type { PorTerminar, ResultadoProjeto, ResultadoTrecho } from './calculo';
import { chaveDoEletroduto } from './eletrodutos';
import { secaoDoNeutro, type Dimensionado } from './dimensionamento';
import { carregadosDe, familiaDoTrecho, indexarCabos } from './familias';
import {
  comprimentoPara, correnteNoNeutro, daCorrente, daMediaTensao, estender, FATOR_DE_TENSAO, faltasDe, faltasNaMaxima, fatorKT, graus, limitesDeCurto, modulo, passarPeloTrafo, piorFalta, porKm,
  type Alcance, type Condutor, type Condutores, type Extremo, type Falta, type FaltaDupla, type Rede, type TipoDeCurto,
} from './impedancia';
import {
  alimentadorComNeutro, alvoDoGeral, alvoDoSecundario, alvoDoTrafo, chaveDeTexto, circuitosAbaixo, geralDoQuadro, nomeDoAlvo, nomeDoCircuito, nomeDoQuadro, nomeDoTrafo, ordemDosQuadros,
  tensaoDaCarga, tensoesDaEntrada, tensoesDoQuadro, type Circuito, type Conferencia, type Curto, type DisjuntorParticular, type FaixaDeCorrente, type FonteDeCurto,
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
  disjuntor?: { in: number; curva: Trecho['curva'] | null; tensao: number }; // o que foi conferido; curva null: a linha usada não tem
  conferido?: true; // o cabo atende pela conferência no catálogo
  casas?: { maxima?: number; minima?: number }; // em kA: as casas que um motivo precisou a mais, para a corrente sair igual ao lado
  secaoASugerir?: true; // há reprovação que uma seção maior pode resolver: `sugerirSecoes` diz qual
  linha: { id: string; nome: string; fonte: string; fonteDoI2t?: string } | null; // a de disjuntores usada
  capacidade: number | null; // kA
  aConferir?: Omit<Conferencia, 'referencia'>; // o que se guarda se o usuário conferir o cabo agora
};
export type ResultadoCurto = {
  origem: CurtoNoPonto; quadros: Record<string, CurtoNoPonto>;
  linhas: Record<string, CurtoNaLinha>; // pelo alvo, como em `particulares`
  pendencias: { alvoId: string | null; mensagem: string }[]; // as reprovações e o que falta, uma vez cada; quem só espera por outro não entra
  avisos: string[];
  semProtecao: Record<string, string>; // a linha de um transformador ao quadro, pelo alvo: o aviso de que depende da montagem
};

export const verificacoesDe = (x: CurtoNaLinha | undefined): Verificacao[] => (x ? [x.interrupcao, x.disparo ?? [], x.cabo ?? []].flat() : []);
export const reprovacoesDe = (x: CurtoNaLinha | undefined): string[] => verificacoesDe(x).filter((v) => v.classe === 'nao-atende').map((v) => v.texto);

// ---- Como a tela, a folha e o Word escrevem ----

// `casas`: em kA, quando um motivo precisou de mais para os dois lados não saírem iguais; em A, três a menos.
export const textoDaCorrente = (a: number | null, casas?: number): string => {
  if (a === null) return '–';
  if (casas !== undefined) return a >= 1000 ? `${formatar(a / 1000, casas)} kA` : `${formatar(a, Math.max(0, casas - 3))} A`;
  return a >= 1000 ? `${formatar(a / 1000, 2)} kA` : `${formatar(a, a >= 100 ? 0 : 2)} A`;
};

// No quadro de cima, a Ik sai com as casas que um motivo de baixo precisou.
export function casasNoPonto(curto: ResultadoCurto, maxima: number | null): number | undefined {
  const pedidas = Object.values(curto.linhas).flatMap((x) => (x.noInicio.maxima === maxima && x.casas?.maxima !== undefined ? [x.casas.maxima] : []));
  return pedidas.length ? Math.max(...pedidas) : undefined;
}

// As linhas que se veem em cada quadro, na ordem: o que chega a ele e os circuitos dele, com o nome de cada uma.
export function alvosDoQuadro(p: Projeto, q: Quadro): [alvo: string, titulo: string][] {
  const nome = nomeDoQuadro(q);
  return [
    [q.id, `Alimentador de ${nome}`],
    [alvoDoSecundario(q.id), `${nome}, depois do transformador`],
    [alvoDoGeral(q.id), `${nome}, disjuntor geral`],
    ...p.circuitos.filter((c) => c.quadroId === q.id).flatMap((c): [string, string][] => [
      [c.id, nomeDoCircuito(c)], [alvoDoSecundario(c.id), `${nomeDoCircuito(c)}, depois do transformador`],
    ]),
  ];
}

// “16 A C · Linha A”; sem curva B, C ou D, sem a letra.
export function textoDoConferido({ disjuntor, linha }: CurtoNaLinha): string {
  if (!disjuntor) return '–';
  return [[`${paraCampo(disjuntor.in)} A`, disjuntor.curva].filter(Boolean).join(' '), linha && (linha.nome.trim() || 'linha sem nome')]
    .filter(Boolean).join(' · ');
}

// Os campos do curto por terminar: `curto.fonte...`, `curto.disjuntores...` e, de um disjuntor, `<alvo>.curto:...`.
export const estaDigitando = ({ campos }: PorTerminar, alvo: string) => campos.size > 0 && [...campos].some((c) => c.startsWith(`${alvo}.`));

const MULTIPLOS = { B: 5, C: 10, D: 20 }; // × In: o fim da faixa de disparo instantâneo de cada curva
const MAXIMO_DA_CURVA = 125; // A
const TEMPO = 0.1; // s, em que se supõe concluído o disparo instantâneo

const positivo = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const inteiro = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;
const cabe = (a: number, b: number): boolean => a <= b * (1 + TOLERANCIA);
const emKa = (a: number) => formatar(a / 1000, 2);
// Só o texto se arredonda: correntes em A sem casas a partir de 100 A, e energias em A²s inteiros.
const casasEmA = (a: number) => (a >= 100 ? 0 : 2);
const inteiras = () => 0;
const mm2 = (secao: number) => `${paraCampo(secao)} mm²`;
// O curto pode chegar danificado: o que não é lista ou texto vale como vazio.
const daLista = <T,>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
const escrito = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
// Nos motivos e na memória vai só o nome da linha; o catálogo fica na tabela de disjuntores.
const nomear = ({ nome }: Pick<LinhaDeDisjuntor, 'nome'>) => escrito(nome) || 'linha sem nome';
const daLinha = (l: LinhaDeDisjuntor) => ({ de: nomear(l), fonte: `${nomear(l)}, ver a tabela de disjuntores` });

type SeHouver<T> = T | { falta: string };
const falta = <T extends object>(x: SeHouver<T>): x is { falta: string } => 'falta' in x;
type AteAqui = { rede: Rede; kts?: string[] }; // `kts`: na máxima, o KT de cada transformador no caminho, como a memória o escreve
type Ponto = Record<Extremo, SeHouver<AteAqui>>;
const EXTREMOS: Extremo[] = ['maxima', 'minima'];
const nosDois = (f: (extremo: Extremo) => SeHouver<AteAqui>) => Object.fromEntries(EXTREMOS.map((x) => [x, f(x)])) as Ponto;
const seguir = (ponto: Ponto, f: (rede: Rede, extremo: Extremo) => SeHouver<AteAqui>) => nosDois((x) => {
  const antes = ponto[x];
  const depois = falta(antes) ? antes : f(antes.rede, x);
  return falta(antes) || falta(depois) ? depois : { ...depois, kts: [...(antes.kts ?? []), ...(depois.kts ?? [])] };
});
const ktDe = (placa: Placa, nome: string, extremo: Extremo) => (extremo === 'maxima' ? [`${formatar(fatorKT(placa), 4)} no ${nome}`] : []);

type Corrente = { ik: number; pior: Falta | FaltaDupla; kts?: string[] };
function correnteEm(ponto: SeHouver<AteAqui>, condutor: Condutor, extremo: Extremo): SeHouver<Corrente> {
  if (falta(ponto)) return ponto;
  const faltas = (extremo === 'maxima' ? faltasNaMaxima : faltasDe)(ponto.rede, condutor);
  if (!faltas) return { falta: 'A corrente fase-neutro não se conhece: não há caminho do neutro até a fonte.' };
  const { ik, falta: pior } = piorFalta(faltas, extremo);
  return positivo(ik) ? { ik, pior, kts: ponto.kts } : { falta: 'Corrente de curto-circuito fora do que dá para calcular: confira a fonte, os cabos e os transformadores.' };
}
const DO_QUADRO: Condutor = { fases: 3, neutro: true };
const noPonto = (c: SeHouver<Corrente>): CurtoNoPonto => (falta(c) ? { maxima: null, tipo: null } : { maxima: c.ik, tipo: c.pior.tipo });

// ---- Memória ----

// A tensão da falta já vem multiplicada pelo que ela pede; na conta escrita, U é a do ponto.
const tensaoEntreFases = (tensao: number, de: Falta['de']) => (de === 'Z1' ? tensao * Math.sqrt(3) : de === '2 · Z1 + Z0' ? tensao / Math.sqrt(3) : tensao);

function passoDaIk(titulo: string, { ik, pior, kts }: Corrente, extremo: Extremo): Passo {
  const doKT = kts?.length ? `. KT (IEC 60909): ${kts.join('; ')}` : '';
  const c = FATOR_DE_TENSAO[extremo];
  const { tipo, tensao } = pior;
  if (!('z' in pior)) {
    const { z1, z0 } = pior;
    const escrita = (nome: string, { r, x }: typeof z1) => `${nome} com R = ${computado(r)} e X = ${computado(x)}`;
    return {
      titulo, formula: 'Ik = c · U / Zcc', substituicao: `Ik = ${formatar(c, 2)} · ${computado(tensao)} / ${computado((c * tensao) / ik)}`, valor: ik, unidade: 'A',
      casas: casasEmA(ik),
      referencia: `Falta ${tipo}, na fase que leva mais corrente. Zcc: |Z1 · (Z1 + 2 · Z0)| / |Z0 − k · Z1|, em Ω, com k = 1∠120° ou 1∠240°, o que der a maior corrente; `
        + `${escrita('Z1', z1)}, ${escrita('Z0', z0)}${z1.w ? `, mais ${computado(z1.w)} da fonte em Z1${z0.w ? ` e ${computado(z0.w)} em Z0` : ''}, no ângulo mais desfavorável` : ''}. `
        + `c: fator de tensão da IEC 60909${doKT}`,
    };
  }
  const { z, de } = pior;
  const [u, zcc] = [tensaoEntreFases(tensao, de), modulo(z, extremo)];
  const conta = (letra: string, tensaoDita: string, impedancia: string) => (de === 'Z1' ? `Ik = ${letra} · ${tensaoDita} / (√3 · ${impedancia})`
    : `Ik = ${de === '2 · Z1 + Z0' ? '√3 · ' : ''}${letra} · ${tensaoDita} / ${impedancia}`);
  return {
    titulo, formula: conta('c', 'U', 'Zcc'), substituicao: conta(formatar(c, 2), computado(u), computado(zcc)), valor: ik, unidade: 'A', casas: casasEmA(ik),
    referencia: `Falta ${tipo}. Zcc: módulo de ${de}, em Ω, com R = ${computado(z.r)} e X = ${computado(z.x)}`
      + `${z.w ? `, mais ${computado(z.w)} da fonte, no ângulo mais desfavorável` : ''}. c: fator de tensão da IEC 60909${doKT}`,
  };
}

const passoDoNeutro = ({ tensao, z1, z0 }: FaltaDupla, valor: number): Passo => {
  const c = FATOR_DE_TENSAO.maxima;
  const escrita = (nome: string, { w, r, x }: typeof z1) => `${nome} com R = ${computado(r)} e X = ${computado(x)}${w ? `, mais ${computado(w)} da fonte` : ''}`;
  return {
    titulo: 'Corrente do neutro na falta de duas fases a ele', formula: 'I = √3 · c · U / Zcc',
    substituicao: `I = √3 · ${formatar(c, 2)} · ${computado(tensao)} / ${computado((Math.sqrt(3) * c * tensao) / valor)}`, valor, unidade: 'A', casas: casasEmA(valor),
    referencia: `Maior que a Ik máxima, é a que verifica o cabo. Zcc: módulo de Z1 + 2 · Z0, em Ω; ${escrita('Z1', z1)}; ${escrita('Z0', z0)}`,
  };
};

// Um passo que não sai de fórmula nenhuma, mas de um valor dado: ainda assim, com a unidade.
const deOnde = (fonte: string) => (fonte === PROPRIO ? 'valor informado' : 'valor da linha de disjuntores');

// O R e o X do cabo de uma linha, na temperatura final de curto-circuito, que é a da Ik mínima.
function escreverOCabo({ fase, neutro, porFase, servico }: Condutores): string {
  const de = (cabos: Cabo[]) => {
    const { r, x } = porKm(cabos, 'minima', 'curto', servico);
    return `R = ${formatar(r, 4)} e X = ${formatar(x, 4)} Ω/km`;
  };
  const outro = neutro && de(neutro) !== de(fase) ? `; neutro, ${de(neutro)}` : '';
  return `Cabo da linha a ${paraCampo(Math.max(...fase.map((c) => graus(c, 'curto', servico))))} °C: ${de(fase)}${outro}${porFase > 1 ? `, cada um dos ${porFase} em paralelo` : ''}`;
}

// De onde sai o comprimento máximo: a impedância que ainda dá a corrente do disparo e, no cabo, os metros que faltam até ela.
function passosDoComprimento({ metros, livre, r, x, dr, dx, a, b }: Alcance, { tensao, z, de, tipo }: Falta, corrente: number): Passo[] {
  const c = FATOR_DE_TENSAO.minima;
  const u = tensaoEntreFases(tensao, de);
  const conta = (letra: string, tensaoDita: string, id: string, daFonte: string) => `Zmax = ${de === '2 · Z1 + Z0' ? '√3 · ' : ''}${letra} · ${tensaoDita} / `
    + `${de === 'Z1' ? `(√3 · ${id})` : id}${z.w ? ` - ${daFonte}` : ''}`;
  const porKm1000 = (v: number) => computado(v * 1000);
  return [
    {
      titulo: 'Impedância máxima para o disparo', formula: conta('c', 'U', 'Id', 'Zf'),
      substituicao: conta(formatar(c, 2), computado(u), paraCampo(corrente), computado(z.w)), valor: livre, unidade: 'Ω', casas: 5,
      referencia: `Falta ${tipo}: a de ${de}${z.w ? '; Zf é a da fonte, no ângulo mais desfavorável' : ''}`,
    },
    {
      titulo: 'Comprimento máximo pelo disparo', formula: 'Lmax = (√(b² + a · (Zmax² - R² - X²)) - b) / a',
      substituicao: `Lmax = (√(${computado(b)}² + ${computado(a)} · (${computado(livre)}² - ${computado(r)}² - ${computado(x)}²)) - ${computado(b)}) / ${computado(a)}`,
      valor: metros, unidade: 'm', paraBaixo: true,
      referencia: `Resolve |R + jX + L · (r + jx)| = Zmax, com a = r² + x² e b = R · r + X · x. Até o início da linha, R = ${computado(r)} e X = ${computado(x)}, em Ω; `
        + `na linha, r = ${porKm1000(dr)} e x = ${porKm1000(dx)}, em Ω/km (em a e b, por metro)`,
    },
  ];
}

// ---- Disjuntores ----

type Disjuntor = { alvo: string; in: number; curva: Trecho['curva']; tensao: number };
type Achada = { linha: LinhaDeDisjuntor; faixa: FaixaDeCorrente };
// Quem não tem curva B, C ou D não a leva no nome.
const nomeDoDisjuntor = ({ in: corrente, curva }: Disjuntor, semCurva = false) => `disjuntor de ${paraCampo(corrente)} A${semCurva ? '' : `, curva ${curva}`}`;

export const capacidadeEm = ({ capacidades }: LinhaDeDisjuntor, tensao: number) => daLista(capacidades)
  .filter((x) => positivo(x?.ate) && cabe(tensao, x.ate)).reduce<{ ate: number; ka: number } | null>((a, b) => (a && a.ate <= b.ate ? a : b), null);

// A curva é uma das dela, ou ela não tem curva; a tensão está coberta; e o In está numa das faixas.
export function serve(linha: LinhaDeDisjuntor, { in: corrente, curva, tensao }: Pick<Disjuntor, 'in' | 'curva' | 'tensao'>): FaixaDeCorrente | undefined {
  if (linha.curvas !== null && !(Array.isArray(linha.curvas) && linha.curvas.includes(curva))) return undefined;
  if (!capacidadeEm(linha, tensao)) return undefined;
  return daLista(linha.correntes).find((x) => positivo(x?.de) && positivo(x.ate) && cabe(x.de, corrente) && cabe(corrente, x.ate));
}

function linhaDoDisjuntor({ disjuntores, particulares }: Curto, d: Disjuntor): SeHouver<Achada> {
  const linhas = daLista(disjuntores).filter(Boolean);
  const quem = (semCurva?: boolean) => `ao ${nomeDoDisjuntor(d, semCurva)}, em ${paraCampo(d.tensao)} V`;
  const { linhaId } = particulares?.[d.alvo] ?? {};
  if (linhaId !== undefined) {
    const linha = linhas.find((x) => x.id === linhaId);
    if (!linha) return { falta: 'A linha de disjuntores escolhida não está mais no projeto: escolha outra.' };
    const faixa = serve(linha, d);
    return faixa ? { linha, faixa } : { falta: `A linha ${escrito(linha.nome) || 'escolhida'} não serve ${quem(linha.curvas === null)}: escolha outra.` };
  }
  for (const linha of linhas) {
    const faixa = serve(linha, d);
    if (faixa) return { linha, faixa };
  }
  return { falta: linhas.length ? `Nenhuma linha de disjuntores do projeto serve ${quem()}: acrescente uma ou informe os valores dele.`
    : `Informe a capacidade de interrupção do ${nomeDoDisjuntor(d)}: não há linha de disjuntores no projeto.` };
}

const PROPRIO = 'valor informado para este disjuntor';
const proprioDito = { de: PROPRIO, fonte: PROPRIO };

function capacidadeDe(curto: Curto, d: Disjuntor, achada: SeHouver<Achada>): SeHouver<{ ka: number; de: string; fonte: string }> {
  const { capacidade } = curto.particulares?.[d.alvo] ?? {};
  if (capacidade !== undefined) {
    if (!positivo(capacidade?.ka) || !positivo(capacidade.tensao)) return { falta: 'Informe a capacidade de interrupção deste disjuntor, em kA, maior que zero, e a tensão dela.' };
    return cabe(d.tensao, capacidade.tensao) ? { ka: capacidade.ka, ...proprioDito }
      : { falta: `A capacidade de interrupção informada para este disjuntor é a de até ${paraCampo(capacidade.tensao)} V, e ele está em ${paraCampo(d.tensao)} V: informe a desta tensão.` };
  }
  if (falta(achada)) return achada;
  const ka = capacidadeEm(achada.linha, d.tensao)?.ka;
  return positivo(ka) ? { ka, ...daLinha(achada.linha) }
    : { falta: `Informe a capacidade de interrupção da linha ${escrito(achada.linha.nome) || 'sem nome'} em ${paraCampo(d.tensao)} V, em kA.` };
}

// A corrente que garante o disparo instantâneo. `daCurva`: veio do múltiplo da curva.
function disparoDe(curto: Curto, d: Disjuntor, achada: SeHouver<Achada>): SeHouver<{ corrente: number; de: string; fonte: string; daCurva: boolean }> {
  const { disparo, linhaId } = curto.particulares?.[d.alvo] ?? {};
  if (disparo !== undefined) {
    return positivo(disparo) ? { corrente: disparo, ...proprioDito, daCurva: false } : { falta: 'Informe a corrente de disparo instantâneo deste disjuntor, em A, maior que zero.' };
  }
  if (!falta(achada) && achada.faixa.disparo !== null) {
    return positivo(achada.faixa.disparo) ? { corrente: achada.faixa.disparo, ...daLinha(achada.linha), daCurva: false }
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
  const de = `curva ${d.curva}, ${multiplo} × In`;
  return { corrente: multiplo * d.in, de, fonte: de, daCurva: true };
}

// O I²t que vale nesta Ik: o do primeiro ponto com `ik` igual ou maior, sem interpolar.
function energiaDe(curto: Curto, d: Disjuntor, achada: SeHouver<Achada>, ik: number): SeHouver<PontoDeEnergia & { de: string; fonte: string }> {
  const ka = ik / 1000;
  const ditos = `${emKa(ik)} kA`;
  const { energia: propria } = curto.particulares?.[d.alvo] ?? {};
  const valida = (x: PontoDeEnergia | null | undefined): x is PontoDeEnergia => positivo(x?.ik) && positivo(x?.i2t);
  if (propria !== undefined) {
    if (!valida(propria) || !positivo(propria.tensao)) return { falta: 'o I²t informado para este disjuntor está incompleto' };
    if (!cabe(d.tensao, propria.tensao)) return { falta: `o I²t informado para este disjuntor é o de até ${paraCampo(propria.tensao)} V, e ele está em ${paraCampo(d.tensao)} V` };
    return cabe(ka, propria.ik) ? { ...propria, ...proprioDito } : { falta: `o I²t informado para este disjuntor vale até ${paraCampo(propria.ik)} kA, abaixo dos ${ditos} no cabo` };
  }
  if (falta(achada)) return { falta: 'não há linha de disjuntores que o traga' };
  const { linha, faixa: { energia } } = achada;
  const nome = `a linha ${escrito(linha.nome) || 'sem nome'}`;
  if (!energia) return { falta: `${nome} não o traz` };
  if (!positivo(energia.tensao) || !cabe(d.tensao, energia.tensao)) return { falta: `${nome} não o traz para ${paraCampo(d.tensao)} V` };
  if (!positivo(energia.desde)) return { falta: `o da ${nome.slice(2)} está incompleto` };
  if (!cabe(energia.desde, ka)) return { falta: `o da ${nome.slice(2)} só vale a partir de ${paraCampo(energia.desde)} kA, acima dos ${ditos} no cabo` };
  const pontos = daLista(energia.pontos);
  if (!pontos.every(valida)) return { falta: `o da ${nome.slice(2)} está incompleto` };
  const ponto = pontos.filter((x) => cabe(ka, x.ik)).reduce<PontoDeEnergia | null>((a, b) => (a && a.ik <= b.ik ? a : b), null);
  return ponto ? { ...ponto, ...daLinha(linha) } : { falta: `o da ${nome.slice(2)} não chega aos ${ditos} no cabo` };
}

// O que a conferência guarda da linha usada, para saber se mudou.
const dadosDaLinha = (achada: SeHouver<Achada>, tensao: number): string | null => {
  if (falta(achada)) return null;
  const { linha, faixa: { disparo, energia: e } } = achada;
  return JSON.stringify([
    escrito(linha.nome), escrito(linha.fonte), capacidadeEm(linha, tensao)?.ka, disparo,
    e && [e.desde, e.tensao, daLista(e.pontos).map((x) => [x?.ik, x?.i2t]), escrito(e.fonte)],
  ]);
};

// E dos valores próprios do disjuntor. null: não há nenhum.
const valoresProprios = (meu?: DisjuntorParticular | null): string | null => {
  const { capacidade: c, disparo, energia: e } = meu ?? {};
  return c === undefined && disparo === undefined && e === undefined ? null : JSON.stringify([c && [c.ka, c.tensao], disparo, e && [e.ik, e.i2t, e.tensao]]);
};

// Por que a conferência deixou de valer; null: vale.
function conferenciaVencida(c: Conferencia, agora: Omit<Conferencia, 'referencia'>, semCurva: boolean): string | null {
  if (!escrito(c.referencia)) return 'falta a referência do catálogo';
  if (!positivo(c.suporta)) return 'falta a energia que o cabo conferido suporta';
  if (!positivo(c.ik) || !positivo(c.secao) || (c.neutro !== null && !positivo(c.neutro))) return 'faltam a Ik ou as seções dela';
  if (!cabe(agora.ik, c.ik)) {
    const par = parComparado(c.ik / 1000, agora.ik / 1000, TOLERANCIA);
    return `a corrente de curto no cabo passou de ${par.a} para ${par.b} kA`;
  }
  if (agora.secao < c.secao) return `a seção diminuiu de ${mm2(c.secao)} para ${mm2(agora.secao)}`;
  if (agora.neutro !== null && c.neutro === null) return 'a linha ganhou neutro';
  if (agora.neutro !== null && agora.neutro < c.neutro!) return 'a seção do neutro diminuiu';
  if (typeof c.origemCabo !== 'string' || chaveDeTexto(c.origemCabo) !== chaveDeTexto(agora.origemCabo)) return 'o cabo mudou';
  // A mesma família, com outro material ou outra isolação.
  if (!cabe(c.suporta, agora.suporta!)) return `o cabo suporta menos: ${formatar(agora.suporta!, 0)} A²s, e o conferido, ${formatar(c.suporta, 0)} A²s`;
  if (c.in !== agora.in) return 'a corrente do disjuntor mudou';
  if (!semCurva && c.curva !== agora.curva) return 'a curva do disjuntor mudou';
  if (c.tensao !== agora.tensao) return 'a tensão mudou';
  if (c.linhaId !== agora.linhaId) return 'a linha do disjuntor mudou';
  if (c.dadosDaLinha !== agora.dadosDaLinha) return 'os dados da linha do disjuntor mudaram';
  return c.proprios !== agora.proprios ? 'os valores próprios do disjuntor mudaram' : null;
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
  return {
    pendencias: [],
    ponto: nosDois((x) => {
      const saida = daMediaTensao(fonte as Placa, mva, u, x);
      return {
        rede: condutores ? estender(saida, condutores, cabo!.comprimento!, x, x === 'maxima' ? 'fria' : 'servico') : saida,
        kts: ktDe(fonte as Placa, 'transformador da fonte', x),
      };
    }),
    avisos: mva === null ? ['Fonte do curto-circuito: sem a potência de curto-circuito da média tensão, a rede é considerada infinita. A Ik mínima '
      + 'pode ser menor que a mostrada: confira o disparo dos disjuntores que passam com pouca folga.'] : [],
  };
}

// ---- O percurso ----

// Uma linha: um trecho de cabo com o disjuntor dele.
type Linha = {
  alvo: string; trecho: Trecho; resultado: ResultadoTrecho | undefined; condutor: Condutor; carregados: number;
  tensao: number | undefined; // entre fases
  avisos: string[];
  inicio: Ponto; onde: string; // onde o cabo começa
  noPonto: Condutor; // o que há ali: o disjuntor interrompe qualquer falta naquele ponto, e não só as dos condutores dele
};
// Um trecho antes da linha, com a seção automática, que pode mudar se a da linha mudar.
type Anterior = { alvo: string; secao: number };

// O projeto com estas seções fixadas, pelo alvo.
function comSecoesFixadas(p: Projeto, secoes: Record<string, number>): Projeto {
  const fixar = (alvo: string, t: Trecho): Trecho => (Object.hasOwn(secoes, alvo) ? { ...t, secao: secoes[alvo] } : t);
  const noTrafo = <T extends { secundario: Trecho }>(id: string, t?: T) => t && { transformador: { ...t, secundario: fixar(alvoDoSecundario(id), t.secundario) } };
  return {
    ...p,
    quadros: p.quadros.map((q) => ({ ...q, alimentador: fixar(q.id, q.alimentador), ...noTrafo(q.id, q.transformador) })),
    circuitos: p.circuitos.map((c) => ({ ...c, trecho: fixar(c.id, c.trecho), ...noTrafo(c.id, c.transformador) })),
  };
}

const SEM_SECAO = 'Curto-circuito não calculado: o trecho está sem seção e sem disjuntor.';
const POR_TERMINAR = 'Curto-circuito não calculado: espera um campo por terminar.';

// Só para a linha pedida: `redimensionar` calcula os trechos de um projeto mudado, sem o curto, para conferir as seções; `textos` é a saída.
type Pedido = { alvo: string; redimensionar: (novo: Projeto) => ResultadoProjeto; textos: string[] };

export function sugerirSecoesNoCurto(p: Projeto, r: ResultadoProjeto, porTerminar: PorTerminar, alvo: string, redimensionar: Pedido['redimensionar']): string[] {
  const pedido: Pedido = { alvo, redimensionar, textos: [] };
  percorrer(p, r, porTerminar, pedido);
  return pedido.textos;
}

export const calcularCurto = (p: Projeto, r: ResultadoProjeto, porTerminar: PorTerminar = { campos: new Set(), esperam: new Set() }): ResultadoCurto =>
  percorrer(p, r, porTerminar);

function percorrer(p: Projeto, r: ResultadoProjeto, porTerminar: PorTerminar, pedido?: Pedido): ResultadoCurto {
  const curto = p.curto!;
  const saida: ResultadoCurto = { origem: { maxima: null, tipo: null }, quadros: {}, linhas: {}, pendencias: [], avisos: [], semProtecao: {} };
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
  let comNeutro = false;

  const pendente = (texto: string, passos: Passo[] = []): Verificacao => ({ classe: 'pendente', texto, passos });

  // Só com cargas de reserva, o trecho não é dimensionado: não há o que verificar, e isso não é pendência.
  const soReservas = (circuitos: Circuito[]) => circuitos.length > 0 && circuitos.every((c) => c.cargas.length > 0 && c.cargas.every((x) => x.reserva));
  const semCarga = new Set<string>();
  const deReserva = [
    ...(semGerais ? [] : ordem).filter((q) => soReservas(circuitosAbaixo(p, ordem!, q.id))).map(({ id }) => ({ id, resultado: r.quadros[id] })),
    ...(semGerais ? [] : p.circuitos).filter((c) => soReservas([c])).map(({ id }) => ({ id, resultado: r.circuitos[id] })),
  ].filter(({ id, resultado }) => {
    const partes = [[id, resultado], [alvoDoSecundario(id), resultado?.secundario]] as const;
    return resultado && partes.every(([alvo, x]) => !x || (!x.dimensionado && !x.pendencias.length && !digitando(alvo) && !porTerminar.esperam.has(alvo)));
  }).map(({ id }) => id);
  for (const id of deReserva) for (const alvo of [id, alvoDoSecundario(id), alvoDoGeral(id)]) semCarga.add(alvo);

  // Os condutores de um trecho, com a seção que o dimensionamento deu.
  function condutoresDe({ alvo, trecho, resultado, carregados, condutor }: Linha): SeHouver<{ c: Condutores; familia: Cabo[]; d: Dimensionado }> {
    if (semGerais) return { falta: 'Curto-circuito não calculado: corrija antes os dados gerais do projeto.' };
    if (semCarga.has(alvo)) return { falta: SEM_SECAO };
    if (digitando(alvo) || porTerminar.esperam.has(alvo)) return { falta: POR_TERMINAR };
    const d = resultado?.dimensionado;
    if (!d) {
      // Com pendência, o trecho já diz o que lhe falta.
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
    comNeutro ||= condutor.neutro;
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
    let aMais: number | undefined; // casas em kA, quando duas igualariam os lados
    if (falta(capacidade)) v = pendente(capacidade.falta, passos);
    else if (falta(ik)) {
      v = pendente(ik.falta);
      daEspera.add(v);
    } else {
      const atende = cabe(ik.ik / 1000, capacidade.ka);
      const par = parComparado(capacidade.ka, ik.ik / 1000, TOLERANCIA);
      const texto = `Capacidade de interrupção de ${par.a} kA (${capacidade.de}), ${atende ? 'maior ou igual à' : 'menor que a'} Ik máxima de ${par.b} kA ${onde}.`;
      const [casas] = casasDoVeredito(ik.ik, capacidade.ka * 1000, atende, casasEmA);
      if (par.casas > 2) aMais = par.casas;
      const referencia = `${passos[0].referencia}. Capacidade de interrupção: ${capacidade.fonte}`;
      v = { classe: atende ? 'atende' : 'nao-atende', texto, passos: [{ ...passos[0], referencia, casas, limite: capacidade.ka * 1000, comparacao: texto }] };
      if (!atende) sugestoes.push(`Use um disjuntor com capacidade de interrupção de pelo menos ${formatar(Math.ceil(ik.ik / 10) / 100, 2)} kA em ${paraCampo(d.tensao)} V.`);
    }
    return { v, sugestoes, capacidade: falta(capacidade) ? null : capacidade.ka, casas: aMais };
  }

  const disjuntorDe = (alvo: string, trecho: Trecho, corrente: number, tensao: number): Disjuntor => ({ alvo, in: corrente, curva: trecho.curva, tensao });
  const achar = (d: Disjuntor): SeHouver<Achada> => linhaDoDisjuntor(curto, d);
  // `fonteDoI2t`: só quando o I²t da linha é o que vale para o disjuntor; '': não informada.
  const usada = (achada: SeHouver<Achada>, alvo?: string) => (falta(achada) ? null : {
    id: achada.linha.id, nome: achada.linha.nome, fonte: achada.linha.fonte,
    ...(alvo !== undefined && achada.faixa.energia && !curto.particulares?.[alvo]?.energia && { fonteDoI2t: escrito(achada.faixa.energia.fonte) }),
  });
  const semCurva = (achada: SeHouver<Achada>) => !falta(achada) && achada.linha.curvas === null;
  const conferido = (d: Disjuntor, achada: SeHouver<Achada>) => ({ in: d.in, curva: semCurva(achada) ? null : d.curva, tensao: d.tensao });
  const travado = (alvo: string) => (semDisjuntores || digitando(alvo) ? POR_TERMINAR : null);

  // O disjuntor que fica no barramento: o geral e o do trecho 2 de um quadro. Só a interrupção.
  function noBarramento(alvo: string, trecho: Trecho, corrente: number | null, tensao: number | undefined, q: Quadro, chegada: Ponto, avisos: string[]) {
    if (semCarga.has(alvo)) return;
    const ik = correnteEm(chegada.maxima, DO_QUADRO, 'maxima');
    const motivo = travado(alvo) ?? (corrente === null || tensao === undefined ? `Espera ${nomeDoAlvo(p, q.id)}, sem disjuntor calculado.` : null);
    if (motivo !== null) {
      saida.linhas[alvo] = semResultado(motivo, noPonto(ik), true, avisos);
      return;
    }
    const daEspera = new Set<Verificacao>();
    const d = disjuntorDe(alvo, trecho, corrente!, tensao!);
    const achada = achar(d);
    const { v, sugestoes, capacidade, casas } = interromper(d, achada, ik, `no quadro ${nomeDoQuadro(q)}`, daEspera);
    fechar(alvo, {
      noInicio: noPonto(ik), minimaNoFim: null, tipoDaMinima: null, interrupcao: v, sugestoes, avisos, linha: usada(achada), capacidade,
      disjuntor: conferido(d, achada), ...(casas !== undefined && { casas: { maxima: casas } }),
    }, daEspera);
  }

  // O que as verificações do disparo e do cabo usam de uma linha já dimensionada.
  type Feita = Linha & {
    c: Condutores; familia: Cabo[]; dimensionado: Dimensionado; d: Disjuntor; achada: SeHouver<Achada>; ik: SeHouver<Corrente>;
    limites: ReturnType<typeof suportavel>; // null: isolação fora da Tabela 30
    daEspera: Set<Verificacao>;
  };
  const foraDaTabela = ({ c }: Feita) =>
    `A isolação ${c.fase[0].isolacao.trim() || 'do cabo'} não está na Tabela 30 da NBR 5410: escolha um cabo de PVC, LSHF/A, EPR, HEPR ou XLPE.`;

  // As seções maiores da família, cada uma com o neutro que o dimensionamento daria a ela.
  function maioresQue({ c, familia, dimensionado, trecho, condutor, carregados }: Feita): Condutores[] {
    const neutroDe = (secao: number) => secaoDoNeutro(secao, {
      sistema: condutor.fases === 3 ? 'tri' : 'mono', comNeutro: condutor.neutro, neutroReduzido: trecho.neutroReduzido && carregados !== 4,
    });
    return [...new Set(familia.map((k) => k.secao))].filter((x) => x > dimensionado.secao).sort((x, y) => x - y)
      .flatMap((secao) => comSecao(familia, secao, neutroDe(secao), c) ?? []);
  }

  // Os trechos antes da linha cuja seção automática depende da dela: o trecho 1 do mesmo circuito, que divide a queda com o 2, e
  // quem está no mesmo eletroduto.
  function anterioresDe({ alvo, trecho }: Linha): Anterior[] {
    const doCircuito = p.circuitos.find((c) => c.id === alvo || alvoDoSecundario(c.id) === alvo);
    const saem: Anterior[] = [];
    const grupos = new Set([chaveDoEletroduto(trecho.eletroduto)]);
    const conferir = (id: string, t: Trecho, resultado: ResultadoTrecho | undefined, mesmoCircuito = false) => {
      const grupo = chaveDoEletroduto(t.eletroduto);
      if (id === alvo || t.secao !== null || !resultado?.dimensionado || !(mesmoCircuito || (grupo && grupos.has(grupo)))) return;
      saem.push({ alvo: id, secao: resultado.dimensionado.secao });
      grupos.add(grupo);
    };
    if (doCircuito && doCircuito.id !== alvo) conferir(doCircuito.id, doCircuito.trecho, r.circuitos[doCircuito.id], true);
    let quadro = p.quadros.find((q) => q.id === (doCircuito?.quadroId ?? alvo));
    for (let passos = 0; quadro && passos <= p.quadros.length; passos++) {
      const { id, alimentador, transformador, paiId } = quadro;
      if (transformador) conferir(alvoDoSecundario(id), transformador.secundario, r.quadros[id]?.secundario);
      conferir(id, alimentador, r.quadros[id]);
      quadro = p.quadros.find((q) => q.id === paiId);
    }
    return saem;
  }

  // A seção maior que resolve, com os outros trechos como ficariam com ela. `fixar`: o que, para isso, precisa manter a seção de hoje.
  // `resolve`: se bastaria com os outros como estão.
  function secaoQueResolve(f: Feita, qual: 'disparo' | 'cabo', resolve: (m: Condutores) => boolean): { secao: number; fixar: Anterior[] } | null {
    const [bastam, outras]: number[][] = [[], []];
    for (const m of maioresQue(f)) (resolve(m) ? bastam : outras).push(m.fase[0].secao);
    const depoisDoTrafo = p.circuitos.some((c) => alvoDoSecundario(c.id) === f.alvo);
    // Fora de eletroduto e antes de qualquer transformador de circuito, a seção não muda a de nenhum trecho antes dela.
    if (!depoisDoTrafo && !chaveDoEletroduto(f.trecho.eletroduto)) return bastam.length ? { secao: bastam[0], fixar: [] } : null;
    const anteriores = anterioresDe(f);
    // As outras também: a seção maior pode aumentar a de um trecho antes dela.
    for (const [secoes, fixar] of [[bastam, []], [outras, []], [anteriores.length ? bastam : [], anteriores]] as [number[], Anterior[]][]) {
      const fixadas = Object.fromEntries(fixar.map((x) => [x.alvo, x.secao]));
      const secao = secoes.find((s) => {
        const novo = comSecoesFixadas(p, { ...fixadas, [f.alvo]: s });
        return calcularCurto(novo, pedido!.redimensionar(novo), porTerminar).linhas[f.alvo]?.[qual]?.classe === 'atende';
      });
      if (secao !== undefined) return { secao, fixar };
    }
    return null;
  }
  const aumentar = ({ secao, fixar }: { secao: number; fixar: Anterior[] }, oQueFaz = '') => {
    const ditos = fixar.map((x) => `fixe em ${mm2(x.secao)} a seção de ${nomeDoAlvo(p, x.alvo)}${p.circuitos.some((c) => c.id === x.alvo) ? ', antes do transformador' : ''}`);
    return `Aumente a seção para ${mm2(secao)}${oQueFaz}${ditos.length ? ` e ${ditos.join('; ')} (${fixar.length > 1 ? 'mudariam' : 'mudaria'} com a seção automática)` : ''}`;
  };

  // O cabo da linha vai à temperatura final de curto; os de cima, à de serviço.
  const noFimCom = ({ inicio, trecho, condutor }: Linha, condutores: Condutores): SeHouver<Corrente> => (falta(inicio.minima) ? inicio.minima
    : correnteEm({ rede: estender(inicio.minima.rede, condutores, trecho.comprimento!, 'minima', 'curto') }, condutor, 'minima'));

  function dispara(f: Feita): {
    v: Verificacao; minima: SeHouver<Corrente>; comprimentoMaximo?: number; sugestoes: string[]; secao?: () => string; casas?: number;
  } {
    const { c, trecho, condutor, d, limites } = f;
    const minima = limites ? noFimCom(f, c) : { falta: foraDaTabela(f) };
    const garantia = disparoDe(curto, d, f.achada);
    const doFim = (x: Corrente): Passo => {
      const passo = passoDaIk('Ik mínima no fim da linha', x, 'minima');
      return { ...passo, referencia: `${passo.referencia}. ${escreverOCabo(c)}` };
    };
    if (falta(minima) || falta(garantia)) {
      const v = pendente(limites && falta(garantia) ? garantia.falta : (minima as { falta: string }).falta,
        falta(minima) ? [] : [doFim(minima)]);
      if (limites && !falta(garantia)) f.daEspera.add(v);
      return { v, minima, sugestoes: [] };
    }
    const { corrente, de, fonte, daCurva } = garantia;
    const { rede } = f.inicio.minima as { rede: Rede };
    // No início, só as faltas que estes condutores permitem.
    const comUm = faltasDe(estender(rede, c, 1, 'minima', 'curto'), condutor)!;
    const comprimentos = faltasDe(rede, condutor)!.map((x, i) => ({ x, alcance: comprimentoPara(corrente, x, comUm[i]) }));
    const menor = comprimentos.reduce((a, b) => (!a.alcance || (b.alcance && a.alcance.metros <= b.alcance.metros) ? a : b));
    const comprimentoMaximo = menor.alcance?.metros;
    const atende = cabe(corrente, minima.ik);
    const [daIk, doDisparo] = casasDoVeredito(minima.ik, corrente, atende, casasEmA);
    const texto = `Ik mínima de ${formatar(minima.ik, daIk)} A no fim da linha, ${atende ? 'maior ou igual aos' : 'menor que os'} `
      + `${formatar(corrente, doDisparo)} A que garantem o disparo instantâneo (${de}).`;
    const passos: Passo[] = [
      { ...doFim(minima), casas: daIk, limite: corrente, comparacao: texto },
      {
        titulo: 'Disparo instantâneo', formula: daCurva ? 'Id = m · In' : `Id = ${deOnde(fonte)}`,
        substituicao: daCurva ? `Id = ${MULTIPLOS[d.curva]} · ${paraCampo(d.in)}` : `Id = ${paraCampo(corrente)}`, valor: corrente, unidade: 'A', casas: doDisparo,
        referencia: fonte,
      },
      ...(menor.alcance ? passosDoComprimento(menor.alcance, menor.x, corrente) : []),
    ];
    const v: Verificacao = { classe: atende ? 'atende' : 'nao-atende', texto, passos };
    const resto = { v, minima, ...(comprimentoMaximo !== undefined && { comprimentoMaximo }), ...(daIk > casasEmA(minima.ik) && { casas: daIk + 3 }) };
    if (atende) return { ...resto, sugestoes: [] };

    // Outra curva pode levar a outra linha de disjuntores, com outro disparo.
    const outra = daCurva && (['C', 'B'] as const).flatMap((curva) => {
      const outro = { ...d, curva };
      const x = MULTIPLOS[curva] < MULTIPLOS[d.curva] ? disparoDe(curto, outro, linhaDoDisjuntor(curto, outro)) : { falta: '' };
      return !falta(x) && cabe(x.corrente, minima.ik) ? [{ curva, corrente: x.corrente }] : [];
    })[0];
    const secao = () => {
      const resolve = secaoQueResolve(f, 'disparo', (m) => { const x = noFimCom(f, m); return !falta(x) && cabe(corrente, x.ik); });
      return resolve ? `${aumentar(resolve)}: a Ik mínima passa a garantir o disparo.`
        : `Nenhuma seção maior desta família garante o disparo com ${paraCampo(trecho.comprimento!)} m.`;
    };
    const metros = comprimentoMaximo === undefined ? 0 : Math.floor(comprimentoMaximo * 10) / 10;
    return {
      ...resto, secao,
      sugestoes: [
        ...(outra ? [`Use um disjuntor de ${paraCampo(d.in)} A de curva ${outra.curva}, que dispara com ${paraCampo(outra.corrente)} A.`] : []),
        ...(daCurva ? [] : [`Use um disjuntor de disparo instantâneo garantido até ${formatar(Math.floor(minima.ik), 0)} A ou, se for ajustável, informe o ajuste, com a tolerância.`]),
        ...(metros > 0 ? [`Com esta seção e este disjuntor, o comprimento máximo é de ${formatar(metros, 1)} m.`] : []),
      ],
    };
  }

  // Com a Ik máxima no início da linha.
  function aquece(f: Feita, disparou: boolean): { v: Verificacao; aConferir?: CurtoNaLinha['aConferir']; conferido?: true; secao?: () => string } {
    const { alvo, trecho, condutor, dimensionado, d, achada, ik, limites, inicio, noPonto: doPonto } = f;
    if (falta(ik)) {
      const v = pendente(limites ? ik.falta : foraDaTabela(f));
      if (limites) f.daEspera.add(v);
      return { v };
    }
    // O cabo leva a Ik de fase ou, na falta de duas fases ao neutro, a do neutro, que depois de um triângulo-estrela pode ser maior.
    const dupla = condutor.neutro && condutor.fases > 1 ? faltasNaMaxima((inicio.maxima as { rede: Rede }).rede, doPonto)?.find((x) => !('z' in x)) : undefined;
    const noNeutro = dupla ? correnteNoNeutro(dupla as FaltaDupla) : 0;
    const doNeutro = !cabe(noNeutro, ik.ik);
    const correnteNoCabo = doNeutro ? noNeutro : ik.ik;
    const aConferir = {
      ik: correnteNoCabo, secao: dimensionado.secao, neutro: condutor.neutro ? dimensionado.neutro : null, suporta: limites?.energia ?? 0, origemCabo: trecho.origemCabo, in: d.in, curva: d.curva,
      tensao: d.tensao, linhaId: falta(achada) ? null : achada.linha.id, dadosDaLinha: dadosDaLinha(achada, d.tensao),
      proprios: valoresProprios(curto.particulares?.[alvo]),
    };
    if (!limites) return { v: pendente(foraDaTabela(f)), aConferir };

    const { k, secao, energia: suporta } = limites;
    energiaNaoNormalizada ||= secao < 10;
    comLshf ||= f.c.fase[0].isolacao.trim().toUpperCase() === 'LSHF/A';
    const passos: Passo[] = [...(doNeutro ? [passoDoNeutro(dupla as FaltaDupla, noNeutro)] : []), {
      titulo: 'Energia que o cabo suporta', formula: 'Ecabo = k² · S²', substituicao: `Ecabo = ${paraCampo(k)}² · ${paraCampo(secao)}²`, valor: suporta, unidade: 'A²s', casas: 0,
      referencia: 'NBR 5410, Tabela 30; S é a de um só condutor, a menor entre fase e neutro',
    }];
    const comparar = (energia: number, titulo: string, de: string, passo: Passo): Verificacao => {
      const atende = cabe(energia, suporta);
      const [casas, doCabo] = casasDoVeredito(energia, suporta, atende, inteiras);
      const texto = `${titulo} de ${formatar(energia, casas)} A²s (${de}), ${atende ? 'dentro dos' : 'acima dos'} ${formatar(suporta, doCabo)} A²s `
        + `que o cabo de ${mm2(secao)} suporta.`;
      const antes = passos.map((x) => (x.unidade === 'A²s' ? { ...x, casas: doCabo } : x));
      return { classe: atende ? 'atende' : 'nao-atende', texto, passos: [...antes, { ...passo, casas, limite: suporta, comparacao: texto }] };
    };

    const em100ms = correnteNoCabo ** 2 * TEMPO;
    if (disparou && cabe(em100ms, suporta)) {
      return { aConferir, v: comparar(em100ms, 'Energia em 0,1 s', 'disparo instantâneo', {
        titulo: 'Energia em 0,1 s', formula: 'E = I² · t', substituicao: `E = ${computado(correnteNoCabo)}² · 0,1`, valor: em100ms, unidade: 'A²s',
        referencia: `Supõe o disparo instantâneo concluído em até 0,1 s; I é ${doNeutro ? 'a corrente do neutro, maior que a Ik máxima,' : 'a Ik máxima'} no início da linha`,
      }) };
    }
    const energia = energiaDe(curto, d, achada, correnteNoCabo);
    if (!falta(energia)) {
      const v = comparar(energia.i2t, 'I²t do disjuntor', energia.de, {
        titulo: 'I²t do disjuntor', formula: 'Edisj = I²t(Ik)', substituicao: `Edisj = I²t(${paraCampo(energia.ik)} kA)`, valor: energia.i2t, unidade: 'A²s',
        referencia: `Ponto usado: ${paraCampo(energia.ik)} kA, o ${energia.fonte === PROPRIO ? 'informado' : 'primeiro'} que cobre os ${emKa(correnteNoCabo)} kA no cabo. `
          + `${energia.fonte[0].toUpperCase()}${energia.fonte.slice(1)}`,
      });
      if (v.classe === 'atende') return { v, aConferir };
      return { v, aConferir, secao: () => {
        const resolve = secaoQueResolve(f, 'cabo', (m) => { const x = suportavel(m); return x !== null && cabe(energia.i2t, x.energia); });
        return resolve ? `${aumentar(resolve, ', que suporta o I²t deste disjuntor')}, ou use um disjuntor com I²t menor.`
          : 'Nenhuma seção maior desta família suporta o I²t deste disjuntor: use um com I²t menor.';
      } };
    }
    const feita = curto.particulares?.[alvo]?.conferido;
    const vencida = feita && conferenciaVencida(feita, aConferir, semCurva(achada));
    if (feita && !vencida) {
      return { aConferir, conferido: true, v: { classe: 'atende', texto: `Conferido no catálogo do fabricante: ${feita.referencia.trim()}.`, passos } };
    }
    return { aConferir, v: pendente(`${vencida ? `A conferência do cabo no catálogo não vale mais: ${vencida}. ` : ''}Informe o I²t do ${nomeDoDisjuntor(d, semCurva(achada))}, para ${emKa(correnteNoCabo)} kA${doNeutro ? ', a corrente do neutro' : ''}: `
      + `${energia.falta}. O cabo suporta ${formatar(suporta, 0)} A²s. Ou confira no catálogo e escreva a referência.`, passos) };
  }

  // A linha com o disjuntor no início: as três verificações.
  function verificar(l: Linha) {
    const { alvo, trecho, tensao, avisos } = l;
    if (semCarga.has(alvo)) return;
    const ik = correnteEm(l.inicio.maxima, l.noPonto, 'maxima');
    const x = condutoresDe(l);
    const motivo = falta(x) ? x.falta : travado(alvo) ?? (tensao === undefined ? 'Espera a tensão do trecho.' : null);
    if (falta(x) || motivo !== null) {
      saida.linhas[alvo] = semResultado(motivo!, noPonto(ik), false, avisos);
      return;
    }
    const d = disjuntorDe(alvo, trecho, x.d.in, tensao!);
    const achada = achar(d);
    const daEspera = new Set<Verificacao>();
    const feita: Feita = { ...l, c: x.c, familia: x.familia, dimensionado: x.d, d, achada, ik, limites: suportavel(x.c), daEspera };
    const interrupcao = interromper(d, achada, ik, l.onde, daEspera);
    const { v: disparo, minima, comprimentoMaximo, sugestoes, secao, casas: daMinima } = dispara(feita);
    const cabo = aquece(feita, disparo.classe === 'atende');
    const secoes = [secao, cabo.secao].filter((x) => x !== undefined);
    if (pedido?.alvo === alvo) pedido.textos = secoes.map((x) => x());
    fechar(alvo, {
      noInicio: noPonto(ik), minimaNoFim: falta(minima) ? null : minima.ik, tipoDaMinima: falta(minima) ? null : minima.pior.tipo,
      interrupcao: interrupcao.v, disparo, cabo: cabo.v, ...(comprimentoMaximo !== undefined && { comprimentoMaximo }),
      sugestoes: [...interrupcao.sugestoes, ...sugestoes], ...(secoes.length > 0 && { secaoASugerir: true as const }), avisos, linha: usada(achada, alvo), capacidade: interrupcao.capacidade,
      ...(cabo.aConferir && { aConferir: cabo.aConferir }), ...(cabo.conferido && { conferido: true as const }), disjuntor: conferido(d, achada),
      ...((interrupcao.casas ?? daMinima) !== undefined && {
        casas: { ...(interrupcao.casas !== undefined && { maxima: interrupcao.casas }), ...(daMinima !== undefined && { minima: daMinima }) },
      }),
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
      alvo: q.id, trecho: q.alimentador, resultado: doQuadro, condutor: { fases: 3, neutro: alimentadorComNeutro(q) },
      carregados: alimentadorComNeutro(q) ? carregadosDe(3, true, q.alimentador.neutroCarregado) : 3, avisos: [],
      tensao: tensoesDaEntrada(p, q.id)?.linha, inicio, noPonto: DO_QUADRO, onde: pai ? `no quadro ${nomeDoQuadro(pai)}` : 'na origem',
    };
    verificar(primeiro);
    let chegada = fimDe(primeiro);
    if (trafo) {
      const saiu = errosDoTrafo(trafo).length || digitando(alvoDoTrafo(q.id)) || !tensoes ? semTrafo(q) : seguir(chegada, (rede, x) => {
        const depois = passarPeloTrafo(rede, trafo.ligacao, trafo as Placa, tensoes.linha, 3, x);
        return depois ? { rede: depois, kts: ktDe(trafo as Placa, nomeDoTrafo(q), x) } : { falta: `Espera os dados do ${nomeDoTrafo(q)}.` };
      });
      const segundo = alvoDoSecundario(q.id);
      chegada = fimDe({
        alvo: segundo, trecho: trafo.secundario, resultado: doQuadro?.secundario, condutor: DO_QUADRO, avisos: [],
        carregados: carregadosDe(3, true, trafo.secundario.neutroCarregado), tensao: tensoes?.linha,
        inicio: saiu, noPonto: DO_QUADRO, onde: `na saída do ${nomeDoTrafo(q)}`,
      });
      const metros = trafo.secundario.comprimento;
      const semProtecao = `A linha ${positivo(metros) && !digitando(segundo) ? `de ${paraCampo(metros)} m ` : ''}entre o ${nomeDoTrafo(q)} e o quadro ${nomeDoQuadro(q)} não tem proteção `
        + 'contra curto-circuito no início dela. A NBR 5410, 5.3.5.3 a), só aceita isso se a linha reduzir ao mínimo o risco de curto e não ficar perto de '
        + 'materiais combustíveis. O app não verifica: confirme as duas condições.';
      if (!semCarga.has(segundo)) saida.semProtecao[segundo] = semProtecao;
      noBarramento(segundo, trafo.secundario, doQuadro?.secundario?.dimensionado?.in ?? null, tensoes?.linha, q, chegada, [semProtecao]);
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
      alvo: c.id, trecho: c.trecho, resultado: doCircuito, condutor: { fases: n, neutro: c.comNeutro }, avisos: [],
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
      carregados: monofasico ? 2 : carregadosDe(3, trafo.comNeutro, trafo.secundario.neutroCarregado), tensao: tensoes?.linha,
      avisos: [`Um curto entre o ${nomeDoTrafo(c)} e o disjuntor do trecho depois dele não é verificado.`], onde: `na saída do ${nomeDoTrafo(c)}`,
      inicio: semDados ? semTrafo(c) : semRetorno ? nosDois(() => ({ falta: SEM_RETORNO })) : seguir(fimDe(primeiro), (rede, x) => {
        const depois = passarPeloTrafo(rede, trafo.ligacao, trafo as Placa, tensoes!.linha, n, x);
        return depois ? { rede: depois, kts: ktDe(trafo as Placa, nomeDoTrafo(c), x) } : { falta: SEM_RETORNO };
      }),
    });
  }

  const motores = p.circuitos.some((c) => ativas(c.cargas).some((x) => x.tipo === 'motor-tri' || x.tipo === 'motor-mono'));
  saida.avisos = [
    ...fonte.avisos,
    ...(curto.fonte?.modo === 'transformador' && curto.fonte.cabo ? ['O cabo do transformador da fonte até a origem não é verificado em capacidade, queda nem curto-circuito.'] : []),
    ...(p.origem === 'trafo-ou-gerador' ? [`O curto-circuito foi calculado para ${curto.fonte?.modo === 'corrente' ? 'a corrente informada' : 'o transformador informado'}. `
      + 'Com gerador, a corrente é bem menor: verifique à parte o disparo dos disjuntores.'] : []),
    ...deReserva.map((id) => `${nomeDoAlvo(p, id)}: só há cargas de reserva, e o trecho não tem o que verificar no curto-circuito.`),
    ...(motores ? ['Há motores no projeto: a contribuição deles para o curto-circuito não entra na conta e aumenta a Ik máxima.'] : []),
    ...(comNeutro ? ['A capacidade de interrupção do polo neutro, nos disjuntores que seccionam o neutro, não é verificada.'] : []),
    ...(comLshf ? ['Isolação LSHF/A: não está na Tabela 30 da NBR 5410; o k e a temperatura final são os do PVC, como no guia da Prysmian.'] : []),
    ...(energiaNaoNormalizada ? ['Cabos abaixo de 10 mm²: o k da NBR 5410 ainda não está normalizado para essas seções.'] : []),
  ];
  return saida;
}
