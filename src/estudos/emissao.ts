import type { ResultadoProjeto } from '../modulos/quadros/calculo';
import { alvoDoSecundario, alvoDoTrafo, nomeDaChegada, nomeDoTrafo, type Projeto } from '../modulos/quadros/projeto';
import { calcularComRascunhos } from '../modulos/quadros/rascunhos';
import { geralDoQuadro } from '../modulos/quadros/resumo';
import { calcular } from '../modulos/queda-tensao/calculo';
import { normalizarRevisao } from '../nucleo/nomes';
import { versaoApp } from '../nucleo/versao';
import type { Emissao, EmissaoQuadros, Estudo, EstudoQuadros, EstudoQueda } from './tipos';
import { trafosDe, type SecundarioEmitido, type TrafoEmitido } from './trafoEmitido';
import { mudancasNoDesenho, mudaram, unifilarDe, type ParteDoDesenho } from './unifilarEmitido';

export { normalizarRevisao };

const doisDigitos = (n: number) => String(n).padStart(2, '0');

const cabecalho = (e: Estudo, descricao: string, quando: Date) => ({
  revisao: normalizarRevisao(e.revisao),
  data: `${quando.getFullYear()}-${doisDigitos(quando.getMonth() + 1)}-${doisDigitos(quando.getDate())}`,
  descricao: descricao.trim(),
  versaoApp,
});

// Registro do que saiu no relatório da revisão atual do estudo.
export function novaEmissao(e: EstudoQueda, descricao: string, quando: Date): Emissao {
  return {
    ...cabecalho(e, descricao, quando),
    resultados: e.cenarios.flatMap((c) => {
      const saida = c.entrada && calcular(c.entrada);
      if (!c.entrada || !saida?.ok) return [];
      const { quedaPct, atende, ampacidade } = saida.resultado;
      return [{
        cenarioId: c.id, quedaPct, limitePct: c.entrada.limitePct, atende,
        ...(ampacidade && { iz: ampacidade.iz }),
      }];
    }),
  };
}

// Com o que está por terminar na tela: nada se guarda como calculado a partir do último valor válido.
const calcularEstudo = ({ projeto, rascunhos }: EstudoQuadros): ResultadoProjeto => calcularComRascunhos(projeto, rascunhos);

// Sem transformador, a escolha não muda nada.
const recomeco = (p: Projeto) => (p.recomecarNoTrafo && p.quadros.some((q) => q.trafo) ? { motivo: p.recomecarNoTrafo.motivo.trim() } : undefined);

function resultadosDosQuadros(
  { projeto: p, rascunhos }: EstudoQuadros, r: ResultadoProjeto,
): Pick<EmissaoQuadros, 'atende' | 'demandaKva' | 'resultados' | 'trafos' | 'recomecarNoTrafo'> {
  const alvos = [
    ...p.quadros.flatMap((q) => {
      const { id, nome } = q;
      const { trafo, secundario } = r.quadros[id];
      const doQuadro = { id, nome: nome.trim() || 'Quadro sem nome', trecho: r.quadros[id] };
      if (!trafo || !secundario) return [doQuadro];
      // O quadro não atende se o transformador ou o trecho 2 não atendem.
      const pendencias = [...doQuadro.trecho.pendencias, ...trafo.pendencias, ...secundario.pendencias];
      return [{ ...doQuadro, trecho: { ...doQuadro.trecho, pendencias } }, { id: alvoDoSecundario(id), nome: nomeDaChegada(q), trecho: secundario }];
    }),
    ...p.circuitos.map(({ id, nome, numero }) => ({ id, nome: nome.trim() || `Circuito ${numero}`.trim(), trecho: r.circuitos[id] })),
  ];
  const trafos = trafosDe(p, rascunhos, r);
  const recomecarNoTrafo = recomeco(p);
  return {
    atende: r.atende,
    demandaKva: r.demanda?.demandaKva ?? 0,
    resultados: alvos.map(({ id, nome, trecho: { ib, quedaAcumuladaPct, dimensionado, pendencias } }) => ({
      alvoId: id, nome, secao: dimensionado?.secao ?? 0, in: dimensionado?.in ?? 0, ib, iz: dimensionado?.iz ?? 0,
      quedaAcumuladaPct, atende: dimensionado !== null && pendencias.length === 0,
    })),
    ...(trafos.length && { trafos }), ...(recomecarNoTrafo && { recomecarNoTrafo }),
  };
}

export const novaEmissaoQuadros = (e: EstudoQuadros, descricao: string, quando: Date, comUnifilar = false): EmissaoQuadros => {
  const r = calcularEstudo(e);
  return { ...cabecalho(e, descricao, quando), ...resultadosDosQuadros(e, r), ...(comUnifilar && { unifilar: unifilarDe(e, r) }) };
};

type EmissaoDe<E extends Estudo> = E['emissoes'][number];
type Datada = Pick<Emissao, 'revisao' | 'data'>;

const daRevisao = (revisao: string) => {
  const procurada = normalizarRevisao(revisao);
  return (x: Datada) => normalizarRevisao(x.revisao) === procurada;
};

export const emissaoDaRevisao = <E extends Estudo>(e: E): EmissaoDe<E> | undefined => e.emissoes.findLast(daRevisao(e.revisao));

// Uma emissão por revisão; a mais recente fica por último.
export function comEmissao<E extends Estudo>(e: E, emissao: EmissaoDe<E>): E {
  const mesma = daRevisao(emissao.revisao);
  return { ...e, emissoes: [...e.emissoes.filter((x) => !mesma(x)), emissao] };
}

// Vem antes a emitida antes; no mesmo dia, a de revisão menor.
const antecede = (a: Datada, b: Datada) => (a.data.localeCompare(b.data)
  || normalizarRevisao(a.revisao).localeCompare(normalizarRevisao(b.revisao), 'pt-BR', { numeric: true })) < 0;

// Substituir um estudo por um arquivo não apaga o que se emitiu neste aparelho; na mesma revisão vale a local.
// A última da lista dirige o aviso de divergência: por isso a ordem é a de emissão. Cada lista mantém a sua
// (uma reemissão no mesmo dia continua no fim) e a data decide entre as duas.
export function juntarEmissoes<X extends Datada>(doArquivo: X[], locais: X[]): X[] {
  const aqui = new Set(locais.map((x) => normalizarRevisao(x.revisao)));
  const outras = doArquivo.filter((x) => !aqui.has(normalizarRevisao(x.revisao)));
  const juntas: X[] = [];
  let l = 0;
  let o = 0;
  while (l < locais.length && o < outras.length) {
    juntas.push(antecede(outras[o], locais[l]) ? outras[o++] : locais[l++]);
  }
  return [...juntas, ...locais.slice(l), ...outras.slice(o)];
}

// Sugestão para a próxima revisão; nada muda sem o usuário aceitar.
export function proximaRevisao(escrita: string): string | null {
  const revisao = normalizarRevisao(escrita);
  if (/^\d+$/.test(revisao)) return String(Number(revisao) + 1).padStart(revisao.length, '0');
  if (/^[a-y]$/i.test(revisao)) return String.fromCharCode(revisao.charCodeAt(0) + 1);
  return null;
}

// --- O que mudou desde a última emissão ---

export type Divergencia = {
  cenarioId: string;
  resultado: boolean; // a queda ou a capacidade Iz mudou, ou já não há como calculá-las
  limite: { emitido: number; atual: number } | null;
  situacao: { emitida: boolean; atual: boolean } | null;
};

// O que mudou em cada cenário desde a última emissão.
export function detalharDivergencias(e: EstudoQueda): Divergencia[] {
  const ultima = e.emissoes.at(-1);
  if (!ultima) return [];
  return e.cenarios.flatMap(({ id: cenarioId, entrada }) => {
    const emitido = ultima.resultados.find((r) => r.cenarioId === cenarioId);
    if (!emitido || !entrada) return [];
    const saida = calcular(entrada);
    // Emissão sem Iz (antiga, ou sem instalação) não tem capacidade com que comparar.
    const mudouIz = saida.ok && emitido.iz !== undefined
      && !(Math.abs((saida.resultado.ampacidade?.iz ?? NaN) - emitido.iz) <= 1e-9);
    const resultado = !saida.ok || mudouIz || Math.abs(saida.resultado.quedaPct - emitido.quedaPct) > 1e-9;
    const limite = emitido.limitePct === undefined || emitido.limitePct === entrada.limitePct
      ? null : { emitido: emitido.limitePct, atual: entrada.limitePct };
    const situacao = emitido.atende === undefined || !saida.ok || emitido.atende === saida.resultado.atende
      ? null : { emitida: emitido.atende, atual: saida.resultado.atende };
    return resultado || limite || situacao ? [{ cenarioId, resultado, limite, situacao }] : [];
  });
}

type Emitido = EmissaoQuadros['resultados'][number];
const COMPARADOS = ['secao', 'in', 'ib', 'iz', 'quedaAcumuladaPct'] as const satisfies (keyof Emitido)[];

type DoTrafo = Exclude<keyof TrafoEmitido, 'quadroId' | 'atende' | 'secundario'>;

export type DivergenciaQuadros = {
  alvoId: string | null; // null: o projeto como um todo
  nome: string; // o de hoje; do excluído, o emitido
  presenca: 'mantido' | 'novo' | 'excluido'; // desde a emissão
  campos: ((typeof COMPARADOS)[number] | 'demandaKva' | ParteDoDesenho | DoTrafo | keyof SecundarioEmitido | 'recomecarNoTrafo')[]; // o que mudou: primeiro os resultados
  situacao: { emitida: boolean; atual: boolean } | null;
  geralNovo?: true; // o quadro ganhou o disjuntor geral por a emissão ser de antes de ele existir
  quedaCorrigida?: true; // a queda mudou, e a emissão é de antes da correção da conta dos alimentadores
};

// Até a 0.4.1 o desenho e o Word não traziam o disjuntor geral dos quadros ligados a outro.
const VERSAO_DO_GERAL = '0.4.2';
// Até a 0.4.2 a queda do alimentador saía menor que a real com cargas entre fases.
export const VERSAO_DA_QUEDA = '0.4.3';
const anterior = (versao: string, a: string) => versao.localeCompare(a, undefined, { numeric: true }) < 0;

// O dado do trecho 2 cuja mudança já se disse pelo resultado dele.
const DITO_PELO_RESULTADO: Partial<Record<keyof SecundarioEmitido, (typeof COMPARADOS)[number]>> = { secaoFixada: 'secao', disjuntorFixado: 'in' };

// O que mudou no projeto, em cada quadro e em cada circuito desde a última emissão. `r`: o de `calcularComRascunhos`, se já houver.
export function detalharDivergenciasQuadros(e: EstudoQuadros, r?: ResultadoProjeto): DivergenciaQuadros[] {
  const ultima = e.emissoes.at(-1);
  if (!ultima) return [];
  const calculado = r ?? calcularEstudo(e);
  const agora = resultadosDosQuadros(e, calculado);
  // Só se compara o desenho com a emissão que o levou.
  const desenho = ultima.unifilar && mudancasNoDesenho(ultima.unifilar, unifilarDe(e, calculado));
  const mudou = (antes: number, depois: number) => !(Math.abs(antes - depois) <= 1e-9);
  const situacao = (emitida: boolean, atual: boolean) => (emitida === atual ? null : { emitida, atual });
  const emitidos = new Map(ultima.resultados.map((r) => [r.alvoId, r]));
  const atuais = new Set(agora.resultados.map((r) => r.alvoId));
  const semMudanca = { campos: [], situacao: null };
  const quedaAntiga = anterior(ultima.versaoApp, VERSAO_DA_QUEDA);
  const comGeralNovo = new Set(anterior(ultima.versaoApp, VERSAO_DO_GERAL)
    ? e.projeto.quadros.filter((q) => geralDoQuadro(q, calculado.quadros[q.id])).map((q) => q.id) : []);
  const [antes, depois] = [ultima, agora].map(({ trafos = [] }) => new Map(trafos.map((x) => [x.quadroId, x])));
  const noSecundario = new Map([...depois].flatMap(([id, x]) => {
    const emitido = antes.get(id);
    return emitido
      ? [[alvoDoSecundario(id), { antes: emitido.secundario, depois: x.secundario, campos: mudaram(emitido.secundario, x.secundario) }] as const]
      : [];
  }));
  // O fixado não se diz à parte quando o resultado dele já diz a mudança, nem quando é o mesmo valor do automático,
  // como nos outros alimentadores.
  const doSecundario = (alvoId: string, atual: Emitido, resultados: readonly string[]) => {
    const trecho = noSecundario.get(alvoId);
    return (trecho?.campos ?? []).filter((campo) => {
      const dito = DITO_PELO_RESULTADO[campo];
      if (!dito) return true;
      return !resultados.includes(dito) && ![trecho!.antes[campo], trecho!.depois[campo]].every((v) => v === null || v === atual[dito]);
    });
  };
  const doTrafo = (x: TrafoEmitido, { resultados }: Pick<EmissaoQuadros, 'resultados'>) => ({
    alvoId: alvoDoTrafo(x.quadroId), nome: `${resultados.find((r) => r.alvoId === x.quadroId)?.nome}, ${nomeDoTrafo({ trafo: x })}`,
  });
  const todas: DivergenciaQuadros[] = [
    {
      alvoId: null, nome: e.nome, presenca: 'mantido',
      campos: [
        ...(mudou(ultima.demandaKva, agora.demandaKva) ? ['demandaKva' as const] : []),
        ...(ultima.recomecarNoTrafo?.motivo === agora.recomecarNoTrafo?.motivo ? [] : ['recomecarNoTrafo' as const]),
        ...(desenho?.projeto ?? []),
      ],
      situacao: situacao(ultima.atende, agora.atende),
    },
    ...agora.resultados.map((atual): DivergenciaQuadros => {
      const { alvoId, nome } = atual;
      const emitido = emitidos.get(alvoId);
      if (!emitido) return { alvoId, nome, presenca: 'novo', ...semMudanca };
      const resultados = COMPARADOS.filter((campo) => mudou(emitido[campo], atual[campo]));
      return {
        alvoId, nome, presenca: 'mantido',
        campos: [
          ...resultados, ...(desenho?.de(alvoId, resultados) ?? []),
          ...doSecundario(alvoId, atual, resultados),
        ],
        situacao: situacao(emitido.atende, atual.atende),
        ...(comGeralNovo.has(alvoId) && { geralNovo: true as const }),
        // Zero é queda não calculada: passar a ele, ou dele, não é mudança da conta.
        ...(quedaAntiga && resultados.includes('quedaAcumuladaPct') && emitido.quedaAcumuladaPct > 0 && atual.quedaAcumuladaPct > 0
          && { quedaCorrigida: true as const }),
      };
    }),
    ...[...depois.values()].map((atual): DivergenciaQuadros => {
      const { atende: _, secundario: __, ...comparado } = atual;
      const emitido = antes.get(atual.quadroId);
      return {
        ...doTrafo(atual, agora),
        ...(emitido ? {
          presenca: 'mantido', campos: mudaram(emitido, comparado) as DoTrafo[], situacao: situacao(emitido.atende, atual.atende),
        } : { presenca: 'novo', ...semMudanca }),
      };
    }),
    ...[...antes.values()].filter((x) => !depois.has(x.quadroId))
      .map((x): DivergenciaQuadros => ({ ...doTrafo(x, ultima), presenca: 'excluido', ...semMudanca })),
    ...ultima.resultados.filter((r) => !atuais.has(r.alvoId))
      .map(({ alvoId, nome }): DivergenciaQuadros => ({ alvoId, nome, presenca: 'excluido', ...semMudanca })),
  ];
  return todas.filter((d) => d.presenca !== 'mantido' || d.campos.length > 0 || d.situacao || d.geralNovo);
}
