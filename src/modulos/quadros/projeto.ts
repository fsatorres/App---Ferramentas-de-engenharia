// O projeto de quadros: tipos, criação e a árvore.
import { ORIGEM_PADRAO } from '../../catalogo/fabrica';
import type { Cabo } from '../../nucleo/tipos';
import { classeDaIsolacao, sugerirTipo, type Instalacao } from '../ampacidade/calculo';
import { DISJUNTORES } from './dimensionamento';
import type { Ajuste, Atividade, Carga } from './tiposDeCarga';
import { erroDasTensoes, type Ligacao, type Tensoes } from './transformador';

export type Fase = 'A' | 'B' | 'C';

export type Trecho = {
  origemCabo: string;
  arranjo: string | null; // null: justapostos com 2 carregados, trifólio com 3
  comprimento: number | null;
  condutoresPorFase: number;
  tempCondutor: number;
  secao: number | null; // null = automática
  disjuntor: number | null; // null = automático
  curva: 'B' | 'C' | 'D';
  tipoDisjuntor: string;
  instalacao: Omit<Instalacao, 'circuitos' | 'condutoresCarregados' | 'paralelosConferidos'>;
  eletroduto: string; // '' = usa circuitosInformados
  circuitosInformados: number | null;
  paralelosConferidos: boolean; // o usuário confirmou menos circuitos informados que condutores por fase
  neutroCarregado: boolean;
  neutroReduzido: boolean;
};

// Só para o desenho: nada disto entra no cálculo. Tensão em V e corrente em kA.
export const CLASSES_DE_DPS = ['I', 'II', 'I+II', 'III'] as const;
export type Dps = {
  quantidade: number | null; tensao: number | null; classe: (typeof CLASSES_DE_DPS)[number]; corrente: number | null;
};
export type DadosDoUnifilar = {
  barramento: number | null; // A
  dps: Dps | null; // null: sem DPS
  reservas: number | null; // espaços; null: o mínimo da Tabela 59
  entrada: string; // observação do alimentador
};

// O transformador antes de um quadro. O `alimentador` do quadro é o trecho 1, do quadro de cima até ele.
export type Transformador = {
  nome: string;
  tipo: 'isolador' | 'auto';
  ligacao: Ligacao; // auto: sempre 'estrela-estrela'
  tensaoLinha: number | null; // do secundário, como a de fase
  tensaoFase: number | null;
  potencia: number | null; // kVA
  impedancia: number | null; // %
  perdasVazio: number | null; // W
  perdasTotais: number | null; // W
  secundario: Trecho; // trecho 2, do transformador ao quadro; o disjuntor dele é o geral do quadro
};

// O transformador dentro de um circuito, antes da carga. O `trecho` do circuito é o trecho 1, do quadro até ele, e
// `secundario`, o trecho 2, até a carga.
export type LigacaoDaCarga = Ligacao | 'monofasico';
export type TrafoDaCarga = Omit<Transformador, 'ligacao'> & {
  ligacao: LigacaoDaCarga; // monofasico: `tensaoLinha` é a tensão entre os dois condutores, e `tensaoFase` é null
  comNeutro: boolean; // do trecho 2
};

// Os polos do disjuntor do trecho 2.
export const polosDepoisDoTrafo = ({ ligacao, comNeutro }: TrafoDaCarga): 1 | 2 | 3 => (ligacao !== 'monofasico' ? 3 : comNeutro ? 1 : 2);

export type Quadro = {
  id: string;
  nome: string;
  local: string;
  paiId: string | null; // null = ligado à origem
  alimentador: Trecho;
  reservaPct: number;
  ajuste?: Ajuste; // substitui todos os fatores de demanda do alimentador
  ajustes?: Partial<Record<string, Ajuste>>; // só do alimentador dele, pelo id da parcela da demanda
  unifilar?: DadosDoUnifilar;
  // O disjuntor geral na entrada de um quadro ligado a outro: ausente, há e é automático; corrente null, automático;
  // null, retirado. No primeiro quadro, o do alimentador já é o geral.
  geral?: { corrente: number | null } | null;
  transformador?: Transformador; // com ele, `geral` não vale
};

export type Circuito = {
  id: string;
  quadroId: string;
  numero: string;
  nome: string;
  uso: 'iluminacao' | 'forca';
  fases: Fase[];
  comNeutro: boolean;
  cargas: Carga[];
  trecho: Trecho;
  observacao?: string; // no unifilar
  transformador?: TrafoDaCarga;
};

// ---- Curto-circuito ----

export type FonteDeCurto =
  | {
    modo: 'transformador';
    // Da 0.7.2. Sem nenhuma, a fonte é uma da 0.7.1, com tudo digitado. Com as duas últimas, os números que elas dão ficam null.
    alimenta?: 'proprio' | 'rua'; tipo?: 'oleo' | 'seco'; // ausentes: próprio, a óleo; da rua, só a óleo
    automatica?: true; // a potência é estimada pela demanda
    deTabela?: true; // a impedância e as perdas são as da tabela
    potencia: number | null; impedancia: number | null; perdasVazio: number | null; perdasTotais: number | null; // da placa
    potenciaDeCurto: number | null; // MVA, na média tensão; null: rede infinita
    cabo: { // do transformador à origem; null: sem ele
      origemCabo: string; arranjo: string | null; secao: number | null; neutro: number | null; condutoresPorFase: number; comprimento: number | null;
    } | null;
  }
  | { modo: 'corrente'; maxima: number | null; minima: number | null }; // kA
// Como o curto-circuito começa: transformador próprio, a óleo, com a potência pela demanda e o resto de tabela.
export const FONTE_AUTOMATICA: Extract<FonteDeCurto, { modo: 'transformador' }> = {
  modo: 'transformador', alimenta: 'proprio', tipo: 'oleo', automatica: true, deTabela: true,
  potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null, potenciaDeCurto: null, cabo: null,
};
export type PontoDeEnergia = { ik: number; i2t: number }; // kA e A²s, em ordem crescente de Ik
export type FaixaDeCorrente = {
  de: number; ate: number; // In, em A
  disparo: number | null; // A, já com a tolerância; null: o múltiplo da curva
  // Vale de `desde` kA ao último ponto, até `tensao` V entre fases; `fonte`: de onde saiu, quando informada.
  energia: { desde: number; pontos: PontoDeEnergia[]; tensao: number; fonte?: string } | null;
};
export type LinhaDeDisjuntor = {
  id: string; nome: string;
  fonte: string; // o catálogo citado; '' quando digitada sem ele
  curvas: Trecho['curva'][] | null; // null: não tem curva, e serve a qualquer uma
  capacidades: { ate: number; ka: number }[]; // V entre fases, em ordem crescente
  correntes: FaixaDeCorrente[];
};
// Da 0.7.0, que verificava o cabo: fica no arquivo, sem uso.
// O que havia quando o usuário conferiu o cabo no catálogo. `ik`: a corrente no cabo, em A; `tensao` entre fases, onde o
// disjuntor está; `dadosDaLinha` e `proprios`: os da linha de disjuntores usada e os do disjuntor, só para comparar.
export type Conferencia = {
  referencia: string; ik: number; secao: number; neutro: number | null; origemCabo: string; in: number; curva: string; tensao: number;
  suporta?: number; // k²S², em A²s: o menor entre fase e neutro. Sem ele, a conferência não vale
  linhaId: string | null; dadosDaLinha: string | null; proprios: string | null;
};
export type DisjuntorParticular = {
  analisar?: true; // só no alvo de um circuito: entra no curto-circuito, com os dois trechos dele
  linhaId?: string; // outra linha que não a primeira que serve
  // Valores próprios. A capacidade, em kA, vale até a `tensao`, entre fases. A energia é da 0.7.0, como a conferência.
  capacidade?: { ka: number; tensao: number }; disparo?: number; energia?: PontoDeEnergia & { tensao: number };
  conferido?: Conferencia;
};
export type Curto = {
  ligado: boolean;
  verificarDisparo?: true; // o disparo instantâneo no fim da linha; ausente: não
  fonte: FonteDeCurto; disjuntores: LinhaDeDisjuntor[];
  particulares: Record<string, DisjuntorParticular>; // pelo alvo do trecho; o geral de um quadro, `alvoDoGeral(id)`
};

export type Projeto = {
  tensaoLinha: number;
  tensaoFase: number;
  origem: 'entrega-bt' | 'trafo-ou-gerador';
  quedaInicialPct: number; // já acumulada na origem
  atividade: Atividade;
  ajustes: Partial<Record<string, Ajuste>>; // pelo id da parcela da demanda; só na demanda total da instalação
  // O usuário já sabe disso: até a 0.3.0, os fatores acima também valiam nos alimentadores.
  fatoresSoNoTotal?: boolean;
  desprezarLeves: boolean;
  quadros: Quadro[];
  circuitos: Circuito[];
  aDistribuir: Carga[];
  disjuntores: number[];
  cabos: Cabo[]; // cópia das famílias usadas
  semMedidor?: true; // o unifilar não mostra o medidor
  recomecarNoTransformador?: { motivo: string }; // a queda recomeça na saída de cada transformador; ausente: soma tudo
  curto?: Curto;
};

export const ARRANJO_AUTOMATICO = { dois: '2 condutores justapostos', tres: '3 condutores em trifólio' } as const;
const AUTOMATICOS: string[] = Object.values(ARRANJO_AUTOMATICO);

// Origem e arranjo se comparam como em `familiaDoCabo`.
export const chaveDeTexto = (texto: string) => texto.trim().toLowerCase();
const mesmo = (a: string, b: string) => chaveDeTexto(a) === chaveDeTexto(b);

// Os cabos que os trechos usam; com o arranjo automático, os dois possíveis.
export const cabosEmUso = (trechos: Pick<Trecho, 'origemCabo' | 'arranjo'>[], catalogo: Cabo[]): Cabo[] =>
  catalogo.filter((c) => trechos.some(({ origemCabo, arranjo }) => mesmo(c.origem, origemCabo)
    && (arranjo === null ? AUTOMATICOS : [arranjo]).some((a) => mesmo(a, c.arranjo))));

// O padrão até a 0.4.1: os projetos feitos com ele continuam com ele.
const PADRAO_ANTERIOR = 'Corfio BWF Flexível 750 V';

// Num projeto, as famílias ficam na ordem em que entraram. Se a primeira não é o padrão de hoje e há o anterior, o
// projeto é de antes; sem nenhum dos dois casos, vale a primeira que houver.
const caboDoProjeto = (cabos: Cabo[]) => (cabos.at(0)?.origem === ORIGEM_PADRAO ? cabos[0]
  : cabos.find((c) => c.origem === PADRAO_ANTERIOR) ?? cabos.at(0));

function novoTrecho(cabos: Cabo[], cabo: Cabo | undefined): Trecho {
  const temAutomaticos = !cabo || AUTOMATICOS.every((a) => cabos.some((c) => mesmo(c.origem, cabo.origem) && mesmo(c.arranjo, a)));
  const classe = classeDaIsolacao(cabo?.isolacao ?? '') ?? 70;
  const tipoCabo = (cabo && sugerirTipo(temAutomaticos ? { ...cabo, arranjo: '' } : cabo)) ?? 'isolado';
  return {
    origemCabo: cabo?.origem ?? '', arranjo: temAutomaticos ? null : cabo.arranjo, comprimento: null, condutoresPorFase: 1,
    tempCondutor: classe, secao: null, disjuntor: null, curva: 'C', tipoDisjuntor: 'Termomagnético',
    // Eletroduto embutido em alvenaria.
    instalacao: { metodo: tipoCabo === 'multipolar' ? '8' : '7', tipoCabo, classe, agrupamento: 'feixe', temperatura: 30 },
    eletroduto: '', circuitosInformados: null, paralelosConferidos: false, neutroCarregado: false, neutroReduzido: false,
  };
}

export function novoProjeto(cabos: Cabo[]): Projeto {
  const alimentador = novoTrecho(cabos, cabos.find((c) => c.origem === ORIGEM_PADRAO) ?? cabos.at(0));
  return {
    tensaoLinha: 220, tensaoFase: 127, origem: 'entrega-bt', quedaInicialPct: 0, atividade: 'escritorio', ajustes: {},
    desprezarLeves: false,
    quadros: [{ id: crypto.randomUUID(), nome: 'QDG', local: '', paiId: null, alimentador, reservaPct: 0 }],
    circuitos: [], aDistribuir: [], disjuntores: [...DISJUNTORES],
    cabos: cabosEmUso([alimentador], cabos).map((c) => ({ ...c })),
  };
}

export function novoCircuito(p: Projeto, quadroId: string): Circuito {
  const doQuadro = p.circuitos.filter((c) => c.quadroId === quadroId);
  const numeros = new Set(doQuadro.map((c) => c.numero.trim()));
  let numero = doQuadro.length + 1;
  while (numeros.has(String(numero))) numero++;
  return {
    id: crypto.randomUUID(), quadroId, numero: String(numero), nome: '', uso: 'forca', fases: ['A'], comNeutro: true,
    cargas: [], trecho: novoTrecho(p.cabos, caboDoProjeto(p.cabos)),
  };
}

// Cada quadro depois do pai, com os de baixo logo a seguir; null quando há ciclo, pai inexistente ou id repetido.
export function ordemDosQuadros(p: Projeto): Quadro[] | null {
  if (new Set(p.quadros.map((q) => q.id)).size < p.quadros.length) return null;
  const filhos = new Map<string | null, Quadro[]>();
  for (const q of p.quadros) filhos.set(q.paiId, [...(filhos.get(q.paiId) ?? []), q]);
  const ordem: Quadro[] = [];
  const pilha = [...(filhos.get(null) ?? [])].reverse();
  for (let q = pilha.pop(); q; q = pilha.pop()) {
    ordem.push(q);
    pilha.push(...[...(filhos.get(q.id) ?? [])].reverse());
  }
  // Quem está num ciclo, ou abaixo de um pai que não existe, não é alcançado a partir da origem.
  return ordem.length === p.quadros.length ? ordem : null;
}

// Os circuitos do quadro e de todos os que estão abaixo dele. `ordem` traz os pais antes.
export function circuitosAbaixo(p: Projeto, ordem: Quadro[], quadroId: string): Circuito[] {
  const abaixo = new Set([quadroId]);
  for (const q of ordem) if (q.paiId !== null && abaixo.has(q.paiId)) abaixo.add(q.id);
  return p.circuitos.filter((c) => abaixo.has(c.quadroId));
}

// O transformador e o trecho 2, de um quadro ou de um circuito, têm alvo próprio em pendências, rascunhos e textos.
export const alvoDoSecundario = (id: string) => `${id}:secundario`;
export const alvoDoTrafo = (id: string) => `${id}:trafo`;
// O disjuntor geral na entrada de um quadro, só no curto-circuito: não é um trecho.
export const alvoDoGeral = (id: string) => `${id}:geral`;
export const alvosDoTrafo = (id: string) => [alvoDoTrafo(id), alvoDoSecundario(id)];
// O quadro ou o circuito de cujo transformador é o alvo.
export const donoDoTrafo = (p: Projeto, alvoId: string | null): Quadro | Circuito | undefined =>
  [...p.quadros, ...p.circuitos].find((x) => x.transformador && alvosDoTrafo(x.id).includes(alvoId!));
// O trecho que chega ao barramento do quadro.
export const alvoDaChegada = ({ id, transformador: trafo }: Quadro) => (trafo ? alvoDoSecundario(id) : id);
// Depois de um triângulo-estrela o neutro é outro: o alimentador só leva as fases.
export const alimentadorComNeutro = ({ transformador: trafo }: Quadro) => trafo?.ligacao !== 'triangulo-estrela';

export const trechosDoProjeto = (p: Projeto): Trecho[] => [
  ...p.quadros.flatMap((q) => (q.transformador ? [q.alimentador, q.transformador.secundario] : [q.alimentador])),
  ...p.circuitos.flatMap((c) => (c.transformador ? [c.trecho, c.transformador.secundario] : [c.trecho])),
];

// O quadro cujo transformador dá a tensão deste; null: vale a da origem. undefined: quadro que não existe, ou em ciclo.
export function donoDaTensao(p: Projeto, quadroId: string): Quadro | null | undefined {
  let id: string | null = quadroId;
  for (let passos = 0; id !== null && passos <= p.quadros.length; passos++) {
    const quadro = p.quadros.find((q) => q.id === id);
    if (!quadro || quadro.transformador) return quadro;
    id = quadro.paiId;
  }
  return id === null ? null : undefined;
}

// O motivo de recomeçar a contagem da queda, quando vale: escrito, e com transformador no projeto.
export const motivoDoRecomeco = (p: Projeto): string | null =>
  (p.quadros.some((q) => q.transformador) ? p.recomecarNoTransformador?.motivo.trim() || null : null);
// Recomeçando, o nome do transformador de cujo secundário se conta a queda do que parte do barramento do quadro;
// null: conta desde a origem.
export function contaDesde(p: Projeto, quadroId: string | null): string | null {
  if (quadroId === null || !motivoDoRecomeco(p)) return null;
  const trafo = donoDaTensao(p, quadroId)?.transformador;
  return trafo ? trafo.nome.trim() || 'transformador' : null;
}
export const desdeOSecundario = (p: Projeto, quadroId: string | null): string => {
  const nome = contaDesde(p, quadroId);
  return nome ? ` desde o secundário do ${nome}` : '';
};

const conferidas = ({ tensaoLinha: linha, tensaoFase: fase }: Pick<Transformador, 'tensaoLinha' | 'tensaoFase'>): Tensoes | null =>
  (erroDasTensoes({ linha, fase }) ? null : { linha: linha!, fase: fase! });

// Do barramento do quadro. null: falta, ou não serve.
export function tensoesDoQuadro(p: Projeto, quadroId: string): Tensoes | null {
  const dono = donoDaTensao(p, quadroId);
  return dono === undefined ? null : conferidas(dono?.transformador ?? p);
}

// De onde sai o alimentador dele: com transformador, a do primário.
export function tensoesDaEntrada(p: Projeto, quadroId: string): Tensoes | null {
  const quadro = p.quadros.find((q) => q.id === quadroId);
  if (!quadro) return null;
  return quadro.paiId === null ? conferidas(p) : tensoesDoQuadro(p, quadro.paiId);
}

// Da carga do circuito: a do quadro ou, com transformador, a do secundário dele. null: falta, ou não serve.
export function tensaoDaCarga(p: Projeto, { quadroId, transformador: trafo }: Circuito): Tensoes | null {
  if (!trafo) return tensoesDoQuadro(p, quadroId);
  if (trafo.ligacao !== 'monofasico') return conferidas(trafo);
  const v = trafo.tensaoLinha;
  return v !== null && Number.isFinite(v) && v > 0 && v <= 1000 ? { linha: v, fase: v } : null;
}

// Circuitos e quadros ligados direto nele.
export const circuitosDoQuadro = (p: Projeto, quadroId: string): number =>
  p.circuitos.filter((c) => c.quadroId === quadroId).length + p.quadros.filter((q) => q.paiId === quadroId).length;

// O disjuntor geral na entrada do quadro. null: não há (retirado, o quadro é o primeiro ou tem transformador antes, e
// vale o do trecho 2); corrente null: automático, com o alimentador ainda sem dimensionamento. Só o curto-circuito o verifica.
export function geralDoQuadro({ paiId, geral, transformador: trafo }: Quadro, r: { dimensionado: { in: number } | null }): { corrente: number | null } | null {
  if (paiId === null || geral === null || trafo) return null;
  const fixado = typeof geral?.corrente === 'number' ? geral.corrente : null;
  // O automático é o mesmo que o desenho mostra no quadro de cima.
  return { corrente: fixado ?? r.dimensionado?.in ?? null };
}

// Tudo o que tem disjuntor, pelo alvo com que o curto-circuito o conhece.
export const alvosDeDisjuntor = (p: Projeto): Set<string> => new Set([
  ...[...p.quadros, ...p.circuitos].flatMap((x) => (x.transformador ? [x.id, alvoDoSecundario(x.id)] : [x.id])),
  ...p.quadros.filter((q) => geralDoQuadro(q, { dimensionado: null })).map((q) => alvoDoGeral(q.id)),
]);

// Um circuito só entra no curto-circuito se o usuário o marcar.
export const circuitoAnalisado = (p: Projeto, { id }: Circuito): boolean => p.curto?.particulares?.[id]?.analisar === true;

// Os disjuntores que o curto-circuito verifica: os dos quadros e os dos circuitos marcados.
export function alvosAnalisados(p: Projeto): Set<string> {
  const alvos = alvosDeDisjuntor(p);
  for (const c of p.circuitos) if (!circuitoAnalisado(p, c)) [c.id, alvoDoSecundario(c.id)].forEach((alvo) => alvos.delete(alvo));
  return alvos;
}

// A 0.7.0 verificava todos os circuitos: o que tem algum dado próprio, no trecho ou no de depois do transformador, continua
// analisado, ainda que o dado seja só um texto por terminar. Só com o curto-circuito ligado; sem o que marcar, devolve o mesmo projeto.
export function marcarOsComDados(p: Projeto, rascunhos: Record<string, Record<string, string>>): Projeto {
  if (p.curto?.ligado !== true) return p;
  const { particulares } = p.curto;
  const temDados = (alvo: string) => {
    const { analisar: _, ...proprios } = particulares[alvo] ?? {};
    return Object.keys(proprios).length > 0 || Object.keys(rascunhos[alvo] ?? {}).some((campo) => doCurto(alvo, campo));
  };
  const marcar = p.circuitos.filter((c) => !circuitoAnalisado(p, c) && (temDados(c.id) || (c.transformador && temDados(alvoDoSecundario(c.id)))));
  if (!marcar.length) return p;
  const marcados = Object.fromEntries(marcar.map(({ id }) => [id, { ...particulares[id], analisar: true as const }]));
  return { ...p, curto: { ...p.curto, particulares: { ...particulares, ...marcados } } };
}

// Há texto por terminar em algum campo da fonte.
const temFonteDigitada = (rascunhos: Record<string, Record<string, string>>) => Object.keys(rascunhos[DO_CURTO] ?? {})
  .some((campo) => campo.startsWith('fonte.'));

// Quem alimenta, pela origem do projeto: no ponto de entrega em baixa tensão, a rede da rua.
export const alimentacaoDaOrigem = (origem: Projeto['origem']): 'rua' | 'proprio' => (origem === 'entrega-bt' ? 'rua' : 'proprio');
export const fonteAutomatica = (origem: Projeto['origem']) => ({ ...FONTE_AUTOMATICA, alimenta: alimentacaoDaOrigem(origem) });

// Mudar a origem leva junto a fonte em que nada foi digitado nem escolhido; a mexida fica como está.
export function comOrigem(p: Projeto, origem: Projeto['origem'], rascunhos: Record<string, Record<string, string>>): Projeto {
  const fonte = p.curto?.fonte;
  const intacta = fonte?.modo === 'transformador' && fonte.automatica === true && fonte.deTabela === true && fonte.tipo !== 'seco'
    && fonte.potenciaDeCurto === null && fonte.cabo === null && !temFonteDigitada(rascunhos);
  return { ...p, origem, ...(intacta && { curto: { ...p.curto!, fonte: { ...fonte, alimenta: alimentacaoDaOrigem(origem) } } }) };
}

// Até a 0.7.1, a fonte começava vazia: a que ainda está assim, sem texto por terminar, passa à automática.
function preencherFonteVazia(p: Projeto, rascunhos: Record<string, Record<string, string>>): Projeto {
  const fonte = p.curto?.fonte;
  if (p.curto?.ligado !== true || fonte?.modo !== 'transformador') return p;
  // Com qualquer das marcas novas, a escolha já é do usuário.
  const vazia = Object.entries(fonte).every(([campo, v]) => campo === 'modo' || v === null || v === undefined)
    && !temFonteDigitada(rascunhos);
  return vazia ? { ...p, curto: { ...p.curto, fonte: fonteAutomatica(p.origem) } } : p;
}

// O curto-circuito de uma versão anterior, como esta o abre ou o liga. Desligado, ou sem o que mudar, devolve o mesmo projeto.
export const atualizarCurto = (p: Projeto, rascunhos: Record<string, Record<string, string>>): Projeto =>
  preencherFonteVazia(marcarOsComDados(p, rascunhos), rascunhos);

// Os que guardam dados próprios. O disjuntor geral de um quadro que passou à origem, ou ganhou transformador, não vale mas volta
// como era se o quadro voltar: só sai retirado, ou com o quadro.
const alvosComDados = (p: Projeto) => new Set([...alvosDeDisjuntor(p), ...p.quadros.filter((q) => q.geral !== null).map((q) => alvoDoGeral(q.id))]);

// Os dados próprios de um disjuntor que não existe mais não valem para nenhum outro: saem. Sem o que tirar, devolve o mesmo projeto.
// `alvos`: os que ficam; para o cálculo e a emissão, só os `alvosDeDisjuntor`.
export function semParticularesSoltos(p: Projeto, alvos: ReadonlySet<string> = alvosComDados(p)): Projeto {
  const particulares: unknown = p.curto?.particulares; // pode chegar danificado: aí quem o recusa é o leitor
  if (typeof particulares !== 'object' || particulares === null || Array.isArray(particulares)) return p;
  const ficam = Object.entries(particulares as Curto['particulares']).filter(([alvo]) => alvos.has(alvo));
  return ficam.length === Object.keys(particulares).length ? p : { ...p, curto: { ...p.curto!, particulares: Object.fromEntries(ficam) } };
}

// Os dados próprios de uma cópia, `ids`: do original para o dela. A conferência não vai: foi feita para o outro cabo.
export function copiarParticulares(p: Projeto, ids: Iterable<readonly [string, string]>): Projeto {
  const novos = [...ids].flatMap(([de, para]) => {
    const { conferido: _, ...proprios } = p.curto?.particulares[de] ?? {};
    return Object.keys(proprios).length ? [[para, structuredClone(proprios)] as const] : [];
  });
  return novos.length ? { ...p, curto: { ...p.curto!, particulares: { ...p.curto!.particulares, ...Object.fromEntries(novos) } } } : p;
}

// Espaços de reserva da NBR 5410, Tabela 59. Acima de 30 circuitos, 15% deles, para cima.
export function reservasMinimas(circuitos: number): number {
  if (circuitos <= 6) return 2;
  if (circuitos <= 12) return 3;
  return circuitos <= 30 ? 4 : Math.ceil((circuitos * 15) / 100);
}

// Como o usuário conhece cada coisa.
export const nomeDoQuadro = ({ nome }: { nome: string }) => nome.trim() || 'sem nome';
export const nomeDoTrafo = ({ transformador: t }: { transformador?: Pick<Transformador, 'nome'> }) => ['transformador', t?.nome.trim()].filter(Boolean).join(' ');
export const nomeDaChegada = (q: Quadro) => (q.transformador ? `${nomeDoQuadro(q)}, depois do transformador` : nomeDoQuadro(q));
export const nomeDoCircuito = ({ numero, nome }: { numero: string; nome: string }) =>
  ['Circuito', numero.trim() || 'sem número', nome.trim() && `“${nome.trim()}”`].filter(Boolean).join(' ');

export function nomeDoAlvo(p: Projeto, alvoId: string | null): string {
  const quadro = p.quadros.find((q) => q.id === alvoId);
  if (quadro) return `Quadro ${nomeDoQuadro(quadro)}`;
  const comTrafo = donoDoTrafo(p, alvoId);
  if (comTrafo && 'cargas' in comTrafo) {
    return `${nomeDoAlvo(p, comTrafo.id)}, ${alvoId === alvoDoTrafo(comTrafo.id) ? nomeDoTrafo(comTrafo) : 'depois do transformador'}`;
  }
  if (comTrafo) {
    return alvoId === alvoDoTrafo(comTrafo.id) ? `Quadro ${nomeDoQuadro(comTrafo)}, ${nomeDoTrafo(comTrafo)}` : `Quadro ${nomeDaChegada(comTrafo)}`;
  }
  const doGeral = p.quadros.find((q) => alvoDoGeral(q.id) === alvoId);
  if (doGeral) return `Quadro ${nomeDoQuadro(doGeral)}, disjuntor geral`;
  const circuito = p.circuitos.find((c) => c.id === alvoId);
  if (!circuito) return 'Projeto';
  const dono = p.quadros.find((q) => q.id === circuito.quadroId);
  return `${dono ? `${nomeDoQuadro(dono)}, ` : ''}${nomeDoCircuito(circuito)}`;
}

// Constantes que a validação e a lista de estudos usam. Moram aqui para o cálculo não entrar no pacote principal.
export const QUEDA_TOTAL: Record<Projeto['origem'], number> = { 'entrega-bt': 5, 'trafo-ou-gerador': 7 }; // 6.2.7.1
export const POR_TERMINAR = 'por terminar'; // o campo do desenho cujo texto ainda não era um número
// Os campos do desenho levam este prefixo. Nenhum entra no cálculo: por terminar, não são pendência nem prendem resultado.
export const DO_UNIFILAR = 'unifilar:';
export const doUnifilar = (campo: string) => campo.startsWith(DO_UNIFILAR);
// Alvo dos dados do curto-circuito, com os campos `fonte.<campo>` e `disjuntores.<...>`; os de um disjuntor vão no alvo dele, com
// o prefixo `curto:`. Por terminar, só prendem o que o curto verifica.
export const DO_CURTO = 'curto';
export const doCurto = (alvo: string, campo: string) => alvo === DO_CURTO || campo.startsWith(`${DO_CURTO}:`);
