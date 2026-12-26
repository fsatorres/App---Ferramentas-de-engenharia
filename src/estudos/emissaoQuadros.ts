// A emissão do projeto de quadros. Só o relatório e o unifilar a usam, e eles são carregados quando se abrem: importar
// daqui no que abre com o app aumentaria o pacote principal.
import type { ResultadoProjeto, ResultadoTrecho } from '../modulos/quadros/calculo';
import { alvoDoGeral, alvoDoSecundario, alvoDoTrafo, nomeDaChegada, nomeDoTrafo, type Projeto } from '../modulos/quadros/projeto';
import { calcularComRascunhos } from '../modulos/quadros/rascunhos';
import { formasDoCircuito } from '../modulos/quadros/rede';
import { geralDoQuadro, situacaoDoCircuito } from '../modulos/quadros/resumo';
import { curtoEmitidoDe, mudancasNoCurto } from './curtoEmitido';
import { cabecalho } from './emissao';
import type { EmissaoQuadros, EstudoQuadros } from './tipos';
import { trafosDe, trafosDosCircuitosDe, type SecundarioEmitido, type TrafoDaCargaEmitido, type TrafoEmitido } from './trafoEmitido';
import { mudancasNoDesenho, mudaram, unifilarDe, type ParteDoDesenho } from './unifilarEmitido';

// Com o que está por terminar na tela: nada se guarda como calculado a partir do último valor válido.
const calcularEstudo = ({ projeto, rascunhos }: EstudoQuadros): ResultadoProjeto => calcularComRascunhos(projeto, rascunhos);

// Sem transformador, a escolha não muda nada.
const recomeco = (p: Projeto) => (p.recomecarNoTransformador && p.quadros.some((q) => q.transformador) ? { motivo: p.recomecarNoTransformador.motivo.trim() } : undefined);

function resultadosDosQuadros(
  e: EstudoQuadros, r: ResultadoProjeto,
): Pick<EmissaoQuadros, 'atende' | 'demandaKva' | 'resultados' | 'trafos' | 'trafosDosCircuitos' | 'recomecarNoTransformador' | 'curto'> {
  const { projeto: p, rascunhos } = e;
  type Alvo = { id: string; nome: string; trecho: ResultadoTrecho; atende?: boolean };
  const alvos: Alvo[] = [
    ...p.quadros.flatMap((q) => {
      const { id, nome } = q;
      const { trafo, secundario } = r.quadros[id];
      const { curtoDoGeral } = r.quadros[id];
      // Nem se o disjuntor geral, que só o curto-circuito verifica, não atende.
      const reprovado = curtoDoGeral && curtoDoGeral.interrupcao.classe !== 'atende';
      const doQuadro: Alvo = { id, nome: nome.trim() || 'Quadro sem nome', trecho: r.quadros[id], ...(reprovado && { atende: false }) };
      if (!trafo || !secundario) return [doQuadro];
      // O quadro não atende se o transformador ou o trecho 2 não atendem.
      const pendencias = [...doQuadro.trecho.pendencias, ...trafo.pendencias, ...secundario.pendencias];
      return [{ ...doQuadro, trecho: { ...doQuadro.trecho, pendencias } }, { id: alvoDoSecundario(id), nome: nomeDaChegada(q), trecho: secundario }];
    }),
    ...p.circuitos.flatMap(({ id, nome: escrito, numero }): Alvo[] => {
      const nome = escrito.trim() || `Circuito ${numero}`.trim();
      const trecho = r.circuitos[id];
      if (!trecho.secundario) return [{ id, nome, trecho }];
      // O circuito é um conjunto só: nenhuma parte dele atende sozinha.
      const atende = situacaoDoCircuito(p, trecho).classe === 'atende';
      return [
        { id, nome, trecho, atende },
        { id: alvoDoSecundario(id), nome: `${nome}, depois do transformador`, trecho: trecho.secundario, atende },
      ];
    }),
  ];
  const trafos = trafosDe(p, rascunhos, r);
  const trafosDosCircuitos = trafosDosCircuitosDe(p, rascunhos, r);
  const recomecarNoTransformador = recomeco(p);
  const curto = curtoEmitidoDe(e, r.curto);
  return {
    atende: r.atende,
    demandaKva: r.demanda?.demandaKva ?? 0,
    resultados: alvos.map(({ id, nome, atende, trecho: { ib, quedaAcumuladaPct, dimensionado, pendencias } }) => ({
      alvoId: id, nome, secao: dimensionado?.secao ?? 0, in: dimensionado?.in ?? 0, ib, iz: dimensionado?.iz ?? 0,
      quedaAcumuladaPct, atende: atende ?? (dimensionado !== null && pendencias.length === 0),
    })),
    ...(trafos.length && { trafos }), ...(trafosDosCircuitos.length && { trafosDosCircuitos }), ...(recomecarNoTransformador && { recomecarNoTransformador }),
    ...(curto && { curto }),
  };
}

export const novaEmissaoQuadros = (e: EstudoQuadros, descricao: string, quando: Date, comUnifilar = false): EmissaoQuadros => {
  const r = calcularEstudo(e);
  return { ...cabecalho(e, descricao, quando), ...resultadosDosQuadros(e, r), ...(comUnifilar && { unifilar: unifilarDe(e, r) }) };
};

// ---- O que mudou desde a última emissão ----

type Emitido = EmissaoQuadros['resultados'][number];
const COMPARADOS = ['secao', 'in', 'ib', 'iz', 'quedaAcumuladaPct'] as const satisfies (keyof Emitido)[];

// O de um quadro ou o de um circuito.
type Trafo = TrafoEmitido | TrafoDaCargaEmitido;
const donoDe = (x: Trafo) => ('quadroId' in x ? x.quadroId : x.circuitoId);
type DoTrafo = Exclude<keyof TrafoEmitido | keyof TrafoDaCargaEmitido, 'quadroId' | 'circuitoId' | 'atende' | 'secundario'>;

export type DivergenciaQuadros = {
  alvoId: string | null; // null: o projeto como um todo
  nome: string; // o de hoje; do excluído, o emitido
  presenca: 'mantido' | 'novo' | 'excluido'; // desde a emissão
  campos: ((typeof COMPARADOS)[number] | 'demandaKva' | ParteDoDesenho | DoTrafo | keyof SecundarioEmitido | 'recomecarNoTransformador')[]; // o que mudou: primeiro os resultados
  curto?: string[]; // o que mudou no curto-circuito, já em português
  situacao: { emitida: boolean; atual: boolean } | null;
  geralNovo?: true; // o quadro ganhou o disjuntor geral por a emissão ser de antes de ele existir
  quedaCorrigida?: true; // a queda de um alimentador mudou, e a emissão é de antes da correção da conta deles
  duasFasesCorrigida?: true; // idem, num circuito de duas fases com neutro e cargas de FP diferentes
};

// Até a 0.4.1 o desenho e o Word não traziam o disjuntor geral dos quadros ligados a outro.
const VERSAO_DO_GERAL = '0.4.2';
// Até a 0.4.2 a queda do alimentador saía menor que a real com cargas entre fases.
export const VERSAO_DA_QUEDA = '0.4.3';
// Até a 0.5.0, a queda de duas fases com neutro e cargas de FP diferentes também saía menor.
export const VERSAO_DAS_DUAS_FASES = '0.6.0';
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
  const noCurto = mudancasNoCurto(ultima.curto, agora.curto);
  const comCurto = (curto: string[]) => (curto.length > 0 && { curto });
  const semMudanca = { campos: [], situacao: null };
  const quedaAntiga = anterior(ultima.versaoApp, VERSAO_DA_QUEDA);
  const alimentadores = new Set(e.projeto.quadros.flatMap((q) => [q.id, alvoDoSecundario(q.id)]));
  // Com transformador, o circuito tem outra conta, que não mudou. Nada acumula a queda de um circuito sem ele.
  const misturados = new Set(anterior(ultima.versaoApp, VERSAO_DAS_DUAS_FASES)
    ? e.projeto.circuitos.filter((c) => !c.transformador && c.comNeutro && c.fases.length === 2 && formasDoCircuito(e.projeto, c).length > 1)
      .map((c) => c.id) : []);
  // Com o mesmo aumento no quadro dele, a queda do próprio circuito não mudou. A emissão só traz as acumuladas.
  const mudouAPropria = (alvoId: string, emitida: number, atual: number) => {
    const { quadroId } = e.projeto.circuitos.find((c) => c.id === alvoId)!;
    const noQuadro = (de: Pick<EmissaoQuadros, 'resultados'>) =>
      (de.resultados.find((x) => x.alvoId === alvoDoSecundario(quadroId)) ?? de.resultados.find((x) => x.alvoId === quadroId))?.quedaAcumuladaPct ?? 0;
    return Math.abs((atual - noQuadro(agora)) - (emitida - noQuadro(ultima))) > 1e-6;
  };
  const comGeralNovo = new Set(anterior(ultima.versaoApp, VERSAO_DO_GERAL)
    ? e.projeto.quadros.filter((q) => geralDoQuadro(q, calculado.quadros[q.id])).map((q) => q.id) : []);
  const [antes, depois] = [ultima, agora].map(({ trafos = [], trafosDosCircuitos = [] }) =>
    new Map([...trafos, ...trafosDosCircuitos].map((x: Trafo) => [donoDe(x), x])));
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
  const doTrafo = (x: Trafo, { resultados }: Pick<EmissaoQuadros, 'resultados'>) => ({
    alvoId: alvoDoTrafo(donoDe(x)), nome: `${resultados.find((r) => r.alvoId === donoDe(x))?.nome}, ${nomeDoTrafo({ transformador: x })}`,
  });
  const todas: DivergenciaQuadros[] = [
    {
      alvoId: null, nome: e.nome, presenca: 'mantido',
      campos: [
        ...(mudou(ultima.demandaKva, agora.demandaKva) ? ['demandaKva' as const] : []),
        ...(ultima.recomecarNoTransformador?.motivo === agora.recomecarNoTransformador?.motivo ? [] : ['recomecarNoTransformador' as const]),
        ...(desenho?.projeto ?? []),
      ],
      ...comCurto(noCurto.projeto), situacao: situacao(ultima.atende, agora.atende),
    },
    ...agora.resultados.map((atual): DivergenciaQuadros => {
      const { alvoId, nome } = atual;
      const emitido = emitidos.get(alvoId);
      if (!emitido) return { alvoId, nome, presenca: 'novo', ...semMudanca };
      const resultados = COMPARADOS.filter((campo) => mudou(emitido[campo], atual[campo]));
      // Zero é queda não calculada: passar a ele, ou dele, não é mudança da conta.
      const outraQueda = resultados.includes('quedaAcumuladaPct') && emitido.quedaAcumuladaPct > 0 && atual.quedaAcumuladaPct > 0;
      return {
        alvoId, nome, presenca: 'mantido',
        campos: [
          ...resultados, ...(desenho?.de(alvoId, resultados) ?? []),
          ...doSecundario(alvoId, atual, resultados),
        ],
        ...comCurto(noCurto.de(alvoId)), situacao: situacao(emitido.atende, atual.atende),
        ...(comGeralNovo.has(alvoId) && { geralNovo: true as const }),
        ...(outraQueda && quedaAntiga && alimentadores.has(alvoId) && { quedaCorrigida: true as const }),
        ...(outraQueda && misturados.has(alvoId) && mudouAPropria(alvoId, emitido.quedaAcumuladaPct, atual.quedaAcumuladaPct) && { duasFasesCorrigida: true as const }),
      };
    }),
    // O disjuntor geral não é um trecho: só o curto-circuito o verifica. O de um quadro incluído ou excluído vai com ele.
    ...agora.resultados.filter((x) => emitidos.has(x.alvoId)).map(({ alvoId: quadroId, nome }): DivergenciaQuadros => {
      const alvoId = alvoDoGeral(quadroId);
      const [antes, depois] = [ultima, agora].map(({ curto }) => curto?.linhas.find((l) => l.alvoId === alvoId)?.interrompe);
      return {
        alvoId, nome: `${nome}, disjuntor geral`, presenca: 'mantido', campos: [], ...comCurto(noCurto.de(alvoId)),
        situacao: antes && depois ? situacao(antes === 'atende', depois === 'atende') : null,
      };
    }),
    ...[...depois.values()].map((atual): DivergenciaQuadros => {
      const { atende: _, secundario: __, ...comparado } = atual;
      const emitido = antes.get(donoDe(atual));
      return {
        ...doTrafo(atual, agora),
        ...(emitido ? {
          presenca: 'mantido', campos: mudaram<object>(emitido, comparado) as DoTrafo[], situacao: situacao(emitido.atende, atual.atende),
        } : { presenca: 'novo', ...semMudanca }),
      };
    }),
    ...[...antes.values()].filter((x) => !depois.has(donoDe(x)))
      .map((x): DivergenciaQuadros => ({ ...doTrafo(x, ultima), presenca: 'excluido', ...semMudanca })),
    ...ultima.resultados.filter((r) => !atuais.has(r.alvoId))
      .map(({ alvoId, nome }): DivergenciaQuadros => ({ alvoId, nome, presenca: 'excluido', ...semMudanca })),
  ];
  return todas.filter((d) => d.presenca !== 'mantido' || d.campos.length > 0 || d.curto || d.situacao || d.geralNovo);
}
