// O projeto inteiro: correntes, eletrodutos, dimensionamento de cada trecho e queda acumulada.
import { formatar, paraCampo, parComparado } from '../../nucleo/numeros';
import type { Cabo, Erro } from '../../nucleo/tipos';
import { classeDaIsolacao, paralelosPorFase } from '../ampacidade/calculo';
import { TOLERANCIA, type CasoDeCarga } from '../queda-tensao/calculo';
import { calcularDemanda, potenciaDaCarga, type Demanda } from './demanda';
import { esperasDe } from './dependencias';
import { dimensionar, type Dimensionado, type Pedido } from './dimensionamento';
import { agruparEletrodutos, chaveDoEletroduto, pendenciaDoNome, type Membro } from './eletrodutos';
import { TABELA_5 } from './ndu';
import {
  ARRANJO_AUTOMATICO, chaveDeTexto, nomeDoQuadro, ordemDosQuadros, type Circuito, type Fase, type Projeto, type Quadro, type Trecho,
} from './projeto';
import { faltasDaCarga, sanear } from './sanear';
import { ROTULOS_DE_CARGA, type Ajuste, type Carga, type TipoCarga } from './tiposDeCarga';

export type ResultadoTrecho = {
  ib: number; // 0 quando não calculada
  circuitosNoEletroduto: number;
  quedaPct: number;
  quedaAcumuladaPct: number; // 0 quando não calculada: há pendência, ou só cargas de reserva
  dimensionado: Dimensionado | null;
  pendencias: string[]; // já com as de `dimensionado`
  avisos: string[]; // idem
  desprezado?: true; // pouco carregado: não contou para os demais do eletroduto (6.2.5.5.2)
};
export type ResultadoQuadro = ResultadoTrecho & {
  demanda: Demanda | null; // sem a reserva para crescimento
  correntePorFase: Record<Fase, number>; // com a reserva, sem o piso do maior trecho abaixo
  desequilibrioPct: number;
  ibDaTabela?: number; // o Ib só com os fatores das tabelas; só quando há fator alterado que o possa mudar
};
export type ResultadoProjeto = {
  demanda: Demanda | null;
  erros: Erro[];
  quadros: Record<string, ResultadoQuadro>;
  circuitos: Record<string, ResultadoTrecho>;
  pendencias: { alvoId: string | null; mensagem: string }[]; // todas; alvoId null: do projeto
  atende: boolean;
};

// O que a tela ainda está digitando. O cálculo não dá pendência pelo valor que falta: quem chama a dá.
export type PorTerminar = {
  campos: ReadonlySet<string>; // `<id do alvo>.<campo>`; do projeto, `projeto.<campo>`; fator alterado, `<id>.ajuste`; o de parcela de um quadro, `<id>.ajuste:<parcela>`
  esperam: ReadonlySet<string>; // trechos cujo resultado depende de um desses campos: não são dimensionados
};
const NADA_POR_TERMINAR: PorTerminar = { campos: new Set(), esperam: new Set() };
const DA_CARGA = ['quantidade', 'potencia', 'fp', 'rendimento'];
const DO_TRECHO = ['comprimento', 'circuitosInformados', 'condutoresPorFase', 'tempCondutor', 'temperatura', 'resistividadeSolo'];

export const QUEDA_TERMINAL = 4; // %, NBR 5410, 6.2.7.2
export const QUEDA_TOTAL: Record<Projeto['origem'], number> = { 'entrega-bt': 5, 'trafo-ou-gerador': 7 }; // 6.2.7.1

const FASES: Fase[] = ['A', 'B', 'C'];
const SEM_ACUMULADA = 'Queda acumulada não calculada: falta o resultado de um alimentador acima.';

// Condutores carregados de um trecho; o alimentador é sempre de três fases.
export function carregadosDe(fases: number, comNeutro: boolean, neutroCarregado: boolean): 2 | 3 | 4 {
  if (fases === 3) return neutroCarregado ? 4 : 3;
  return fases === 2 && comNeutro ? 3 : 2;
}

const positivo = (v: number | null): v is number => v !== null && Number.isFinite(v) && v > 0;
const inteiro = (v: number | null): v is number => Number.isInteger(v) && v! >= 1;
const soma = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
const ativas = (cargas: Carga[]) => cargas.filter((c) => !c.reserva);
const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ---- Correntes ----

export const fasesValidas = (fases: Fase[]) =>
  fases.length > 0 && new Set(fases).size === fases.length && fases.every((f) => FASES.includes(f));

// A corrente em cada uma das fases ligadas.
function correnteDe(p: Projeto, kva: number, numeroDeFases: number): number {
  const tensao = numeroDeFases === 1 ? p.tensaoFase : p.tensaoLinha * (numeroDeFases === 3 ? Math.sqrt(3) : 1);
  return (kva * 1000) / tensao;
}

// Supõe cargas aceitas por calcularDemanda. Sem fatores, é o Ib do circuito.
export const correnteDoCircuito = (p: Projeto, c: Circuito, fatores?: Record<string, number>) =>
  correnteDe(p, soma(ativas(c.cargas).map((carga) => potenciaDaCarga(carga).kva * (fatores ? fatores[carga.id] : 1))), c.fases.length);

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
type Admitida = Pick<Pedido, 'limiteQuedaPct' | 'tetoQuedaPct'>;
type Saida = {
  circuitos: number;
  admitida: Admitida;
  dimensionado: Dimensionado | null;
  pendencias: string[];
};
type Eletrico = Pick<Pedido, 'uso' | 'sistema' | 'tensao' | 'ib' | 'fp' | 'comNeutro' | 'limiteRigido' | 'casosDeCarga'>;

function indexarCabos(cabos: Cabo[]) {
  const porOrigem = new Map<string, Map<string, Cabo[]>>();
  for (const cabo of cabos) {
    const origem = chaveDeTexto(cabo.origem);
    const arranjos = porOrigem.get(origem) ?? new Map<string, Cabo[]>();
    porOrigem.set(origem, arranjos);
    const arranjo = chaveDeTexto(cabo.arranjo);
    arranjos.set(arranjo, [...(arranjos.get(arranjo) ?? []), cabo]);
  }
  return porOrigem;
}
type Indice = ReturnType<typeof indexarCabos>;

function familiaDoTrecho({ origemCabo, arranjo }: Trecho, carregados: number, indice: Indice): Cabo[] | string {
  if (!origemCabo.trim()) return 'Escolha o cabo.';
  const arranjos = indice.get(chaveDeTexto(origemCabo));
  if (!arranjos) return `O cabo “${origemCabo.trim()}” não está no projeto: escolha-o de novo no catálogo.`;
  const usado = arranjo ?? (carregados === 2 ? ARRANJO_AUTOMATICO.dois : ARRANJO_AUTOMATICO.tres);
  const familia = arranjos.get(chaveDeTexto(usado));
  if (!familia) return `O cabo “${origemCabo.trim()}” não tem o arranjo “${usado}” no projeto: escolha outro arranjo ou cabo.`;
  if (new Set(familia.map((c) => JSON.stringify([c.material, chaveDeTexto(c.isolacao)]))).size > 1) {
    return `O cabo “${origemCabo.trim()}” tem mais de um material ou isolação no arranjo “${usado}”: corrija a origem no catálogo.`;
  }
  return familia;
}

// 70 ou 90 °C: vale a menor entre a do cabo e a escolhida. null: falta escolher, e o cabo não obriga a 70 °C.
function classeDoTrecho({ origemCabo, instalacao }: Trecho, indice: Indice): 70 | 90 | null {
  const cabo = indice.get(chaveDeTexto(origemCabo))?.values().next().value?.[0];
  if (classeDaIsolacao(cabo?.isolacao ?? '') === 70) return 70;
  return instalacao?.classe === 70 || instalacao?.classe === 90 ? instalacao.classe : null;
}

// Tudo o que falta sai de uma vez. `eletrico` null: a corrente não é conhecida, e o motivo já está em `pendencias`.
function montarCaso(
  p: Projeto, id: string, { campos, esperam }: PorTerminar, trecho: Trecho, carregados: Caso['carregados'],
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
function avisosDeDesequilibrio(p: Projeto, { fases: { length: n }, comNeutro }: Circuito, cargas: Carga[]): string[] {
  if (n === 1 || (n === 2 && !comNeutro)) return [];
  const tipos = n === 3 || p.tensaoFase > 200 ? DE_UMA_OU_DUAS : DE_UMA_FASE;
  return cargas.filter((c) => tipos.includes(c.tipo) && c.quantidade % n !== 0).map((c) => {
    const { kva } = potenciaDaCarga(c);
    const suposta = correnteDe(p, kva, n);
    const possivel = correnteDe(p, (kva / c.quantidade) * Math.ceil(c.quantidade / n), 1);
    const par = parComparado(possivel, suposta, TOLERANCIA);
    const [quais, saida] = n === 3 ? ['três', 'use quantidade múltipla de 3 ou confirme que o aparelho é trifásico']
      : ['duas', 'use quantidade par, uma fase só, ou confirme que o aparelho é ligado entre as duas fases'];
    return `${c.descricao || ROTULOS_DE_CARGA[c.tipo]}: ${c.quantidade === 1 ? '1 unidade não se divide' : `${c.quantidade} unidades não se dividem`} por igual `
      + `entre as ${quais} fases, como o cálculo supõe. ${possivel > suposta ? `Entre fase e neutro, a fase mais carregada teria ${par.a} A desta carga, contra `
        + `${par.b} A no cálculo: ` : 'A fase mais carregada pode ter queda maior que a calculada: '}${saida}.`;
  });
}

// Metade da carga entre cada fase e o neutro: dá sempre queda maior que a mesma carga ligada entre as duas fases.
function casoDeDuasFases(p: Projeto, { fases }: Circuito, kva: number, fp: number): CasoDeCarga {
  return {
    nome: 'com as cargas entre fase e neutro, metade em cada fase', fp,
    correntes: somarPorFase([{ fases, corrente: correnteDe(p, kva / 2, 1) }]),
  };
}

function casoDoCircuito(
  p: Projeto, c: Circuito, errosDasCargas: string[], indice: Indice, porTerminar: PorTerminar,
): Caso {
  const digitando = (x: Carga) => DA_CARGA.some((campo) => porTerminar.campos.has(`${x.id}.${campo}`));
  const cargas = ativas(c.cargas);
  const n = c.fases.length;
  const validas = fasesValidas(c.fases);
  const carregados = carregadosDe(n, c.comNeutro, c.trecho.neutroCarregado);
  const pendencias = [...errosDasCargas];
  // Só com reservas, o circuito não é dimensionado, mas continua contando no eletroduto.
  if (c.cargas.length && !cargas.length) {
    return {
      trecho: c.trecho, grupo: chaveDoEletroduto(c.trecho.eletroduto), classe: classeDoTrecho(c.trecho, indice), carregados, ib: 0, fp: 0, pendencias, pedido: null,
      soReserva: true, avisos: ['Só há cargas de reserva: o circuito não foi dimensionado.'],
    };
  }
  if (!c.cargas.length) pendencias.push('Circuito sem carga: lance ao menos uma.');
  if (!validas) pendencias.push('Escolha as fases do circuito, sem repetir.');
  else {
    if (n === 1 && !c.comNeutro) pendencias.push('Um circuito de uma fase precisa do neutro.');
    pendencias.push(...motoresForaDoLugar(cargas, n, (x) => porTerminar.campos.has(`${x.id}.quantidade`)));
  }

  const avisos: string[] = [];
  const soIluminacao = cargas.every((x) => x.tipo === 'iluminacao');
  if (c.uso === 'iluminacao' && !soIluminacao) {
    avisos.push('O uso é de iluminação, mas há carga de outro tipo: vale a seção mínima de força e tomadas, 2,5 mm² em cobre. Confira o uso.');
  }

  let eletrico: Eletrico | null = null;
  if (cargas.length && validas && !errosDasCargas.length && !cargas.some(digitando)) {
    const potencias = cargas.map(potenciaDaCarga);
    const ib = correnteDoCircuito(p, c);
    if (positivo(ib)) {
      const kva = soma(potencias.map((x) => x.kva));
      // A soma pode passar de 1 no último algarismo.
      const fp = Math.min(1, soma(potencias.map((x) => x.kw)) / kva);
      eletrico = {
        uso: soIluminacao ? c.uso : 'forca', sistema: n === 1 ? 'mono' : n === 2 ? 'bi' : 'tri', tensao: n === 1 ? p.tensaoFase : p.tensaoLinha, ib,
        fp, comNeutro: c.comNeutro, limiteRigido: true, ...(n === 2 && c.comNeutro && { casosDeCarga: [casoDeDuasFases(p, c, kva, fp)] }),
      };
      avisos.push(...avisosDeDesequilibrio(p, c, cargas));
    } else pendencias.push('A corrente do circuito está fora do que dá para calcular: confira as cargas.');
  }
  return montarCaso(p, c.id, porTerminar, c.trecho, carregados, eletrico, indice, pendencias, avisos);
}

type DoQuadro = Pick<ResultadoQuadro, 'demanda' | 'correntePorFase' | 'desequilibrioPct' | 'ibDaTabela'>;

// A corrente de cada fase de um alimentador, com a reserva para crescimento.
const correntesDoQuadro = (p: Projeto, q: Quadro, circuitos: Circuito[], fatorPorCarga: Record<string, number>) =>
  somarPorFase(circuitos.map((c) => ({ fases: c.fases, corrente: correnteDoCircuito(p, c, fatorPorCarga) * (1 + q.reservaPct / 100) })));

// As mesmas correntes sem nenhum fator alterado, do quadro ou de carga.
function correntesDaTabela(p: Projeto, q: Quadro, circuitos: Circuito[]): Record<Fase, number> | null {
  const semAjuste = circuitos.map((c) => ({ ...c, cargas: c.cargas.map((x) => ({ ...x, ajuste: undefined })) }));
  const saida = demandaDoQuadro(p, { ...q, ajuste: undefined, ajustes: undefined }, semAjuste);
  return saida.ok ? correntesDoQuadro(p, q, semAjuste, saida.fatorPorCarga) : null;
}

// Comparar médias em kW não basta: o alimentador sai da fase mais carregada. O aviso leva as duas correntes e vai na
// frase do fator alterado, quando ela é uma só.
function avisarReducao(avisos: string[], doFator: string[], ib: number, daTabela: number): void {
  if (!(ib < daTabela * (1 - TOLERANCIA))) return;
  const par = parComparado(ib, daTabela, TOLERANCIA);
  const frase = `Com os fatores alterados, a corrente do alimentador é de ${par.a} A, contra ${par.b} A só com os fatores da tabela.`;
  if (doFator.length === 1) avisos[avisos.indexOf(doFator[0])] = `${doFator[0]} ${frase}`;
  else avisos.push(frase);
}

// Mesmas fases e mesmo FP: basta o de maior corrente. Serve só a casos de um circuito, iguais nas fases que ligam.
function maioresCasos(casos: CasoDeCarga[]): CasoDeCarga[] {
  const maiores = new Map<string, CasoDeCarga>();
  const corrente = ({ correntes }: CasoDeCarga) => Math.max(...Object.values(correntes));
  for (const caso of casos) {
    const chave = `${FASES.filter((f) => caso.correntes[f] > 0).join('')} ${caso.fp}`;
    const outro = maiores.get(chave);
    if (!outro || corrente(caso) > corrente(outro)) maiores.set(chave, caso);
  }
  return [...maiores.values()];
}

// O que pode estar ligado abaixo de um quadro: a demanda dele, cada circuito sozinho e a demanda de cada quadro abaixo.
type Abaixo = { sozinhos: CasoDeCarga[]; demandas: CasoDeCarga[] };

const circuitoSozinho = (c: Circuito, { ib, fp }: Caso): CasoDeCarga[] => (ib > 0 ? [{
  nome: `só com o circuito ${[c.numero.trim(), c.nome.trim() && `“${c.nome.trim()}”`].filter(Boolean).join(' ') || 'sem nome'} ligado`,
  correntes: somarPorFase([{ fases: c.fases, corrente: ib }]), fp,
}] : []);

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

// `piso`: a maior corrente entre os circuitos e os quadros ligados diretamente a este.
function casoDoQuadro(
  p: Projeto, q: Quadro, circuitos: Circuito[], piso: { alterado: number; daTabela: number }, abaixo: Abaixo, comErro: Map<string, string[]>, indice: Indice,
  porTerminar: PorTerminar,
): { caso: Caso; doQuadro: DoQuadro } {
  const pendencias: string[] = [];
  const avisos: string[] = [];
  const doQuadro: DoQuadro = { demanda: null, correntePorFase: { A: 0, B: 0, C: 0 }, desequilibrioPct: 0 };
  const carregados = carregadosDe(3, true, q.alimentador.neutroCarregado);
  const cargas = circuitos.flatMap((c) => ativas(c.cargas));
  const saida = demandaDoQuadro(p, q, circuitos);
  const doFator = saida.ok ? fatoresAbaixoDaTabela(q, saida.demanda) : [];
  if (saida.ok) {
    doQuadro.demanda = saida.demanda;
    avisos.push(...doFator, ...saida.demanda.parcelas.filter((x) => x.tabelaMudou)
      .map((x) => `${x.descricao}: o fator da tabela deste quadro mudou desde a alteração. Confira o fator usado.`));
  }

  if (circuitos.some((c) => c.cargas.length) && !cargas.length) {
    return {
      doQuadro,
      caso: {
        trecho: q.alimentador, grupo: chaveDoEletroduto(q.alimentador.eletroduto), classe: classeDoTrecho(q.alimentador, indice), carregados, ib: 0, fp: 0, pendencias, pedido: null,
        soReserva: true, avisos: ['Só há cargas de reserva abaixo deste quadro: o alimentador não foi dimensionado.'],
      },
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

  let eletrico: Eletrico | null = null;
  if (saida.ok && cargas.length && !semFase && reservaValida) {
    const { fatorPorCarga } = saida;
    const porFase = correntesDoQuadro(p, q, circuitos, fatorPorCarga);
    const ib = Math.max(...Object.values(porFase), piso.alterado);
    if (positivo(ib)) {
      const daTabela = correntesDaTabela(p, q, circuitos);
      if (daTabela) {
        const ibDaTabela = Math.max(...Object.values(daTabela), piso.daTabela);
        // Sem fator alterado aqui nem abaixo, as duas são a mesma e nada se acrescenta.
        if (saida.demanda.parcelas.some((x) => x.motivo !== undefined) || Math.abs(ibDaTabela - ib) > ibDaTabela * TOLERANCIA) {
          doQuadro.ibDaTabela = ibDaTabela;
          avisarReducao(avisos, doFator, ib, ibDaTabela);
        }
      }
      doQuadro.correntePorFase = porFase;
      doQuadro.desequilibrioPct = desequilibrio(porFase);
      const fpDe = (fator: (c: Carga) => number) => {
        const potencias = cargas.map((c) => ({ ...potenciaDaCarga(c), f: fator(c) }));
        return Math.min(1, soma(potencias.map((x) => x.kw * x.f)) / soma(potencias.map((x) => x.kva * x.f)));
      };
      const fp = fpDe((c) => fatorPorCarga[c.id]);
      // Com todos os fatores em zero, resta o piso: vale o FP das cargas cheias.
      const usado = positivo(fp) ? fp : fpDe(() => 1);
      eletrico = {
        uso: 'forca', sistema: 'tri', tensao: p.tensaoLinha, ib, fp: usado, comNeutro: true, limiteRigido: false,
        // A demanda supõe cargas desligadas; um circuito que fique ligado sozinho pode desequilibrar mais.
        casosDeCarga: [{ nome: 'com a demanda', correntes: porFase, fp: usado }, ...abaixo.sozinhos, ...abaixo.demandas],
      };
    } else pendencias.push('A corrente do alimentador está fora do que dá para calcular: confira as cargas e a reserva.');

    const daTabela = q.ajuste?.daTabela;
    const atual = fatorDaTabela(saida.demanda);
    if (daTabela != null && Math.abs(daTabela - atual) > 1e-9) {
      const par = parComparado(daTabela, atual, 1e-9);
      avisos.push(`O fator da tabela para este quadro mudou de ${par.a} para ${par.b}: confira o fator alterado.`);
    }
  }
  return { doQuadro, caso: montarCaso(p, q.id, porTerminar, q.alimentador, carregados, eletrico, indice, pendencias, avisos) };
}

// Para cada alimentador, o maior comprimento, da origem ao fim, entre os caminhos que passam por ele.
function maioresCaminhos(ordem: Quadro[]): Map<string, number> {
  const comprimento = ({ alimentador }: Quadro) => (positivo(alimentador.comprimento) ? alimentador.comprimento : 0);
  const ate = new Map<string, number>();
  for (const q of ordem) ate.set(q.id, comprimento(q) + (q.paiId === null ? 0 : ate.get(q.paiId)!));
  const maior = new Map(ate);
  for (const q of [...ordem].reverse()) {
    if (q.paiId !== null) maior.set(q.paiId, Math.max(maior.get(q.paiId)!, maior.get(q.id)!));
  }
  return maior;
}

// Sem o comprimento de um alimentador não se sabe a parte da meta dos que estão no caminho dele: de cada um, um que falta.
// Quadro só com reservas não é dimensionado e conta como zero.
function semComprimento(ordem: Quadro[], contam: (id: string) => boolean): Map<string, Quadro> {
  const falta = new Map<string, Quadro>();
  const paiDe = new Map(ordem.map((q) => [q.id, q.paiId]));
  for (const q of ordem) {
    if (positivo(q.alimentador.comprimento) || !contam(q.id)) continue;
    const caminho = new Set([q.id]);
    for (const x of ordem) if (x.paiId !== null && caminho.has(x.paiId)) caminho.add(x.id);
    for (let id = q.paiId; id; id = paiDe.get(id)!) caminho.add(id);
    for (const id of caminho) if (!falta.has(id)) falta.set(id, q);
  }
  return falta;
}

// ---- Projeto ----

function errosDoProjeto(p: Projeto): Erro[] {
  const tensaoValida = (v: number) => positivo(v) && v <= 1000;
  const ids = [
    ...p.quadros, ...p.circuitos, ...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir,
  ].map((x) => x.id);
  const erros: Erro[] = [];
  if (new Set(ids).size < ids.length) {
    erros.push({ campo: 'ids', mensagem: 'Há quadros, circuitos ou cargas com identificação repetida: exclua e lance de novo os repetidos.' });
  } else if (!ordemDosQuadros(p)) {
    erros.push({ campo: 'quadros', mensagem: 'Há quadros ligados em círculo ou a um quadro que não existe: corrija a ligação deles.' });
  }
  if (!tensaoValida(p.tensaoLinha) || !tensaoValida(p.tensaoFase)) {
    erros.push({ campo: 'tensaoLinha', mensagem: 'Informe as tensões de linha e de fase, maiores que zero e até 1000 V.' });
  } else if (Math.abs(p.tensaoLinha / p.tensaoFase / Math.sqrt(3) - 1) > 0.01) {
    // As correntes por fase supõem rede trifásica em estrela.
    erros.push({ campo: 'tensaoLinha', mensagem: 'A tensão de linha deve ser √3 vezes a de fase, como em 220/127 V e 380/220 V.' });
  }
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
  if (p.aDistribuir.length) {
    doProjeto.push(`Há ${contar(p.aDistribuir.length, 'carga', 'cargas')} a distribuir: os alimentadores ainda não a${p.aDistribuir.length > 1 ? 's' : ''} incluem.`);
  }

  const ordem = erros.length ? null : ordemDosQuadros(p);
  const { quadros, circuitos } = ordem ? calcularTrechos(p, ordem, errosPorCircuito, porTerminar)
    : naoCalculados(p, errosDitos.length > 0);
  for (const r of [quadros, circuitos]) {
    for (const [id, trecho] of Object.entries(r)) {
      const deste = faltas.filter((f) => f.alvoId === id).map((f) => f.mensagem);
      if (deste.length) trecho.pendencias = [...new Set([...deste, ...trecho.pendencias])];
    }
  }
  const pendencias: ResultadoProjeto['pendencias'] = [
    ...doProjeto.map((mensagem) => ({ alvoId: null, mensagem })),
    ...[...Object.entries(quadros), ...Object.entries(circuitos)]
      .flatMap(([alvoId, r]) => r.pendencias.map((mensagem) => ({ alvoId, mensagem }))),
  ];
  return {
    demanda: geral.ok ? geral.demanda : null,
    erros: [...erros, ...(geral.ok ? [] : geral.erros)],
    quadros, circuitos, pendencias,
    atende: pendencias.length === 0 && p.circuitos.some((c) => ativas(c.cargas).length > 0),
  };
}

type Trechos = Pick<ResultadoProjeto, 'quadros' | 'circuitos'>;

function naoCalculados(p: Projeto, avisar: boolean): Trechos {
  const motivo = avisar ? ['Não calculado: corrija antes os dados gerais do projeto.'] : [];
  return {
    quadros: Object.fromEntries(p.quadros.map((q) =>
      [q.id, { ...semResultado(motivo), demanda: null, correntePorFase: { A: 0, B: 0, C: 0 }, desequilibrioPct: 0 }])),
    circuitos: Object.fromEntries(p.circuitos.map((c) => [c.id, semResultado(motivo)])),
  };
}

function calcularTrechos(
  p: Projeto, ordem: Quadro[], errosPorCircuito: Map<string, string[]>, porTerminar: PorTerminar,
): Trechos {
  const indice = indexarCabos(p.cabos);
  const casos = new Map<string, Caso>();
  const doQuadro = new Map<string, DoQuadro>();
  const existentes = new Set(ordem.map((q) => q.id));
  const comQuadro = p.circuitos.filter((c) => existentes.has(c.quadroId));
  for (const c of comQuadro) casos.set(c.id, casoDoCircuito(p, c, errosPorCircuito.get(c.id) ?? [], indice, porTerminar));

  // De baixo para cima: o piso do alimentador depende dos quadros ligados a ele.
  const piso = new Map<string, number>();
  const pisoDaTabela = new Map<string, number>(); // o mesmo, com os quadros de baixo sem fator alterado
  const elevarPiso = (id: string, ib: number, daTabela = ib) => {
    piso.set(id, Math.max(piso.get(id) ?? 0, ib));
    pisoDaTabela.set(id, Math.max(pisoDaTabela.get(id) ?? 0, daTabela));
  };
  const abaixo = new Map<string, Abaixo>(ordem.map((q) => [q.id, { sozinhos: [], demandas: [] }]));
  for (const c of comQuadro) {
    elevarPiso(c.quadroId, casos.get(c.id)!.ib);
    abaixo.get(c.quadroId)!.sozinhos.push(...circuitoSozinho(c, casos.get(c.id)!));
  }
  for (const q of [...ordem].reverse()) {
    const { sozinhos, demandas } = abaixo.get(q.id)!;
    const deste = { sozinhos: maioresCasos(sozinhos), demandas };
    const pisos = { alterado: piso.get(q.id) ?? 0, daTabela: pisoDaTabela.get(q.id) ?? 0 };
    const r = casoDoQuadro(p, q, circuitosAbaixo(p, ordem, q.id), pisos, deste, errosPorCircuito, indice, porTerminar);
    casos.set(q.id, r.caso);
    doQuadro.set(q.id, r.doQuadro);
    if (q.paiId !== null) {
      elevarPiso(q.paiId, r.caso.ib, r.doQuadro.ibDaTabela ?? r.caso.ib);
      const doPai = abaixo.get(q.paiId)!;
      doPai.sozinhos.push(...deste.sozinhos);
      const { nome, id } = q;
      const demanda = r.caso.ib > 0 ? [{ nome: `com a demanda do quadro ${nome.trim() || id}`, correntes: r.doQuadro.correntePorFase, fp: r.caso.fp }] : [];
      doPai.demandas.push(...demanda, ...demandas);
    }
  }

  const eletrodutos = agruparEletrodutos(casos.values());
  const total = QUEDA_TOTAL[p.origem];
  const caminhos = maioresCaminhos(ordem);
  const metaSemDado = semComprimento(ordem, (id) => !casos.get(id)!.soReserva);
  const metaDe = (q: Quadro) => (metaSemDado.has(q.id) ? null
    : ((total - QUEDA_TERMINAL - p.quedaInicialPct) * (q.alimentador.comprimento ?? 0)) / (caminhos.get(q.id)! || 1));

  // Uma passagem dimensiona tudo, da origem para as pontas. As seguintes refazem só o que mudou.
  const feitos = new Map<Caso, Map<string, Saida>>([...casos.values()].map((caso) => [caso, new Map()]));
  function passagem(leves: Set<Caso>, espalhados: Set<string>, anterior?: Map<Caso, Saida>) {
    const contagem = eletrodutos.contagem(leves);
    const saidas = new Map<Caso, Saida>();
    const acumulada = new Map<string, number | null>(); // null: não calculada
    const resolver = (caso: Caso, admitida: Admitida) => {
      const circuitos = contagem(caso);
      // Um limite mais folgado poderia dar ao pouco carregado uma seção menor, em que ele já não o seria.
      const usada = anterior && leves.has(caso) ? menorAdmitida(admitida, anterior.get(caso)!.admitida) : admitida;
      const espalhado = espalhados.has(caso.grupo);
      const chave = `${circuitos} ${usada.limiteQuedaPct} ${usada.tetoQuedaPct} ${espalhado}`;
      const saida = feitos.get(caso)!.get(chave)
        ?? dimensionarCaso(caso, circuitos, usada, eletrodutos.mistos.has(caso.grupo), espalhado);
      feitos.get(caso)!.set(chave, saida);
      saidas.set(caso, saida);
      return saida.dimensionado?.calculo.quedaPct ?? null;
    };
    for (const q of ordem) {
      const antes = q.paiId === null ? p.quedaInicialPct : acumulada.get(q.paiId)!;
      // Sem a acumulada até aqui, conta-se ao menos a inicial.
      const queda = resolver(casos.get(q.id)!, { limiteQuedaPct: metaDe(q), tetoQuedaPct: total - (antes ?? p.quedaInicialPct) });
      acumulada.set(q.id, antes === null || queda === null ? null : antes + queda);
    }
    for (const c of comQuadro) {
      const antes = acumulada.get(c.quadroId)!;
      const queda = resolver(casos.get(c.id)!, { limiteQuedaPct: antes === null ? QUEDA_TERMINAL : Math.min(QUEDA_TERMINAL, total - antes) });
      acumulada.set(c.id, antes === null || queda === null ? null : antes + queda);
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

  // O circuito que cresce, ou que não atende, só porque os trechos acima já usaram parte da queda: o que aumentar.
  function daQuedaAcima({ id, quadroId }: Circuito): string[] {
    const caso = casos.get(id)!;
    const { circuitos, dimensionado } = final.saidas.get(caso)!;
    const antes = final.acumulada.get(quadroId)!;
    if (!caso.pedido || antes === null || total - antes >= QUEDA_TERMINAL * (1 - TOLERANCIA)) return [];
    const { dimensionado: folgado } = dimensionarCaso(caso, circuitos, { limiteQuedaPct: QUEDA_TERMINAL }, eletrodutos.mistos.has(caso.grupo),
      espalhados.has(caso.grupo));
    const reprovado = folgado?.atende && !dimensionado?.atende;
    if (!folgado || !(reprovado || (dimensionado && dimensionado.secao > folgado.secao))) return [];
    const acima: { nome: string; queda: number }[] = [];
    for (let q = ordem.find((x) => x.id === quadroId); q; q = ordem.find((x) => x.id === q!.paiId)) {
      acima.push({ nome: nomeDoQuadro(q), queda: final.saidas.get(casos.get(q.id)!)!.dimensionado!.calculo.quedaPct });
    }
    const maior = acima.reduce((a, b) => (b.queda > a.queda ? b : a));
    const sobra = total - antes;
    return [`A queda até o quadro, de ${formatar(antes, 2)}%, ${sobra > 0
      ? `deixa só ${parComparado(sobra, QUEDA_TERMINAL, TOLERANCIA).a}% para este circuito, e não ${QUEDA_TERMINAL}%`
      : `não deixa nada do total de ${total}% para este circuito`}: ${reprovado ? `com ${QUEDA_TERMINAL}% ele atenderia. Para atender`
      : `a seção subiu de ${paraCampo(folgado.secao)} para ${paraCampo(dimensionado!.secao)} mm². Para evitar`}, `
      + `${p.quedaInicialPct > total - QUEDA_TERMINAL ? `reveja a queda inicial, de ${formatar(p.quedaInicialPct, 2)}%, ou ` : ''}`
      + `aumente a seção do alimentador de ${maior.nome} (queda de ${formatar(maior.queda, 2)}%).`];
  }

  function resultado(id: string, doTerminal: () => string[] = () => []): ResultadoTrecho {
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
        ...caso.pendencias, ...pendencias, ...(espera ? [espera] : []), ...(dimensionado && acumulada === null ? [SEM_ACUMULADA] : []),
      ],
      avisos: [
        ...caso.avisos, ...(dimensionado?.avisos ?? []),
        ...(dimensionado && metaSemDado.has(id) ? [`Meta de queda não conferida: falta o comprimento do alimentador de ${nomeDoQuadro(metaSemDado.get(id)!)}.`] : []),
        ...(semSecao || esperas.semAcumulada.has(id) ? [] : doTerminal()),
        // Sem a seção dele, também não se diz quem é pouco carregado nem que seções se espalharam.
        ...(semSecao ? eletrodutos.avisos(caso, new Set(), new Set(), false) : eletrodutos.avisos(caso, final.leves, espalhados, p.desprezarLeves)),
      ],
      ...(final.leves.has(caso) && !semSecao && { desprezado: true as const }),
    };
  }

  const quadros = p.quadros.map((q): [string, ResultadoQuadro] => {
    const r = resultado(q.id);
    if (r.dimensionado && r.quedaAcumuladaPct > total * (1 + TOLERANCIA)) {
      const par = parComparado(r.quedaAcumuladaPct, total, TOLERANCIA);
      r.pendencias.push(`Queda acumulada de ${par.a}% até este quadro, acima do total admitido de ${formatar(total, 0)}%.`);
    }
    return [q.id, { ...r, ...doQuadro.get(q.id)! }];
  });
  return {
    quadros: Object.fromEntries(quadros),
    circuitos: Object.fromEntries(p.circuitos.map((c) =>
      [c.id, casos.has(c.id) ? resultado(c.id, () => daQuedaAcima(c)) : semResultado(['O quadro deste circuito não existe: escolha outro.'])])),
  };
}

const menorAdmitida = (a: Admitida, b: Admitida): Admitida => ({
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
