// O projeto inteiro: correntes, eletrodutos, dimensionamento de cada trecho e queda acumulada.
import { semCaixa } from '../../nucleo/nomes';
import { formatar, parComparado } from '../../nucleo/numeros';
import type { Cabo, Erro } from '../../nucleo/tipos';
import { classeDaIsolacao } from '../ampacidade/calculo';
import { TOLERANCIA } from '../queda-tensao/calculo';
import { calcularDemanda, potenciaDaCarga, type Demanda } from './demanda';
import { dimensionar, SERIE, type Dimensionado, type Pedido } from './dimensionamento';
import {
  ARRANJO_AUTOMATICO, chaveDeTexto, ordemDosQuadros, type Circuito, type Fase, type Projeto, type Quadro, type Trecho,
} from './projeto';
import type { Ajuste, Carga } from './tiposDeCarga';

export type ResultadoTrecho = {
  ib: number; // 0 quando não calculada
  circuitosNoEletroduto: number;
  quedaPct: number;
  quedaAcumuladaPct: number; // 0 quando não calculada: há pendência, ou só cargas de reserva
  dimensionado: Dimensionado | null;
  pendencias: string[]; // já com as de `dimensionado`
  avisos: string[]; // idem
};
export type ResultadoQuadro = ResultadoTrecho & {
  demanda: Demanda | null; // sem a reserva para crescimento
  correntePorFase: Record<Fase, number>; // com a reserva, sem o piso do maior trecho abaixo
  desequilibrioPct: number;
};
export type ResultadoProjeto = {
  demanda: Demanda | null;
  erros: Erro[];
  quadros: Record<string, ResultadoQuadro>;
  circuitos: Record<string, ResultadoTrecho>;
  pendencias: { alvoId: string | null; mensagem: string }[]; // todas; alvoId null: do projeto
  atende: boolean;
};

export const QUEDA_TERMINAL = 4; // %, NBR 5410, 6.2.7.2
export const QUEDA_TOTAL: Record<Projeto['origem'], number> = { 'entrega-bt': 5, 'trafo-ou-gerador': 7 }; // 6.2.7.1

const FASES: Fase[] = ['A', 'B', 'C'];
const SEM_ACUMULADA = 'Queda acumulada não calculada: falta o resultado de um alimentador acima.';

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

// Com o fator do quadro, cada parcela e cada carga específica o recebem no lugar do seu.
export function demandaDoQuadro(p: Projeto, quadro: Quadro, circuitos: Circuito[]): ReturnType<typeof calcularDemanda> {
  const cargas = circuitos.flatMap((c) => c.cargas);
  const { ajuste } = quadro;
  if (!ajuste) return calcularDemanda(cargas, p.atividade, p.ajustes);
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
type Caso = {
  trecho: Trecho;
  grupo: string; // '' = sem eletroduto com nome
  ib: number;
  pendencias: string[];
  avisos: string[];
  pedido: Omit<Pedido, 'instalacao' | 'limiteQuedaPct'> | null; // null: não há o que dimensionar
  carregados: 2 | 3 | 4;
};
type Saida = {
  circuitos: number;
  limite: number;
  dimensionado: Dimensionado | null;
  pendencias: string[];
};
type Eletrico = Pick<Pedido, 'uso' | 'sistema' | 'tensao' | 'ib' | 'fp' | 'comNeutro' | 'limiteRigido'>;

const chaveDoEletroduto = (nome: string) => semCaixa(nome).replace(/\s/g, '');
// Um número inválido é pendência do próprio trecho; para os vizinhos, conta por cima.
const conjuntosDe = ({ condutoresPorFase: n }: Trecho) => (positivo(n) ? Math.ceil(n) : 1);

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

// 70 ou 90 °C: vale a menor entre a do cabo e a escolhida.
function classeDoTrecho({ origemCabo, instalacao }: Trecho, indice: Indice): 70 | 90 {
  const cabo = indice.get(chaveDeTexto(origemCabo))?.values().next().value?.[0];
  return instalacao?.classe === 90 && classeDaIsolacao(cabo?.isolacao ?? '') !== 70 ? 90 : 70;
}

// Tudo o que falta sai de uma vez. `eletrico` null: a corrente não é conhecida, e o motivo já está em `pendencias`.
function montarCaso(
  p: Projeto, trecho: Trecho, carregados: Caso['carregados'], eletrico: Eletrico | null, indice: Indice,
  pendencias: string[], avisos: string[],
): Caso {
  const grupo = chaveDoEletroduto(trecho.eletroduto);
  const familia = familiaDoTrecho(trecho, carregados, indice);
  const faltas = [...pendencias];
  if (!positivo(trecho.comprimento)) faltas.push('Informe o comprimento, maior que zero.');
  if (typeof familia === 'string') faltas.push(familia);
  if (!trecho.instalacao) faltas.push('Informe a instalação do cabo.');
  if (!grupo && !inteiro(trecho.circuitosInformados)) {
    faltas.push('Informe o eletroduto ou o número de circuitos agrupados, um inteiro a partir de 1.');
  }
  const { condutoresPorFase, tempCondutor, secao, disjuntor, neutroReduzido } = trecho;
  const pronto = eletrico && !faltas.length && positivo(trecho.comprimento) && typeof familia !== 'string';
  return {
    trecho, grupo, carregados, ib: eletrico?.ib ?? 0, pendencias: faltas, avisos,
    pedido: pronto ? {
      ...eletrico, natureza: 'indutiva', comprimento: trecho.comprimento!, condutoresPorFase, tempCondutor, familia,
      secao, disjuntor, disjuntores: p.disjuntores, neutroReduzido,
    } : null,
  };
}

function casoDoCircuito(p: Projeto, c: Circuito, errosDasCargas: string[], indice: Indice): Caso {
  const cargas = ativas(c.cargas);
  const n = c.fases.length;
  const validas = fasesValidas(c.fases);
  const carregados = n === 3 ? (c.trecho.neutroCarregado ? 4 : 3) : n === 2 && c.comNeutro ? 3 : 2;
  const pendencias = [...errosDasCargas];
  // Só com reservas, o circuito não é dimensionado, mas continua contando no eletroduto.
  if (c.cargas.length && !cargas.length) {
    return {
      trecho: c.trecho, grupo: chaveDoEletroduto(c.trecho.eletroduto), carregados, ib: 0, pendencias, pedido: null,
      avisos: ['Só há cargas de reserva: o circuito não foi dimensionado.'],
    };
  }
  if (!c.cargas.length) pendencias.push('Circuito sem carga: lance ao menos uma.');
  if (!validas) pendencias.push('Escolha as fases do circuito, sem repetir.');
  else if (n === 1 && !c.comNeutro) pendencias.push('Um circuito de uma fase precisa do neutro.');

  let eletrico: Eletrico | null = null;
  if (cargas.length && validas && !errosDasCargas.length) {
    const potencias = cargas.map(potenciaDaCarga);
    const ib = correnteDoCircuito(p, c);
    if (positivo(ib)) {
      eletrico = {
        uso: c.uso, sistema: n === 1 ? 'mono' : n === 2 ? 'bi' : 'tri', tensao: n === 1 ? p.tensaoFase : p.tensaoLinha, ib,
        // A soma pode passar de 1 no último algarismo.
        fp: Math.min(1, soma(potencias.map((x) => x.kw)) / soma(potencias.map((x) => x.kva))), comNeutro: c.comNeutro, limiteRigido: true,
      };
    } else pendencias.push('A corrente do circuito está fora do que dá para calcular: confira as cargas.');
  }
  return montarCaso(p, c.trecho, carregados, eletrico, indice, pendencias, []);
}

type DoQuadro = Pick<ResultadoQuadro, 'demanda' | 'correntePorFase' | 'desequilibrioPct'>;

// `piso`: a maior corrente entre os circuitos e os quadros ligados diretamente a este.
function casoDoQuadro(
  p: Projeto, q: Quadro, circuitos: Circuito[], piso: number, comErro: Map<string, string[]>, indice: Indice,
): { caso: Caso; doQuadro: DoQuadro } {
  const pendencias: string[] = [];
  const avisos: string[] = [];
  const doQuadro: DoQuadro = { demanda: null, correntePorFase: { A: 0, B: 0, C: 0 }, desequilibrioPct: 0 };
  const carregados = q.alimentador.neutroCarregado ? 4 : 3;
  const cargas = circuitos.flatMap((c) => ativas(c.cargas));
  const saida = demandaDoQuadro(p, q, circuitos);
  if (saida.ok) doQuadro.demanda = saida.demanda;

  if (circuitos.some((c) => c.cargas.length) && !cargas.length) {
    return {
      doQuadro,
      caso: {
        trecho: q.alimentador, grupo: chaveDoEletroduto(q.alimentador.eletroduto), carregados, ib: 0, pendencias, pedido: null,
        avisos: ['Só há cargas de reserva abaixo deste quadro: o alimentador não foi dimensionado.'],
      },
    };
  }

  if (!cargas.length) pendencias.push('Quadro sem carga: lance os circuitos dele.');
  if (!saida.ok) {
    const dasCargas = circuitos.some((c) => comErro.has(c.id));
    if (dasCargas) pendencias.push('Demanda não calculada: corrija as cargas dos circuitos abaixo deste quadro.');
    // Sem erro nas cargas, o erro é de um fator.
    else pendencias.push(...saida.erros.map((e) => e.mensagem));
  }
  // Sem a fase de um circuito, a corrente sairia menor que a real.
  const semFase = circuitos.some((c) => ativas(c.cargas).length && !fasesValidas(c.fases));
  if (semFase) pendencias.push('Corrente por fase não calculada: escolha as fases dos circuitos abaixo deste quadro.');
  const reservaValida = Number.isFinite(q.reservaPct) && q.reservaPct >= 0;
  if (!reservaValida) pendencias.push('Informe a reserva para crescimento, em %, zero ou maior.');

  let eletrico: Eletrico | null = null;
  if (saida.ok && cargas.length && !semFase && reservaValida) {
    const { fatorPorCarga } = saida;
    const reserva = 1 + q.reservaPct / 100;
    const porFase = somarPorFase(circuitos.map((c) => ({ fases: c.fases, corrente: correnteDoCircuito(p, c, fatorPorCarga) * reserva })));
    const ib = Math.max(...Object.values(porFase), piso);
    if (positivo(ib)) {
      doQuadro.correntePorFase = porFase;
      doQuadro.desequilibrioPct = desequilibrio(porFase);
      const fpDe = (fator: (c: Carga) => number) => {
        const potencias = cargas.map((c) => ({ ...potenciaDaCarga(c), f: fator(c) }));
        return Math.min(1, soma(potencias.map((x) => x.kw * x.f)) / soma(potencias.map((x) => x.kva * x.f)));
      };
      const fp = fpDe((c) => fatorPorCarga[c.id]);
      eletrico = {
        uso: 'forca', sistema: 'tri', tensao: p.tensaoLinha, ib, comNeutro: true, limiteRigido: false,
        // Com todos os fatores em zero, resta o piso: vale o FP das cargas cheias.
        fp: positivo(fp) ? fp : fpDe(() => 1),
      };
    } else pendencias.push('A corrente do alimentador está fora do que dá para calcular: confira as cargas e a reserva.');

    const daTabela = q.ajuste?.daTabela;
    const atual = fatorDaTabela(saida.demanda);
    if (daTabela != null && Math.abs(daTabela - atual) > 1e-9) {
      const par = parComparado(daTabela, atual, 1e-9);
      avisos.push(`O fator da tabela para este quadro mudou de ${par.a} para ${par.b}: confira o fator alterado.`);
    }
  }
  return { doQuadro, caso: montarCaso(p, q.alimentador, carregados, eletrico, indice, pendencias, avisos) };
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
  } else if (Math.abs(p.tensaoLinha / p.tensaoFase / Math.sqrt(3) - 1) > 0.05) {
    // As correntes por fase supõem rede trifásica em estrela.
    erros.push({ campo: 'tensaoLinha', mensagem: 'A tensão de linha deve ser √3 vezes a de fase, como em 220/127 V e 380/220 V.' });
  }
  if (!(Number.isFinite(p.quedaInicialPct) && p.quedaInicialPct >= 0)) {
    erros.push({ campo: 'quedaInicialPct', mensagem: 'Informe a queda inicial, em %, zero ou maior.' });
  }
  return erros;
}

const semResultado = (pendencias: string[]): ResultadoTrecho => ({
  ib: 0, circuitosNoEletroduto: 0, quedaPct: 0, quedaAcumuladaPct: 0, dimensionado: null, pendencias, avisos: [],
});

export function calcularProjeto(p: Projeto): ResultadoProjeto {
  const erros = errosDoProjeto(p);
  const geral = calcularDemanda([...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir], p.atividade, p.ajustes);
  const doProjeto = erros.map((e) => e.mensagem);

  // Cada erro de carga vai para o circuito dela; o resto é do projeto.
  const dono = new Map(p.circuitos.flatMap((c) => c.cargas.map((carga) => [carga.id, c.id] as const)));
  const errosPorCircuito = new Map<string, string[]>();
  for (const { campo, mensagem } of geral.ok ? [] : geral.erros) {
    const circuitoId = dono.get(campo.slice(0, campo.lastIndexOf('.')));
    if (circuitoId === undefined) doProjeto.push(mensagem);
    else errosPorCircuito.set(circuitoId, [...(errosPorCircuito.get(circuitoId) ?? []), mensagem]);
  }
  if (p.aDistribuir.length) {
    doProjeto.push(`Há ${contar(p.aDistribuir.length, 'carga', 'cargas')} a distribuir: os alimentadores ainda não a${p.aDistribuir.length > 1 ? 's' : ''} incluem.`);
  }

  const ordem = erros.length ? null : ordemDosQuadros(p);
  const { quadros, circuitos } = ordem ? calcularTrechos(p, ordem, errosPorCircuito) : naoCalculados(p);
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

function naoCalculados(p: Projeto): Trechos {
  const motivo = ['Não calculado: corrija antes os dados gerais do projeto.'];
  return {
    quadros: Object.fromEntries(p.quadros.map((q) =>
      [q.id, { ...semResultado(motivo), demanda: null, correntePorFase: { A: 0, B: 0, C: 0 }, desequilibrioPct: 0 }])),
    circuitos: Object.fromEntries(p.circuitos.map((c) => [c.id, semResultado(motivo)])),
  };
}

function calcularTrechos(p: Projeto, ordem: Quadro[], errosPorCircuito: Map<string, string[]>): Trechos {
  const indice = indexarCabos(p.cabos);
  const casos = new Map<string, Caso>();
  const doQuadro = new Map<string, DoQuadro>();
  const existentes = new Set(ordem.map((q) => q.id));
  const comQuadro = p.circuitos.filter((c) => existentes.has(c.quadroId));
  for (const c of comQuadro) casos.set(c.id, casoDoCircuito(p, c, errosPorCircuito.get(c.id) ?? [], indice));

  // De baixo para cima: o piso do alimentador depende dos quadros ligados a ele.
  const piso = new Map<string, number>();
  const elevarPiso = (id: string, ib: number) => piso.set(id, Math.max(piso.get(id) ?? 0, ib));
  for (const c of comQuadro) elevarPiso(c.quadroId, casos.get(c.id)!.ib);
  for (const q of [...ordem].reverse()) {
    const r = casoDoQuadro(p, q, circuitosAbaixo(p, ordem, q.id), piso.get(q.id) ?? 0, errosPorCircuito, indice);
    casos.set(q.id, r.caso);
    doQuadro.set(q.id, r.doQuadro);
    if (q.paiId !== null) elevarPiso(q.paiId, r.caso.ib);
  }

  // Eletrodutos com nome: todo trecho conta, mesmo pendente ou só com reservas.
  const grupos = new Map<string, Caso[]>();
  for (const caso of casos.values()) if (caso.grupo) grupos.set(caso.grupo, [...(grupos.get(caso.grupo) ?? []), caso]);
  const mistos = new Set([...grupos].filter(([, membros]) =>
    new Set(membros.map((m) => classeDoTrecho(m.trecho, indice))).size > 1).map(([grupo]) => grupo));
  const contarSem = (leves: Set<Caso>) => new Map([...grupos].map(([grupo, membros]) =>
    [grupo, soma(membros.filter((m) => !leves.has(m)).map((m) => conjuntosDe(m.trecho)))]));

  const total = QUEDA_TOTAL[p.origem];
  const caminhos = maioresCaminhos(ordem);
  const cheia = contarSem(new Set());

  // Uma passagem dimensiona tudo, da origem para as pontas. A segunda refaz só o que mudou de contagem ou de limite.
  function passagem(leves: Set<Caso>, anterior?: Map<Caso, Saida>) {
    const contagem = contarSem(leves);
    const saidas = new Map<Caso, Saida>();
    const acumulada = new Map<string, number | null>(); // null: não calculada
    const resolver = (caso: Caso, limite: number) => {
      const antes = anterior?.get(caso);
      const circuitos = caso.grupo ? (leves.has(caso) ? cheia : contagem).get(caso.grupo)! : caso.trecho.circuitosInformados ?? 0;
      // Um limite mais folgado poderia dar ao pouco carregado uma seção menor, em que ele já não o seria.
      const usado = antes && leves.has(caso) ? Math.min(limite, antes.limite) : limite;
      const saida = antes?.circuitos === circuitos && antes.limite === usado ? antes
        : dimensionarCaso(caso, circuitos, usado, mistos.has(caso.grupo));
      saidas.set(caso, saida);
      return saida.dimensionado?.calculo.quedaPct ?? null;
    };
    for (const q of ordem) {
      const antes = q.paiId === null ? p.quedaInicialPct : acumulada.get(q.paiId)!;
      const caso = casos.get(q.id)!;
      const meta = ((total - QUEDA_TERMINAL - p.quedaInicialPct) * (caso.trecho.comprimento ?? 0)) / (caminhos.get(q.id)! || 1);
      const queda = resolver(caso, meta);
      acumulada.set(q.id, antes === null || queda === null ? null : antes + queda);
    }
    for (const c of comQuadro) {
      const antes = acumulada.get(c.quadroId)!;
      const queda = resolver(casos.get(c.id)!, antes === null ? QUEDA_TERMINAL : Math.min(QUEDA_TERMINAL, total - antes));
      acumulada.set(c.id, antes === null || queda === null ? null : antes + queda);
    }
    return { saidas, acumulada, contagem };
  }

  let final = passagem(new Set());
  let leves = new Set<Caso>();
  if (p.desprezarLeves) {
    // 6.2.5.5.2: até 30% da capacidade, já com o eletroduto cheio.
    leves = new Set([...final.saidas].filter(([caso, { dimensionado }]) =>
      caso.grupo && dimensionado && caso.ib <= 0.3 * dimensionado.iz * (1 + TOLERANCIA)).map(([caso]) => caso));
    if (leves.size) final = passagem(leves, final.saidas);
  }

  const espalhados = new Set([...grupos].filter(([, membros]) => {
    const posicoes = membros.flatMap((m) => {
      const secao = final.saidas.get(m)!.dimensionado?.secao;
      return secao === undefined ? [] : [SERIE.findIndex((s) => s >= secao)];
    });
    return Math.max(...posicoes) - Math.min(...posicoes) > 2;
  }).map(([grupo]) => grupo));

  function avisosDoGrupo(caso: Caso): string[] {
    const membros = grupos.get(caso.grupo);
    if (!membros || membros.length < 2) return [];
    const nome = `eletroduto ${caso.trecho.eletroduto.trim()}`;
    const avisos: string[] = [];
    const quantos = membros.filter((m) => leves.has(m)).length;
    if (leves.has(caso)) {
      avisos.push(`Tratado como pouco carregado, com até 30% da capacidade: não conta para os demais do ${nome}. Reveja se a carga crescer.`);
    } else if (quantos) {
      avisos.push(`${contar(quantos, 'circuito pouco carregado', 'circuitos pouco carregados')} do ${nome} não ${quantos === 1 ? 'entrou' : 'entraram'} na contagem. Reveja se a carga deles crescer.`);
    }
    if (mistos.has(caso.grupo)) {
      avisos.push(`Há isolações de 70 °C e de 90 °C no ${nome}: a capacidade de todos foi calculada com 70 °C.`);
    }
    if (espalhados.has(caso.grupo)) {
      avisos.push(`As seções no ${nome} não cabem em três seções consecutivas da série: o fator de agrupamento da tabela não se aplica diretamente.`);
    }
    return avisos;
  }

  function resultado(id: string): ResultadoTrecho {
    const caso = casos.get(id)!;
    const { circuitos, dimensionado, pendencias } = final.saidas.get(caso)!;
    const acumulada = final.acumulada.get(id)!;
    return {
      ib: caso.ib, circuitosNoEletroduto: inteiro(circuitos) ? circuitos : 0,
      quedaPct: dimensionado?.calculo.quedaPct ?? 0, quedaAcumuladaPct: acumulada ?? 0, dimensionado,
      pendencias: [...caso.pendencias, ...pendencias, ...(dimensionado && acumulada === null ? [SEM_ACUMULADA] : [])],
      avisos: [...caso.avisos, ...(dimensionado?.avisos ?? []), ...avisosDoGrupo(caso)],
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
      [c.id, casos.has(c.id) ? resultado(c.id) : semResultado(['O quadro deste circuito não existe: escolha outro.'])])),
  };
}

function dimensionarCaso({ pedido, trecho, carregados }: Caso, circuitos: number, limite: number, misto: boolean): Saida {
  const base = { circuitos, limite, dimensionado: null };
  if (!pedido) return { ...base, pendencias: [] };
  const saida = dimensionar({
    ...pedido, limiteQuedaPct: limite,
    instalacao: {
      ...trecho.instalacao, ...(misto && { classe: 70 as const }), circuitos, condutoresCarregados: carregados,
      // O número foi digitado: calcula e avisa que há conjuntos fora do grupo.
      ...(circuitos < pedido.condutoresPorFase && { paralelosConferidos: true }),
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
