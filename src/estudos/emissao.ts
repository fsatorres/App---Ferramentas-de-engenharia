import { calcular } from '../modulos/queda-tensao/calculo';
import { normalizarRevisao } from '../nucleo/nomes';
import { versaoApp } from '../nucleo/versao';
import type { Emissao, Estudo, EstudoQueda } from './tipos';

export { normalizarRevisao };

const doisDigitos = (n: number) => String(n).padStart(2, '0');

export const cabecalho = (e: Estudo, descricao: string, quando: Date) => ({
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
