// O projeto inteiro: correntes, eletrodutos, dimensionamento de cada trecho e queda acumulada.
import { formatar, paraCampo, parComparado } from '../../nucleo/numeros';
import type { Erro, Passo } from '../../nucleo/tipos';
import { classeDaIsolacao, paralelosPorFase } from '../ampacidade/calculo';
import { TOLERANCIA, type CasoDeCarga } from '../queda-tensao/calculo';
import { comprimentoDe, maioresSomas, nosDoProjeto, semComprimento, type No } from './caminhos';
import { calcularCurto, estaDigitando, verificacoesDe, type CurtoNaLinha, type ResultadoCurto } from './curto';
import { calcularDemanda, potenciaDaCarga, type Demanda } from './demanda';
import { esperasDe } from './dependencias';
import { dimensionar, type Dimensionado, type Pedido } from './dimensionamento';
import { agruparEletrodutos, chaveDoEletroduto, pendenciaDoNome, type Membro } from './eletrodutos';
import { carregadosDe, familiaDoTrecho, indexarCabos, type Indice } from './familias';
import { TABELA_5 } from './ndu';
import {
  alimentadorComNeutro, alvoDaChegada, alvoDoGeral, alvoDoSecundario, alvoDoTrafo, chaveDeTexto, donoDaTensao, donoDoTrafo, nomeDoQuadro,
  ordemDosQuadros, QUEDA_TOTAL, tensaoDaCarga, tensoesDaEntrada, tensoesDoQuadro, type Circuito, type Fase, type Projeto, type Quadro, type TrafoDaCarga, type Transformador, type Trecho,
} from './projeto';
import {
  acrescentar, ativas, avisosDoTrafo, cargasDoQuadro, correnteDe, correnteDoCircuito, errosDoTrafo, fpComPerdas, linhasComPerdas, maiorCorrente, nasDuas,
  causaDe, formasDoCircuito, kvaDe, parcelaDoCircuito, passarPeloTrafo, perdasComAsCargas, perdasComoCarga, SEM_PERDAS, SOBRECARGA, somaDasCargas, somarPerdas,
  type Candidato, type Cargas, type CausaDoIb, type Forma, type Ligado, type NoTrafo, type Potencia,
} from './rede';
import { faltasDaCarga, sanear } from './sanear';
import { ROTULOS_DE_CARGA, type Ajuste, type Carga, type TipoCarga } from './tiposDeCarga';
import {
  acrescimoDasPerdas, depoisDoTrafo, dividirQueda, emVazio, entradaDoTrafo, errosDoTrafoDaCarga, passarPelaCarga, perdasDosCircuitos, reprovacaoDoConjunto,
  type NoTrafoDaCarga, type Parte,
} from './trafoDoCircuito';
import { correntesPorLinha, erroDasTensoes, fasesValidas, type PorFase, type Tensoes } from './transformador';

export { correnteDoCircuito, type CausaDoIb } from './rede';
export { fasesValidas } from './transformador';
export { carregadosDe } from './familias';

export type ResultadoTrecho = {
  repetida?: string; // a espera que, no circuito, é do campo por terminar já contado
  ib: number; // 0 quando não calculada
  circuitosNoEletroduto: number;
  quedaPct: number;
  quedaAcumuladaPct: number; // 0 quando não calculada: há pendência, ou só cargas de reserva
  dimensionado: Dimensionado | null;
  pendencias: string[]; // já com as de `dimensionado`
  avisos: string[]; // idem
  desprezado?: true; // pouco carregado: não contou para os demais do eletroduto (6.2.5.5.2)
  curto?: CurtoNaLinha; // só com o cálculo de curto ligado; o que ele reprova ou deixa pendente já está em `pendencias`
};
// 0 no que não foi calculado: há pendência aqui ou no quadro, ou só cargas de reserva.
export type ResultadoTrafo = {
  carregamentoPct: number; // da fase mais carregada
  correnteNominalPrimario: number;
  correnteNominalSecundario: number;
  perdas: Potencia;
  quedaPct: number; // interna
  quedaAcumuladaPct: number; // na saída dele
  passos: Passo[];
  pendencias: string[];
  avisos: string[];
};
// O trecho é o que sai do quadro: com transformador, o trecho 1, e `ib` já tem as perdas. A reprovação pela queda é do
// circuito inteiro e fica nas pendências dele, uma vez só; os dois trechos ficam com `atende: false`.
export type ResultadoCircuito = ResultadoTrecho & {
  trafo?: ResultadoTrafo;
  secundario?: ResultadoTrecho; // do transformador à carga
  quedaTotalPct?: number; // trecho 1 + interna + trecho 2; só com os três calculados
  limiteDoConjuntoPct?: number; // o que se aplicou à soma: o do circuito terminal ou o que sobra do total
};
// O trecho é o alimentador; com transformador, o do primário, e `ib` é a corrente dele, já com as perdas.
export type ResultadoQuadro = ResultadoTrecho & {
  demanda: Demanda | null; // sem a reserva para crescimento
  correntePorFase: Record<Fase, number>; // do barramento, com a reserva e as perdas abaixo, sem o piso do maior trecho abaixo
  desequilibrioPct: number;
  ibDaTabela?: number; // o Ib só com os fatores das tabelas; só quando há fator alterado que o possa mudar
  trafo?: ResultadoTrafo;
  secundario?: ResultadoTrecho; // do transformador ao quadro: o `ib` dele é o do barramento
  correntePorFaseNoPrimario?: Record<Fase, number>; // só com transformador calculado: como `correntePorFase`, no trecho 1 e com as perdas dele
  perdasAbaixo?: Potencia; // dos transformadores abaixo do barramento, com a carga que este quadro supõe; ausente sem eles, ou sem a conta de algum
  doQuadroTodo?: string[]; // só com transformador: as pendências e os avisos que não são do trecho 1, mas do quadro inteiro
  // Só em quadro com transformador nele ou abaixo dele: o que deu o Ib do barramento e, com o dele, o do primário.
  causaDoIb?: CausaDoIb;
  causaDoIbNoPrimario?: CausaDoIb;
  curtoDoGeral?: CurtoNaLinha; // do disjuntor geral na entrada: é do quadro, e não do alimentador
};
export type ResultadoProjeto = {
  demanda: Demanda | null;
  erros: Erro[];
  quadros: Record<string, ResultadoQuadro>;
  circuitos: Record<string, ResultadoCircuito>;
  pendencias: { alvoId: string | null; mensagem: string }[]; // todas; alvoId null: do projeto
  atende: boolean;
  perdas?: Potencia; // de todos os transformadores, com a carga que os quadros da origem supõem; ausente sem eles, ou sem a conta de algum
  curto?: ResultadoCurto; // só com o cálculo de curto ligado
};

export function resultadoDoAlvo(p: Projeto, r: Pick<ResultadoProjeto, 'quadros' | 'circuitos'>, alvoId: string): ResultadoTrecho | ResultadoTrafo | undefined {
  const direto = r.quadros[alvoId] ?? r.circuitos[alvoId];
  if (direto) return direto;
  const dono = donoDoTrafo(p, alvoId);
  return dono && (r.quadros[dono.id] ?? r.circuitos[dono.id])?.[alvoId === alvoDoTrafo(dono.id) ? 'trafo' : 'secundario'];
}

// O que a tela ainda está digitando. O cálculo não dá pendência pelo valor que falta: quem chama a dá.
export type PorTerminar = {
  campos: ReadonlySet<string>; // `<id do alvo>.<campo>`; do projeto, `projeto.<campo>`; fator alterado, `<id>.ajuste`; o de parcela de um quadro, `<id>.ajuste:<parcela>`
  esperam: ReadonlySet<string>; // trechos cujo resultado depende de um desses campos: não são dimensionados
};
const NADA_POR_TERMINAR: PorTerminar = { campos: new Set(), esperam: new Set() };
const DA_CARGA = ['quantidade', 'potencia', 'fp', 'rendimento'];
const DO_TRECHO = ['comprimento', 'circuitosInformados', 'condutoresPorFase', 'tempCondutor', 'temperatura', 'resistividadeSolo'];

export const QUEDA_TERMINAL = 4; // %, NBR 5410, 6.2.7.2
export { QUEDA_TOTAL };

const FASES: Fase[] = ['A', 'B', 'C'];
const SEM_ACUMULADA = 'Queda acumulada não calculada: falta o resultado de um alimentador acima.';
const SEM_ACUMULADA_NO_CIRCUITO = 'Queda acumulada não calculada: falta o resultado de um trecho acima.';
const DADOS_DO_TRAFO = 'Corrente do primário não calculada: corrija os dados do transformador.';

const positivo = (v: number | null): v is number => v !== null && Number.isFinite(v) && v > 0;
const inteiro = (v: number | null): v is number => Number.isInteger(v) && v! >= 1;
const soma = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ---- Correntes ----

export function somarPorFase(parcelas: { fases: Fase[]; corrente: number }[]): Record<Fase, number> {
  const total = { A: 0, B: 0, C: 0 };
  for (const { fases, corrente } of parcelas) for (const f of fases) total[f] += corrente;
  return total;
}

export function desequilibrio(correntes: Record<Fase, number>): number {
  const valores = FASES.map((f) => correntes[f]);
  const media = soma(valores) / 3;
  return media > 0 ? ((Math.max(...valores) - Math.min(...valores)) / media) * 100 : 0;
}

// Os circuitos do quadro e de todos os que estão abaixo dele. `ordem` traz os pais antes.
export function circuitosAbaixo(p: Projeto, ordem: Quadro[], quadroId: string): Circuito[] {
  const abaixo = new Set([quadroId]);
  for (const q of ordem) if (q.paiId !== null && abaixo.has(q.paiId)) abaixo.add(q.id);
  return p.circuitos.filter((c) => abaixo.has(c.quadroId));
}

// O fator médio das tabelas: é o `daTabela` de um fator próprio do quadro.
export function fatorDaTabela({ parcelas, instaladaKw }: Demanda): number {
  return instaladaKw > 0 ? soma(parcelas.map((x) => x.instaladaKw * x.fatorTabela)) / instaladaKw : 0;
}

// Os fatores alterados da instalação não chegam aqui: cada quadro tem os seus, por parcela, e a carga específica, o dela.
// Com o fator único do quadro, cada parcela e cada carga específica o recebem no lugar do seu.
export function demandaDoQuadro(p: Projeto, quadro: Quadro, circuitos: Circuito[]): ReturnType<typeof calcularDemanda> {
  const cargas = circuitos.flatMap((c) => c.cargas);
  const { ajuste, ajustes = {} } = quadro;
  if (!ajuste) {
    const saida = calcularDemanda(cargas, p.atividade, ajustes);
    if (saida.ok) return saida;
    const doQuadro = ({ campo }: Erro) => Object.keys(ajustes).find((parcela) => campo === `${parcela}.ajuste`);
    return { ok: false, erros: saida.erros.map((e) => {
      const parcela = doQuadro(e);
      return parcela ? { ...e, campo: `${quadro.id}.ajuste:${parcela}` } : e;
    }) };
  }
  if (!(ajuste.fator >= 0 && ajuste.fator <= 1) || !ajuste.motivo.trim()) {
    return { ok: false, erros: [{ campo: `${quadro.id}.ajuste`, mensagem: 'O fator do alimentador deve ficar entre 0 e 1 e ter o motivo.' }] };
  }
  const unico: Ajuste = { ...ajuste, daTabela: null };
  const comUnico = cargas.map((c) => (c.tipo === 'especifico' ? { ...c, ajuste: unico } : c));
  const saida = calcularDemanda(comUnico, p.atividade, {});
  if (!saida.ok) return saida;
  return calcularDemanda(comUnico, p.atividade, Object.fromEntries(saida.demanda.parcelas.map((x) => [x.id, unico])));
}

// ---- Trechos ----

// O que se sabe de um trecho antes de contar o eletroduto e de haver limite de queda.
type Caso = Membro & {
  fp: number;
  ib: number;
  pendencias: string[];
  avisos: string[];
  pedido: Omit<Pedido, 'instalacao' | 'limiteQuedaPct' | 'tetoQuedaPct'> | null; // null: não há o que dimensionar
  carregados: 2 | 3 | 4;
  soReserva?: true;
};
// O que se admite de queda num trecho: do circuito, o limite; do alimentador, a meta, que só avisa, e o teto.
type Admitida = Pick<Pedido, 'limiteQuedaPct' | 'tetoQuedaPct' | 'semMeta'>;
type Saida = {
  circuitos: number;
  admitida: Admitida;
  dimensionado: Dimensionado | null;
  pendencias: string[];
};
type Eletrico = Pick<Pedido, 'uso' | 'sistema' | 'tensao' | 'ib' | 'fp' | 'comNeutro' | 'limiteRigido' | 'doConjunto' | 'casosDeCarga' | 'soma'>;

// 70 ou 90 °C: vale a menor entre a do cabo e a escolhida. null: falta escolher, e o cabo não obriga a 70 °C.
function classeDoTrecho({ origemCabo, instalacao }: Trecho, indice: Indice): 70 | 90 | null {
  const cabo = indice.get(chaveDeTexto(origemCabo))?.values().next().value?.[0];
  if (classeDaIsolacao(cabo?.isolacao ?? '') === 70) return 70;
  return instalacao?.classe === 70 || instalacao?.classe === 90 ? instalacao.classe : null;
}

// Tudo o que falta sai de uma vez. `eletrico` null: a corrente não é conhecida, e o motivo já está em `pendencias`.
function montarCaso(
  p: Pick<Projeto, 'disjuntores'>, id: string, { campos, esperam }: PorTerminar, trecho: Trecho, carregados: Caso['carregados'],
  eletrico: Eletrico | null, indice: Indice, pendencias: string[], avisos: string[],
): Caso {
  const grupo = chaveDoEletroduto(trecho.eletroduto);
  const familia = familiaDoTrecho(trecho, carregados, indice);
  const faltas = [...pendencias];
  const digitando = (...nomes: string[]) => nomes.some((campo) => campos.has(`${id}.${campo}`));
  if (!positivo(trecho.comprimento) && !digitando('comprimento')) faltas.push('Informe o comprimento, maior que zero.');
  if (typeof familia === 'string') faltas.push(familia);
  if (!trecho.instalacao) faltas.push('Informe a instalação do cabo.');
  else if (!['isolado', 'unipolar', 'multipolar'].includes(trecho.instalacao.tipoCabo)) faltas.push('Escolha o tipo de cabo da instalação.');
  if (!grupo && !inteiro(trecho.circuitosInformados) && !digitando('circuitosInformados')) {
    faltas.push('Informe o eletroduto ou o número de circuitos agrupados, um inteiro a partir de 1.');
  } else if (!grupo && inteiro(trecho.circuitosInformados) && trecho.circuitosInformados < trecho.condutoresPorFase
    && trecho.paralelosConferidos !== true) {
    faltas.push(`Circuitos agrupados: ${paralelosPorFase(trecho.circuitosInformados!, trecho.condutoresPorFase)}. No mesmo eletroduto, `
      + 'cada conjunto em paralelo conta como um circuito: corrija o número ou confirme que há conjuntos separados.');
  }
  const doNome = pendenciaDoNome(trecho);
  if (doNome) faltas.push(doNome);
  const { condutoresPorFase, tempCondutor, secao, disjuntor, neutroReduzido } = trecho;
  const porTerminar = esperam.has(id) || digitando(...DO_TRECHO) || campos.has('projeto.disjuntores');
  const pronto = eletrico && !faltas.length && !porTerminar && positivo(trecho.comprimento) && typeof familia !== 'string';
  return {
    trecho, grupo, classe: classeDoTrecho(trecho, indice), carregados, ib: eletrico?.ib ?? 0, fp: eletrico?.fp ?? 0, pendencias: faltas, avisos,
    pedido: pronto ? {
      ...eletrico, natureza: 'indutiva', comprimento: trecho.comprimento!, condutoresPorFase, tempCondutor, familia,
      secao, disjuntor, disjuntores: p.disjuntores, neutroReduzido,
    } : null,
  };
}

function motoresForaDoLugar(cargas: Carga[], numeroDeFases: number, semQuantidade: (c: Carga) => boolean): string[] {
  return cargas.flatMap((c) => {
    const { tipo, quantidade, descricao } = c;
    if (tipo === 'motor-tri' && numeroDeFases !== 3) {
      return [`${descricao || 'Carga'}: motor trifásico precisa das três fases. Escolha A, B e C ou mude o tipo da carga.`];
    }
    // Em múltiplo de três, um em cada fase, a corrente fica igual nas três.
    if (tipo === 'motor-mono' && numeroDeFases === 3 && quantidade % 3 !== 0 && !semQuantidade(c)) {
      return [`${descricao || 'Carga'}: motor monofásico em circuito de três fases só em quantidade múltipla de 3. `
        + 'Mude a quantidade, o tipo da carga ou as fases do circuito.'];
    }
    return [];
  });
}

// Aparelhos que costumam ser ligados entre fase e neutro. Os outros de uma ou duas fases também o são com fase de 220 V e,
// em três fases, sozinhos também desequilibram.
const DE_UMA_FASE: TipoCarga[] = ['iluminacao', 'tug', 'lavanderia'];
const DE_UMA_OU_DUAS: TipoCarga[] = [...DE_UMA_FASE, 'agua', 'ar-unitario', 'fogao'];

// O cálculo reparte a carga por igual entre as fases; a quantidade diz quando isso não é possível. Supõe cargas aceitas.
function avisosDeDesequilibrio(t: Tensoes, n: number, comNeutro: boolean, cargas: Carga[]): string[] {
  if (n === 1 || (n === 2 && !comNeutro)) return [];
  const tipos = n === 3 || t.fase > 200 ? DE_UMA_OU_DUAS : DE_UMA_FASE;
  return cargas.filter((c) => tipos.includes(c.tipo) && c.quantidade % n !== 0).map((c) => {
    const { kva } = potenciaDaCarga(c);
    const suposta = correnteDe(t, kva, n);
    const possivel = correnteDe(t, (kva / c.quantidade) * Math.ceil(c.quantidade / n), 1);
    const par = parComparado(possivel, suposta, TOLERANCIA);
    const [quais, saida] = n === 3 ? ['três', 'use quantidade múltipla de 3 ou confirme que o aparelho é trifásico']
      : ['duas', 'use quantidade par, uma fase só, ou confirme que o aparelho é ligado entre as duas fases'];
    return `${c.descricao || ROTULOS_DE_CARGA[c.tipo]}: ${c.quantidade === 1 ? '1 unidade não se divide' : `${c.quantidade} unidades não se dividem`} por igual `
      + `entre as ${quais} fases, como o cálculo supõe. ${possivel > suposta ? `Entre fase e neutro, a fase mais carregada teria ${par.a} A desta carga, contra `
        + `${par.b} A no cálculo: ` : 'A fase mais carregada pode ter queda maior que a calculada: '}${saida}.`;
  });
}

// Metade da carga entre cada fase e o neutro: dá sempre queda maior que a mesma carga ligada entre as duas fases.
// Com FP diferentes, um caso por forma de somar: a queda da pior fase não cresce sempre com o ângulo, e a soma com os
// ângulos pode dar a maior, mesmo com corrente menor.
function casoDeDuasFases(t: Tensoes, { fases }: Circuito, { corrente, atraso }: Forma, comAngulos: boolean): CasoDeCarga {
  return {
    nome: `com as cargas entre fase e neutro, metade em cada fase${comAngulos ? ', somadas com os ângulos' : ''}`, fp: Math.cos(atraso),
    correntes: somarPorFase([{ fases, corrente: correnteDe(t, kvaDe(t, corrente, 2) / 2, 1) }]),
  };
}

// Quem depende da tensão do secundário de um transformador que ainda não a tem. Por terminar, quem chama dá a pendência.
function semTensao(p: Projeto, quadroId: string, alvoId: string, { esperam }: PorTerminar): string[] {
  const dono = donoDaTensao(p, quadroId);
  return esperam.has(alvoId) || !dono ? []
    : [`Corrente não calculada: corrija a tensão do secundário do transformador de ${nomeDoQuadro(dono)}.`];
}

// Um trecho só com cargas de reserva abaixo: não é dimensionado, mas continua contando no eletroduto.
const soReserva = (trecho: Trecho, carregados: Caso['carregados'], indice: Indice, pendencias: string[], aviso: string): Caso => ({
  trecho, grupo: chaveDoEletroduto(trecho.eletroduto), classe: classeDoTrecho(trecho, indice), carregados, ib: 0, fp: 0, pendencias, pedido: null,
  soReserva: true, avisos: [aviso],
});

type NivelDoCircuito = {
  caso: Caso; // o trecho que sai do quadro
  secundario?: Caso; // com transformador, o trecho 2
  noTrafo?: NoTrafoDaCarga;
  vazio?: Potencia; // as perdas do transformador ligado sem carga
  doTrafo: string[]; // as pendências do transformador
  semPerdas: boolean; // as perdas dele não se conhecem, nem a corrente que os quadros acima recebem
};

const FORA_DA_CONTA = 'A corrente do circuito está fora do que dá para calcular: confira as cargas.';

// O circuito com transformador, menos o que só tem reservas. `aceitas`: há cargas, e servem para a conta.
function casoComTrafo(
  p: Projeto, c: Circuito, trafo: TrafoDaCarga,
  { cargas, aceitas, uso, tensoes, carregados, carregadosDepois, errosDele, doTrafo }: {
    cargas: Carga[]; aceitas: boolean; uso: Pedido['uso']; tensoes: Tensoes | null; carregados: Caso['carregados']; carregadosDepois: Caso['carregados'];
    errosDele: Erro[]; doTrafo: string[];
  },
  indice: Indice, porTerminar: PorTerminar, pendencias: string[], avisos: string[],
): NivelDoCircuito {
  const n = c.fases.length;
  const semPerdas = errosDele.length > 0;
  const daCarga = tensaoDaCarga(p, c);
  const finito = ({ ib, fp }: { ib: number; fp: number }) => positivo(ib) && positivo(fp);
  const calculado = aceitas && tensoes && daCarga && !semPerdas ? passarPelaCarga(p, c, tensoes, daCarga) : undefined;
  const noTrafo = calculado && finito(calculado.antes) && finito(calculado.depois) && Number.isFinite(calculado.queda.v) ? calculado : undefined;
  if (calculado && !noTrafo) pendencias.push(FORA_DA_CONTA);
  if (cargas.length && doTrafo.length) pendencias.push(DADOS_DO_TRAFO);
  const monofasico = trafo.ligacao === 'monofasico';
  // Sem os dados da placa, o trecho 2 ainda tem a corrente das cargas.
  const depois = aceitas && daCarga && !errosDele.some((e) => e.campo === 'ligacao') ? depoisDoTrafo(c, daCarga) : undefined;
  const deUm = { uso, limiteRigido: true, doConjunto: true } as const;
  const eletricos = {
    antes: noTrafo ? {
      ...deUm, ...noTrafo.antes, sistema: n === 1 ? 'mono' : n === 2 ? 'bi' : 'tri', tensao: n === 1 ? tensoes!.fase : tensoes!.linha, comNeutro: c.comNeutro,
    } as const : null,
    depois: depois && finito(depois) ? {
      // Dois condutores, com neutro ou não: a conta é a mesma.
      ...deUm, ...depois, sistema: !monofasico ? 'tri' : trafo.comNeutro ? 'mono' : 'bi', tensao: daCarga!.linha, comNeutro: trafo.comNeutro,
    } as const : null,
  };
  return {
    caso: montarCaso(p, c.id, porTerminar, c.trecho, carregados, eletricos.antes, indice, pendencias, avisos),
    secundario: montarCaso(p, alvoDoSecundario(c.id), porTerminar, trafo.secundario, carregadosDepois, eletricos.depois, indice,
      !eletricos.depois && (pendencias.length || doTrafo.length) ? ['Corrente não calculada: veja as pendências do circuito e do transformador.'] : [],
      eletricos.depois && !monofasico ? avisosDeDesequilibrio(daCarga!, 3, trafo.comNeutro, cargas) : []),
    noTrafo, doTrafo: [...doTrafo, ...(noTrafo?.sobrecarga ?? [])], semPerdas,
  };
}

function casoDoCircuito(
  p: Projeto, c: Circuito, errosDasCargas: string[], indice: Indice, porTerminar: PorTerminar,
): NivelDoCircuito {
  const { transformador: trafo } = c;
  const digitando = (x: Carga) => DA_CARGA.some((campo) => porTerminar.campos.has(`${x.id}.${campo}`));
  const cargas = ativas(c.cargas);
  const n = c.fases.length;
  const validas = fasesValidas(c.fases);
  const carregados = trafo?.ligacao === 'triangulo-estrela' ? 3 : carregadosDe(n, c.comNeutro, c.trecho.neutroCarregado);
  const carregadosDepois = trafo && (trafo.ligacao === 'monofasico' ? 2 : carregadosDe(3, trafo.comNeutro, trafo.secundario.neutroCarregado));
  const pendencias = [...errosDasCargas];
  const errosDele = errosDoTrafoDaCarga(c);
  const semPerdas = errosDele.length > 0;
  const doTrafo = errosDele.filter((e) => !porTerminar.campos.has(`${alvoDoTrafo(c.id)}.${e.campo}`)).map((e) => e.mensagem);
  if (c.cargas.length && !cargas.length) {
    const aviso = 'Só há cargas de reserva: o circuito não foi dimensionado.';
    return {
      // Sem os dados do transformador, os de cima esperam por este trecho.
      caso: semPerdas ? montarCaso(p, c.id, porTerminar, c.trecho, carregados, null, indice, doTrafo.length ? [DADOS_DO_TRAFO] : [], [])
        : soReserva(c.trecho, carregados, indice, pendencias, aviso),
      ...(trafo && {
        secundario: soReserva(trafo.secundario, carregadosDepois!, indice, [], 'Só há cargas de reserva: o trecho não foi dimensionado.'),
        ...(!semPerdas && { vazio: perdasDosCircuitos([c]) }),
      }),
      doTrafo, semPerdas,
    };
  }
  if (!c.cargas.length) pendencias.push('Circuito sem carga: lance ao menos uma.');
  if (!validas) pendencias.push('Escolha as fases do circuito, sem repetir.');
  else {
    if (n === 1 && !c.comNeutro && !trafo) pendencias.push('Um circuito de uma fase precisa do neutro.');
    pendencias.push(...motoresForaDoLugar(cargas, n, (x) => porTerminar.campos.has(`${x.id}.quantidade`)));
  }

  const avisos: string[] = [];
  const soIluminacao = cargas.every((x) => x.tipo === 'iluminacao');
  if (c.uso === 'iluminacao' && !soIluminacao) {
    avisos.push('O uso é de iluminação, mas há carga de outro tipo: vale a seção mínima de força e tomadas, 2,5 mm² em cobre. Confira o uso.');
  }

  const tensoes = tensoesDoQuadro(p, c.quadroId);
  if (cargas.length && !tensoes) pendencias.push(...semTensao(p, c.quadroId, c.id, porTerminar));
  const aceitas = cargas.length > 0 && !errosDasCargas.length && !cargas.some(digitando);
  const uso = soIluminacao ? c.uso : 'forca';

  if (trafo) {
    return casoComTrafo(p, c, trafo, { cargas, aceitas, uso, tensoes, carregados, carregadosDepois: carregadosDepois!, errosDele, doTrafo },
      indice, porTerminar, pendencias, avisos);
  }

  let eletrico: Eletrico | null = null;
  if (aceitas && validas && tensoes) {
    const potencias = cargas.map(potenciaDaCarga);
    const ib = correnteDoCircuito(p, c);
    if (positivo(ib)) {
      const kva = soma(potencias.map((x) => x.kva));
      // A soma pode passar de 1 no último algarismo.
      const fp = Math.min(1, soma(potencias.map((x) => x.kw)) / kva);
      eletrico = {
        uso, sistema: n === 1 ? 'mono' : n === 2 ? 'bi' : 'tri', tensao: n === 1 ? tensoes.fase : tensoes.linha, ib,
        fp, comNeutro: c.comNeutro, limiteRigido: true,
        ...(n === 2 && c.comNeutro && { casosDeCarga: formasDoCircuito(p, c).map((x, i) => casoDeDuasFases(tensoes, c, x, i > 0)) }),
      };
      avisos.push(...avisosDeDesequilibrio(tensoes, n, c.comNeutro, cargas));
    } else pendencias.push(FORA_DA_CONTA);
  }
  return { caso: montarCaso(p, c.id, porTerminar, c.trecho, carregados, eletrico, indice, pendencias, avisos), doTrafo, semPerdas };
}

type DoQuadro = Pick<ResultadoQuadro, 'demanda' | 'correntePorFase' | 'desequilibrioPct' | 'ibDaTabela' | 'perdasAbaixo' | 'correntePorFaseNoPrimario' | 'doQuadroTodo' | 'causaDoIb' | 'causaDoIbNoPrimario'>;

// Comparar médias em kW não basta: o alimentador sai da fase mais carregada. O aviso leva as duas correntes e vai na
// frase do fator alterado, quando ela é uma só.
function avisarReducao(avisos: string[], doFator: string[], ib: number, daTabela: number): void {
  if (!(ib < daTabela * (1 - TOLERANCIA))) return;
  const par = parComparado(ib, daTabela, TOLERANCIA);
  const frase = `Com os fatores alterados, a corrente do alimentador é de ${par.a} A, contra ${par.b} A só com os fatores da tabela.`;
  if (doFator.length === 1) avisos[avisos.indexOf(doFator[0])] = `${doFator[0]} ${frase}`;
  else avisos.push(frase);
}

// Mesmas fases e mesmos ângulos: basta o de maior corrente. Serve só a casos de um circuito, iguais nas fases que ligam.
// `comParados`: há transformadores de circuito em vazio, os mesmos para todos os de uma chave, aqui ou num ramo que só se
// soma mais acima. Uma carga em outra fase pode aliviar, pelo neutro, a queda da fase deles: fica também o de menor
// corrente. A corrente e a queda são funções convexas da corrente do caso: os outros, entre os dois, não passam de ambos.
function maioresCasos(casos: Ligado[], comParados: boolean): Ligado[] {
  const extremos = new Map<string, { maior: Ligado; menor: Ligado }>();
  for (const caso of casos) {
    const atual = extremos.get(caso.chave) ?? { maior: caso, menor: caso };
    extremos.set(caso.chave, {
      maior: caso.propria! > atual.maior.propria! ? caso : atual.maior, menor: caso.propria! < atual.menor.propria! ? caso : atual.menor,
    });
  }
  return [...extremos.values()].flatMap(({ maior, menor }) => (comParados && menor !== maior ? [maior, menor] : [maior]));
}

// Os casos que vieram de cada ramo de um quadro, com os transformadores de circuito dos outros ramos, que seguem
// energizados. O ramo é um circuito do quadro ou um quadro logo abaixo, que já somou os dele. Sem transformador, os mesmos.
function comOsParados(p: Projeto, ordem: Quadro[], q: Quadro, { sozinhos, demandas, perdas, temTriangulo, ...resto }: Abaixo): Abaixo {
  const comTrafo = circuitosAbaixo(p, ordem, q.id).filter((c) => c.transformador);
  const reduzidos = maioresCasos(sozinhos, p.circuitos.some((c) => c.transformador));
  const tensoes = tensoesDoQuadro(p, q.id);
  // Sem as perdas de algum transformador, nada disto entra em conta nenhuma.
  if (!comTrafo.length || !perdas || !tensoes) return { ...resto, sozinhos: reduzidos, demandas, perdas, temTriangulo };
  const quadroDe = new Map(p.circuitos.map((c) => [c.id, c.quadroId]));
  const paiDe = new Map(ordem.map((x) => [x.id, x.paiId]));
  const ramoDe = (quadroId: string): string => (paiDe.get(quadroId) === q.id ? quadroId : ramoDe(paiDe.get(quadroId)!));
  const feitos = new Map<string, ReturnType<typeof emVazio>>();
  const somar = (x: Ligado): Ligado => {
    const { tipo, id } = x.de!;
    const quadroId = tipo === 'circuito' ? quadroDe.get(id)! : id;
    // Num quadro de baixo, o ramo inteiro já está contado; aqui, só o próprio circuito.
    const ramo = quadroId === q.id ? null : ramoDe(quadroId);
    const chave = JSON.stringify([ramo, ramo === null && comTrafo.some((c) => c.id === id) ? id : null]);
    let parados = feitos.get(chave);
    if (!parados) {
      const contados = new Set(ramo === null ? [id] : circuitosAbaixo(p, ordem, ramo).map((c) => c.id));
      parados = emVazio(p, ordem, q.id, temTriangulo, comTrafo.filter((c) => !contados.has(c.id)));
      feitos.set(chave, parados);
    }
    return parados.kw > 0 ? acrescentar(x, parados.cargas, parados.kw, tensoes) : x;
  };
  return { ...resto, sozinhos: reduzidos.map(somar), demandas: demandas.map(somar), perdas, temTriangulo };
}

// O que pode estar ligado abaixo de um quadro, visto do barramento dele: cada circuito sozinho e a demanda de cada
// quadro abaixo, sempre com os transformadores dos outros circuitos em vazio (`comOsParados`). `perdas`: as dos
// transformadores de quadro abaixo, pelo quadro de cada um; null: a de algum, de quadro ou de circuito, não se conhece.
// As dos de circuito já estão nas cargas.
type PerdasPorTrafo = ReadonlyMap<string, Potencia>;
const somaDasPerdas = (x: PerdasPorTrafo) => somarPerdas([...x.values()]);
type Abaixo = { sozinhos: Ligado[]; demandas: Ligado[]; perdas: PerdasPorTrafo | null; temTrafo: boolean; temTriangulo: boolean };

function circuitoSozinho(p: Projeto, c: Circuito, { ib, fp }: Caso): Ligado[] {
  if (!(ib > 0)) return [];
  const parcela = parcelaDoCircuito(p, c);
  const cargas = nasDuas([parcela]);
  // Os ângulos de todas as opções: duas fases com e sem neutro, ou cargas de FP diferentes, não caem o mesmo.
  const angulos = ('opcoes' in parcela ? parcela.opcoes.flat() : [parcela]).map((x) => ('atraso' in x ? x.atraso : '')).join(' ');
  return [{
    de: { tipo: 'circuito', id: c.id },
    nome: `só com o circuito ${[c.numero.trim(), c.nome.trim() && `“${c.nome.trim()}”`].filter(Boolean).join(' ') || 'sem nome'} ligado`,
    cargas, daTabela: cargas, fp, propria: maiorCorrente(correntesPorLinha(cargas.direta, true)),
    // O que tem transformador não o leva em vazio, como os outros levam: só se compara com os que deixam o mesmo ao lado.
    chave: JSON.stringify([FASES.filter((f) => c.fases.includes(f)), angulos, ...(c.transformador?.perdasVazio ? [c.quadroId, c.transformador.perdasVazio] : [])]),
  }];
}

// Fator alterado, do quadro ou de carga específica, abaixo do que a tabela dá para as cargas deste quadro.
function fatoresAbaixoDaTabela({ ajuste }: Quadro, demanda: Demanda): string[] {
  const aviso = (quem: string, fator: number, daTabela: number, nota: string, motivo: string) => {
    if (!(fator < daTabela - TOLERANCIA)) return [];
    const par = parComparado(fator, daTabela, TOLERANCIA);
    return [`${quem} ${paraCampo(fator)} abaixo do da tabela para este quadro, ${par.b}${nota}. Motivo: ${motivo.trim().replace(/\.+$/, '')}.`];
  };
  // O fator do quadro é um só: compara-se com a média das tabelas.
  if (ajuste) return aviso('Fator do alimentador', ajuste.fator, fatorDaTabela(demanda), ' (média das parcelas)', ajuste.motivo);
  return demanda.parcelas.flatMap((x) => (x.motivo === undefined ? []
    : aviso(`${x.descricao || 'Carga específica'}: fator`, x.fator, x.fatorTabela, '', x.motivo)));
}

// O que sai de um quadro para o cálculo e para o quadro de cima.
type NivelDoQuadro = {
  caso: Caso; // o alimentador
  secundario?: Caso; // com transformador, o trecho 2
  noTrafo?: NoTrafo;
  vazio?: Potencia; // as perdas do transformador ligado sem carga
  doTrafo: string[]; // as pendências do transformador
  doQuadro: DoQuadro;
  acima: Abaixo & { ib: number; ibDaTabela: number }; // no lado de cima do transformador, se houver
  dosCircuitos: Potencia | null; // as perdas dos transformadores de circuito daqui para baixo, com a carga que este quadro supõe; null: não se conhecem
};

// Um trecho de três fases. `casos`: tudo o que pode estar ligado abaixo, com a demanda primeiro; `perdas`: as dos
// transformadores daqui para baixo; `linhas`: as correntes de um caso, com elas.
function eletricoDoAlimentador({ ib, tensoes, casos, perdas, comNeutro, trianguloAbaixo, linhas }: {
  ib: number; tensoes: Tensoes; casos: Ligado[]; perdas: Potencia; comNeutro: boolean; trianguloAbaixo: boolean;
  linhas: (x: Ligado) => Record<Fase, number>;
}): Eletrico {
  const fpDe = ({ cargas, fp }: Ligado) => fpComPerdas(cargas.direta, fp, perdas, tensoes);
  return {
    uso: 'forca', sistema: 'tri', tensao: tensoes.linha, ib, fp: fpDe(casos[0]), comNeutro, limiteRigido: false,
    ...(comNeutro && { casosDeCarga: casos.map((x) => ({ nome: x.nome, correntes: linhas(x), fp: fpDe(x) })) }),
    // A conta por fase supõe o mesmo FP nas três e cada corrente no ângulo da sua. Com cargas entre fases ou FPs diferentes
    // ficaria abaixo da real: vale a maior entre ela e a soma carga a carga.
    soma: somaDasCargas(casos, perdas, tensoes, { semNeutro: !comNeutro, trianguloAbaixo }),
  };
}

// `piso`: a maior corrente entre os circuitos e os quadros ligados diretamente a este; `diretos`: a de cada um.
function casoDoQuadro(
  p: Projeto, ordem: Quadro[], q: Quadro, piso: { alterado: number; daTabela: number }, abaixo: Abaixo, comErro: Map<string, string[]>, indice: Indice,
  porTerminar: PorTerminar, diretos: Candidato[],
): NivelDoQuadro {
  const { transformador: trafo } = q;
  const circuitos = circuitosAbaixo(p, ordem, q.id);
  const tensoes = tensoesDoQuadro(p, q.id);
  const entrada = tensoesDaEntrada(p, q.id);
  const pendencias: string[] = [];
  const avisos: string[] = [];
  const cargas = circuitos.flatMap((c) => ativas(c.cargas));
  const soReservas = circuitos.some((c) => c.cargas.length) && !cargas.length;
  let dosCircuitos = !circuitos.some((c) => c.transformador) ? SEM_PERDAS : soReservas && abaixo.perdas ? perdasDosCircuitos(circuitos) : null;
  const doQuadro: DoQuadro = {
    demanda: null, correntePorFase: { A: 0, B: 0, C: 0 }, desequilibrioPct: 0,
    ...(abaixo.temTrafo && abaixo.perdas && dosCircuitos && { perdasAbaixo: somarPerdas([somaDasPerdas(abaixo.perdas), dosCircuitos]) }),
  };
  const semNeutro = !alimentadorComNeutro(q);
  const carregados = semNeutro ? 3 : carregadosDe(3, true, q.alimentador.neutroCarregado);
  const saida = demandaDoQuadro(p, q, circuitos);
  const doFator = saida.ok ? fatoresAbaixoDaTabela(q, saida.demanda) : [];
  if (saida.ok) {
    doQuadro.demanda = saida.demanda;
    avisos.push(...doFator, ...saida.demanda.parcelas.filter((x) => x.tabelaMudou)
      .map((x) => `${x.descricao}: o fator da tabela deste quadro mudou desde a alteração. Confira o fator usado.`));
  }

  const errosDele = trafo ? errosDoTrafo(trafo) : [];
  const doTrafo = errosDele.filter((e) => !porTerminar.campos.has(`${alvoDoTrafo(q.id)}.${e.campo}`)).map((e) => e.mensagem);
  const paraCima = (perdas: PerdasPorTrafo | null, casos: Pick<Abaixo, 'sozinhos' | 'demandas'>, ib: number, ibDaTabela: number): NivelDoQuadro['acima'] => ({
    ...casos, perdas, ib, ibDaTabela, temTrafo: abaixo.temTrafo || Boolean(trafo), temTriangulo: abaixo.temTriangulo || trafo?.ligacao === 'triangulo-estrela',
  });

  if (soReservas) {
    const reserva = (trecho: Trecho, condutores: Caso['carregados'], aviso: string) => soReserva(trecho, condutores, indice, pendencias, aviso);
    const semDados = errosDele.length > 0;
    // Ligado sem carga, o transformador ainda tem as perdas em vazio.
    const vazio: Potencia | null = !trafo ? SEM_PERDAS : semDados ? null : { kw: trafo.perdasVazio! / 1000, kvar: 0 };
    const semCarga = 'Só há cargas de reserva abaixo deste quadro: o alimentador não foi dimensionado.';
    if (trafo) doQuadro.doQuadroTodo = [...pendencias, semCarga];
    return {
      doQuadro, doTrafo, dosCircuitos, ...(trafo && vazio && { vazio }),
      // Sem os dados do transformador, os de cima esperam por este trecho.
      caso: semDados ? montarCaso(p, q.id, porTerminar, q.alimentador, carregados, null, indice, doTrafo.length ? [DADOS_DO_TRAFO] : [], [])
        : reserva(q.alimentador, carregados, semCarga),
      ...(trafo && {
        secundario: reserva(trafo.secundario, carregadosDe(3, true, trafo.secundario.neutroCarregado),
          'Só há cargas de reserva abaixo deste quadro: o trecho não foi dimensionado.'),
      }),
      acima: paraCima(vazio && abaixo.perdas && (trafo ? new Map([...abaixo.perdas, [q.id, vazio]]) : abaixo.perdas), { sozinhos: [], demandas: [] }, 0, 0),
    };
  }

  if (!cargas.length) pendencias.push('Quadro sem carga: lance os circuitos dele.');
  if (!saida.ok) {
    const dasCargas = circuitos.some((c) => comErro.has(c.id));
    if (dasCargas) pendencias.push('Demanda não calculada: corrija as cargas dos circuitos abaixo deste quadro.');
    // Sem erro nas cargas, o erro é de um fator.
    else pendencias.push(...saida.erros.filter((e) => !porTerminar.campos.has(e.campo)).map((e) => e.mensagem));
  }
  // Sem a fase de um circuito, a corrente sairia menor que a real.
  const semFase = circuitos.some((c) => ativas(c.cargas).length && !fasesValidas(c.fases));
  if (semFase) pendencias.push('Corrente por fase não calculada: escolha as fases dos circuitos abaixo deste quadro.');
  const reservaValida = Number.isFinite(q.reservaPct) && q.reservaPct >= 0;
  if (!reservaValida && !porTerminar.campos.has(`${q.id}.reservaPct`)) {
    pendencias.push('Informe a reserva para crescimento, em %, zero ou maior.');
  }
  if (cargas.length && !tensoes) pendencias.push(...semTensao(p, q.id, q.id, porTerminar));
  else if (cargas.length && saida.ok && !semFase && !abaixo.perdas && !porTerminar.esperam.has(q.id)) {
    pendencias.push('Corrente não calculada: falta o resultado de um transformador abaixo deste quadro.');
  }

  let eletrico: Eletrico | null = null; // do trecho que chega ao barramento
  let doPrimario: Eletrico | null = null;
  let noTrafo: NoTrafo | undefined;
  let acima = paraCima(trafo ? null : abaixo.perdas, trafo ? { sozinhos: [], demandas: [] } : abaixo, 0, 0);
  if (saida.ok && cargas.length && !semFase && reservaValida && tensoes && abaixo.perdas) {
    const { fatorPorCarga } = saida;
    const comReserva = 1 + q.reservaPct / 100;
    const parcelaCom = (fatores: Record<string, number>) => (c: Circuito) => parcelaDoCircuito(p, c, fatores, comReserva);
    const porTrafo = abaixo.temTrafo ? perdasComAsCargas(p, ordem, abaixo.perdas, parcelaCom(fatorPorCarga)) : abaixo.perdas;
    const perdas = somaDasPerdas(porTrafo);
    dosCircuitos = perdasDosCircuitos(circuitos, (c) => fatorPorCarga[c.id], comReserva);
    const todas = somarPerdas([perdas, dosCircuitos]);
    if (abaixo.temTrafo) doQuadro.perdasAbaixo = todas;
    const debaixo = perdasComoCarga(perdas, tensoes);
    const cargasCom = (fatores: Record<string, number>) => cargasDoQuadro(p, ordem, q.id, abaixo.temTriangulo, parcelaCom(fatores));
    const parcelas = cargasCom(fatorPorCarga);
    const linhasDe = ({ direta }: Cargas, pior: boolean) => correntesPorLinha([...direta, ...debaixo], pior);
    const porFase = linhasDe(parcelas, false);
    // Com perdas abaixo, o que fique ligado sozinho as soma: não basta a corrente dele, que é o piso.
    const outros = abaixo.temTrafo ? [...abaixo.sozinhos, ...abaixo.demandas] : [];
    const maiorIb = (quais: Cargas, minimo: number, de: (x: Ligado) => Cargas) =>
      Math.max(minimo, ...[quais, ...outros.map(de)].map((x) => maiorCorrente(linhasDe(x, true))));
    const ib = maiorIb(parcelas, piso.alterado, (x) => x.cargas);
    if (positivo(ib)) {
      const daTabela = semFatoresAlterados(p, q, circuitos, cargasCom);
      const fpDe = (fator: (c: Carga) => number) => {
        const potencias = cargas.map((c) => ({ ...potenciaDaCarga(c), f: fator(c) }));
        const [kw, kva] = [soma(potencias.map((x) => x.kw * x.f)), soma(potencias.map((x) => x.kva * x.f))];
        const mais = kva > 0 ? acrescimoDasPerdas(circuitos, fator, comReserva) : { kw: 0, kva: 0 };
        return Math.min(1, (kw + mais.kw) / (kva + mais.kva));
      };
      const fp = fpDe((c) => fatorPorCarga[c.id]);
      // Com todos os fatores em zero, resta o piso: vale o FP das cargas cheias.
      const usado = positivo(fp) ? fp : fpDe(() => 1);
      const demanda: Ligado = { nome: 'com a demanda', cargas: parcelas, daTabela: daTabela ?? parcelas, fp: usado, chave: '' };
      // A demanda supõe cargas desligadas; um circuito que fique ligado sozinho pode desequilibrar mais.
      const casos = [demanda, ...abaixo.sozinhos, ...abaixo.demandas];
      eletrico = eletricoDoAlimentador({
        ib, tensoes, casos, perdas, comNeutro: true, trianguloAbaixo: abaixo.temTriangulo,
        linhas: (x) => linhasDe(x.cargas, false),
      });
      // O que os alimentadores acima veem deste quadro.
      const demandasAcima = ([minha, ...outras]: Ligado[]): Pick<Abaixo, 'sozinhos' | 'demandas'> => ({
        sozinhos: outras.slice(0, abaixo.sozinhos.length),
        demandas: [{ ...minha, de: { tipo: 'quadro', id: q.id }, nome: `com a demanda do quadro ${q.nome.trim() || q.id}` },
          ...outras.slice(abaixo.sozinhos.length)],
      });

      if (trafo || abaixo.temTrafo) {
        doQuadro.causaDoIb = causaDe(ib, [
          { corrente: maiorCorrente(porFase), causa: { tipo: 'demanda' } },
          { corrente: maiorCorrente(linhasDe(parcelas, true)), causa: { tipo: 'grupo' } },
          ...diretos,
          ...outros.map((x): Candidato => ({ corrente: maiorCorrente(linhasDe(x.cargas, true)), causa: { ...x.de!, sozinho: true } })),
        ]);
      }

      let ibFinal: number | null = ib;
      let ibDaTabela = daTabela ? maiorIb(daTabela, piso.daTabela, (x) => x.daTabela) : null;
      if (!trafo) acima = paraCima(porTrafo, demandasAcima(casos), ib, ib);
      else {
        ibFinal = null;
        if (!errosDele.length && entrada) {
          const passou = passarPeloTrafo(q, { primario: entrada, secundario: tensoes }, ib, casos, perdas, abaixo.temTriangulo);
          const totais = somarPerdas([passou.perdas, perdas]);
          if ([passou.ib, passou.queda.v, totais.kw, totais.kvar].every(Number.isFinite)) {
            noTrafo = passou;
            ibFinal = passou.ib;
            ibDaTabela &&= passou.ibDaTabela;
            doQuadro.correntePorFaseNoPrimario = passou.linhas;
            doQuadro.causaDoIbNoPrimario = passou.causa;
            const daqui = perdasComoCarga(perdas, entrada);
            doPrimario = eletricoDoAlimentador({
              ib: passou.ib, tensoes: entrada, casos: passou.casos, perdas: totais, comNeutro: !semNeutro, trianguloAbaixo: abaixo.temTriangulo,
              linhas: (x) => linhasComPerdas({ direta: [...x.cargas.direta, ...daqui], inversa: [...x.cargas.inversa, ...daqui] }, false, passou.perdas, entrada),
            });
            acima = paraCima(new Map([...porTrafo, [q.id, passou.perdas]]), demandasAcima(passou.casos), passou.ib, passou.ib);
            doTrafo.push(...sobrecargas(q, saida.demanda, todas, passou, ib));
          } else pendencias.push('A corrente do alimentador está fora do que dá para calcular: confira as cargas e a reserva.');
        }
      }
      if (ibDaTabela !== null && ibFinal !== null) {
        // Sem fator alterado aqui nem abaixo, as duas são a mesma e nada se acrescenta.
        if (saida.demanda.parcelas.some((x) => x.motivo !== undefined) || Math.abs(ibDaTabela - ibFinal) > ibDaTabela * TOLERANCIA) {
          doQuadro.ibDaTabela = ibDaTabela;
          acima.ibDaTabela = ibDaTabela;
          avisarReducao(avisos, doFator, ibFinal, ibDaTabela);
        }
      }
      doQuadro.correntePorFase = porFase;
      doQuadro.desequilibrioPct = desequilibrio(porFase);
      // Nos dois lados: o grupo pode não mudar a maior do secundário e mudar a do primário.
      const passa = (pior: PorFase, mostrada: PorFase) => maiorCorrente(pior) > maiorCorrente(mostrada) * (1 + TOLERANCIA);
      if (passa(linhasDe(parcelas, true), porFase) || (noTrafo && passa(noTrafo.linhasPiores, noTrafo.linhas))) avisos.push(GRUPO_DESCONHECIDO);
    } else pendencias.push('A corrente do alimentador está fora do que dá para calcular: confira as cargas e a reserva.');

    const daTabela = q.ajuste?.daTabela;
    const atual = fatorDaTabela(saida.demanda);
    if (daTabela != null && Math.abs(daTabela - atual) > 1e-9) {
      const par = parComparado(daTabela, atual, 1e-9);
      avisos.push(`O fator da tabela para este quadro mudou de ${par.a} para ${par.b}: confira o fator alterado.`);
    }
  }
  const montar = (id: string, trecho: Trecho, condutores: Caso['carregados'], e: Eletrico | null, faltas: string[], avisosDele: string[]) =>
    montarCaso(p, id, porTerminar, trecho, condutores, e, indice, faltas, avisosDele);
  if (!trafo) return { doQuadro, doTrafo, acima, dosCircuitos, caso: montar(q.id, q.alimentador, carregados, eletrico, pendencias, avisos) };

  doQuadro.doQuadroTodo = [...pendencias, ...avisos];
  const doTrecho1 = [...pendencias];
  if (cargas.length && doTrafo.length && errosDele.length) doTrecho1.push(DADOS_DO_TRAFO);
  if (cargas.length && !entrada && tensoes) doTrecho1.push(...semTensao(p, q.paiId!, q.id, porTerminar));
  return {
    doQuadro, doTrafo, noTrafo, acima, dosCircuitos,
    caso: montar(q.id, q.alimentador, carregados, doPrimario, doTrecho1, avisos),
    secundario: montar(
      alvoDoSecundario(q.id), trafo.secundario, carregadosDe(3, true, trafo.secundario.neutroCarregado), eletrico,
      !eletrico && pendencias.length ? ['Corrente não calculada: veja as pendências do quadro.'] : [], [],
    ),
  };
}

const GRUPO_DESCONHECIDO = 'O grupo de ligação do transformador abaixo decide em que linhas entram as cargas dele, e não é pedido: a corrente '
  + 'supõe a pior combinação com as outras cargas e passa da maior corrente por fase mostrada.';

// As mesmas cargas sem nenhum fator alterado, do quadro ou de carga.
function semFatoresAlterados(p: Projeto, q: Quadro, circuitos: Circuito[], cargasCom: (fatores: Record<string, number>) => Cargas): Cargas | null {
  const semAjuste = circuitos.map((c) => ({ ...c, cargas: c.cargas.map((x) => ({ ...x, ajuste: undefined })) }));
  const saida = demandaDoQuadro(p, { ...q, ajuste: undefined, ajustes: undefined }, semAjuste);
  return saida.ok ? cargasCom(saida.fatorPorCarga) : null;
}

// A potência que se compara com a placa: a demanda do quadro, com a reserva, mais as perdas abaixo dele.
export const demandaNoTrafo = ({ reservaPct }: Quadro, { demandaKva }: Demanda, abaixo: Potencia = SEM_PERDAS) =>
  demandaKva * (1 + reservaPct / 100) + Math.hypot(abaixo.kw, abaixo.kvar);

// Em kVA, a demanda da NDU, que é a mostrada; em corrente, a fase mais carregada, com o piso.
function sobrecargas(q: Quadro, demanda: Demanda, abaixo: Potencia, { carregamento, nominal }: NoTrafo, ib: number): string[] {
  const kva = demandaNoTrafo(q, demanda, abaixo);
  const potencia = q.transformador!.potencia!;
  const [emKva, emA] = [parComparado(kva, potencia, TOLERANCIA), parComparado(ib, nominal.secundario, TOLERANCIA)];
  return [
    ...(kva > potencia * (1 + TOLERANCIA) ? [`${SOBRECARGA}demanda de ${emKva.a} kVA, com a reserva para crescimento, acima da potência de ${emKva.b} kVA.`] : []),
    ...(carregamento > 1 + TOLERANCIA ? [`${SOBRECARGA}${emA.a} A na fase mais carregada do secundário, acima da corrente nominal de ${emA.b} A.`] : []),
  ];
}

// ---- Projeto ----

function errosDoProjeto(p: Projeto): Erro[] {
  const ids = [
    ...p.quadros, ...p.circuitos, ...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir,
  ].map((x) => x.id);
  for (const x of [...p.quadros, ...p.circuitos]) if (x.transformador) ids.push(alvoDoTrafo(x.id), alvoDoSecundario(x.id));
  const erros: Erro[] = [];
  if (new Set(ids).size < ids.length) {
    erros.push({ campo: 'ids', mensagem: 'Há quadros, circuitos ou cargas com identificação repetida: exclua e lance de novo os repetidos.' });
  } else if (!ordemDosQuadros(p)) {
    erros.push({ campo: 'quadros', mensagem: 'Há quadros ligados em círculo ou a um quadro que não existe: corrija a ligação deles.' });
  }
  const dasTensoes = erroDasTensoes({ linha: p.tensaoLinha, fase: p.tensaoFase });
  if (dasTensoes) erros.push({ campo: 'tensaoLinha', mensagem: dasTensoes });
  if (!(Number.isFinite(p.quedaInicialPct) && p.quedaInicialPct >= 0)) {
    erros.push({ campo: 'quedaInicialPct', mensagem: 'Informe a queda inicial, em %, zero ou maior.' });
  }
  if (typeof p.atividade !== 'string' || !Object.hasOwn(TABELA_5, p.atividade)) erros.push({ campo: 'atividade', mensagem: 'Escolha a atividade da instalação.' });
  if (typeof p.origem !== 'string' || !Object.hasOwn(QUEDA_TOTAL, p.origem)) erros.push({ campo: 'origem', mensagem: 'Escolha a origem da instalação.' });
  return erros;
}

const semResultado = (pendencias: string[]): ResultadoTrecho => ({
  ib: 0, circuitosNoEletroduto: 0, quedaPct: 0, quedaAcumuladaPct: 0, dimensionado: null, pendencias, avisos: [],
});

export function calcularProjeto(recebido: Projeto, porTerminar = NADA_POR_TERMINAR): ResultadoProjeto {
  const { projeto: p, faltas } = sanear(recebido);
  const erros = errosDoProjeto(p);
  const geral = erros.some((e) => e.campo === 'atividade') ? { ok: false as const, erros: [] }
    : calcularDemanda([...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir], p.atividade, p.ajustes);
  // Os erros de dados gerais ainda impedem o cálculo; só não se repete o que está sendo digitado.
  const errosDitos = erros.filter((e) => !porTerminar.campos.has(`projeto.${e.campo}`));
  const doProjeto = [...faltas.filter((f) => f.alvoId === null), ...errosDitos].map((e) => e.mensagem);

  // Cada erro de carga vai para o circuito dela; o resto é do projeto.
  const dono = new Map(p.circuitos.flatMap((c) => c.cargas.map((carga) => [carga.id, c.id] as const)));
  const errosPorCircuito = new Map<string, string[]>();
  for (const c of p.circuitos) {
    const faltas = ativas(c.cargas).flatMap(faltasDaCarga);
    if (faltas.length) errosPorCircuito.set(c.id, faltas);
  }
  for (const { campo, mensagem } of geral.ok ? [] : geral.erros) {
    if (porTerminar.campos.has(campo)) continue;
    const circuitoId = dono.get(campo.slice(0, campo.lastIndexOf('.')));
    if (circuitoId === undefined) doProjeto.push(mensagem);
    else errosPorCircuito.set(circuitoId, [...(errosPorCircuito.get(circuitoId) ?? []), mensagem]);
  }
  if (p.recomecarNoTransformador && !p.recomecarNoTransformador.motivo.trim() && p.quadros.some((q) => q.transformador)) {
    doProjeto.push('Informe o motivo de recomeçar a contagem da queda de tensão no transformador. Até lá, a queda soma desde a origem.');
  }
  if (p.aDistribuir.length) {
    doProjeto.push(`Há ${contar(p.aDistribuir.length, 'carga', 'cargas')} a distribuir: os alimentadores ainda não a${p.aDistribuir.length > 1 ? 's' : ''} incluem.`);
  }

  const ordem = erros.length ? null : ordemDosQuadros(p);
  const { quadros, circuitos, perdas } = ordem ? calcularTrechos(p, ordem, errosPorCircuito, porTerminar)
    : naoCalculados(p, errosDitos.length > 0);
  const alvos = [...Object.entries(quadros), ...Object.entries(circuitos)].flatMap(([id, r]): [string, ResultadoTrecho | ResultadoTrafo][] => [
    [id, r], ...(r.trafo ? [[alvoDoTrafo(id), r.trafo] as [string, ResultadoTrafo]] : []),
    ...(r.secundario ? [[alvoDoSecundario(id), r.secundario] as [string, ResultadoTrecho]] : []),
  ]);
  for (const [id, trecho] of alvos) {
    const deste = faltas.filter((f) => f.alvoId === id).map((f) => f.mensagem);
    if (deste.length) trecho.pendencias = [...new Set([...deste, ...trecho.pendencias])];
  }
  const pendencias: ResultadoProjeto['pendencias'] = [
    ...doProjeto.map((mensagem) => ({ alvoId: null, mensagem })),
    ...alvos.flatMap(([alvoId, r]) => r.pendencias.map((mensagem) => ({ alvoId, mensagem }))),
  ];
  const semCurto: ResultadoProjeto = {
    demanda: geral.ok ? geral.demanda : null,
    erros: [...erros, ...(geral.ok ? [] : geral.erros)],
    quadros, circuitos, pendencias,
    atende: pendencias.length === 0 && p.circuitos.some((c) => ativas(c.cargas).length > 0),
    ...(perdas && { perdas }),
  };
  return p.curto?.ligado === true ? comCurto(p, semCurto, porTerminar) : semCurto;
}

// O curto não muda o dimensionamento: só se soma às pendências e à situação de cada trecho e do projeto.
function comCurto(p: Projeto, r: ResultadoProjeto, porTerminar: PorTerminar): ResultadoProjeto {
  const curto = calcularCurto(p, r, porTerminar);
  const daLinha = new Map<string, string[]>();
  for (const { alvoId, mensagem } of curto.pendencias) if (alvoId !== null) daLinha.set(alvoId, [...(daLinha.get(alvoId) ?? []), mensagem]);
  const juntar = <T extends ResultadoTrecho>(id: string, trecho: T): T => {
    const linha = curto.linhas[id];
    if (!linha) return trecho;
    const pendencias = [...trecho.pendencias, ...(daLinha.get(id) ?? [])];
    // Quem só espera por outro diz isso no trecho, e não na lista do projeto. O que a tela está digitando é ela quem diz.
    const espera = verificacoesDe(linha).find((v) => v.classe === 'pendente');
    if (espera && !pendencias.length && !porTerminar.esperam.has(id) && !estaDigitando(porTerminar, id)) pendencias.push(espera.texto);
    return { ...trecho, curto: linha, pendencias };
  };
  const osDois = <T extends ResultadoQuadro | ResultadoCircuito>(id: string, x: T): T => ({
    ...juntar(id, x), ...(x.secundario && { secundario: juntar(alvoDoSecundario(id), x.secundario) }),
  });
  return {
    ...r, curto,
    quadros: Object.fromEntries(Object.entries(r.quadros).map(([id, x]) => {
      const geral = curto.linhas[alvoDoGeral(id)];
      return [id, { ...osDois(id, x), ...(geral && { curtoDoGeral: geral }) }];
    })),
    circuitos: Object.fromEntries(Object.entries(r.circuitos).map(([id, x]) => [id, osDois(id, x)])),
    pendencias: [...r.pendencias, ...curto.pendencias],
    atende: r.atende && !curto.pendencias.length && Object.values(curto.linhas).every((x) => verificacoesDe(x).every((v) => v.classe === 'atende')),
  };
}

type Trechos = Pick<ResultadoProjeto, 'quadros' | 'circuitos' | 'perdas'>;

const trafoSemResultado = (pendencias: string[]): ResultadoTrafo => ({
  carregamentoPct: 0, correnteNominalPrimario: 0, correnteNominalSecundario: 0, perdas: SEM_PERDAS, quedaPct: 0, quedaAcumuladaPct: 0, passos: [],
  pendencias, avisos: [],
});

const circuitoSemResultado = (c: Circuito, motivo: string[]): ResultadoCircuito => ({
  ...semResultado(motivo), ...(c.transformador && { trafo: trafoSemResultado(motivo), secundario: semResultado(motivo) }),
});

function naoCalculados(p: Projeto, avisar: boolean): Trechos {
  const motivo = avisar ? ['Não calculado: corrija antes os dados gerais do projeto.'] : [];
  return {
    quadros: Object.fromEntries(p.quadros.map((q) =>
      [q.id, {
        ...semResultado(motivo), demanda: null, correntePorFase: { A: 0, B: 0, C: 0 }, desequilibrioPct: 0,
        ...(q.transformador && { trafo: trafoSemResultado(motivo), secundario: semResultado(motivo) }),
      }])),
    circuitos: Object.fromEntries(p.circuitos.map((c) => [c.id, circuitoSemResultado(c, motivo)])),
  };
}

function calcularTrechos(
  p: Projeto, ordem: Quadro[], errosPorCircuito: Map<string, string[]>, porTerminar: PorTerminar,
): Trechos {
  const indice = indexarCabos(p.cabos);
  const casos = new Map<string, Caso>();
  const niveis = new Map<string, NivelDoQuadro>();
  const existentes = new Set(ordem.map((q) => q.id));
  const comQuadro = p.circuitos.filter((c) => existentes.has(c.quadroId));
  const doCadaCircuito = new Map<string, NivelDoCircuito>();
  for (const c of comQuadro) {
    const nivel = casoDoCircuito(p, c, errosPorCircuito.get(c.id) ?? [], indice, porTerminar);
    doCadaCircuito.set(c.id, nivel);
    casos.set(c.id, nivel.caso);
    if (nivel.secundario) casos.set(alvoDoSecundario(c.id), nivel.secundario);
  }

  // De baixo para cima: o piso do alimentador depende dos quadros ligados a ele.
  const piso = new Map<string, number>();
  const pisoDaTabela = new Map<string, number>(); // o mesmo, com os quadros de baixo sem fator alterado
  const elevarPiso = (id: string, ib: number, daTabela = ib) => {
    piso.set(id, Math.max(piso.get(id) ?? 0, ib));
    pisoDaTabela.set(id, Math.max(pisoDaTabela.get(id) ?? 0, daTabela));
  };
  const abaixo = new Map<string, Abaixo>(ordem.map((q) => [q.id, { sozinhos: [], demandas: [], perdas: new Map(), temTrafo: false, temTriangulo: false }]));
  for (const c of comQuadro) {
    elevarPiso(c.quadroId, casos.get(c.id)!.ib);
    const doQuadro = abaixo.get(c.quadroId)!;
    doQuadro.sozinhos.push(...circuitoSozinho(p, c, casos.get(c.id)!));
    doQuadro.temTrafo ||= Boolean(c.transformador);
    doQuadro.temTriangulo ||= c.transformador?.ligacao === 'triangulo-estrela';
    if (doCadaCircuito.get(c.id)!.semPerdas) doQuadro.perdas = null;
  }
  for (const q of [...ordem].reverse()) {
    const deste = comOsParados(p, ordem, q, abaixo.get(q.id)!);
    const pisos = { alterado: piso.get(q.id) ?? 0, daTabela: pisoDaTabela.get(q.id) ?? 0 };
    // Os mesmos que fizeram o piso, na ordem em que o relatório os lista.
    const direto = (tipo: 'circuito' | 'quadro', id: string, corrente: number): Candidato => ({ corrente, causa: { tipo, id, sozinho: false } });
    const diretos = [
      ...comQuadro.filter((c) => c.quadroId === q.id).map((c) => direto('circuito', c.id, casos.get(c.id)!.ib)),
      ...p.quadros.filter((x) => x.paiId === q.id && niveis.has(x.id)).map((x) => direto('quadro', x.id, niveis.get(x.id)!.acima.ib)),
    ];
    const nivel = casoDoQuadro(p, ordem, q, pisos, deste, errosPorCircuito, indice, porTerminar, diretos);
    niveis.set(q.id, nivel);
    casos.set(q.id, nivel.caso);
    if (nivel.secundario) casos.set(alvoDoSecundario(q.id), nivel.secundario);
    if (q.paiId === null) continue;
    const { acima } = nivel;
    elevarPiso(q.paiId, acima.ib, acima.ibDaTabela);
    const doPai = abaixo.get(q.paiId)!;
    doPai.sozinhos.push(...acima.sozinhos);
    doPai.demandas.push(...acima.demandas);
    doPai.perdas = doPai.perdas && acima.perdas && new Map([...doPai.perdas, ...acima.perdas]);
    doPai.temTrafo ||= acima.temTrafo;
    doPai.temTriangulo ||= acima.temTriangulo;
  }

  const eletrodutos = agruparEletrodutos(casos.values());
  const total = QUEDA_TOTAL[p.origem];
  const recomeca = Boolean(p.recomecarNoTransformador?.motivo.trim());
  const internaDe = (q: Quadro) => niveis.get(q.id)!.noTrafo?.queda.v ?? null;
  const nos = nosDoProjeto(p, ordem, (q) => internaDe(q) ?? 0, recomeca);
  const caminhos = maioresSomas(nos, comprimentoDe);
  const internas = maioresSomas(nos, (no) => no.interna);
  const metaSemDado = semComprimento(nos, (id) => !casos.get(id)!.soReserva);
  const metaDe = ({ id, trecho, inicial }: No): Pick<Admitida, 'limiteQuedaPct' | 'semMeta'> => {
    if (metaSemDado.has(id)) return { limiteQuedaPct: null };
    const interna = internas.get(id)!;
    const livre = total - QUEDA_TERMINAL - inicial;
    return {
      limiteQuedaPct: ((interna ? livre - interna : livre) * (trecho.comprimento ?? 0)) / (caminhos.get(id)! || 1),
      ...(interna > 0 && livre > 0 && livre <= interna && {
        semMeta: `a queda interna dos transformadores do caminho, de ${formatar(interna, 2)}%, já consome toda a meta dos alimentadores.`,
      }),
    };
  };

  const chegada = new Map(ordem.map((q) => [q.id, alvoDaChegada(q)]));
  const faltaInterna = new Set(ordem.filter((q) => q.transformador && internaDe(q) === null).map((q) => alvoDoSecundario(q.id)));

  const limiteDoCircuito = (antes: number | null) => (antes === null ? QUEDA_TERMINAL : Math.min(QUEDA_TERMINAL, total - antes));
  // O que sai do quadro e, com transformador, o que vai dele à carga.
  const trechosDoCircuito = ({ id, transformador }: Circuito) => [id, ...(transformador ? [alvoDoSecundario(id)] : [])].map((x) => casos.get(x)!);
  const partesDe = (trechos: Caso[], resolver: (caso: Caso, limitePct: number) => Dimensionado | null) => trechos.map((caso): Parte => ({
    comprimento: caso.trecho.comprimento, fixa: caso.trecho.secao !== null, resolver: (limitePct) => resolver(caso, limitePct),
  })) as [Parte, Parte];

  // Uma passagem dimensiona tudo, da origem para as pontas. As seguintes refazem só o que mudou.
  const feitos = new Map<Caso, Map<string, Saida>>([...casos.values()].map((caso) => [caso, new Map()]));
  function passagem(leves: Set<Caso>, espalhados: Set<string>, anterior?: Map<Caso, Saida>) {
    const contagem = eletrodutos.contagem(leves);
    const saidas = new Map<Caso, Saida>();
    const acumulada = new Map<string, number | null>(); // null: não calculada
    const resolver = (caso: Caso, admitida: Admitida) => {
      const circuitos = contagem(caso);
      // Um limite mais folgado poderia dar ao pouco carregado uma seção menor, em que ele já não o seria.
      const antes = anterior && leves.has(caso) ? anterior.get(caso)! : undefined;
      // No conjunto, a parte anterior só obriga a quem a cumpriu com a seção escolhida por ela.
      const vale = antes && (!caso.pedido?.doConjunto || (caso.trecho.secao === null && antes.dimensionado!.calculo.atendeQueda));
      const usada = vale ? menorAdmitida(admitida, antes.admitida) : admitida;
      const espalhado = espalhados.has(caso.grupo);
      const chave = `${circuitos} ${usada.limiteQuedaPct} ${usada.tetoQuedaPct} ${espalhado}`;
      const saida = feitos.get(caso)!.get(chave)
        ?? dimensionarCaso(caso, circuitos, usada, eletrodutos.mistos.has(caso.grupo), espalhado);
      feitos.get(caso)!.set(chave, saida);
      saidas.set(caso, saida);
      return saida.dimensionado;
    };
    const depois = (id: string, antes: number | null, meta: ReturnType<typeof metaDe>) => {
      // Sem a acumulada até aqui, conta-se ao menos a inicial.
      const queda = resolver(casos.get(id)!, { ...meta, tetoQuedaPct: total - (antes ?? p.quedaInicialPct) })?.calculo.quedaPct ?? null;
      acumulada.set(id, antes === null || queda === null ? null : antes + queda);
    };
    for (const no of nos) {
      const antes = no.acimaId === null ? no.inicial : acumulada.get(no.acimaId)!;
      const semInterna = !recomeca && faltaInterna.has(no.id);
      depois(no.id, antes === null || semInterna ? null : antes + no.interna, metaDe(no));
    }
    for (const c of comQuadro) {
      const antes = acumulada.get(chegada.get(c.quadroId)!)!;
      const limite = limiteDoCircuito(antes);
      const depoisDe = (chega: number | null, d: Dimensionado | null) => (chega === null || !d ? null : chega + d.calculo.quedaPct);
      if (!c.transformador) {
        acumulada.set(c.id, depoisDe(antes, resolver(casos.get(c.id)!, { limiteQuedaPct: limite })));
        continue;
      }
      const interna = doCadaCircuito.get(c.id)!.noTrafo?.queda.v ?? null;
      const [primeiro, segundo] = trechosDoCircuito(c);
      dividirQueda(limite - (interna ?? 0), ...partesDe([primeiro, segundo], (caso, limiteQuedaPct) => resolver(caso, { limiteQuedaPct })));
      const noFim = depoisDe(antes, saidas.get(primeiro)!.dimensionado);
      acumulada.set(c.id, noFim);
      acumulada.set(alvoDoSecundario(c.id), depoisDe(noFim === null || interna === null ? null : noFim + interna, saidas.get(segundo)!.dimensionado));
    }
    return { saidas, acumulada };
  }

  // Trocar o fator de um eletroduto muda seções e quedas, e pode espalhar outro: repete até nenhum entrar. Quem
  // entrou não sai, então termina, e todos entram juntos, então a ordem não importa.
  const espalhados = new Set<string>();
  const dimensionarTudo = () => {
    const primeira = passagem(new Set(), espalhados);
    if (!p.desprezarLeves) return { ...primeira, leves: new Set<Caso>() };
    // 6.2.5.5.2: até 30% da capacidade, já com o eletroduto cheio.
    const leves = new Set([...primeira.saidas].filter(([caso, { dimensionado }]) => caso.grupo && !espalhados.has(caso.grupo)
      && dimensionado && caso.ib <= 0.3 * dimensionado.iz * (1 + TOLERANCIA)).map(([caso]) => caso));
    return { ...(leves.size ? passagem(leves, espalhados, primeira.saidas) : primeira), leves };
  };
  let final = dimensionarTudo();
  for (;;) {
    const novos = [...eletrodutos.espalhados((caso) => final.saidas.get(caso)!.dimensionado?.secao)].filter((g) => !espalhados.has(g));
    if (!novos.length) break;
    novos.forEach((g) => espalhados.add(g));
    final = dimensionarTudo();
  }

  const esperas = esperasDe(p, new Map([...casos].map(([id, caso]) => [id, {
    temSecao: final.saidas.get(caso)!.dimensionado !== null, temCorrente: caso.ib > 0, soReserva: caso.soReserva === true,
    contaIncerta: caso.classe === null || !inteiro(caso.trecho.condutoresPorFase),
  }])));

  const porId = new Map(nos.map((no) => [no.id, no]));
  // O circuito que cresce, ou que não atende, só porque os trechos acima já usaram parte da queda: o que aumentar.
  function daQuedaAcima(c: Circuito): string[] {
    const { id, quadroId } = c;
    const trechos = trechosDoCircuito(c);
    const antes = final.acumulada.get(chegada.get(quadroId)!)!;
    if (trechos.some((x) => !x.pedido) || antes === null || total - antes >= QUEDA_TERMINAL * (1 - TOLERANCIA)) return [];
    const comTudo = new Map<Caso, Dimensionado | null>();
    const folgar = (caso: Caso, limiteQuedaPct: number) => {
      const { dimensionado } = dimensionarCaso(caso, final.saidas.get(caso)!.circuitos, { limiteQuedaPct }, eletrodutos.mistos.has(caso.grupo),
        espalhados.has(caso.grupo));
      comTudo.set(caso, dimensionado);
      return dimensionado;
    };
    if (c.transformador) dividirQueda(QUEDA_TERMINAL - doCadaCircuito.get(id)!.noTrafo!.queda.v, ...partesDe(trechos, folgar));
    else folgar(trechos[0], QUEDA_TERMINAL);
    const pares = trechos.map((x, i) => ({ folgado: comTudo.get(x)!, atual: final.saidas.get(x)!.dimensionado, onde: ['antes', 'depois'][i] }));
    if (pares.some((x) => !x.folgado)) return [];
    const reprovado = pares.every((x) => x.folgado.atende) && pares.some((x) => !x.atual?.atende);
    const cresceu = pares.find(({ folgado, atual }) => atual && atual.secao > folgado.secao);
    if (!reprovado && !cresceu) return [];
    const acima: { nome: string; queda: number }[] = [];
    let interna = 0;
    let inicial = 0;
    for (let no = porId.get(chegada.get(quadroId)!); no; no = no.acimaId === null ? undefined : porId.get(no.acimaId)) {
      acima.push({ nome: no.nome, queda: final.saidas.get(casos.get(no.id)!)!.dimensionado!.calculo.quedaPct });
      interna += no.interna;
      inicial = no.inicial;
    }
    const maior = acima.reduce((a, b) => (b.queda > a.queda ? b : a));
    const sobra = total - antes;
    return [`A queda até o quadro, de ${formatar(antes, 2)}%, ${sobra > 0
      ? `deixa só ${parComparado(sobra, QUEDA_TERMINAL, TOLERANCIA).a}% para este circuito, e não ${QUEDA_TERMINAL}%`
      : `não deixa nada do total de ${total}% para este circuito`}: ${reprovado ? `com ${QUEDA_TERMINAL}% ele atenderia. Para atender`
      : `a seção${c.transformador ? ` ${cresceu!.onde} do transformador` : ''} subiu de ${paraCampo(cresceu!.folgado.secao)} para ${paraCampo(cresceu!.atual!.secao)} mm². Para evitar`}, `
      + `${inicial > total - QUEDA_TERMINAL ? `reveja a queda inicial, de ${formatar(inicial, 2)}%, ou ` : ''}`
      + `${interna > maior.queda ? `reveja o transformador, com queda interna de ${formatar(interna, 2)}%, ou ` : ''}`
      + `aumente a seção do alimentador de ${maior.nome} (queda de ${formatar(maior.queda, 2)}%).`];
  }

  function resultado(id: string, doTerminal: () => string[] = () => [], semAcumulada = SEM_ACUMULADA): ResultadoTrecho {
    const caso = casos.get(id)!;
    const { circuitos, dimensionado: calculado, pendencias: doCalculo } = final.saidas.get(caso)!;
    const calculada = final.acumulada.get(id)!;
    // Quem já não atende continua assim, com o motivo à vista.
    const reprovado = calculado !== null && (!calculado.atende || (calculada ?? 0) > total * (1 + TOLERANCIA));
    const semSecao = esperas.semSecao.has(id) && !reprovado;
    const [dimensionado, pendencias] = semSecao ? [null, []] : [calculado, doCalculo];
    const acumulada = semSecao || (esperas.semAcumulada.has(id) && !reprovado) ? null : calculada;
    const espera = esperas.mensagens.get(id);
    // A contagem de quem espera pode ser menor que a real.
    const contou = inteiro(circuitos) && !porTerminar.esperam.has(id) && !porTerminar.campos.has(`${id}.condutoresPorFase`);
    return {
      ib: caso.ib, circuitosNoEletroduto: contou ? circuitos : 0,
      quedaPct: dimensionado?.calculo.quedaPct ?? 0, quedaAcumuladaPct: acumulada ?? 0, dimensionado,
      pendencias: [
        ...caso.pendencias, ...pendencias, ...(espera ? [espera] : []), ...(dimensionado && acumulada === null ? [semAcumulada] : []),
      ],
      avisos: [
        ...caso.avisos, ...(dimensionado?.avisos ?? []),
        ...(dimensionado && metaSemDado.has(id) ? [`Meta de queda não conferida: falta o comprimento do alimentador de ${metaSemDado.get(id)!.nome}.`] : []),
        ...(semSecao || esperas.semAcumulada.has(id) ? [] : doTerminal()),
        // Sem a seção dele, também não se diz quem é pouco carregado nem que seções se espalharam.
        ...(semSecao ? eletrodutos.avisos(caso, new Set(), new Set(), false) : eletrodutos.avisos(caso, final.leves, espalhados, p.desprezarLeves)),
      ],
      ...(final.leves.has(caso) && !semSecao && { desprezado: true as const }),
    };
  }

  // Quando nem a maior seção salva o total, a mostrada é a que a corrente e a proteção pedem, e pode ser bem pequena.
  function semSecaoParaOTotal(id: string, { dimensionado, quedaPct, quedaAcumuladaPct }: ResultadoTrecho): string {
    const { secao, menorQuedaPct: menor } = dimensionado!;
    if (menor === undefined || quedaAcumuladaPct - quedaPct + menor <= total * (1 + TOLERANCIA)) return '';
    const { acimaId, inicial } = porId.get(id)!;
    const rever = [
      ...(acimaId !== null ? ['os trechos acima'] : inicial > 0 ? ['a queda inicial'] : []),
      ...(acimaId === null || menor > total ? ['o comprimento, a carga e os condutores por fase deste trecho'] : []),
    ];
    return ` Nenhuma seção desta família cumpre esse total: a de ${paraCampo(secao)} mm² atende só à corrente e à proteção. Reveja ${rever.join(' e ')}.`;
  }

  const doAlimentador = (id: string, ate: string) => {
    const r = resultado(id);
    if (r.dimensionado && r.quedaAcumuladaPct > total * (1 + TOLERANCIA)) {
      const par = parComparado(r.quedaAcumuladaPct, total, TOLERANCIA);
      r.pendencias.push(`Queda acumulada de ${par.a}% até ${ate}, acima do total admitido de ${formatar(total, 0)}%.${semSecaoParaOTotal(id, r)}`);
    }
    return r;
  };
  function doTransformador(
    trafo: Transformador | TrafoDaCarga, { noTrafo, doTrafo, vazio = SEM_PERDAS }: Pick<NivelDoQuadro, 'doTrafo' | 'vazio'> & { noTrafo?: NoTrafo | NoTrafoDaCarga },
    entrada: Tensoes | null, { quedaAcumuladaPct }: ResultadoTrecho, disjuntor: number | undefined, reinicia: boolean,
  ): ResultadoTrafo {
    if (!noTrafo) return { ...trafoSemResultado(doTrafo), perdas: vazio, avisos: avisosDoTrafo(trafo, 0, undefined, entrada) };
    const { carregamento, nominal, perdas, queda, passos } = noTrafo;
    return {
      carregamentoPct: carregamento * 100, correnteNominalPrimario: nominal.primario, correnteNominalSecundario: nominal.secundario, perdas,
      quedaPct: queda.v, quedaAcumuladaPct: quedaAcumuladaPct && !reinicia ? quedaAcumuladaPct + queda.v : 0, passos,
      pendencias: doTrafo, avisos: avisosDoTrafo(trafo, nominal.secundario, disjuntor, entrada),
    };
  }
  const quadros = p.quadros.map((q): [string, ResultadoQuadro] => {
    const r = doAlimentador(q.id, q.transformador ? 'o transformador deste quadro' : 'este quadro');
    const secundario = q.transformador && doAlimentador(alvoDoSecundario(q.id), 'este quadro');
    return [q.id, {
      ...r, ...niveis.get(q.id)!.doQuadro,
      ...(secundario && {
        secundario, trafo: doTransformador(q.transformador!, niveis.get(q.id)!, tensoesDaEntrada(p, q.id), r, secundario.dimensionado?.in, recomeca),
      }),
    }];
  });
  function doCircuito(c: Circuito): ResultadoCircuito {
    const r = resultado(c.id, () => daQuedaAcima(c));
    if (!c.transformador) return r;
    const secundario = resultado(alvoDoSecundario(c.id), undefined, SEM_ACUMULADA_NO_CIRCUITO);
    const nivel = doCadaCircuito.get(c.id)!;
    const doQuadro = tensoesDoQuadro(p, c.quadroId);
    const trafo = doTransformador(c.transformador, nivel, doQuadro && entradaDoTrafo(c, doQuadro), r, secundario.dimensionado?.in, false);
    const quedas = {
      antes: r.dimensionado?.calculo.quedaPct, interna: nivel.noTrafo?.queda.v, depois: secundario.dimensionado?.calculo.quedaPct,
    };
    const limite = limiteDoCircuito(final.acumulada.get(chegada.get(c.quadroId)!)!);
    // A reprovação pela queda é do conjunto: sai uma vez, no trecho 1 ou, se ele ainda não tem seção, no 2.
    if ([r, secundario].some((x) => x.dimensionado?.calculo.atendeQueda === false)) {
      const mensagem = reprovacaoDoConjunto(quedas, limite, c);
      const onde = r.dimensionado ? r : secundario;
      onde.dimensionado = { ...onde.dimensionado!, pendencias: [...onde.dimensionado!.pendencias, mensagem] };
      onde.pendencias.push(mensagem);
    }
    const [antes, interna, depois] = [quedas.antes, quedas.interna, quedas.depois];
    return {
      ...r, trafo, secundario, limiteDoConjuntoPct: limite,
      ...(antes !== undefined && interna !== undefined && depois !== undefined && { quedaTotalPct: antes + interna + depois }),
    };
  }
  const daOrigem = ordem.filter((q) => q.paiId === null).map((q) => niveis.get(q.id)!);
  const perdas = daOrigem.flatMap(({ acima, dosCircuitos: deles }) => (acima.perdas && deles ? [somarPerdas([somaDasPerdas(acima.perdas), deles])] : []));
  return {
    quadros: Object.fromEntries(quadros),
    circuitos: Object.fromEntries(p.circuitos.map((c) =>
      [c.id, casos.has(c.id) ? doCircuito(c) : circuitoSemResultado(c, ['O quadro deste circuito não existe: escolha outro.'])])),
    ...(daOrigem.some((x) => x.acima.temTrafo) && perdas.length === daOrigem.length && { perdas: somarPerdas(perdas) }),
  };
}

const menorAdmitida = (a: Admitida, b: Admitida): Admitida => ({
  ...a,
  limiteQuedaPct: a.limiteQuedaPct === null || b.limiteQuedaPct === null ? null : Math.min(a.limiteQuedaPct, b.limiteQuedaPct),
  ...(a.tetoQuedaPct !== undefined && { tetoQuedaPct: Math.min(a.tetoQuedaPct, b.tetoQuedaPct ?? Infinity) }),
});

function dimensionarCaso(
  { pedido, trecho, carregados }: Caso, circuitos: number, admitida: Admitida, misto: boolean, espalhado: boolean,
): Saida {
  const base = { circuitos, admitida, dimensionado: null };
  if (!pedido) return { ...base, pendencias: [] };
  const saida = dimensionar({
    ...pedido, ...admitida, secoesEspalhadas: espalhado,
    instalacao: {
      ...trecho.instalacao, ...(misto && { classe: 70 as const }), circuitos, condutoresCarregados: carregados,
      // Sem a conferência, `montarCaso` já recusou.
      paralelosConferidos: trecho.paralelosConferidos,
    },
  });
  if (!saida.ok) return { ...base, pendencias: saida.pendencias };
  const { calculo, pendencias } = saida.resultado;
  // Dados finitos, mas absurdos, estouram a conta.
  if (![calculo.quedaPct, calculo.quedaV, calculo.tensaoCarga, calculo.comprimentoMax ?? 0].every(Number.isFinite)) {
    return { ...base, pendencias: ['Queda de tensão fora do que dá para calcular: confira o comprimento e as cargas.'] };
  }
  return { ...base, dimensionado: saida.resultado, pendencias };
}
