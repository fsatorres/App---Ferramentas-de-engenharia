// O que a tela (e o relatório) mostra além do resultado do cálculo, para que nenhuma conta fique nela.
import type { Cabo } from '../../nucleo/tipos';
import { circuitosAbaixo, type ResultadoProjeto, type ResultadoTrecho } from './calculo';
import { calcularDemanda, potenciaDaCarga } from './demanda';
import { cabosEmUso, ordemDosQuadros, type Circuito, type Projeto, type Trecho } from './projeto';
import { faltasDaCarga } from './sanear';
import type { Carga } from './tiposDeCarga';

const soma = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
const valida = (kw: number, kva: number) => kw > 0 && kva > 0 && Number.isFinite(kva);
const potencia = (c: Carga) => (faltasDaCarga(c).length ? { kw: NaN, kva: NaN } : potenciaDaCarga(c));

const NENHUMA: ReadonlySet<string> = new Set();

// As cargas com texto por terminar: o que está gravado delas já não é o que a tela mostra.
export const cargasPorTerminar = (rascunhos: Record<string, Record<string, string>>): ReadonlySet<string> =>
  new Set(Object.keys(rascunhos).filter((id) => Object.keys(rascunhos[id]).length));

// Potência instalada, sem as reservas, e o FP do conjunto. null: não há carga, ou alguma está incompleta.
export function potenciaDoCircuito(c: Circuito, semValor = NENHUMA): { w: number; fp: number } | null {
  const potencias = c.cargas.filter((x) => !x.reserva)
    .map((x) => (semValor.has(x.id) ? { kw: NaN, kva: NaN } : potencia(x)));
  const kw = soma(potencias.map((x) => x.kw));
  const kva = soma(potencias.map((x) => x.kva));
  return valida(kw, kva) ? { w: kw * 1000, fp: kw / kva } : null;
}

export type LinhaDaRelacao = {
  chave: string; tipo: Carga['tipo']; descricao: string; cv?: string; reserva: boolean;
  quantidade: number; kw: number; // instalada; NaN: carga incompleta
};

// Cargas iguais, dos circuitos e das a distribuir, numa linha só.
export function relacaoDeCarga(p: Projeto, semValor = NENHUMA, semQuantidade = NENHUMA): LinhaDaRelacao[] {
  const linhas = new Map<string, LinhaDaRelacao>();
  for (const c of [...p.circuitos.flatMap((x) => x.cargas), ...p.aDistribuir]) {
    const { tipo, descricao, cv, reserva } = c;
    const chave = JSON.stringify([tipo, descricao.trim(), cv ?? c.potencia, cv ? '' : c.unidade, cv ? '' : c.fp, reserva]);
    const antes = linhas.get(chave);
    linhas.set(chave, {
      chave, tipo, descricao: descricao.trim(), cv, reserva,
      quantidade: (antes?.quantidade ?? 0) + (semQuantidade.has(c.id) ? NaN : c.quantidade), kw: (antes?.kw ?? 0) + (semValor.has(c.id) ? NaN : potencia(c).kw),
    });
  }
  return [...linhas.values()];
}

// Que parcelas as cargas formam, mesmo com alguma por terminar. Só a identificação: nenhum número daqui serve.
export function estruturaDasParcelas(p: Projeto, quais: (c: Carga) => boolean = () => true): { id: string; descricao: string; fonte: string }[] {
  const cargas = [...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir].filter(quais)
    .map((c) => ({ ...c, quantidade: 1, potencia: 1, fp: 1, cv: undefined, ajuste: undefined }));
  const saida = calcularDemanda(cargas, p.atividade, {});
  return saida.ok ? saida.demanda.parcelas.map(({ id, descricao, fonte }) => ({ id, descricao, fonte })) : [];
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

// Como o usuário conhece cada coisa.
export const nomeDoQuadro = ({ nome }: { nome: string }) => nome.trim() || 'sem nome';
export const nomeDoCircuito = ({ numero, nome }: { numero: string; nome: string }) =>
  ['Circuito', numero.trim() || 'sem número', nome.trim() && `“${nome.trim()}”`].filter(Boolean).join(' ');

export function nomeDoAlvo(p: Projeto, alvoId: string | null): string {
  const quadro = p.quadros.find((q) => q.id === alvoId);
  if (quadro) return `Quadro ${nomeDoQuadro(quadro)}`;
  const circuito = p.circuitos.find((c) => c.id === alvoId);
  if (!circuito) return 'Projeto';
  const dono = p.quadros.find((q) => q.id === circuito.quadroId);
  return `${dono ? `${nomeDoQuadro(dono)}, ` : ''}${nomeDoCircuito(circuito)}`;
}
