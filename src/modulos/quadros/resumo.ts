// O que a tela (e o relatório) mostra além do resultado do cálculo, para que nenhuma conta fique nela.
import { computado, formatar, formatarContraLimite, paraCampo, parComparado } from '../../nucleo/numeros';
import { distinguir } from '../../nucleo/nomes';
import type { Cabo, Passo } from '../../nucleo/tipos';
import { classeDaIsolacao } from '../ampacidade/calculo';
import { dicaDeAmpacidade } from '../ampacidade/dica';
import { TOLERANCIA } from '../queda-tensao/calculo';
import {
  circuitosAbaixo, QUEDA_TERMINAL, QUEDA_TOTAL, resultadoDoAlvo, type ResultadoCircuito, type ResultadoProjeto, type ResultadoQuadro, type ResultadoTrafo, type ResultadoTrecho,
} from './calculo';
import { reprovacoesDe, verificacoesDe } from './curto';
import { calcularDemanda, potenciaDaCarga } from './demanda';
import type { Dimensionado } from './dimensionamento';
import { chaveDoEletroduto } from './eletrodutos';
import {
  alvoDoGeral, alvoDoSecundario, alvoDoTrafo, alvosDoTrafo, cabosEmUso, chaveDeTexto, circuitosDoQuadro, donoDaTensao, geralDoQuadro, motivoDoRecomeco, nomeDoAlvo, nomeDoCircuito, nomeDoQuadro, nomeDoTrafo,
  ordemDosQuadros, reservasMinimas, tensaoDaCarga, tensoesDaEntrada, tensoesDoQuadro, trechosDoProjeto, type Circuito, type Projeto, type Quadro, type Trecho,
} from './projeto';
import { DO_PROJETO, DO_UNIFILAR, ESPERA_O_CAMPO, type Rascunhos } from './rascunhos';
import { SOBRECARGA } from './rede';
import { faltasDaCarga } from './sanear';
import { pedeRendimento, type Atividade, type Carga } from './tiposDeCarga';
import { entradaDoTrafo } from './trafoDoCircuito';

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
// A que a demanda recusa (sem potência válida, por exemplo) não tem potência em lugar nenhum: nunca vale 0. O fator
// alterado não conta aqui: não muda a potência.
const recusada = (c: Carga) => faltasDaCarga(c).length > 0
  || !calcularDemanda([{ ...c, reserva: false, ajuste: undefined }], 'escritorio', {}).ok;
const potencia = (c: Carga) => (recusada(c) ? { kw: NaN, kva: NaN } : potenciaDaCarga(c));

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

// A do quadro e do que está abaixo dele, sem as reservas. Com FPs diferentes, a potência aparente sai da soma vetorial:
// kW e kvar somados à parte. null: não há carga, ou alguma está incompleta.
export function potenciaDoQuadro(p: Projeto, quadroId: string, semValor = NENHUMA): { kw: number; kva: number; fp: number } | null {
  const ordem = ordemDosQuadros(p);
  if (!ordem) return null;
  const potencias = circuitosAbaixo(p, ordem, quadroId).flatMap((c) => c.cargas).filter((x) => !x.reserva)
    .map((x) => (semValor.has(x.id) ? { kw: NaN, kva: NaN } : potencia(x)));
  const kw = soma(potencias.map((x) => x.kw));
  const kva = Math.hypot(kw, soma(potencias.map((x) => Math.sqrt(Math.max(0, x.kva ** 2 - x.kw ** 2)))));
  return valida(kw, kva) ? { kw, kva, fp: kw / kva } : null;
}

export { geralDoQuadro, nomeDoAlvo, nomeDoCircuito, nomeDoQuadro };

const kwDe = (circuitos: Circuito[], semValor: ReadonlySet<string>) => soma(circuitos.flatMap((c) => c.cargas)
  .filter((x) => !x.reserva).map((x) => (semValor.has(x.id) ? NaN : potencia(x).kw)));

// A instalada dos circuitos do quadro e a com os dos quadros abaixo; NaN: há carga incompleta.
export function instaladaNoQuadro(p: Projeto, quadroId: string, semValor = NENHUMA): { propria: number; total: number } {
  return {
    propria: kwDe(p.circuitos.filter((c) => c.quadroId === quadroId), semValor),
    total: kwDe(circuitosAbaixo(p, ordemDosQuadros(p) ?? [], quadroId), semValor),
  };
}

// Por que o quadro não entra na demanda: nem nele nem abaixo dele há carga que conte. null: entra.
export function motivoForaDaDemanda(p: Projeto, quadroId: string): string | null {
  const cargas = circuitosAbaixo(p, ordemDosQuadros(p) ?? [], quadroId).flatMap((c) => c.cargas);
  if (cargas.some((x) => !x.reserva)) return null;
  return `${cargas.length ? 'só reserva' : 'sem carga'}: não entra na demanda`;
}

const soReserva = (c: Circuito) => c.cargas.length > 0 && c.cargas.every((x) => x.reserva);
// Na soma da folha, vale 0: o circuito só de reservas (o ainda sem carga está por fazer) e o quadro que a própria
// linha diz que não entra na demanda.
export function nadaASomar(p: Projeto, alvoId: string): boolean {
  const circuito = p.circuitos.find((c) => c.id === alvoId);
  return circuito ? soReserva(circuito) : motivoForaDaDemanda(p, alvoId) !== null;
}

// Os nomes como se distinguem na tela: “QD1”, “QD1 (2)”.
export function nomesDosQuadros(p: Projeto): Map<string, string> {
  const ordem = ordemDosQuadros(p) ?? p.quadros;
  const nomes = distinguir(ordem.map(nomeDoQuadro));
  return new Map(ordem.map((q, i) => [q.id, nomes[i]]));
}

// Cada quadro depois do pai, com o nível dele na árvore.
export function quadrosPorNivel(p: Projeto): { quadro: Quadro; nivel: number }[] {
  const niveis = new Map<string, number>();
  return (ordemDosQuadros(p) ?? p.quadros).map((quadro) => {
    const nivel = quadro.paiId === null ? 0 : (niveis.get(quadro.paiId) ?? 0) + 1;
    niveis.set(quadro.id, nivel);
    return { quadro, nivel };
  });
}

export const cargaImpede = (c: Carga, semValor: ReadonlySet<string>) =>
  !c.reserva && (semValor.has(c.id) || recusada(c) || !calcularDemanda([c], 'escritorio', {}).ok); // a atividade não muda o que se recusa

// Os circuitos com carga que impede o cálculo da demanda: incompleta, ou com um campo por terminar.
export function cargasQueImpedem(p: Projeto, rascunhos: Rascunhos, circuitos: Circuito[]): { alvoId: string; nome: string }[] {
  const semValor = cargasPorTerminar(rascunhos);
  return circuitos.filter((c) => c.cargas.some((x) => cargaImpede(x, semValor))).map((c) => ({ alvoId: c.id, nome: nomeDoAlvo(p, c.id) }));
}

export type LinhaDaRelacao = {
  chave: string; tipo: Carga['tipo']; descricao: string; cv?: string; reserva: boolean;
  rendimento?: number | null; // só do motor sem cv
  quantidade: number; kw: number; // instalada; NaN: carga incompleta
};

export const textoDoRendimento = ({ rendimento }: Pick<LinhaDaRelacao, 'rendimento'>) => (rendimento === undefined ? ''
  : `(rendimento ${rendimento === null || !Number.isFinite(rendimento) ? 'por informar' : paraCampo(rendimento)})`);

// Cargas iguais, dos circuitos e das a distribuir, numa linha só.
export function relacaoDeCarga(p: Projeto, semValor = NENHUMA, semQuantidade = NENHUMA, semRendimento = NENHUMA): LinhaDaRelacao[] {
  const linhas = new Map<string, LinhaDaRelacao>();
  for (const c of [...p.circuitos.flatMap((x) => x.cargas), ...p.aDistribuir]) {
    const { tipo, descricao, cv, reserva } = c;
    const rendimento = pedeRendimento(c) ? (semRendimento.has(c.id) ? null : c.rendimento ?? null) : undefined;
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

// O quadro cuja queda acumulada passa do total admitido: não atende, mesmo com o alimentador dimensionado.
type ComOrigem = Pick<Projeto, 'origem'>;
export const quedaAcimaDoTotal = (p: ComOrigem, r: { quedaAcumuladaPct: number }) => r.quedaAcumuladaPct > QUEDA_TOTAL[p.origem] * (1 + 1e-9);
const sobrecarregado = (r: ResultadoTrafo) => r.pendencias.some((m) => m.startsWith(SOBRECARGA));
// O transformador é reprovado pela sobrecarga ou pela queda até a saída dele, que o trecho depois só aumentaria.
const reprovado = (p: ComOrigem, r: ResultadoTrecho | ResultadoTrafo) => ('dimensionado' in r
  ? r.dimensionado?.atende === false || quedaAcimaDoTotal(p, r) || reprovacoesDe(r.curto).length > 0 : sobrecarregado(r) || quedaAcimaDoTotal(p, r));

// Pendência que não é a própria reprovação: falta um dado, e o resultado está incompleto.
const faltaDado = (r: ResultadoTrecho | ResultadoTrafo, mensagem: string) => ('dimensionado' in r
  ? !r.dimensionado?.pendencias.includes(mensagem) && !mensagem.startsWith('Queda acumulada de ') && !reprovacoesDe(r.curto).includes(mensagem)
  : !mensagem.startsWith(SOBRECARGA));

// A mesma regra na tela e no relatório.
function situacaoDe(p: ComOrigem, trechos: (ResultadoTrecho | ResultadoTrafo)[], dimensionado: Dimensionado | null): Situacao {
  if (trechos.some((t) => reprovado(p, t))) {
    const incompleto = trechos.some((t) => t.pendencias.some((m) => faltaDado(t, m)));
    return { classe: 'nao-atende', texto: incompleto ? 'NÃO ATENDE, COM PENDÊNCIAS' : 'NÃO ATENDE' };
  }
  // A mesma espera em vários trechos conta uma vez, como na lista do projeto.
  // Num circuito, a espera por um campo dele mesmo não conta além do próprio campo.
  const todas = trechos.flatMap((t) => (trechos.length > 1 && 'repetida' in t && t.repetida
    ? t.pendencias.filter((m) => m !== t.repetida) : t.pendencias));
  const esperas = todas.filter((m) => m.startsWith(ESPERA_O_CAMPO));
  const pendencias = [...todas.filter((m) => !m.startsWith(ESPERA_O_CAMPO)), ...new Set(esperas)];
  if (pendencias.length) {
    return { classe: 'pendente', texto: pendencias.length === 1 ? '1 pendência' : `${pendencias.length} pendências` };
  }
  // O que ficou pendente no curto já está nas pendências; se faltasse, ainda assim não sairia ATENDE.
  if (trechos.some((t) => 'curto' in t && verificacoesDe(t.curto).some((v) => v.classe !== 'atende'))) return { classe: 'pendente', texto: '1 pendência' };
  return dimensionado ? { classe: 'atende', texto: 'ATENDE' } : { classe: 'sem', texto: '–' };
}

export const situacaoDoTrecho = (p: ComOrigem, r: ResultadoTrecho): Situacao => situacaoDe(p, [r], r.dimensionado);

// O transformador, no desenho e no relatório; `donoId`: o quadro ou o circuito dele. ATENDE sem ressalva só com o quadro
// ou o circuito inteiro em ordem; e a queda até a saída dele acima do total reprova. Recomeçando no secundário a saída
// conta do zero, e o limite vale até o primário, no trecho que chega a ele.
export function situacaoDoTransformador(p: Projeto, r: ResultadoProjeto, donoId: string, rascunhos: Rascunhos): Situacao {
  const doCircuito = r.circuitos[donoId];
  const trafo = (doCircuito ?? r.quadros[donoId]).trafo!;
  const s = situacaoDe(p, [trafo], null);
  if (sobrecarregado(trafo)) return s;
  const total = QUEDA_TOTAL[p.origem];
  if (quedaAcimaDoTotal(p, trafo)) {
    const par = parComparado(trafo.quedaAcumuladaPct, total, TOLERANCIA);
    return { classe: 'nao-atende', texto: `NÃO ATENDE: queda acumulada de ${par.a}% na saída, acima do total de ${formatar(total, 0)}%` };
  }
  if (s.classe !== 'sem') return s;
  if (rascunhos[alvoDoTrafo(donoId)]) return { classe: 'pendente', texto: 'PENDENTE' };
  if (!(trafo.carregamentoPct > 0)) return s;
  const conjunto = doCircuito ? situacaoDoCircuito(p, doCircuito) : situacaoDoQuadro(p, r, donoId);
  return { classe: 'atende', texto: conjunto.classe === 'atende' ? 'ATENDE' : 'ATENDE (só a potência)' };
}

// O alimentador inteiro de um quadro, ou o circuito inteiro: com transformador, os dois trechos e ele. Nunca ATENDE só
// pelo primeiro.
type Alimentador = ResultadoQuadro | ResultadoCircuito;
const partesDe = (r: Alimentador) => [r, r.trafo ?? [], r.secundario ?? []].flat();
export const situacaoDoAlimentador = (p: ComOrigem, r: ResultadoQuadro): Situacao => situacaoDe(p, partesDe(r), r.dimensionado);
export const situacaoDoCircuito = (p: ComOrigem, r: ResultadoCircuito): Situacao => situacaoDe(p, partesDe(r), r.dimensionado);

// Um trecho no alimentador ou circuito em que há mais que ele: o ATENDE dele não vale pelo conjunto, e diz isso.
export function situacaoNoAlimentador(p: ComOrigem, alimentador: Alimentador, trecho: ResultadoTrecho): Situacao {
  const s = situacaoDoTrecho(p, trecho);
  return alimentador.trafo && s.classe === 'atende' && situacaoDe(p, partesDe(alimentador), alimentador.dimensionado).classe !== 'atende'
    ? { ...s, texto: 'ATENDE (só este trecho)' } : s;
}

// A reprovação pela queda é do circuito e sai uma vez só: o trecho reprovado sem texto próprio mostra o dele.
export function motivoDoConjunto(circuito: ResultadoCircuito, trecho: ResultadoTrecho): string[] {
  if (trecho.dimensionado?.atende !== false || trecho.pendencias.length) return [];
  const dele = [...circuito.pendencias, ...(circuito.trafo?.pendencias ?? [])];
  return dele.length ? dele : ['Reprovado pelo conjunto do circuito: veja os outros trechos.'];
}

// A soma das quedas de um circuito com transformador e o limite que o cálculo aplicou a ela, como se escrevem na tela, na
// folha e no Word. Menor que o do circuito terminal, diz de onde vem.
export function limiteDoConjunto(p: ComOrigem, r: ResultadoCircuito, total: number | undefined) {
  const pct = Math.max(0, r.limiteDoConjuntoPct ?? QUEDA_TERMINAL);
  const reduzido = pct < QUEDA_TERMINAL * (1 - TOLERANCIA);
  const par = reduzido && total !== undefined ? parComparado(total, pct, TOLERANCIA) : null;
  const numero = par?.b ?? formatar(pct, 2);
  const doTotal = `${formatar(QUEDA_TOTAL[p.origem], 0)}% do total`;
  return {
    pct,
    numero, // sem o “%”, para a coluna do limite
    total: total === undefined ? '–' : par?.a ?? formatarContraLimite(total, QUEDA_TERMINAL),
    texto: reduzido ? `limite ${numero}%: ${pct > 0 ? `o que sobra dos ${doTotal}` : `não sobra nada dos ${doTotal}`}`
      : `limite ${QUEDA_TERMINAL}%`,
  };
}

// Com seção ou disjuntor por terminar num trecho do circuito com transformador, a queda do conjunto também não se sabe.
export const trechoPorAcabar = (rascunhos: Rascunhos, id: string) => [id, alvoDoSecundario(id)]
  .some((alvo) => rascunhos[alvo]?.secao !== undefined || rascunhos[alvo]?.disjuntor !== undefined);

// As tensões de linha antes e depois do transformador de um circuito: “380 V”; “– V” enquanto falta ou está por
// terminar. No monofásico, a que há entre os dois condutores dele.
export function tensoesDoCircuito(p: Projeto, c: Circuito, rascunhos: Rascunhos): { antes: string; depois: string } {
  const quadro = doBarramento(p, c.quadroId, rascunhos);
  const monofasico = c.transformador!.ligacao === 'monofasico' && (c.fases.length === 1 || c.fases.length === 2);
  const entrada = quadro && monofasico ? entradaDoTrafo(c, quadro) : quadro;
  const porTerminar = tensaoPorTerminar(rascunhos, c);
  return { antes: `${linhaDe(entrada)} V`, depois: `${linhaDe(porTerminar ? null : tensaoDaCarga(p, c))} V` };
}

// “via TR1, 15 kVA, 380 V para 220 V”, na linha da tabela e no cartão do circuito.
export function viaDoTrafo(p: Projeto, c: Circuito, rascunhos: Rascunhos): string {
  const { nome, potencia } = c.transformador!;
  const { antes, depois } = tensoesDoCircuito(p, c, rascunhos);
  const kva = potencia === null || rascunhos[alvoDoTrafo(c.id)]?.potencia !== undefined ? '–' : paraCampo(potencia);
  return `via ${nome.trim() || 'transformador'}, ${kva} kVA, ${antes} para ${depois}`;
}

// Do secundário do transformador que dá a tensão (sem ele, a do projeto) há texto por terminar: não se mostra a antiga.
function tensaoPorTerminar(rascunhos: Rascunhos, dono: { id: string } | null | undefined): boolean {
  const campos = rascunhos[dono ? alvoDoTrafo(dono.id) : DO_PROJETO];
  return campos?.tensaoLinha !== undefined || campos?.tensaoFase !== undefined;
}
const doBarramento = (p: Projeto, quadroId: string, rascunhos: Rascunhos) =>
  (tensaoPorTerminar(rascunhos, donoDaTensao(p, quadroId)) ? null : tensoesDoQuadro(p, quadroId));

// A tensão de linha de um lado do transformador, no título dele: “380 V”; “– V” enquanto falta.
export function tensaoDaEntrada(p: Projeto, quadroId: string, rascunhos: Rascunhos): string {
  const paiId = p.quadros.find((q) => q.id === quadroId)?.paiId;
  const porTerminar = tensaoPorTerminar(rascunhos, paiId ? donoDaTensao(p, paiId) : null);
  return `${linhaDe(porTerminar ? null : tensoesDaEntrada(p, quadroId))} V`;
}
export const tensaoDoBarramento = (p: Projeto, quadroId: string, rascunhos: Rascunhos) => `${linhaDe(doBarramento(p, quadroId, rascunhos))} V`;
const linhaDe = (t: { linha: number } | null) => (t ? paraCampo(t.linha) : '–');

// O que vai ao lado do nome de cada quadro: a tensão do barramento, só quando o projeto tem mais de uma.
export function tensoesAoLado(p: Projeto, rascunhos: Rascunhos): (quadroId: string) => string {
  // Sem transformador há uma tensão só, mesmo com a do projeto por terminar.
  if (!p.quadros.some((q) => q.transformador)) return () => '';
  const par = (linha: number, fase: number) => `${paraCampo(linha)}/${paraCampo(fase)} V`;
  const deCada = new Map(p.quadros.map((q) => {
    const t = doBarramento(p, q.id, rascunhos);
    return [q.id, t ? par(t.linha, t.fase) : '– V'];
  }));
  const varias = new Set([...deCada.values(), par(p.tensaoLinha, p.tensaoFase)]).size > 1;
  return (quadroId) => (varias ? ` · ${deCada.get(quadroId)}` : '');
}

// O disjuntor geral, que só o curto verifica, na forma de um trecho: reprova ou deixa pendente o quadro, e não o alimentador.
const doGeral = ({ curtoDoGeral: curto }: ResultadoQuadro): ResultadoTrecho[] => (curto ? [{
  ib: 0, circuitosNoEletroduto: 0, quedaPct: 0, quedaAcumuladaPct: 0, dimensionado: null, avisos: [], curto,
  pendencias: verificacoesDe(curto).filter((v) => v.classe !== 'atende').map((v) => v.texto),
}] : []);

// O alimentador, os circuitos do quadro e tudo o que está abaixo dele: um quadro não atende, nem está sem pendência,
// enquanto algo nele ou abaixo não está. `onde`: o problema não é do alimentador, que sozinho atende.
export function situacaoDoQuadro(p: Projeto, r: ResultadoProjeto, quadroId: string): Situacao & { onde: 'no quadro' | null } {
  const { quadros, circuitos } = subarvore(p, quadroId); // o próprio quadro vem primeiro
  const doQuadro = r.quadros[quadroId];
  const trechos = [
    ...quadros.flatMap((id) => [...partesDe(r.quadros[id]), ...doGeral(r.quadros[id])]), ...circuitos.flatMap((id) => partesDe(r.circuitos[id])),
  ];
  const situacao = situacaoDe(p, trechos, doQuadro.dimensionado);
  const ruim = situacao.classe === 'nao-atende' || situacao.classe === 'pendente';
  return { ...situacao, onde: ruim && situacaoDoAlimentador(p, doQuadro).classe === 'atende' ? 'no quadro' : null };
}

// Como os números de um trecho se escrevem, no relatório e no unifilar. “–” é o que não foi calculado.
export const casas = (v: number, n = 2) => (Number.isFinite(v) && v > 0 ? formatar(v, n) : '–');
export const limiteDoTrecho = (r: ResultadoTrecho) => r.dimensionado?.calculo.passos.find((x) => x.titulo === 'Queda percentual')?.limite;

export function quedaDoTrecho(r: ResultadoTrecho): string {
  if (!r.dimensionado) return '–';
  const limite = limiteDoTrecho(r);
  const valor = Math.abs(r.quedaPct);
  return limite === undefined ? formatar(valor, 2) : formatarContraLimite(valor, limite);
}

export const acumulada = (p: ComOrigem, r: ResultadoTrecho) =>
  (r.quedaAcumuladaPct ? formatarContraLimite(r.quedaAcumuladaPct, QUEDA_TOTAL[p.origem]) : '–');

// Com condutores em paralelo, a seção vai com o número deles.
export const porFase = (t: Trecho, secao: number) => `${t.condutoresPorFase > 1 ? `${t.condutoresPorFase}×` : ''}${paraCampo(secao)}`;

export const correnteDe = (r: ResultadoTrecho) => (r.dimensionado ? formatarContraLimite(r.ib, r.dimensionado.in) : casas(r.ib));

export type SituacaoDoProjeto = {
  texto: 'ATENDE' | 'NÃO ATENDE' | 'COM PENDÊNCIAS' | 'NÃO ATENDE, COM PENDÊNCIAS' | 'SEM RESULTADO';
  naoAtendem: string[]; // ids
};

export function situacaoDoProjeto(p: Projeto, r: ResultadoProjeto): SituacaoDoProjeto {
  const reprovados = [...p.quadros, ...p.circuitos].flatMap(({ id }) => [id, ...alvosDoTrafo(id)]).filter((id) => {
    const resultado = resultadoDoAlvo(p, r, id);
    return resultado && reprovado(p, resultado);
  }).concat(p.quadros.filter((q) => reprovacoesDe(r.quadros[q.id]?.curtoDoGeral).length).map((q) => alvoDoGeral(q.id)));
  // A queda reprova o circuito inteiro e é dita uma vez: o que é dele e não tem motivo próprio não se repete na lista.
  const repetidos = p.circuitos.filter((c) => c.transformador && reprovados.includes(c.id))
    .flatMap((c) => alvosDoTrafo(c.id).filter((id) => !resultadoDoAlvo(p, r, id)?.pendencias.length));
  const naoAtendem = reprovados.filter((id) => !repetidos.includes(id));
  const incompleto = r.pendencias.some(({ alvoId, mensagem }) => {
    if (alvoId === null || !naoAtendem.includes(alvoId)) return true;
    const resultado = resultadoDoAlvo(p, r, alvoId);
    return resultado ? faltaDado(resultado, mensagem) : !reprovacoesDe(r.curto?.linhas[alvoId]).includes(mensagem);
  });
  const texto = naoAtendem.length ? (incompleto ? 'NÃO ATENDE, COM PENDÊNCIAS' : 'NÃO ATENDE')
    : r.pendencias.length ? 'COM PENDÊNCIAS' : r.atende ? 'ATENDE' : 'SEM RESULTADO';
  return { texto, naoAtendem };
}

export function avisoDoGeral(q: Quadro, r: ResultadoProjeto): string | null {
  const t = r.quadros[q.id];
  const corrente = t && geralDoQuadro(q, t)?.corrente;
  if (corrente == null || !(t.ib > corrente * (1 + TOLERANCIA))) return null;
  return `Disjuntor geral de ${paraCampo(corrente)} A menor que a corrente do quadro, de ${formatarContraLimite(t.ib, corrente)} A.`;
}

// A dica do campo Seção, para a seção em uso; undefined: ainda sem seção. Os cabos de cada família e os eletrodutos
// com isolação de 70 °C se levantam uma vez por projeto, para as linhas de um quadro grande não os refazerem.
export function dicasDeSecao(p: Projeto) {
  const familias = new Map<string, Cabo | undefined>();
  const caboDe = (t: Trecho) => {
    const chave = JSON.stringify([t.origemCabo, t.arranjo]);
    if (!familias.has(chave)) familias.set(chave, cabosEmUso([t], p.cabos)[0]);
    return familias.get(chave);
  };
  // Vale a menor isolação: a do cabo, a escolhida e a de quem divide o eletroduto (como no cálculo).
  const de70 = (t: Trecho) => t.instalacao?.classe === 70 || classeDaIsolacao(caboDe(t)?.isolacao ?? '') === 70;
  let gruposDe70: Set<string> | undefined;
  const noGrupoDe70 = (grupo: string) => (gruposDe70 ??= new Set(
    trechosDoProjeto(p).filter(de70).map((t) => chaveDoEletroduto(t.eletroduto)),
  )).has(grupo);

  return (t: Trecho, r: ResultadoTrecho, carregados: 2 | 3 | 4): string | undefined => {
    const secao = t.secao ?? r.dimensionado?.secao;
    if (secao === undefined) return undefined;
    const cabo = caboDe(t);
    if (!cabo) return '–';
    const grupo = chaveDoEletroduto(t.eletroduto);
    const classe = de70(t) || (grupo && noGrupoDe70(grupo)) ? 70 : t.instalacao?.classe === 90 ? 90 : null;
    return dicaDeAmpacidade({
      material: cabo.material, isolacao: cabo.isolacao, classe, carregados, secao, paralelos: t.condutoresPorFase, iz: r.dimensionado?.iz,
    });
  };
}

// Do desenho, e não do cálculo: não é pendência nem muda a situação. O valor antigo de um campo por terminar não avisa.
export function avisoDoBarramento(q: Quadro, r: ResultadoProjeto, rascunhos: Rascunhos = {}): string | null {
  const { id, paiId, unifilar, transformador: trafo } = q;
  const barramento = unifilar?.barramento ?? null;
  const t = r.quadros[id];
  // Com o geral na entrada, é ele que protege o barramento; sem ele, o do alimentador; com transformador, o do trecho 2.
  const geral = t && geralDoQuadro(q, t);
  const disjuntor = geral ? geral.corrente : (trafo ? t?.secundario : t)?.dimensionado?.in;
  if (barramento === null || disjuntor == null || barramento >= disjuntor) return null;
  if (rascunhos[id]?.[`${DO_UNIFILAR}barramento`] !== undefined) return null;
  const qual = trafo ? 'depois do transformador,' : paiId === null || geral ? 'geral' : 'do alimentador,';
  return `Barramento de ${paraCampo(barramento)} A menor que o disjuntor ${qual} de ${paraCampo(disjuntor)} A.`;
}

// Os espaços de reserva do desenho: os informados ou, em branco, o mínimo.
export const espacosDeReserva = (p: Projeto, q: Quadro) => q.unifilar?.reservas ?? reservasMinimas(circuitosDoQuadro(p, q.id));

// Também do desenho. Em branco vale o mínimo, e não há o que avisar.
export function avisoDasReservas(p: Projeto, q: Quadro, rascunhos: Rascunhos = {}): string | null {
  const quantas = espacosDeReserva(p, q);
  const minimo = reservasMinimas(circuitosDoQuadro(p, q.id));
  if (quantas >= minimo || rascunhos[q.id]?.[`${DO_UNIFILAR}reservas`] !== undefined) return null;
  return `Espaços de reserva: ${paraCampo(quantas)}, abaixo do mínimo de ${minimo} da NBR 5410, Tabela 59.`;
}

export const isolacaoDoCabo = (p: Projeto, t: Trecho) =>
  p.cabos.find((x) => chaveDeTexto(x.origem) === chaveDeTexto(t.origemCabo))?.isolacao.trim() ?? '';

// Os quadros ligados direto neste, já em texto, como ele os mostra entre as saídas: os números são os do alimentador.
export function linhasDosQuadrosAbaixo(p: Projeto, r: ResultadoProjeto, quadroId: string, rascunhos: Rascunhos) {
  const semValor = cargasPorTerminar(rascunhos);
  const nomes = nomesDosQuadros(p);
  return p.quadros.filter((q) => q.paiId === quadroId).map((q) => {
    const t = r.quadros[q.id];
    const d = t.dimensionado;
    const { comprimento, eletroduto } = q.alimentador;
    const instalada = potenciaDoQuadro(p, q.id, semValor);
    return {
      id: q.id, nome: nomes.get(q.id)!, motivo: motivoForaDaDemanda(p, q.id),
      // Com transformador, os números da linha são do primário, na tensão deste quadro de cima.
      antes: q.transformador ? `antes do ${nomeDoTrafo(q)} (${tensaoDaEntrada(p, q.id, rascunhos)})` : null,
      potencia: instalada && { w: instalada.kw * 1000, fp: instalada.fp },
      comprimento: comprimento === null || rascunhos[q.id]?.comprimento !== undefined ? '–' : paraCampo(comprimento),
      eletroduto: eletroduto.trim(),
      ib: t.ib > 0 ? `${correnteDe(t)} A` : '–',
      secao: d ? porFase(q.alimentador, d.secao) : '–',
      disjuntor: d?.in,
      neutro: d?.neutro == null ? '–' : porFase(q.alimentador, d.neutro),
      terra: d ? porFase(q.alimentador, d.terra) : '–',
      queda: d ? `${quedaDoTrecho(t)}%` : '–',
      acumulada: d && t.quedaAcumuladaPct ? `${acumulada(p, t)}%${q.transformador ? ' no primário' : ''}` : '–',
      faseNeutro: d?.calculo.faseNeutro ?? false,
      // Com a origem de cada uma: a mesma mensagem nos dois trechos são duas coisas a corrigir.
      pendencias: [
        ...t.pendencias,
        ...(t.trafo?.pendencias ?? []).map((m) => `T${nomeDoTrafo(q).slice(1)}: ${m}`),
        ...(t.secundario?.pendencias ?? []).map((m) => `Depois do transformador: ${m}`),
        ...doGeral(t).flatMap((x) => x.pendencias).map((m) => `Disjuntor geral: ${m}`),
      ],
      ...(({ classe, texto, onde }) => ({ classe, situacao: texto, onde }))(situacaoDoQuadro(p, r, q.id)),
    };
  });
}

// Nas listas de pendências e avisos: com transformador, o que é do resultado do alimentador do quadro e o cálculo não
// separa como do quadro inteiro é do trecho 1. O do barramento e o do unifilar também são do quadro.
export function ladoNaLista(p: Projeto, r: ResultadoProjeto, alvoId: string | null, mensagem: string): string {
  const t = p.quadros.some((q) => q.id === alvoId && q.transformador) ? r.quadros[alvoId!] : undefined;
  const doTrecho = t && !t.doQuadroTodo?.includes(mensagem) && (t.pendencias.includes(mensagem) || t.avisos.includes(mensagem));
  return doTrecho ? ', antes do transformador' : '';
}

// Os avisos do projeto, dos quadros e dos circuitos; sem `alvoId`, é do projeto.
export function avisosDo(p: Projeto, r: ResultadoProjeto, rascunhos: Rascunhos = {}): { alvoId: string | null; mensagem: string }[] {
  // Só os da demanda que vale: com uma carga por terminar, os do que está gravado são de valores antigos.
  const { demanda } = r;
  const doProjeto = [
    ...(demanda?.avisos ?? []),
    ...(demanda?.parcelas.filter((x) => x.tabelaMudou)
      .map((x) => `${x.descricao || 'Carga específica'}: o fator da tabela mudou desde a alteração.`) ?? []),
    ...(r.curto?.avisos ?? []),
  ];
  return [
    ...doProjeto.map((mensagem) => ({ alvoId: null, mensagem })),
    ...[...p.quadros, ...p.circuitos].flatMap(({ id, transformador: trafo }) => (trafo ? [id, ...alvosDoTrafo(id)] : [id]))
      .flatMap((id) => (resultadoDoAlvo(p, r, id)?.avisos ?? []).map((mensagem) => ({ alvoId: id, mensagem }))),
    ...Object.entries(r.curto?.linhas ?? {}).flatMap(([alvoId, x]) => x.avisos.map((mensagem) => ({ alvoId, mensagem }))),
    ...p.quadros.flatMap((q) => [avisoDoGeral(q, r), avisoDoBarramento(q, r, rascunhos), avisoDasReservas(p, q, rascunhos)]
      .flatMap((mensagem) => (mensagem ? [{ alvoId: q.id, mensagem }] : []))),
  ];
}

// Estudo da 0.3.0 com fator alterado na instalação: ali ele também valia nos alimentadores, e o usuário ainda não foi avisado.
export const fatoresSairamDosQuadros = (p: Projeto) => !p.fatoresSoNoTotal && Object.values(p.ajustes).some(Boolean);

// Vai junto de toda situação de alimentador que a tela e o relatório mostram.
export function notaADistribuir(p: Projeto): string | null {
  const n = p.aDistribuir.length;
  if (!n) return null;
  const [ha, as] = n === 1 ? ['uma carga', 'a'] : [`${n} cargas`, 'as'];
  return `Atenção: há ${ha} a distribuir; os alimentadores ainda não ${as} incluem, e a situação deles não ${as} considera.`;
}

export const PREMISSAS_DO_CALCULO = [
  'A queda no alimentador é a da tensão mais prejudicada, entre fases ou entre fase e neutro, com o ângulo de cada carga. '
    + 'Considera a demanda provável e cada circuito ligado sozinho. Não considera vários circuitos de uma mesma fase, todos ou '
    + 'só parte deles, ligados com as outras fases desligadas: nesse caso, num quadro equilibrado, a queda pode chegar a cerca '
    + 'do dobro da mostrada, ou do triplo com o neutro reduzido à metade.',
  'A seção automática de um alimentador sai da capacidade e da proteção; a queda só a aumenta para a acumulada não chegar ao '
    + 'total desde a origem. A meta de queda dele, a parte do total que não é do circuito, só gera aviso. O que se exige é o '
    + 'limite do circuito terminal e o total.',
  'Circuito de três fases: carga equilibrada entre as três fases.',
  'Circuito de duas fases com neutro: a queda do próprio circuito supõe as cargas ligadas entre fase e neutro, metade em cada '
    + 'fase; com fatores de potência diferentes, vale a pior das duas somas: a das potências aparentes, com o fator de potência '
    + 'médio, ou a feita com os ângulos. A corrente de projeto supõe a carga ligada entre as duas fases, que é a maior. No '
    + 'alimentador, a queda usa a pior das duas ligações: entre as fases ou metade entre cada fase e o neutro.',
  'Motor sem a potência em cv: a potência informada é a do eixo, e a elétrica é ela dividida pelo rendimento.',
];

export const NAO_VERIFICA = [
  'Curto-circuito e capacidade de interrupção dos disjuntores', 'Seletividade entre proteções (a curva é só registrada)',
  'Partida de motores', 'Proteção contra choques e escolha de dispositivo DR', 'Dimensionamento do eletroduto',
  'Harmônicas', 'Categoria de atendimento da concessionária',
];

// Recomeçando no secundário, o total de um alimentador abaixo de um transformador não se conta desde a origem.
export const premissasDoCalculo = (p: Projeto): string[] => (motivoDoRecomeco(p)
  ? PREMISSAS_DO_CALCULO.map((t) => t.replace('total desde a origem', 'total desde a origem ou, abaixo de um transformador, desde o secundário dele'))
  : PREMISSAS_DO_CALCULO);

// A memória como a tela e o relatório a mostram: a queda entre fase e neutro é dita no nome do passo.
// No alimentador, o comprimento máximo sairia da meta de queda, que não reprova: não se mostra.
// `parte`: com transformador antes da carga, o trecho 1 chega a ele e não à carga; o trecho 2 não repete a tensão.
export function passosDaMemoria({ calculo }: Dimensionado, alimentador = false, parte?: 'antes' | 'depois'): Passo[] {
  const daQueda = ['Queda de tensão', 'Queda percentual', 'Tensão na carga'];
  return calculo.passos.filter((p) => (!alimentador || p.titulo !== 'Comprimento máximo') && !(parte === 'depois' && p.titulo === 'Tensão na carga'))
    .map((p) => {
      const titulo = parte === 'antes' && p.titulo === 'Tensão na carga' ? 'Tensão na chegada ao transformador' : p.titulo;
      return calculo.faseNeutro && daQueda.includes(p.titulo) ? { ...p, titulo: `${titulo} (fase-neutro)` }
        : titulo === p.titulo ? p : { ...p, titulo };
    });
}

// A potência elétrica dos motores que não vêm da tabela, antes dos passos do dimensionamento.
export const passosDosMotores = (c: Circuito): Passo[] => c.cargas.filter((x) => !x.reserva && pedeRendimento(x)).map((x) => {
  const { kw, kva } = potencia(x);
  const [P, unidade, valor] = x.unidade === 'W' ? ['P', 'W', kw * 1000] as const : ['S', 'VA', kva * 1000] as const;
  return {
    titulo: `Potência elétrica: ${x.descricao.trim() || 'motor'}`, formula: `${P}el = n · ${P} / η`,
    substituicao: `${P}el = ${paraCampo(x.quantidade)} · ${computado(x.potencia)} / ${paraCampo(x.rendimento!)}`, valor, unidade,
    referencia: 'n: quantidade; η: rendimento informado (1 quando a potência já é a elétrica absorvida)',
  };
});
