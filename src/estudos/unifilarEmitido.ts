// O que o diagrama unifilar mostrou na emissão, em partes com nome, e o que mudou nele desde então.
import type { ResultadoCircuito, ResultadoProjeto, ResultadoTrecho } from '../modulos/quadros/calculo';
import { alimentadorComNeutro, ordemDosQuadros, type Dps, type Fase, type Projeto, type Quadro, type TrafoDaCarga, type Transformador, type Trecho } from '../modulos/quadros/projeto';
import { DO_PROJETO, DO_UNIFILAR } from '../modulos/quadros/rascunhos';
import { cargasPorTerminar, espacosDeReserva, geralDoQuadro, isolacaoDoCabo, potenciaDoQuadro } from '../modulos/quadros/resumo';
import type { EstudoQuadros } from './tipos';

export const POR_TERMINAR = 'por terminar'; // o campo do desenho cujo texto ainda não era um número
type Potencia = { kw: number; kva: number };

type DoTrecho = {
  curva: Trecho['curva'];
  eletroduto: string;
  condutoresPorFase: number;
  neutro: number | null; // a seção, 0 no que não foi dimensionado; null: sem neutro
};
// Só com transformador: o cabo depois dele e a queda nele.
type DepoisDoTrafo = { neutroDepois?: number | null; isolacaoDepois?: string; quedaInterna?: number };
type PartesDoCircuito = DoTrecho & DepoisDoTrafo & { quadroId: string; numero: string; nome: string; fases: string; observacao: string };
type PartesDoQuadro = DoTrecho & DepoisDoTrafo & {
  nome: string; local: string; paiId: string | null;
  saidas: string[]; // os ids dos circuitos e dos quadros ligados nele, na ordem do desenho
  barramento: number | null | typeof POR_TERMINAR;
  reservas: number | typeof POR_TERMINAR; // com o campo em branco, o mínimo que o desenho usa
  dps: Dps | null;
  geral: number | null; // o disjuntor geral na entrada, 0 sem a corrente; null: não há
  entrada: string; comprimento: number | null; isolacao: string; reservaPct: number;
  instalada: Potencia | null; demanda: Potencia | null;
};
type PartesDoProjeto = {
  medidor: boolean; tensaoLinha: number | null; tensaoFase: number | null; aDistribuir: number;
  raizes: string[]; // os quadros ligados à origem, na ordem do desenho
};

// Uma versão pode ter mais partes que outra: a que falta não se compara, e a desconhecida se guarda sem ler.
type Item<P> = { id: string } & Partial<P>;
export type CircuitoEmitido = Item<PartesDoCircuito>;
export type QuadroEmitido = Item<PartesDoQuadro>;
export type UnifilarEmitido = Partial<PartesDoProjeto> & { quadros?: QuadroEmitido[]; circuitos?: CircuitoEmitido[] };
export type ParteDoDesenho = keyof PartesDoCircuito | keyof PartesDoQuadro | keyof PartesDoProjeto;

const FASES: Fase[] = ['A', 'B', 'C'];
// O texto que o desenho escreve no lugar do vazio vale como vazio.
const escrito = (texto: string | undefined, noVazio = '') => {
  const t = texto?.trim() ?? '';
  return t === noVazio ? '' : t;
};
const potencia = (kw: number, kva: number): Potencia | null => (Number.isFinite(kw) && Number.isFinite(kva) ? { kw, kva } : null);

const doTrecho = (t: Trecho, { dimensionado }: ResultadoTrecho, comNeutro: boolean): DoTrecho => ({
  curva: t.curva, eletroduto: t.eletroduto.trim(), condutoresPorFase: t.condutoresPorFase, neutro: comNeutro ? dimensionado?.neutro ?? 0 : null,
});

const depoisDoTrafo = (
  p: Projeto, trafo: Transformador | TrafoDaCarga | undefined, { trafo: t, secundario }: Pick<ResultadoCircuito, 'trafo' | 'secundario'>,
): DepoisDoTrafo | undefined => trafo && {
  neutroDepois: 'comNeutro' in trafo && !trafo.comNeutro ? null : secundario!.dimensionado?.neutro ?? 0,
  isolacaoDepois: isolacaoDoCabo(p, trafo.secundario), quedaInterna: t!.quedaPct,
};

type Desenhado = PartesDoProjeto & { quadros: ({ id: string } & PartesDoQuadro)[]; circuitos: ({ id: string } & PartesDoCircuito)[] };

export function unifilarDe({ projeto: p, rascunhos }: Pick<EstudoQuadros, 'projeto' | 'rascunhos'>, r: ResultadoProjeto): Desenhado {
  const porTerminar = (alvo: string, campo: string) => rascunhos[alvo]?.[campo] !== undefined;
  const semValor = cargasPorTerminar(rascunhos);
  const ordem = ordemDosQuadros(p) ?? p.quadros;
  const ligados = (paiId: string | null) => ordem.filter((q) => q.paiId === paiId).map((q) => q.id);

  const doQuadro = (q: Quadro): Desenhado['quadros'][number] => {
    const { barramento = null, dps = null, entrada = '' } = q.unifilar ?? {};
    const doDesenho = (campo: string) => porTerminar(q.id, DO_UNIFILAR + campo);
    const noDps = (campo: 'quantidade' | 'tensao' | 'corrente') => (doDesenho(campo) ? null : dps![campo]);
    const instalada = potenciaDoQuadro(p, q.id, semValor);
    const { demanda } = r.quadros[q.id];
    const geral = geralDoQuadro(q, r.quadros[q.id]);
    return {
      id: q.id, nome: q.nome.trim(), local: escrito(q.local, '–'), paiId: q.paiId,
      saidas: [...p.circuitos.filter((c) => c.quadroId === q.id).map((c) => c.id), ...ligados(q.id)],
      ...doTrecho(q.alimentador, r.quadros[q.id], alimentadorComNeutro(q)),
      barramento: doDesenho('barramento') ? POR_TERMINAR : barramento,
      reservas: doDesenho('reservas') ? POR_TERMINAR : espacosDeReserva(p, q),
      dps: dps && { quantidade: noDps('quantidade'), tensao: noDps('tensao'), classe: dps.classe, corrente: noDps('corrente') },
      geral: geral && (geral.corrente ?? 0),
      entrada: entrada.trim(), comprimento: porTerminar(q.id, 'comprimento') ? null : q.alimentador.comprimento,
      isolacao: isolacaoDoCabo(p, q.alimentador), reservaPct: q.reservaPct,
      instalada: instalada && potencia(instalada.kw, instalada.kva),
      demanda: demanda && demanda.instaladaKw > 0 ? potencia(demanda.demandaKw, demanda.demandaKva) : null,
      ...depoisDoTrafo(p, q.transformador, r.quadros[q.id]),
    };
  };
  const tensao = (campo: 'tensaoLinha' | 'tensaoFase') => (porTerminar(DO_PROJETO, campo) ? null : p[campo]);
  return {
    medidor: !p.semMedidor, tensaoLinha: tensao('tensaoLinha'), tensaoFase: tensao('tensaoFase'), aDistribuir: p.aDistribuir.length,
    raizes: ligados(null),
    quadros: p.quadros.map(doQuadro),
    circuitos: p.circuitos.map((c) => ({
      id: c.id, quadroId: c.quadroId, numero: escrito(c.numero, 's/nº'), nome: escrito(c.nome, 'Sem nome'),
      fases: FASES.filter((f) => c.fases.includes(f)).join(''), observacao: escrito(c.observacao),
      ...doTrecho(c.trecho, r.circuitos[c.id], c.comNeutro), ...depoisDoTrafo(p, c.transformador, r.circuitos[c.id]),
    })),
  };
}

// ---- Comparação ----

// O que entrou ou saiu é dito de outro modo: aqui só conta a ordem do que ficou.
const mesmaOrdem = (a: string[], b: string[]) => {
  const [emA, emB] = [new Set(a), new Set(b)];
  const ficaramEmB = b.filter((id) => emA.has(id));
  return a.filter((id) => emB.has(id)).every((id, i) => id === ficaramEmB[i]);
};

function igual(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  if (Array.isArray(a) && Array.isArray(b)) return mesmaOrdem(a as string[], b as string[]);
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return Object.entries(b).every(([nome, valor]) => igual((a as Record<string, unknown>)[nome], valor));
  }
  return a === b;
}

export const mudaram = <P extends object>(emitido: Partial<P>, atual: P) => (Object.keys(atual) as (keyof P)[])
  .filter((parte) => emitido[parte] !== undefined && !igual(emitido[parte], atual[parte]));

// O que só acompanha um resultado que já se disse que mudou: a seção do neutro, a da fase; as potências do quadro, a corrente dele.
function acompanha(parte: string, emitido: Partial<DoTrecho>, atual: Partial<DoTrecho>, resultados: string[]): boolean {
  if (parte === 'neutro') return resultados.includes('secao') && emitido.neutro !== null && atual.neutro !== null;
  return (parte === 'instalada' || parte === 'demanda') && resultados.includes('ib');
}

// `resultados`: o que do alvo já se disse que mudou. O que não está dos dois lados é incluído ou excluído, e se diz de outro modo.
export type MudancasNoDesenho = { projeto: ParteDoDesenho[]; de: (alvoId: string, resultados: string[]) => ParteDoDesenho[] };

export function mudancasNoDesenho(emitido: UnifilarEmitido, atual: Desenhado): MudancasNoDesenho {
  const { quadros: _, circuitos: __, ...doProjeto } = atual;
  const porId = (u: UnifilarEmitido) => new Map<string, Item<DoTrecho>>([...u.quadros ?? [], ...u.circuitos ?? []].map((x) => [x.id, x]));
  const [antes, depois] = [porId(emitido), porId(atual)];
  return {
    projeto: mudaram<PartesDoProjeto>(emitido, doProjeto),
    de: (alvoId, resultados) => {
      const [a, d] = [antes.get(alvoId), depois.get(alvoId)];
      return a && d ? (mudaram(a, d) as ParteDoDesenho[]).filter((parte) => !acompanha(parte, a, d, resultados)) : [];
    },
  };
}
