// Sugestão de fases para equilibrar um quadro. Nada muda sem o usuário aceitar.
import {
  calcularProjeto, circuitosAbaixo, correnteDoCircuito, demandaDoQuadro, desequilibrio, fasesValidas,
} from './calculo';
import { ordemDosQuadros, tensoesDoQuadro, type Circuito, type Fase, type Projeto, type Quadro } from './projeto';
import { errosDoTrafo, maiorCorrente, parcelaDoCircuito, parcelasDoQuadro } from './rede';
import { sanear } from './sanear';
import { errosDoTrafoDaCarga } from './trafoDoCircuito';
import { correntesPorLinha } from './transformador';

export type Equilibrio = { correntePorFase: Record<Fase, number>; desequilibrioPct: number };
export type Proposta = {
  mudancas: { circuito: Circuito; de: Fase[]; para: Fase[] }[];
  antes: Equilibrio;
  depois: Equilibrio;
};
export const comFases = (p: Projeto, fases: Record<string, Fase[]>): Projeto => ({
  ...p, circuitos: p.circuitos.map((c) => (Object.hasOwn(fases, c.id) ? { ...c, fases: fases[c.id] } : c)),
});

// A sugestão com o antes e o depois. null: não há corrente calculada, ou falta fase em algum circuito.
export function proporFases(p: Projeto, quadroId: string): Proposta | null {
  const ordem = ordemDosQuadros(p);
  const medir = (projeto: Projeto) => calcularProjeto(projeto).quadros[quadroId];
  const antes = medir(p);
  if (!ordem || !antes || !(antes.ib > 0) || !circuitosAbaixo(p, ordem, quadroId).every((c) => fasesValidas(c.fases))) return null;
  const sugeridas = sugerirFases(p, quadroId);
  const texto = (fases: Fase[]) => [...fases].sort().join('');
  const mudancas = p.circuitos.filter((c) => Object.hasOwn(sugeridas, c.id) && texto(c.fases) !== texto(sugeridas[c.id]))
    .map((c) => ({ circuito: c, de: c.fases, para: sugeridas[c.id] }));
  const so = ({ correntePorFase, desequilibrioPct }: Equilibrio) => ({ correntePorFase, desequilibrioPct });
  return { mudancas, antes: so(antes), depois: so(medir(comFases(p, sugeridas))) };
}

// O quadro de um transformador com dado por corrigir, neste ou abaixo: sem ele não se conhece a corrente daqui.
export function trafoIncompleto(p: Projeto, quadroId: string): Quadro | undefined {
  const abaixo = new Set([quadroId]);
  for (const q of ordemDosQuadros(p) ?? []) if (q.paiId !== null && abaixo.has(q.paiId)) abaixo.add(q.id);
  return p.quadros.find((q) => abaixo.has(q.id) && q.transformador && errosDoTrafo(q.transformador).length);
}

// O mesmo com o de um circuito, neste quadro ou abaixo dele.
export function circuitoComTrafoIncompleto(p: Projeto, quadroId: string): Circuito | undefined {
  return circuitosAbaixo(p, ordemDosQuadros(p) ?? [], quadroId).find((c) => errosDoTrafoDaCarga(c).length);
}

// id de cada circuito do quadro → fases. Os quadros abaixo ficam como estão.
export function sugerirFases(recebido: Projeto, quadroId: string): Record<string, Fase[]> {
  const { projeto: p } = sanear(recebido);
  const proprios = p.circuitos.filter((c) => c.quadroId === quadroId);
  const atuais = Object.fromEntries(proprios.map((c) => [c.id, [...c.fases]]));
  const ordem = ordemDosQuadros(p);
  const quadro = p.quadros.find((q) => q.id === quadroId);
  if (!ordem || !quadro) return atuais;
  const todos = circuitosAbaixo(p, ordem, quadroId);
  const saida = demandaDoQuadro(p, quadro, todos);
  if (!saida.ok || !todos.every((c) => fasesValidas(c.fases)) || !tensoesDoQuadro(p, quadroId)) return atuais;
  if (trafoIncompleto(p, quadroId) || circuitoComTrafoIncompleto(p, quadroId)) return atuais;

  const parcelas = todos.map((c) => ({
    circuito: c, ib: correnteDoCircuito(p, c),
    // Com transformador no circuito, também as perdas dele.
    corrente: c.transformador ? maiorCorrente(correntesPorLinha([parcelaDoCircuito(p, c, saida.fatorPorCarga)], true))
      : correnteDoCircuito(p, c, saida.fatorPorCarga),
  }));
  const muda = ({ circuito: c }: (typeof parcelas)[number]) => c.quadroId === quadroId && c.fases.length < 3;
  // O que vem de um transformador abaixo entra pela pior posição, porque o grupo de ligação não se conhece.
  const linhas = (quais: typeof parcelas, pior: boolean) => correntesPorLinha(parcelasDoQuadro(
    { ...p, circuitos: quais.map((x) => x.circuito) }, ordem, quadroId, (c) => parcelaDoCircuito(p, c, saida.fatorPorCarga),
  ), pior);
  const fixas = parcelas.filter((x) => !muda(x));
  const total = linhas(fixas, true);
  const mostrada = linhas(fixas, false);
  const sugeridas = { ...atuais };
  for (const { circuito: c, corrente } of parcelas.filter(muda).sort((a, b) => b.ib - a.ib)) {
    // A ordenação é estável: no empate, A antes de B e de C.
    const menores = (['A', 'B', 'C'] as Fase[]).sort((a, b) => total[a] - total[b]).slice(0, c.fases.length).sort();
    for (const f of menores) {
      total[f] += corrente;
      mostrada[f] += corrente;
    }
    sugeridas[c.id] = menores;
  }
  // Sem ganho, ou com mais corrente na fase que define o alimentador, fica como está; o limiar descarta o ruído da soma.
  const maior = (correntes: Record<Fase, number>) => Math.max(...Object.values(correntes));
  const melhora = desequilibrio(mostrada) < desequilibrio(linhas(parcelas, false)) - 1e-9 && maior(total) <= maior(linhas(parcelas, true)) * (1 + 1e-9);
  // O secundário pode melhorar e o primário não: cada linha dele soma duas fases, e as perdas entram com o ângulo.
  const noPrimario = (projeto: Projeto) => calcularProjeto(projeto).quadros[quadroId].ib;
  return melhora && (!quadro.transformador || noPrimario(comFases(p, sugeridas)) <= noPrimario(p) * (1 + 1e-9)) ? sugeridas : atuais;
}
