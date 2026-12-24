import { calcular } from '../modulos/queda-tensao/calculo';
import { normalizarRevisao } from '../nucleo/nomes';
import { versaoApp } from '../nucleo/versao';
import type { Emissao, Estudo } from './tipos';

export { normalizarRevisao };

const doisDigitos = (n: number) => String(n).padStart(2, '0');

// Registro do que saiu no relatório da revisão atual do estudo.
export function novaEmissao(e: Estudo, descricao: string, quando: Date): Emissao {
  return {
    revisao: normalizarRevisao(e.revisao),
    data: `${quando.getFullYear()}-${doisDigitos(quando.getMonth() + 1)}-${doisDigitos(quando.getDate())}`,
    descricao: descricao.trim(),
    versaoApp,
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

const daRevisao = (revisao: string) => {
  const procurada = normalizarRevisao(revisao);
  return (x: Emissao) => normalizarRevisao(x.revisao) === procurada;
};

export const emissaoDaRevisao = (e: Estudo) => e.emissoes.findLast(daRevisao(e.revisao));

// Uma emissão por revisão; a mais recente fica por último.
export function comEmissao(e: Estudo, emissao: Emissao): Estudo {
  const mesma = daRevisao(emissao.revisao);
  return { ...e, emissoes: [...e.emissoes.filter((x) => !mesma(x)), emissao] };
}

// Vem antes a emitida antes; no mesmo dia, a de revisão menor.
const antecede = (a: Emissao, b: Emissao) => (a.data.localeCompare(b.data)
  || normalizarRevisao(a.revisao).localeCompare(normalizarRevisao(b.revisao), 'pt-BR', { numeric: true })) < 0;

// Substituir um estudo por um arquivo não apaga o que se emitiu neste aparelho; na mesma revisão vale a local.
// A última da lista dirige o aviso de divergência: por isso a ordem é a de emissão. Cada lista mantém a sua
// (uma reemissão no mesmo dia continua no fim) e a data decide entre as duas.
export function juntarEmissoes(doArquivo: Emissao[], locais: Emissao[]): Emissao[] {
  const aqui = new Set(locais.map((x) => normalizarRevisao(x.revisao)));
  const outras = doArquivo.filter((x) => !aqui.has(normalizarRevisao(x.revisao)));
  const juntas: Emissao[] = [];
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
