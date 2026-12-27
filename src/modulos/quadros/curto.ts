// Curto-circuito básico: a corrente em cada quadro, a capacidade de interrupção dos disjuntores principais e dos circuitos
// marcados e, só se o usuário quiser, o disparo instantâneo no fim da linha. O I²t que o cabo suporta não se verifica: vai na
// especificação de compra. É uma conta à parte, depois do dimensionamento, e não o muda: reprova e diz o que resolveria. O que
// falta deixa pendente, nunca ATENDE.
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
  alimentadorComNeutro, alvoDoGeral, alvoDoSecundario, alvoDoTrafo, circuitoAnalisado, circuitosAbaixo, geralDoQuadro, nomeDoAlvo, nomeDoCircuito, nomeDoQuadro, nomeDoTrafo, ordemDosQuadros, polosDepoisDoTrafo,
  tensaoDaCarga, tensoesDaEntrada, tensoesDoQuadro, type Circuito, type Curto, type FaixaDeCorrente, type FonteDeCurto,
  type LinhaDeDisjuntor, type Projeto, type Quadro, type Trecho,
} from './projeto';
import { ativas, errosDoTrafo } from './rede';
import { adotarPlaca, demandaNaOrigem, type DemandaNaOrigem, type PlacaAdotada } from './tabelaDeTrafos';
import { errosDoTrafoDaCarga } from './trafoDoCircuito';
import { erroDasTensoes, type Placa } from './transformador';

export type Verificacao = {
  classe: 'atende' | 'nao-atende' | 'pendente'; texto: string; passos: Passo[];
  naTela?: string; // como a linha da tela o diz, sem repetir a corrente e o kA que ela já mostra
};
export type CurtoNoPonto = { maxima: number | null; tipo: TipoDeCurto | null }; // A
export type CurtoNaLinha = {
  noInicio: CurtoNoPonto; // onde o disjuntor está: no trecho 2 de um quadro e no geral, o barramento do quadro
  minimaNoFim: number | null; tipoDaMinima: CurtoNoPonto['tipo'];
  interrupcao: Verificacao; disparo?: Verificacao; // o disparo, ausente quando não se aplica ou não se verifica
  comprimentoMaximo?: number; // m, pelo disparo
  sugestoes: string[]; avisos: string[];
  disjuntor?: { in: number; curva: Trecho['curva'] | null; tensao: number }; // o que foi conferido; curva null: a linha usada não tem
  casas?: { maxima?: number; minima?: number }; // em kA: as casas que um motivo precisou a mais, para a corrente sair igual ao lado
  secaoASugerir?: true; // há reprovação que uma seção maior pode resolver: `sugerirSecoes` diz qual
  linha: { id: string; nome: string; fonte: string } | null; // a de disjuntores usada
  capacidade: number | null; // kA
  kaMinimo: number | null; // o da série que cobre a Ik daqui; null: não se conhece a Ik
  i2tMaximo: number | null; // A²s que o cabo da linha suporta; null: não se conhece, ou o disjuntor está no barramento
  especificacao: string | null; // o disjuntor a comprar, por extenso
};
export type ResultadoCurto = {
  fonte?: PlacaAdotada; // só quando é um transformador e nada falta
  // A que estima a potência da fonte, em kVA, e de onde saiu: demanda, corrente do alimentador ou disjuntor principal fixado; null: não se conhece.
  demandaKva: number | null; demandaDe: DemandaNaOrigem['de'] | null; demandaIn?: number;
  origem: CurtoNoPonto; quadros: Record<string, CurtoNoPonto>;
  linhas: Record<string, CurtoNaLinha>; // pelo alvo, como em `particulares`
  pendencias: { alvoId: string | null; mensagem: string }[]; // as reprovações e o que falta, uma vez cada; quem só espera por outro não entra
  avisos: string[];
  foraDoRelatorio: string[]; // os avisos que dizem o que não se verifica: só na tela
  avisosDosQuadros: Record<string, string>; // só para a tela: a Ik que os disjuntores dos circuitos não analisados precisam suportar
  semProtecao: Record<string, string>; // a linha de um transformador ao quadro, pelo alvo: o aviso de que depende da montagem
};

export const verificacoesDe = (x: CurtoNaLinha | undefined): Verificacao[] => (x ? [x.interrupcao, x.disparo ?? []].flat() : []);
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

// Em kA, sem o arredondamento fazer um kA insuficiente parecer suficiente; `casas`: as que um motivo precisou a mais.
export const textoDoCurto = (ik: number | null, casas?: number) => (ik === null ? '–' : casas === undefined ? emKa(ik).texto : textoDaCorrente(ik, casas));

// Como o Word e a folha dizem o que o curto verificou.
export const escopoDoCurto = (comDisparo: boolean) =>
  `Curto-circuito: capacidade de interrupção dos disjuntores analisados${comDisparo ? ' e disparo no fim da linha' : ''}.`;

// Sem geral no quadro, o alimentador da origem é o disjuntor principal. Nas pendências, o nome não muda.
export const nomeDoPrincipal = (q: Quadro): string | null =>
  (q.paiId === null && !q.transformador ? `Disjuntor principal (alimentador de ${nomeDoQuadro(q)})` : null);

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
  return [[`${paraCampo(disjuntor.in)} A`, curvaDita(disjuntor.in, disjuntor.curva)].filter(Boolean).join(' '), linha && (linha.nome.trim() || 'linha sem nome')]
    .filter(Boolean).join(' · ');
}

// Os campos do curto por terminar: `curto.fonte...`, `curto.disjuntores...` e, de um disjuntor, `<alvo>.curto:...`.
export const estaDigitando = ({ campos }: PorTerminar, alvo: string) => campos.size > 0 && [...campos].some((c) => c.startsWith(`${alvo}.`));

const MULTIPLOS = { B: 5, C: 10, D: 20 }; // × In: o fim da faixa de disparo instantâneo de cada curva
const MAXIMO_DA_CURVA = 125; // A
// Acima disso o disjuntor não se pede por curva.
export const curvaDita = (corrente: number, curva: Trecho['curva'] | null) => (cabe(corrente, MAXIMO_DA_CURVA) ? curva : null);

const positivo = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const inteiro = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;
const cabe = (a: number, b: number): boolean => a <= b * (1 + TOLERANCIA);
// Só o texto se arredonda: correntes em A sem casas a partir de 100 A.
const casasEmA = (a: number) => (a >= 100 ? 0 : 2);
const mm2 = (secao: number) => `${paraCampo(secao)} mm²`;
// O curto pode chegar danificado: o que não é lista ou texto vale como vazio.
const daLista = <T,>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
const escrito = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
// Nos motivos e na memória vai só o nome da linha; o catálogo fica na tabela de disjuntores.
const nomear = ({ nome }: Pick<LinhaDeDisjuntor, 'nome'>) => escrito(nome) || 'linha sem nome';
const daLinha = (l: LinhaDeDisjuntor) => ({ de: nomear(l), fonte: `${nomear(l)}, ver a tabela de disjuntores` });

// As capacidades de interrupção que se encontram, em kA.
export const SERIE_DE_KA: readonly number[] = [3, 4.5, 5, 6, 10, 15, 16, 18, 20, 25, 35, 36, 50, 65, 70, 85, 100];
// A menor que cobre a corrente; acima da série, a própria corrente, em kA inteiros para cima.
export const kaMinimo = (ikEmA: number): number => SERIE_DE_KA.find((ka) => cabe(ikEmA / 1000, ka)) ?? Math.ceil((ikEmA / 1000) * (1 - TOLERANCIA));
// A corrente escrita em kA, com as casas que a separam do maior kA que não a cobre.
export function emKa(ik: number): { texto: string; casas: number } {
  const minimo = kaMinimo(ik);
  const insuficiente = SERIE_DE_KA.findLast((ka) => ka < minimo && minimo <= 100) ?? minimo - 1;
  const { b, casas } = parComparado(insuficiente, ik / 1000, TOLERANCIA);
  return { texto: `${b} kA`, casas };
}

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

type Disjuntor = { alvo: string; in: number; curva: Trecho['curva']; tensao: number; fase?: number }; // tensao: entre fases; fase: fase-neutro, nos circuitos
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

// Falta vazia: ninguém escolheu uma, e nenhuma serve.
function linhaDoDisjuntor({ disjuntores, particulares }: Curto, d: Disjuntor): SeHouver<Achada> {
  const linhas = daLista(disjuntores).filter(Boolean);
  const { linhaId } = particulares?.[d.alvo] ?? {};
  if (linhaId !== undefined) {
    const linha = linhas.find((x) => x.id === linhaId);
    if (!linha) return { falta: 'A linha de disjuntores escolhida não está mais no projeto.' };
    const faixa = serve(linha, d);
    return faixa ? { linha, faixa } : { falta: `A linha ${escrito(linha.nome) || 'escolhida'} não serve ao ${nomeDoDisjuntor(d, linha.curvas === null)}, em ${paraCampo(d.tensao)} V.` };
  }
  for (const linha of linhas) {
    const faixa = serve(linha, d);
    if (faixa) return { linha, faixa };
  }
  return { falta: '' };
}

const PROPRIO = 'valor informado para este disjuntor';
const proprioDito = { de: PROPRIO, fonte: PROPRIO };

// Falta: por que o kA que havia não vale; vazia, se não havia nenhum.
function capacidadeDe(curto: Curto, d: Disjuntor, achada: SeHouver<Achada>): SeHouver<{ ka: number; de: string; fonte: string }> {
  const { capacidade } = curto.particulares?.[d.alvo] ?? {};
  if (capacidade !== undefined) {
    if (!positivo(capacidade?.ka) || !positivo(capacidade.tensao)) return { falta: 'O kA informado para este disjuntor não é maior que zero, ou está sem a tensão.' };
    return cabe(d.tensao, capacidade.tensao) ? { ka: capacidade.ka, ...proprioDito }
      : { falta: `O kA deste disjuntor foi escolhido para até ${paraCampo(capacidade.tensao)} V, e ele está em ${paraCampo(d.tensao)} V.` };
  }
  if (falta(achada)) return achada;
  const ka = capacidadeEm(achada.linha, d.tensao)?.ka;
  return positivo(ka) ? { ka, ...daLinha(achada.linha) }
    : { falta: `A linha ${escrito(achada.linha.nome) || 'sem nome'} está sem a capacidade de interrupção em ${paraCampo(d.tensao)} V.` };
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

// Como se pede no balcão. `noCabo`: o I²t que o cabo suporta e a corrente nele; null: sem cabo depois, ou o limite não se conhece.
function especificar(d: Disjuntor, semCurva: boolean, polos: number, ik: number, noCabo: { i2t: number; corrente: number } | null): string {
  const dita = semCurva ? null : curvaDita(d.in, d.curva);
  // Como nos catálogos, o de 1 polo leva o par de tensões.
  const tensao = polos === 1 && d.fase !== undefined && d.fase !== d.tensao ? `${paraCampo(d.fase)}/${paraCampo(d.tensao)}` : paraCampo(d.tensao);
  // Um arredondamento da conta não pode tirar 1 A²s de um valor exato.
  const i2t = noCabo && Math.floor(noCabo.i2t * (1 + 1e-12));
  return `Disjuntor ${polos}P ${paraCampo(d.in)} A${dita ? `, curva ${dita}` : ''}, mínimo ${paraCampo(kaMinimo(ik))} kA em ${tensao} V`
    + `${noCabo ? `, I²t máximo de ${formatar(i2t!, 0)} A²s no curto de ${emKa(noCabo.corrente).texto}` : ''}`;
}

// ---- Cabos ----

const daSecao = (familia: Cabo[], secao: number | null) => (secao === null ? [] : familia.filter((c) => c.secao === secao));

// Os condutores com a seção pedida e o neutro que o dimensionamento daria a ela.
function comSecao(familia: Cabo[], secao: number, neutro: number | null, resto: Pick<Condutores, 'porFase' | 'servico'>): Condutores | null {
  const c = { ...resto, fase: daSecao(familia, secao), neutro: neutro === null ? null : daSecao(familia, neutro) };
  return c.fase.length && c.neutro?.length !== 0 ? c : null;
}

// O I²t que um só condutor suporta, k²S², em A²s: o menor entre fase e neutro. null: isolação fora da Tabela 30.
function suportavel({ fase, neutro }: Condutores): number | null {
  const cada = [...fase, ...(neutro ?? [])].map((c) => {
    const limites = limitesDeCurto(c);
    return limites && (limites.k * c.secao) ** 2;
  });
  return cada.reduce((a, b) => (a === null || b === null ? null : Math.min(a, b)));
}

// ---- Fonte ----

type Fonte = { ponto: Ponto; pendencias: string[]; avisos: string[]; placa?: PlacaAdotada };
const ESPERA_A_FONTE = 'Espera os dados da fonte do curto-circuito.';
const SEM_FONTE: Ponto = { maxima: { falta: ESPERA_A_FONTE }, minima: { falta: ESPERA_A_FONTE } };

export const SEM_PERDAS = 'Sem as perdas do transformador, o curto real pode ser até cerca de 5% maior que o calculado.';
export const ESTIMADA = 'Potência do transformador estimada. Se a real for maior, o curto é maior: confirme com a placa ou com a concessionária.';

// `comDisparo`: a mínima só interessa a ele.
function calcularFonte(p: Projeto, fonte: FonteDeCurto, demandaKva: number | null, indice: ReturnType<typeof indexarCabos>, comDisparo: boolean): Fonte {
  const u = p.tensaoLinha;
  if (fonte?.modo === 'corrente') {
    const { maxima } = fonte;
    const minima = comDisparo ? fonte.minima : null; // só o disparo a usa
    if (positivo(maxima) && positivo(minima) && !cabe(minima, maxima)) {
      return { ponto: SEM_FONTE, avisos: [], pendencias: ['Fonte do curto-circuito: a Ik mínima não pode ser maior que a máxima.'] };
    }
    const de = (ka: number | null, extremo: Extremo) => (positivo(ka) ? { rede: daCorrente(ka, u, extremo) } : SEM_FONTE[extremo]);
    return {
      ponto: { maxima: de(maxima, 'maxima'), minima: de(minima, 'minima') }, avisos: [],
      pendencias: [
        ...(positivo(maxima) ? [] : ['Fonte do curto-circuito: informe a Ik máxima na origem, em kA, maior que zero.']),
        ...(positivo(minima) || !comDisparo ? [] : ['Fonte do curto-circuito: informe a Ik mínima na origem, em kA, maior que zero. Sem ela, o disparo dos disjuntores fica pendente.']),
      ],
    };
  }
  if (fonte?.modo !== 'transformador') return { ponto: SEM_FONTE, avisos: [], pendencias: ['Escolha a fonte do curto-circuito: transformador ou corrente conhecida.'] };

  const { potenciaDeCurto: mva, cabo } = fonte;
  const adotada = adotarPlaca(fonte, demandaKva);
  const faltas = 'faltas' in adotada ? [...adotada.faltas] : [];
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
    const oCabo = fonte.alimenta === 'rua' ? 'Ramal, do transformador até a entrada' : 'Cabo até a origem';
    faltas.push(...doCabo.map((m) => `${oCabo}: ${m[0].toLowerCase()}${m.slice(1)}`));
    if (!doCabo.length) condutores = comSecao(familia as Cabo[], secao!, neutro, { porFase: condutoresPorFase!, servico: servico! });
  }
  const daFonte = (m: string) => `Fonte do curto-circuito: ${m[0].toLowerCase()}${m.slice(1)}`;
  if ('faltas' in adotada || faltas.length) return { ponto: SEM_FONTE, avisos: [], pendencias: faltas.map(daFonte) };
  const { estimada, deTabela, perdasVazio, perdasTotais } = adotada;
  const semPerdas = perdasVazio === null || perdasTotais === null;
  // Sem perdas, só reatância: conforme os cabos e os transformadores abaixo, a Ik máxima pode sair até cerca de 5% menor que a real, e
  // a mínima, maior. E um transformador menor que o estimado daria uma mínima menor.
  const semMinima = [
    ...(estimada ? [`Informe a potência do transformador${fonte.alimenta === 'rua' ? ' da rua' : ''}. Sem ela, o disparo dos disjuntores fica pendente.`] : []),
    ...(semPerdas ? ['Informe as perdas em vazio e totais do transformador. Sem elas, o disparo dos disjuntores fica pendente.'] : []),
  ];
  const placa: Placa = { ...adotada, perdasVazio: perdasVazio ?? 0, perdasTotais: perdasTotais ?? 0 };
  return {
    placa: adotada,
    pendencias: comDisparo ? semMinima.map(daFonte) : [],
    ponto: nosDois((x) => {
      if (x === 'minima' && semMinima.length) return SEM_FONTE.minima;
      const saida = daMediaTensao(placa, mva, u, x);
      return {
        rede: condutores ? estender(saida, condutores, cabo!.comprimento!, x, x === 'maxima' ? 'fria' : 'servico') : saida,
        kts: ktDe(placa, 'transformador da fonte', x),
      };
    }),
    avisos: [
      ...(estimada ? [ESTIMADA] : deTabela ? [`Fonte do curto-circuito: ${semPerdas ? 'impedância' : 'impedância e perdas'} do transformador com valores de tabela, a confirmar com a placa.`] : []),
      ...(semPerdas ? [SEM_PERDAS] : []),
      ...(mva === null && comDisparo ? ['Fonte do curto-circuito: sem a potência de curto-circuito da média tensão, a rede é considerada infinita. A Ik mínima '
        + 'pode ser menor que a mostrada: confira o disparo dos disjuntores que passam com pouca folga.'] : []),
    ],
  };
}

// ---- O percurso ----

// Uma linha: um trecho de cabo com o disjuntor dele.
type Linha = {
  alvo: string; trecho: Trecho; resultado: ResultadoTrecho | undefined; condutor: Condutor; polos: number; carregados: number;
  tensao: number | undefined; // entre fases
  fase?: number; // fase-neutro: só nos circuitos, os únicos com disjuntor de 1 polo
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
  const naOrigem = demandaNaOrigem(p, r);
  const demandaKva = naOrigem?.kva ?? null;
  const saida: ResultadoCurto = { demandaKva, demandaDe: naOrigem?.de ?? null, ...(naOrigem?.in !== undefined && { demandaIn: naOrigem.in }), origem: { maxima: null, tipo: null }, quadros: {}, linhas: {}, pendencias: [], avisos: [], foraDoRelatorio: [], avisosDosQuadros: {}, semProtecao: {} };
  const listar = (alvoId: string | null, mensagem: string) => {
    if (!saida.pendencias.some((x) => x.alvoId === alvoId && x.mensagem === mensagem)) saida.pendencias.push({ alvoId, mensagem });
  };
  const soNaTela = (aviso: string) => {
    saida.foraDoRelatorio.push(aviso);
    return aviso;
  };
  const digitando = (alvo: string) => estaDigitando(porTerminar, alvo);
  // Com erro nos dados gerais, o projeto já tem a pendência, e nenhum trecho tem resultado.
  const ordem = ordemDosQuadros(p);
  const semGerais = !ordem || erroDasTensoes({ linha: p.tensaoLinha, fase: p.tensaoFase }) !== null || digitando('projeto')
    || r.erros.some(({ campo }) => ['ids', 'quadros', 'tensaoLinha', 'quedaInicialPct', 'atividade', 'origem'].includes(campo));

  const indice = indexarCabos(p.cabos);
  const semDisjuntores = digitando('curto.disjuntores');
  const comDisparo = curto.verificarDisparo === true;
  let kNaoNormalizado = false;
  let comLshf = false;
  let comNeutro = false;

  const pendente = (texto: string, passos: Passo[] = []): Verificacao => ({ classe: 'pendente', texto, passos });

  // Só com cargas de reserva, o trecho não é dimensionado: não há o que verificar, e isso não é pendência.
  const soReservas = (circuitos: Circuito[]) => circuitos.length > 0 && circuitos.every((c) => c.cargas.length > 0 && c.cargas.every((x) => x.reserva));
  const semCarga = new Set<string>();
  const deReserva = [
    ...(semGerais ? [] : ordem).filter((q) => soReservas(circuitosAbaixo(p, ordem!, q.id))).map(({ id }) => ({ id, resultado: r.quadros[id] })),
    ...(semGerais ? [] : p.circuitos).filter((c) => circuitoAnalisado(p, c) && soReservas([c])).map(({ id }) => ({ id, resultado: r.circuitos[id] })),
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
    ...(!soInterrupcao && comDisparo && { disparo: pendente(motivo) }), sugestoes: [], avisos, linha: null, capacidade: null,
    kaMinimo: inicio.maxima === null ? null : kaMinimo(inicio.maxima), i2tMaximo: null, especificacao: null,
  });

  function interromper(d: Disjuntor, achada: SeHouver<Achada>, ik: SeHouver<Corrente>, onde: string, daEspera: Set<Verificacao>) {
    const capacidade = capacidadeDe(curto, d, achada);
    const passos = falta(ik) ? [] : [passoDaIk(`Ik máxima ${onde}`, ik, 'maxima')];
    const sugestoes: string[] = [];
    let v: Verificacao;
    let aMais: number | undefined; // casas em kA, quando duas igualariam os lados
    if (falta(ik)) {
      v = pendente(ik.falta);
      daEspera.add(v);
    } else if (falta(capacidade)) {
      const { texto, casas } = emKa(ik.ik);
      if (casas > 2) aMais = casas;
      const antes = capacidade.falta && `${capacidade.falta} `;
      v = {
        ...pendente(`${antes}Escolha o kA do disjuntor: o curto aqui é de ${texto}; use ${paraCampo(kaMinimo(ik.ik))} kA ou mais.`, passos),
        naTela: `${antes}Escolha um disjuntor de ${paraCampo(kaMinimo(ik.ik))} kA ou mais.`,
      };
    } else {
      const atende = cabe(ik.ik / 1000, capacidade.ka);
      const par = parComparado(capacidade.ka, ik.ik / 1000, TOLERANCIA);
      const texto = `Capacidade de interrupção de ${par.a} kA (${capacidade.de}), ${atende ? 'maior ou igual à' : 'menor que a'} Ik máxima de ${par.b} kA ${onde}.`;
      const [casas] = casasDoVeredito(ik.ik, capacidade.ka * 1000, atende, casasEmA);
      if (par.casas > 2) aMais = par.casas;
      const referencia = `${passos[0].referencia}. Capacidade de interrupção: ${capacidade.fonte}`;
      v = { classe: atende ? 'atende' : 'nao-atende', texto, passos: [{ ...passos[0], referencia, casas, limite: capacidade.ka * 1000, comparacao: texto }] };
      if (!atende) {
        v.naTela = `Use um disjuntor de ${paraCampo(kaMinimo(ik.ik))} kA ou mais em ${paraCampo(d.tensao)} V.`;
        sugestoes.push(v.naTela);
      }
    }
    return { v, sugestoes, capacidade: falta(capacidade) ? null : capacidade.ka, casas: aMais };
  }

  const disjuntorDe = (alvo: string, trecho: Trecho, corrente: number, tensao: number, fase?: number): Disjuntor => (
    { alvo, in: corrente, curva: trecho.curva, tensao, fase });
  const achar = (d: Disjuntor): SeHouver<Achada> => linhaDoDisjuntor(curto, d);
  const usada = (achada: SeHouver<Achada>) => (falta(achada) ? null : { id: achada.linha.id, nome: achada.linha.nome, fonte: achada.linha.fonte });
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
      kaMinimo: falta(ik) ? null : kaMinimo(ik.ik), i2tMaximo: null, especificacao: falta(ik) ? null : especificar(d, semCurva(achada), 3, ik.ik, null),
      disjuntor: conferido(d, achada), ...(casas !== undefined && { casas: { maxima: casas } }),
    }, daEspera);
  }

  // O que o disparo e a especificação usam de uma linha já dimensionada.
  type Feita = Linha & {
    c: Condutores; familia: Cabo[]; dimensionado: Dimensionado; d: Disjuntor; achada: SeHouver<Achada>; ik: SeHouver<Corrente>;
    suporta: number | null; // o I²t; null: isolação fora da Tabela 30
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
  function secaoQueResolve(f: Feita, resolve: (m: Condutores) => boolean): { secao: number; fixar: Anterior[] } | null {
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
        return calcularCurto(novo, pedido!.redimensionar(novo), porTerminar).linhas[f.alvo]?.disparo?.classe === 'atende';
      });
      if (secao !== undefined) return { secao, fixar };
    }
    return null;
  }
  const aumentar = ({ secao, fixar }: { secao: number; fixar: Anterior[] }) => {
    const ditos = fixar.map((x) => `fixe em ${mm2(x.secao)} a seção de ${nomeDoAlvo(p, x.alvo)}${p.circuitos.some((c) => c.id === x.alvo) ? ', antes do transformador' : ''}`);
    return `Aumente a seção para ${mm2(secao)}${ditos.length ? ` e ${ditos.join('; ')} (${fixar.length > 1 ? 'mudariam' : 'mudaria'} com a seção automática)` : ''}`;
  };

  // O cabo da linha vai à temperatura final de curto; os de cima, à de serviço.
  const noFimCom = ({ inicio, trecho, condutor }: Linha, condutores: Condutores): SeHouver<Corrente> => (falta(inicio.minima) ? inicio.minima
    : correnteEm({ rede: estender(inicio.minima.rede, condutores, trecho.comprimento!, 'minima', 'curto') }, condutor, 'minima'));

  function dispara(f: Feita): {
    v: Verificacao; minima: SeHouver<Corrente>; comprimentoMaximo?: number; sugestoes: string[]; secao?: () => string; casas?: number;
  } {
    const { c, trecho, condutor, d, suporta } = f;
    const minima = suporta !== null ? noFimCom(f, c) : { falta: foraDaTabela(f) };
    const garantia = disparoDe(curto, d, f.achada);
    const doFim = (x: Corrente): Passo => {
      const passo = passoDaIk('Ik mínima no fim da linha', x, 'minima');
      return { ...passo, referencia: `${passo.referencia}. ${escreverOCabo(c)}` };
    };
    if (falta(minima) || falta(garantia)) {
      const v = pendente(suporta !== null && falta(garantia) ? garantia.falta : (minima as { falta: string }).falta,
        falta(minima) ? [] : [doFim(minima)]);
      if (suporta !== null && !falta(garantia)) f.daEspera.add(v);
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
      const resolve = secaoQueResolve(f, (m) => { const x = noFimCom(f, m); return !falta(x) && cabe(corrente, x.ik); });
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

  // O cabo leva a Ik de fase ou, na falta de duas fases ao neutro, a do neutro, que depois de um triângulo-estrela pode ser maior.
  function correnteNoCabo({ condutor, inicio, noPonto: doPonto }: Linha, { ik }: Corrente): number {
    const dupla = condutor.neutro && condutor.fases > 1 ? faltasNaMaxima((inicio.maxima as AteAqui).rede, doPonto)?.find((x) => !('z' in x)) : undefined;
    return Math.max(ik, dupla ? correnteNoNeutro(dupla as FaltaDupla) : 0);
  }

  // A linha com o disjuntor no início: a interrupção e, se pedido, o disparo.
  function verificar(l: Linha) {
    const { alvo, trecho, tensao, fase, avisos } = l;
    if (semCarga.has(alvo)) return;
    const ik = correnteEm(l.inicio.maxima, l.noPonto, 'maxima');
    const x = condutoresDe(l);
    const motivo = falta(x) ? x.falta : travado(alvo) ?? (tensao === undefined ? 'Espera a tensão do trecho.' : null);
    if (falta(x) || motivo !== null) {
      saida.linhas[alvo] = semResultado(motivo!, noPonto(ik), false, avisos);
      return;
    }
    const d = disjuntorDe(alvo, trecho, x.d.in, tensao!, fase);
    const achada = achar(d);
    const daEspera = new Set<Verificacao>();
    const suporta = suportavel(x.c);
    const interrupcao = interromper(d, achada, ik, l.onde, daEspera);
    const disparo = comDisparo ? dispara({ ...l, c: x.c, familia: x.familia, dimensionado: x.d, d, achada, ik, suporta, daEspera }) : null;
    if (disparo?.secao && pedido?.alvo === alvo) pedido.textos = [disparo.secao()];
    if (suporta !== null) {
      kNaoNormalizado ||= [...x.c.fase, ...(x.c.neutro ?? [])].some((c) => c.secao < 10);
      comLshf ||= x.c.fase[0].isolacao.trim().toUpperCase() === 'LSHF/A';
    }
    const minima = disparo && !falta(disparo.minima) ? disparo.minima : null;
    const casas = { ...(interrupcao.casas !== undefined && { maxima: interrupcao.casas }), ...(disparo?.casas !== undefined && { minima: disparo.casas }) };
    fechar(alvo, {
      noInicio: noPonto(ik), minimaNoFim: minima?.ik ?? null, tipoDaMinima: minima?.pior.tipo ?? null,
      interrupcao: interrupcao.v, ...(disparo && { disparo: disparo.v }), ...(disparo?.comprimentoMaximo !== undefined && { comprimentoMaximo: disparo.comprimentoMaximo }),
      sugestoes: [...interrupcao.sugestoes, ...(disparo?.sugestoes ?? [])], ...(disparo?.secao && { secaoASugerir: true as const }), avisos, linha: usada(achada),
      capacidade: interrupcao.capacidade, kaMinimo: falta(ik) ? null : kaMinimo(ik.ik), i2tMaximo: suporta,
      especificacao: falta(ik) ? null : especificar(d, semCurva(achada), l.polos, ik.ik, suporta === null ? null : { i2t: suporta, corrente: correnteNoCabo(l, ik) }),
      disjuntor: conferido(d, achada), ...(Object.keys(casas).length > 0 && { casas }),
    }, daEspera);
  }

  // ---- Fonte, quadros e circuitos ----

  const semFonte = semGerais || digitando('curto.fonte');
  const fonte: Fonte = semFonte ? { ponto: SEM_FONTE, pendencias: [], avisos: [] } : calcularFonte(p, curto.fonte, demandaKva, indice, comDisparo);
  if (fonte.placa) saida.fonte = fonte.placa;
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
      alvo: q.id, trecho: q.alimentador, resultado: doQuadro, condutor: { fases: 3, neutro: alimentadorComNeutro(q) }, polos: 3,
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
        alvo: segundo, trecho: trafo.secundario, resultado: doQuadro?.secundario, condutor: DO_QUADRO, polos: 3, avisos: [],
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
    const { maxima } = saida.quadros[q.id] = noPonto(correnteEm(chegada.maxima, DO_QUADRO, 'maxima'));
    if (maxima !== null && p.circuitos.some((c) => c.quadroId === q.id && !circuitoAnalisado(p, c))) {
      saida.avisosDosQuadros[q.id] = `Curto neste quadro: ${emKa(maxima).texto}. Os disjuntores dos circuitos também precisam suportar esse valor, `
        + 'ou ter a proteção do disjuntor a montante confirmada pelo fabricante.';
    }
  }

  for (const c of p.circuitos.filter((x) => circuitoAnalisado(p, x))) {
    const { transformador: trafo } = c;
    const doCircuito = r.circuitos[c.id];
    const quadro = p.quadros.find((q) => q.id === c.quadroId);
    const n = c.fases.length;
    const primeiro: Linha = {
      alvo: c.id, trecho: c.trecho, resultado: doCircuito, condutor: { fases: n, neutro: c.comNeutro }, polos: n, avisos: [],
      carregados: trafo?.ligacao === 'triangulo-estrela' ? 3 : carregadosDe(n, c.comNeutro, c.trecho.neutroCarregado),
      tensao: tensoesDoQuadro(p, c.quadroId)?.linha, fase: tensoesDoQuadro(p, c.quadroId)?.fase, inicio: chegadas.get(c.quadroId) ?? NENHUM, noPonto: DO_QUADRO, onde: `no quadro ${quadro ? nomeDoQuadro(quadro) : 'sem nome'}`,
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
      alvo: segundo, trecho: trafo.secundario, resultado: doCircuito?.secundario, condutor, polos: polosDepoisDoTrafo(trafo), noPonto: condutor,
      carregados: monofasico ? 2 : carregadosDe(3, trafo.comNeutro, trafo.secundario.neutroCarregado), tensao: tensoes?.linha, fase: tensoes?.fase,
      avisos: [soNaTela(`Um curto entre o ${nomeDoTrafo(c)} e o disjuntor do trecho depois dele não é verificado.`)], onde: `na saída do ${nomeDoTrafo(c)}`,
      inicio: semDados ? semTrafo(c) : semRetorno ? nosDois(() => ({ falta: SEM_RETORNO })) : seguir(fimDe(primeiro), (rede, x) => {
        const depois = passarPeloTrafo(rede, trafo.ligacao, trafo as Placa, tensoes!.linha, n, x);
        return depois ? { rede: depois, kts: ktDe(trafo as Placa, nomeDoTrafo(c), x) } : { falta: SEM_RETORNO };
      }),
    });
  }

  const motores = p.circuitos.some((c) => ativas(c.cargas).some((x) => x.tipo === 'motor-tri' || x.tipo === 'motor-mono'));
  saida.avisos = [
    ...fonte.avisos,
    ...(curto.fonte?.modo === 'transformador' && curto.fonte.cabo ? [soNaTela('O cabo do transformador da fonte até a origem não é verificado em capacidade, queda nem curto-circuito.')] : []),
    ...(p.origem === 'trafo-ou-gerador' ? [`O curto-circuito foi calculado para ${curto.fonte?.modo === 'corrente' ? 'a corrente informada' : `o transformador ${fonte.placa?.estimada ? 'estimado' : 'informado'}`}. `
      + `Com gerador, a corrente é bem menor${comDisparo ? ': verifique à parte o disparo dos disjuntores' : ''}.`] : []),
    ...deReserva.map((id) => `${nomeDoAlvo(p, id)}: só há cargas de reserva, e o trecho não tem o que verificar no curto-circuito.`),
    ...(motores ? ['Há motores no projeto: a contribuição deles para o curto-circuito não entra na conta e aumenta a Ik máxima.'] : []),
    ...(comNeutro ? [soNaTela('A capacidade de interrupção do polo neutro, nos disjuntores que seccionam o neutro, não é verificada.')] : []),
    ...(comLshf ? ['Isolação LSHF/A: não está na Tabela 30 da NBR 5410; o k e a temperatura final são os do PVC, como no guia da Prysmian.'] : []),
    ...(kNaoNormalizado ? ['Cabos abaixo de 10 mm²: o k da NBR 5410 ainda não está normalizado para essas seções.'] : []),
  ];
  return saida;
}
