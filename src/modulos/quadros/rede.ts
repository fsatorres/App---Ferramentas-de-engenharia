// O que cada circuito pede em cada nível da árvore de quadros, e o que o transformador acrescenta no caminho.
import { computado, formatar, paraCampo } from '../../nucleo/numeros';
import type { Erro, Passo } from '../../nucleo/tipos';
import { TOLERANCIA, type SomaDasCargas } from '../queda-tensao/calculo';
import { potenciaDaCarga } from './demanda';
import {
  tensoesDaEntrada, tensoesDoQuadro, type Circuito, type Fase, type LigacaoDaCarga, type Projeto, type Quadro, type TrafoDaCarga, type Transformador,
} from './projeto';
import type { Carga } from './tiposDeCarga';
import {
  comPerdas, correnteNominal, correntesPorLinha, emQualquerGrupo, equilibrada, erroDasTensoes, errosDaPlaca, ESPELHO, naSequenciaInversa, parcelasNoPrimario, perdas,
  perdasNoCarregamento, piorQueda, resistenciaEReatancia, tetoDaQueda, type Elemento, type Parcela, type PiorQueda, type Placa, type PorFase, type Queda, type Tensoes,
} from './transformador';

const soma = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
export const ativas = (cargas: Carga[]) => cargas.filter((c) => !c.reserva);

// ---- Correntes dos circuitos ----

// A corrente em cada uma das fases ligadas.
export function correnteDe(t: Tensoes, kva: number, numeroDeFases: number): number {
  const tensao = numeroDeFases === 1 ? t.fase : t.linha * (numeroDeFases === 3 ? Math.sqrt(3) : 1);
  return (kva * 1000) / tensao;
}

export const kvaDe = (t: Tensoes, corrente: number, numeroDeFases: number): number =>
  (corrente * (numeroDeFases === 1 ? t.fase : t.linha * (numeroDeFases === 3 ? Math.sqrt(3) : 1))) / 1000;

// Supõe cargas aceitas por calcularDemanda. Sem fatores, é o Ib do circuito; com transformador, falta somar as perdas
// dele, o que `parcelaDoCircuito` faz. NaN: sem a tensão do quadro.
export function correnteDoCircuito(p: Projeto, c: Circuito, fatores?: Record<string, number>): number {
  const tensoes = tensoesDoQuadro(p, c.quadroId);
  return tensoes ? correnteDe(tensoes, soma(ativas(c.cargas).map((carga) => potenciaDaCarga(carga).kva * (fatores ? fatores[carga.id] : 1))), c.fases.length)
    : NaN;
}

// A corrente das cargas, na tensão do quadro, e o ângulo dela. Com FP diferentes há duas formas: a soma dos kVA, que dá a
// corrente, e a soma com os ângulos, que dá a queda. Num transformador ideal são as mesmas dos dois lados.
export type Forma = { corrente: number; atraso: number };
export function formasDoCircuito(p: Projeto, c: Circuito, fatores?: Record<string, number>, vezes = 1): Forma[] {
  const corrente = correnteDoCircuito(p, c, fatores) * vezes;
  if (!(corrente > 0)) return [{ corrente, atraso: 0 }];
  const potencias = ativas(c.cargas).map((x) => ({ ...potenciaDaCarga(x), f: fatores ? fatores[x.id] : 1 }));
  const kva = soma(potencias.map((x) => x.kva * x.f));
  const kw = soma(potencias.map((x) => x.kw * x.f));
  const kvar = soma(potencias.map((x) => Math.sqrt(Math.max(0, x.kva ** 2 - x.kw ** 2)) * x.f));
  const vetorial = Math.hypot(kw, kvar);
  const formas = [{ corrente, atraso: Math.acos(Math.min(1, kw / kva)) }];
  if (vetorial < kva * (1 - TOLERANCIA)) formas.push({ corrente: corrente * (vetorial / kva), atraso: Math.atan2(kvar, kw) });
  return formas;
}

// As perdas do transformador do circuito, no carregamento da própria forma. Sem carga, restam as em vazio.
function comAsPerdas(p: Projeto, { quadroId, fases, transformador }: Circuito, x: Forma): Forma {
  if (!(x.corrente >= 0)) return x;
  const t = tensoesDoQuadro(p, quadroId)!;
  const placa = transformador as Placa;
  const kva = kvaDe(t, x.corrente, fases.length);
  const { kw, kvar } = perdasNoCarregamento(placa, kva / placa.potencia);
  const [ativa, reativa] = [kva * Math.cos(x.atraso) + kw, kva * Math.sin(x.atraso) + kvar];
  return { corrente: correnteDe(t, Math.hypot(ativa, reativa), fases.length), atraso: Math.atan2(reativa, ativa) };
}

// O circuito como os trechos acima o veem, na tensão do quadro dele, com as perdas do transformador que houver nele, nas
// fases dele. Com opções quando uma ligação só não basta:
// - duas fases com neutro: entre as fases ou metade em cada fase; nenhuma das duas dá sempre a maior queda;
// - cargas de FP diferentes: as duas formas.
// Supõe o transformador conferido por `errosDoTrafoDaCarga`.
export function parcelaDoCircuito(p: Projeto, c: Circuito, fatores?: Record<string, number>, vezes = 1): Parcela {
  const dasCargas = formasDoCircuito(p, c, fatores, vezes);
  const formas = c.transformador ? dasCargas.map((x) => comAsPerdas(p, c, x)) : dasCargas;
  if (!(formas[0].corrente > 0)) return { corrente: formas[0].corrente, fases: c.fases, atraso: 0 };
  const opcoes = formas.flatMap((x): Elemento[][] => {
    const entreFases = [{ ...x, fases: c.fases }];
    if (c.fases.length !== 2 || !c.comNeutro) return [entreFases];
    const { linha, fase } = tensoesDoQuadro(p, c.quadroId)!;
    return [entreFases, c.fases.map((f) => ({ ...x, corrente: x.corrente * (linha / 2 / fase), fases: [f] }))];
  });
  return opcoes.length === 1 && opcoes[0].length === 1 ? opcoes[0][0] : { opcoes };
}

// Os circuitos do quadro e de todos os que estão abaixo dele, vistos do barramento dele: os que ficam depois de um
// transformador entram já passados para o primário. `ordem` traz os pais antes. Supõe as tensões e as ligações conferidas.
export function parcelasDoQuadro(p: Projeto, ordem: Quadro[], quadroId: string, parcelaDe: (c: Circuito) => Parcela): Parcela[] {
  const mesmaTensao = new Set([quadroId]);
  const trafos: Quadro[] = [];
  for (const q of ordem) {
    if (q.paiId === null || !mesmaTensao.has(q.paiId)) continue;
    if (q.transformador) trafos.push(q);
    else mesmaTensao.add(q.id);
  }
  return [
    ...p.circuitos.filter((c) => mesmaTensao.has(c.quadroId)).map(parcelaDe),
    ...trafos.flatMap((q) => {
      const { ligacao } = q.transformador!;
      const noPrimario = parcelasNoPrimario(parcelasDoQuadro(p, ordem, q.id, parcelaDe), ligacao, tensoesDaEntrada(p, q.id)!, tensoesDoQuadro(p, q.id)!);
      return ligacao === 'triangulo-estrela' ? emQualquerGrupo(noPrimario) : noPrimario;
    }),
  ];
}

// As mesmas cargas nas duas sequências de fases, que o app não conhece. A troca se faz nas cargas: depois de um
// triângulo-estrela já não é só trocar os nomes, porque uma carga entre fases vira duas, com ângulos diferentes.
export type Cargas = { direta: Parcela[]; inversa: Parcela[] };
export const nasDuas = (parcelas: Parcela[]): Cargas => ({ direta: parcelas, inversa: naSequenciaInversa(parcelas) });
export const cargasDoQuadro = (p: Projeto, ordem: Quadro[], quadroId: string, temTriangulo: boolean, parcelaDe: (c: Circuito) => Parcela): Cargas => {
  const direta = parcelasDoQuadro(p, ordem, quadroId, parcelaDe);
  return temTriangulo ? { direta, inversa: parcelasDoQuadro(p, ordem, quadroId, (c) => naSequenciaInversa([parcelaDe(c)])[0]) } : nasDuas(direta);
};
const comElas = ({ direta, inversa }: Cargas, outras: Elemento[]): Cargas => ({ direta: [...direta, ...outras], inversa: [...inversa, ...outras] });
const somarCargas = (a: Cargas, b: Cargas): Cargas => ({ direta: [...a.direta, ...b.direta], inversa: [...a.inversa, ...b.inversa] });

// ---- Perdas ----

export type Potencia = { kw: number; kvar: number };
export const SEM_PERDAS: Potencia = { kw: 0, kvar: 0 };
export const somarPerdas = (lista: Potencia[]): Potencia => ({ kw: soma(lista.map((x) => x.kw)), kvar: soma(lista.map((x) => x.kvar)) });

// As dos transformadores abaixo de um quadro, por quadro deles, com as cargas que o quadro supõe: a reserva e os fatores
// dele podem carregá-los mais do que os deles próprios. Nunca menos que as `conhecidas`.
export function perdasComAsCargas(
  p: Projeto, ordem: Quadro[], conhecidas: ReadonlyMap<string, Potencia>, parcelaDe: (c: Circuito) => Parcela,
): Map<string, Potencia> {
  const saida = new Map<string, Potencia>();
  for (const q of ordem.filter((x) => conhecidas.has(x.id)).reverse()) {
    const [das, t] = [conhecidas.get(q.id)!, tensoesDoQuadro(p, q.id)!];
    // Os de baixo já saíram: também passam por este.
    const abaixo = somarPerdas([...saida].filter(([id]) => estaAbaixo(p, id, q.id)).map(([, x]) => x));
    const linhas = correntesPorLinha([...parcelasDoQuadro(p, ordem, q.id, parcelaDe), ...perdasComoCarga(abaixo, t)], true);
    const { kw, kvar } = perdas(q.transformador as Placa, maiorCorrente(linhas), t);
    saida.set(q.id, { kw: Math.max(das.kw, kw), kvar: Math.max(das.kvar, kvar) });
  }
  return saida;
}

function estaAbaixo(p: Projeto, id: string, deId: string): boolean {
  const { paiId } = p.quadros.find((q) => q.id === id)!;
  return paiId !== null && (paiId === deId || estaAbaixo(p, paiId, deId));
}

// Uma carga trifásica equilibrada.
export const perdasComoCarga = ({ kw, kvar }: Potencia, t: Tensoes): Elemento[] => (kw > 0 || kvar > 0
  ? [{ corrente: correnteDe(t, Math.hypot(kw, kvar), 3), fases: ['A', 'B', 'C'], atraso: Math.atan2(kvar, kw) }] : []);

function kvaDas(parcelas: Parcela[], t: Tensoes): number {
  return soma(parcelas.map((x) => {
    if ('opcoes' in x) return x.opcoes.length ? kvaDas(x.opcoes[0], t) : 0;
    return kvaDe(t, x.corrente, x.fases.length);
  }));
}
export const fpComPerdas = (parcelas: Parcela[], fp: number, p: Potencia, t: Tensoes) =>
  (p.kw > 0 || p.kvar > 0 ? comPerdas(kvaDas(parcelas, t), fp, p).fp : fp);

// Os atrasos com que as cargas chegam a cada linha, em relação à tensão de fase dela.
function atrasosPorLinha(parcelas: Parcela[], saida: Record<Fase, number[]> = { A: [], B: [], C: [] }): Record<Fase, number[]> {
  for (const x of parcelas) {
    if ('opcoes' in x) x.opcoes.forEach((o) => atrasosPorLinha(o, saida));
    else if (x.corrente > 0) {
      // Entre duas fases, a primeira do par AB, BC ou CA recebe a corrente 30° adiantada, e a outra, atrasada.
      const primeira = x.fases.length === 2 && (['AB', 'BC', 'CA'].includes(x.fases.join('')) ? x.fases[0] : x.fases[1]);
      for (const f of x.fases) saida[f].push(x.atraso + (primeira ? (f === primeira ? -1 : 1) * (Math.PI / 6) : 0));
    }
  }
  return saida;
}

// As linhas do primário com as perdas do próprio transformador, uma a uma. Dá o valor exato com carga equilibrada e nunca
// fica abaixo do real. As perdas `p` são um teto: numa linha adiantada, menos kvar pode somar mais, e o maior está sempre
// num dos cantos entre zero e `p`. Com vários ângulos na linha, o dela está entre eles, e pode ser o das perdas.
// Os módulos são os mesmos nas duas sequências; os ângulos, não.
export function linhasComPerdas({ direta, inversa }: Cargas, pior: boolean, p: Potencia, t: Tensoes): PorFase {
  const linhas = correntesPorLinha(direta, pior);
  const [das] = perdasComoCarga(p, t);
  if (!das) return linhas;
  const cantos = [das, ...perdasComoCarga({ kw: p.kw, kvar: 0 }, t), ...perdasComoCarga({ kw: 0, kvar: p.kvar }, t)];
  const atrasos = atrasosPorLinha(direta);
  const outros = Object.values(atrasosPorLinha(inversa));
  const somada = (f: Fase) => Math.max(linhas[f], ...cantos.flatMap(({ corrente, atraso }) =>
    [atrasos[f], ...outros].filter((x) => x.length).map((x) => {
      const longe = Math.max(0, Math.min(...x) - atraso, atraso - Math.max(...x));
      return Math.hypot(linhas[f] + corrente * Math.cos(longe), corrente * Math.sin(longe));
    })));
  // Cargas que se anulam numa linha (soma com ângulos nula) ficam cobertas: `outros` leva os atrasos de todas as linhas da sequência inversa.
  const comAsPerdas = (f: Fase) => (linhas[f] > 0 ? somada(f) : das.corrente);
  return { A: comAsPerdas('A'), B: comAsPerdas('B'), C: comAsPerdas('C') };
}

// ---- O que pode estar ligado ao mesmo tempo ----

// Que caso deu o Ib: a demanda; a pior posição de um grupo de ligação, que o app não pede; ou um circuito ou quadro,
// pela corrente própria dele (ligado direto) ou `sozinho`, somado às perdas dos transformadores que entram na conta.
export type CausaDoIb = { tipo: 'demanda' } | { tipo: 'grupo' } | { tipo: 'circuito' | 'quadro'; id: string; sozinho: boolean };
export type Candidato = { corrente: number; causa: CausaDoIb };
// O primeiro, na ordem dada, que chega ao Ib: sai da mesma comparação que o fez. A demanda vem antes.
export const causaDe = (ib: number, candidatos: Candidato[]): CausaDoIb =>
  candidatos.find((x) => x.corrente >= ib * (1 - TOLERANCIA))?.causa ?? { tipo: 'demanda' };

// Um conjunto de cargas, sem as perdas dos transformadores.
export type Ligado = {
  de?: { tipo: 'circuito' | 'quadro'; id: string }; // ausente: a demanda do próprio quadro
  nome: string; // "com a demanda"
  cargas: Cargas;
  daTabela: Cargas; // o mesmo, sem fatores alterados
  fp: number;
  chave: string; // de um circuito sozinho: os de mesma chave só diferem na corrente
  propria?: number; // de um circuito sozinho: a corrente dele no próprio quadro, sem o que os transformadores parados somam
  semGrupo?: true; // passou por um triângulo-estrela e ainda não se somou a nada que faça o grupo de ligação importar
};
export const maiorCorrente = (linhas: PorFase) => Math.max(...Object.values(linhas));

// O caso com mais cargas de FP 1, `kw` ao todo, ligadas ao lado dele, na tensão `t`: aí as linhas em que ele entra contam.
export function acrescentar(x: Ligado, outras: Cargas, kw: number, t: Tensoes): Ligado {
  const girar = x.semGrupo && !outras.direta.every(equilibrada);
  const juntar = (c: Cargas) => somarCargas(girar ? { direta: emQualquerGrupo(c.direta), inversa: emQualquerGrupo(c.inversa) } : c, outras);
  const cargas = juntar(x.cargas);
  return {
    ...x, cargas, daTabela: x.daTabela === x.cargas ? cargas : juntar(x.daTabela), fp: fpComPerdas(x.cargas.direta, x.fp, { kw, kvar: 0 }, t),
    ...(girar && { semGrupo: undefined }),
  };
}

const noPrimarioDo = (q: Quadro, primario: Tensoes, secundario: Tensoes) => (x: Ligado): Ligado => {
  const lado = (parcelas: Parcela[]) => parcelasNoPrimario(parcelas, q.transformador!.ligacao, primario, secundario);
  const passar = ({ direta, inversa }: Cargas): Cargas => ({ direta: lado(direta), inversa: lado(inversa) });
  const cargas = passar(x.cargas);
  return {
    ...x, cargas, daTabela: x.daTabela === x.cargas ? cargas : passar(x.daTabela), chave: `${x.chave}>${q.id}`,
    ...(q.transformador!.ligacao === 'triangulo-estrela' && { semGrupo: true as const }),
  };
};

// A maior queda entre os casos, nas duas sequências: com cargas entre fases a queda muda com ela. Refaz-se para cada seção
// experimentada: o caso que nem no teto passa da maior até ali, como quase todo circuito sozinho ao lado da demanda, não se calcula.
type PiorCaso = PiorQueda & { nome: string; inversa: boolean };
function piorDosCasos(ligados: Ligado[], perdasAbaixo: Elemento[]): (z: { r: number; x: number }, opcoes: { trianguloAbaixo: boolean; neutro?: number }) => PiorCaso {
  const casos = ligados.flatMap(({ nome, cargas }) => {
    const { direta, inversa } = comElas(cargas, perdasAbaixo);
    return [{ parcelas: direta, inversa: false }, { parcelas: inversa, inversa: true }].map((x) => {
      let queda: ReturnType<typeof piorQueda> | undefined;
      return { nome, inversa: x.inversa, teto: tetoDaQueda(x.parcelas), queda: (...de: Parameters<ReturnType<typeof piorQueda>>) => (queda ??= piorQueda(x.parcelas))(...de) };
    });
  });
  return (z, opcoes) => {
    let pior: PiorCaso | undefined;
    for (const { nome, inversa, teto, queda } of casos) {
      const minimo = pior && pior.v * (1 + TOLERANCIA);
      if (minimo !== undefined && teto(z, opcoes.neutro) <= minimo) continue;
      const esta = queda(z, opcoes);
      if (minimo === undefined || esta.v > minimo) pior = { nome, inversa, ...esta };
    }
    return pior!;
  };
}
const sequenciaDe = (inversa: boolean) => (inversa ? 'A-C-B' : 'A-B-C');

export function somaDasCargas(
  ligados: Ligado[], perdasAbaixo: Potencia, t: Tensoes, { semNeutro, trianguloAbaixo }: { semNeutro: boolean; trianguloAbaixo: boolean },
): SomaDasCargas {
  const doPior = piorDosCasos(ligados, perdasComoCarga(perdasAbaixo, t));
  return {
    pior: (z, neutro) => {
      const { nome, inversa, ativa, reativa, fases, neutro: comNeutro } = doPior(z, { trianguloAbaixo, neutro });
      const faseNeutro = comNeutro && !semNeutro;
      const escala = faseNeutro ? 1 : Math.sqrt(3);
      return {
        nome, ativa: ativa * escala, reativa: reativa * escala, faseNeutro, sequencia: sequenciaDe(inversa),
        fases: fases.map((f) => (inversa ? ESPELHO[f] : f)).sort().join('-'),
      };
    },
    ...(semNeutro && { semNeutro: true as const }),
  };
}

// ---- Transformador ----

// Só um transformador de circuito pode ser monofásico.
export function errosDoTrafo(
  { tipo, ligacao, tensaoLinha, tensaoFase, potencia, impedancia, perdasVazio, perdasTotais }: Transformador | TrafoDaCarga, deCircuito = false,
): Erro[] {
  const erros: Erro[] = [];
  if (tipo !== 'isolador' && tipo !== 'auto') erros.push({ campo: 'tipo', mensagem: 'Escolha o tipo do transformador: isolador ou autotransformador.' });
  const monofasico = deCircuito && ligacao === 'monofasico';
  if (!monofasico && ligacao !== 'triangulo-estrela' && ligacao !== 'estrela-estrela') {
    erros.push({ campo: 'ligacao', mensagem: `Escolha a ligação do transformador: triângulo-estrela${deCircuito ? ', estrela-estrela ou monofásico' : ' ou estrela-estrela'}.` });
  } else if (tipo === 'auto' && ligacao === 'triangulo-estrela') {
    erros.push({ campo: 'ligacao', mensagem: 'O autotransformador é ligado em estrela: corrija a ligação.' });
  }
  // Com a de fase igual à de linha sobre √3, sobra a conferência da tensão única.
  const dasTensoes = monofasico ? (erroDasTensoes({ linha: tensaoLinha, fase: tensaoLinha && tensaoLinha / Math.sqrt(3) })
    && 'Informe a tensão, maior que zero e até 1000 V.') : erroDasTensoes({ linha: tensaoLinha, fase: tensaoFase });
  if (dasTensoes) erros.push({ campo: 'tensaoLinha', mensagem: `Secundário do transformador: ${dasTensoes[0].toLowerCase()}${dasTensoes.slice(1)}` });
  return [...erros, ...errosDaPlaca({ potencia, impedancia, perdasVazio, perdasTotais })];
}

// A tela e o relatório separam por este começo a sobrecarga, que reprova, do dado que falta.
export const SOBRECARGA = 'Transformador sobrecarregado: ';

export type NoTrafo = {
  carregamento: number;
  nominal: { primario: number; secundario: number };
  perdas: Potencia;
  queda: Queda; // em %
  passos: Passo[];
  casos: Ligado[]; // no primário
  ib: number; // do primário, com as perdas
  ibDaTabela: number;
  linhas: PorFase; // do primário, com a demanda e as perdas
  linhasPiores: PorFase; // as mesmas, na pior posição dos grupos de ligação abaixo
  causa: CausaDoIb; // do `ib`
};

// Os passos que só dependem da placa e da corrente do secundário. `referencia`: que corrente é essa.
export function passosDaPlaca(
  placa: Placa, ligacao: LigacaoDaCarga, ib: number, tensoes: { primario: Tensoes; secundario: Tensoes }, nominal: NoTrafo['nominal'], referencia: string,
): Passo[] {
  const { r, x } = resistenciaEReatancia(placa);
  const carregamento = ib / nominal.secundario;
  const { kw, kvar } = perdasNoCarregamento(placa, carregamento);
  const [S, I, In] = [placa.potencia, ib, nominal.secundario].map(computado);
  const [P0, Pt, Zp, Rp, Xp] = [placa.perdasVazio, placa.perdasTotais, placa.impedancia, r, x].map(computado);
  const de = (v: string) => (ligacao === 'monofasico' ? v : `(√3 · ${v})`);
  return [
    ...(['secundario', 'primario'] as const).map((lado): Passo => ({
      titulo: `Corrente nominal do ${lado === 'primario' ? 'primário' : 'secundário'}`, formula: `In = S · 1000 / ${de('V')}`,
      substituicao: `In = ${S} · 1000 / ${de(computado(tensoes[lado].linha))}`, valor: nominal[lado], unidade: 'A',
    })),
    {
      titulo: 'Carregamento', formula: 'c = I / In · 100', substituicao: `c = ${I} / ${In} · 100`, valor: carregamento * 100, unidade: '%', limite: 100, referencia,
    },
    { titulo: 'Resistência', formula: 'R% = (Pt - Pv) / (10 · S)', substituicao: `R% = (${Pt} - ${P0}) / (10 · ${S})`, valor: r, unidade: '%' },
    { titulo: 'Reatância', formula: 'X% = √(Z% · Z% - R% · R%)', substituicao: `X% = √(${Zp} · ${Zp} - ${Rp} · ${Rp})`, valor: x, unidade: '%' },
    {
      titulo: 'Perdas ativas', formula: 'P = (Pv + (Pt - Pv) · (I / In) · (I / In)) / 1000',
      substituicao: `P = (${P0} + (${Pt} - ${P0}) · (${I} / ${In}) · (${I} / ${In})) / 1000`, valor: kw, unidade: 'kW',
    },
    {
      titulo: 'Perdas reativas', formula: 'Q = X% / 100 · S · (I / In) · (I / In)',
      substituicao: `Q = ${Xp} / 100 · ${S} · (${I} / ${In}) · (${I} / ${In})`, valor: kvar, unidade: 'kvar',
    },
  ];
}

// `ib`: a do secundário, com a reserva e o piso. `casos`: tudo o que pode estar ligado abaixo, com a demanda primeiro.
export function passarPeloTrafo(
  q: Quadro, { primario, secundario }: { primario: Tensoes; secundario: Tensoes }, ib: number, casos: Ligado[], perdasAbaixo: Potencia, trianguloAbaixo: boolean,
): NoTrafo {
  const placa = q.transformador as Placa;
  const nominal = { primario: correnteNominal(placa.potencia, primario), secundario: correnteNominal(placa.potencia, secundario) };
  const { carregamento, kw, kvar } = perdas(placa, ib, secundario);
  const { r, x } = resistenciaEReatancia(placa);
  const z = { r: r / nominal.secundario, x: x / nominal.secundario };
  const abaixo = perdasComoCarga(perdasAbaixo, secundario);
  const queda = piorDosCasos(casos, abaixo)(z, { trianguloAbaixo });

  const acima = casos.map(noPrimarioDo(q, primario, secundario));
  const debaixo = perdasComoCarga(perdasAbaixo, primario);
  const linhasDe = (cargas: Cargas, pior: boolean) => linhasComPerdas(comElas(cargas, debaixo), pior, { kw, kvar }, primario);
  const maior = (quais: (x: Ligado) => Cargas) => Math.max(...acima.map((caso) => maiorCorrente(linhasDe(quais(caso), true))));
  const [linhas, linhasPiores] = [linhasDe(acima[0].cargas, false), linhasDe(acima[0].cargas, true)];
  const doIb = maior((x) => x.cargas);
  const causa = causaDe(doIb, [
    { corrente: maiorCorrente(linhas), causa: { tipo: 'demanda' } },
    { corrente: maiorCorrente(linhasPiores), causa: { tipo: 'grupo' } },
    ...acima.slice(1).map((x): Candidato => ({ corrente: maiorCorrente(linhasDe(x.cargas, true)), causa: { ...x.de!, sozinho: true } })),
  ]);

  const [In, Rp, Xp] = [nominal.secundario, r, x].map(computado);
  const passos: Passo[] = [
    ...passosDaPlaca(placa, q.transformador!.ligacao, ib, { primario, secundario }, nominal,
      'I: a da fase mais carregada do secundário, com a reserva para crescimento'),
    {
      titulo: 'Queda interna', formula: 'ΔV% = (R% · Ia + X% · Ir) / In',
      substituicao: `ΔV% = (${Rp} · ${computado(queda.ativa)} + ${Xp} · ${computado(queda.reativa)}) / ${In}`, valor: queda.v, unidade: '%',
      referencia: `Soma carga a carga, com o ângulo de cada uma, na tensão mais prejudicada, ${queda.nome}, na sequência de fases ${sequenciaDe(queda.inversa)}; Ia e Ir: partes ativa e reativa, em relação à tensão de fase`,
    },
  ];
  return {
    carregamento, nominal, perdas: { kw, kvar }, queda, passos, casos: acima, ib: doIb, ibDaTabela: maior((x) => x.daTabela),
    linhas, linhasPiores, causa,
  };
}

// O que a placa aceita, mas costuma ser engano de digitação.
function dadosEstranhos({ potencia, impedancia, perdasTotais, tensaoLinha }: Transformador | TrafoDaCarga, entrada: Tensoes | null): string[] {
  return [
    ...(potencia && perdasTotais !== null && perdasTotais / 1000 < 0.003 * potencia
      ? ['As perdas totais são menores que 0,3% da potência: confira se as perdas estão em W.'] : []),
    ...(impedancia === 0 ? ['Impedância de 0%: o transformador fica sem queda interna. Confira o valor da placa.'] : []),
    ...(entrada && tensaoLinha !== null && Math.abs(entrada.linha / tensaoLinha - 1) < TOLERANCIA
      ? [`A tensão é a mesma nos dois lados, ${formatar(entrada.linha, 0)} V: confira a do secundário e o quadro de origem.`] : []),
  ];
}

// `disjuntor`: o do trecho 2, se já se conhece; `entrada`: as tensões do primário.
export function avisosDoTrafo(
  trafo: Transformador | TrafoDaCarga, nominalDoSecundario: number, disjuntor: number | undefined, entrada: Tensoes | null,
): string[] {
  const { tipo } = trafo;
  const semNeutro = 'comNeutro' in trafo && !trafo.comNeutro;
  return [
    ...dadosEstranhos(trafo, entrada),
    ...(disjuntor !== undefined && nominalDoSecundario > 0 && disjuntor > nominalDoSecundario * (1 + TOLERANCIA)
      ? [`O disjuntor de ${paraCampo(disjuntor)} A depois do transformador é maior que a corrente nominal do secundário, de `
        + `${formatar(nominalDoSecundario, 2)} A: ele não protege o transformador contra sobrecarga.`] : []),
    'Energização: a corrente ao ligar o transformador pode desligar o disjuntor do primário, que não foi verificado para isso. '
      + 'Pode ser preciso curva D ou outro ajuste.',
    tipo === 'auto' ? `Autotransformador: não isola os dois lados${semNeutro ? '' : ', e o neutro é comum'}.`
      : `Isolador: defina em projeto o aterramento do ${semNeutro ? '' : 'neutro do '}secundário.`,
    'A corrente de magnetização não entra na conta: não está entre os dados da placa pedidos.',
  ];
}
