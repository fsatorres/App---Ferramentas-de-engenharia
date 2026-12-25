// O que a tela (e o relatório) mostra além do resultado do cálculo, para que nenhuma conta fique nela.
import type { Cabo, Passo } from '../../nucleo/tipos';
import { circuitosAbaixo, type ResultadoProjeto, type ResultadoTrecho } from './calculo';
import { calcularDemanda, potenciaDaCarga } from './demanda';
import type { Dimensionado } from './dimensionamento';
import { cabosEmUso, ordemDosQuadros, type Circuito, type Projeto, type Trecho } from './projeto';
import { faltasDaCarga } from './sanear';
import { pedeRendimento, type Atividade, type Carga } from './tiposDeCarga';

// Como a atividade e a origem se escrevem na tela e no relatório.
export const ATIVIDADES: Record<Atividade, string> = {
  escritorio: 'Escritório', residencia: 'Residência', 'area-comum': 'Área comum de condomínio', auditorio: 'Auditório ou cinema',
  banco: 'Banco', clube: 'Clube', escola: 'Escola', hospital: 'Hospital ou clínica', hotel: 'Hotel ou motel', igreja: 'Igreja',
  loja: 'Loja', obra: 'Canteiro de obra', quartel: 'Quartel', restaurante: 'Restaurante', salao: 'Salão de beleza ou barbearia',
};
export const ORIGENS: Record<Projeto['origem'], string> = {
  'entrega-bt': 'Ponto de entrega em baixa tensão', 'trafo-ou-gerador': 'Transformador ou gerador próprio',
};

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
  rendimento?: number | null; // só do motor sem cv
  quantidade: number; kw: number; // instalada; NaN: carga incompleta
};

// Cargas iguais, dos circuitos e das a distribuir, numa linha só.
export function relacaoDeCarga(p: Projeto, semValor = NENHUMA, semQuantidade = NENHUMA): LinhaDaRelacao[] {
  const linhas = new Map<string, LinhaDaRelacao>();
  for (const c of [...p.circuitos.flatMap((x) => x.cargas), ...p.aDistribuir]) {
    const { tipo, descricao, cv, reserva } = c;
    const rendimento = pedeRendimento(c) ? c.rendimento ?? null : undefined;
    const chave = JSON.stringify([tipo, descricao.trim(), cv ?? c.potencia, cv ? '' : c.unidade, cv ? '' : c.fp, reserva, rendimento ?? '']);
    const antes = linhas.get(chave);
    linhas.set(chave, {
      chave, tipo, descricao: descricao.trim(), cv, reserva, ...(rendimento !== undefined && { rendimento }),
      quantidade: (antes?.quantidade ?? 0) + (semQuantidade.has(c.id) ? NaN : c.quantidade), kw: (antes?.kw ?? 0) + (semValor.has(c.id) ? NaN : potencia(c).kw),
    });
  }
  return [...linhas.values()];
}

// Que parcelas as cargas formam, mesmo com alguma por terminar. Só a identificação: nenhum número daqui serve.
export function estruturaDasParcelas(p: Projeto, quais: (c: Carga) => boolean = () => true): { id: string; descricao: string; fonte: string }[] {
  const cargas = [...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir].filter(quais)
    .map((c) => ({ ...c, quantidade: 1, potencia: 1, fp: 1, cv: undefined, rendimento: 1, ajuste: undefined }));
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

// Os avisos do projeto, dos quadros e dos circuitos; sem `alvoId`, é do projeto.
export function avisosDo(p: Projeto, r: ResultadoProjeto): { alvoId: string | null; mensagem: string }[] {
  // Só os da demanda que vale: com uma carga por terminar, os do que está gravado são de valores antigos.
  const { demanda } = r;
  const doProjeto = [
    ...(demanda?.avisos ?? []),
    ...(demanda?.parcelas.filter((x) => x.tabelaMudou)
      .map((x) => `${x.descricao || 'Carga específica'}: o fator da tabela mudou desde a alteração.`) ?? []),
  ];
  return [
    ...doProjeto.map((mensagem) => ({ alvoId: null, mensagem })),
    ...[...p.quadros, ...p.circuitos].flatMap(({ id }) => ((r.quadros[id] ?? r.circuitos[id])?.avisos ?? [])
      .map((mensagem) => ({ alvoId: id, mensagem }))),
  ];
}

export const NAO_VERIFICA = [
  'Curto-circuito e capacidade de interrupção dos disjuntores', 'Seletividade entre proteções (a curva é só registrada)',
  'Partida de motores', 'Proteção contra choques e escolha de dispositivo DR', 'Dimensionamento do eletroduto',
  'Harmônicas', 'Categoria de atendimento da concessionária',
];

// A memória como a tela e o relatório a mostram: a queda entre fase e neutro é dita no nome do passo.
// No alimentador, o comprimento máximo vem da meta de queda, que não reprova.
export function passosDaMemoria({ calculo }: Dimensionado, alimentador = false): Passo[] {
  const daQueda = ['Queda de tensão', 'Queda percentual', 'Tensão na carga'];
  return calculo.passos.map((p) => {
    if (calculo.faseNeutro && daQueda.includes(p.titulo)) return { ...p, titulo: `${p.titulo} (fase-neutro)` };
    if (alimentador && p.titulo === 'Comprimento máximo') return { ...p, titulo: `${p.titulo} pela meta de queda (só aviso)` };
    return p;
  });
}
