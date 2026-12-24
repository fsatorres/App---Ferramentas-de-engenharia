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
      return saida && saida.ok ? [{ cenarioId: c.id, quedaPct: saida.resultado.quedaPct }] : [];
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

// Sugestão para a próxima revisão; nada muda sem o usuário aceitar.
export function proximaRevisao(escrita: string): string | null {
  const revisao = normalizarRevisao(escrita);
  if (/^\d+$/.test(revisao)) return String(Number(revisao) + 1).padStart(revisao.length, '0');
  if (/^[a-y]$/i.test(revisao)) return String.fromCharCode(revisao.charCodeAt(0) + 1);
  return null;
}
