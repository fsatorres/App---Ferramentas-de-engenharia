// O que a tela (e o relatório) mostra além do resultado do cálculo, para que nenhuma conta fique nela.
import type { Cabo } from '../../nucleo/tipos';
import { circuitosAbaixo, type ResultadoProjeto, type ResultadoTrecho } from './calculo';
import { potenciaDaCarga } from './demanda';
import { cabosEmUso, ordemDosQuadros, type Circuito, type Projeto, type Trecho } from './projeto';
import { faltasDaCarga } from './sanear';
import type { Carga } from './tiposDeCarga';

const soma = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
const valida = (kw: number, kva: number) => kw > 0 && kva > 0 && Number.isFinite(kva);
const potencia = (c: Carga) => (faltasDaCarga(c).length ? { kw: NaN, kva: NaN } : potenciaDaCarga(c));

// Potência instalada, sem as reservas, e o FP do conjunto. null: não há carga, ou alguma está incompleta.
export function potenciaDoCircuito(c: Circuito): { w: number; fp: number } | null {
  const potencias = c.cargas.filter((x) => !x.reserva).map(potencia);
  const kw = soma(potencias.map((x) => x.kw));
  const kva = soma(potencias.map((x) => x.kva));
  return valida(kw, kva) ? { w: kw * 1000, fp: kw / kva } : null;
}

export type LinhaDaRelacao = {
  chave: string; tipo: Carga['tipo']; descricao: string; cv?: string; reserva: boolean;
  quantidade: number; kw: number; // instalada; NaN: carga incompleta
};

// Cargas iguais, dos circuitos e das a distribuir, numa linha só.
export function relacaoDeCarga(p: Projeto): LinhaDaRelacao[] {
  const linhas = new Map<string, LinhaDaRelacao>();
  for (const c of [...p.circuitos.flatMap((x) => x.cargas), ...p.aDistribuir]) {
    const { tipo, descricao, cv, reserva } = c;
    const chave = JSON.stringify([tipo, descricao.trim(), cv ?? c.potencia, cv ? '' : c.unidade, cv ? '' : c.fp, reserva]);
    const antes = linhas.get(chave);
    linhas.set(chave, {
      chave, tipo, descricao: descricao.trim(), cv, reserva,
      quantidade: (antes?.quantidade ?? 0) + c.quantidade, kw: (antes?.kw ?? 0) + potencia(c).kw,
    });
  }
  return [...linhas.values()];
}

// O quadro e o que está abaixo dele.
export function subarvore(p: Projeto, quadroId: string): { quadros: string[]; circuitos: string[] } {
  const ordem = ordemDosQuadros(p) ?? [];
  const quadros = new Set([quadroId]);
  for (const q of ordem) if (q.paiId !== null && quadros.has(q.paiId)) quadros.add(q.id);
  return { quadros: [...quadros], circuitos: circuitosAbaixo(p, ordem, quadroId).map((c) => c.id) };
}

export const secoesDoTrecho = (t: Trecho, cabos: Cabo[]): number[] =>
  [...new Set(cabosEmUso([t], cabos).map((c) => c.secao))].sort((a, b) => a - b);

export type Situacao = { classe: 'atende' | 'nao-atende' | 'pendente' | 'sem'; texto: string };

export function situacaoDoTrecho({ dimensionado, pendencias }: ResultadoTrecho): Situacao {
  if (dimensionado && !dimensionado.atende) return { classe: 'nao-atende', texto: 'NÃO ATENDE' };
  if (pendencias.length) {
    return { classe: 'pendente', texto: pendencias.length === 1 ? '1 pendência' : `${pendencias.length} pendências` };
  }
  return dimensionado ? { classe: 'atende', texto: 'ATENDE' } : { classe: 'sem', texto: '–' };
}

// O alimentador e os circuitos do quadro juntos: um quadro não atende enquanto um circuito dele não atende.
export function situacaoDoQuadro(p: Projeto, r: ResultadoProjeto, quadroId: string): Situacao {
  const trechos = [r.quadros[quadroId], ...p.circuitos.filter((c) => c.quadroId === quadroId).map((c) => r.circuitos[c.id])];
  return situacaoDoTrecho({
    ...trechos[0],
    dimensionado: trechos.find((t) => t.dimensionado && !t.dimensionado.atende)?.dimensionado ?? trechos[0].dimensionado,
    pendencias: trechos.flatMap((t) => t.pendencias),
  });
}
