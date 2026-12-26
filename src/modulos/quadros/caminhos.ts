// Os caminhos da origem às pontas, para a queda acumulada e a meta de queda dos alimentadores.
import { alvoDaChegada, alvoDoSecundario, nomeDaChegada, nomeDoQuadro, type Projeto, type Quadro, type Trecho } from './projeto';

const positivo = (v: number | null): v is number => v !== null && Number.isFinite(v) && v > 0;

// Os alimentadores e, depois de cada transformador, o trecho 2.
export type No = {
  id: string;
  acimaId: string | null; // null: sai da origem, ou a queda recomeça nele
  trecho: Trecho;
  nome: string;
  interna: number; // queda do transformador logo antes, se conta
  inicial: number; // o que já caiu no começo do caminho
};
export function nosDoProjeto(p: Projeto, ordem: Quadro[], internaDe: (q: Quadro) => number, recomeca: boolean): No[] {
  const chegada = new Map(ordem.map((q) => [q.id, alvoDaChegada(q)]));
  const inicial = new Map<string, number>();
  const nos: No[] = [];
  const incluir = (no: Omit<No, 'inicial'>, comeco: number) => {
    inicial.set(no.id, no.acimaId === null ? comeco : inicial.get(no.acimaId)!);
    nos.push({ ...no, inicial: inicial.get(no.id)! });
  };
  for (const q of ordem) {
    incluir({ id: q.id, acimaId: q.paiId === null ? null : chegada.get(q.paiId)!, trecho: q.alimentador, nome: nomeDoQuadro(q), interna: 0 }, p.quedaInicialPct);
    if (!q.transformador) continue;
    incluir({
      id: alvoDoSecundario(q.id), acimaId: recomeca ? null : q.id, trecho: q.transformador.secundario, nome: nomeDaChegada(q), interna: recomeca ? 0 : internaDe(q),
    }, 0);
  }
  return nos;
}

// Para cada trecho, a maior soma, da origem ao fim, entre os caminhos que passam por ele.
export function maioresSomas(nos: No[], valor: (no: No) => number): Map<string, number> {
  const ate = new Map<string, number>();
  for (const no of nos) ate.set(no.id, valor(no) + (no.acimaId === null ? 0 : ate.get(no.acimaId)!));
  const maior = new Map(ate);
  for (const no of [...nos].reverse()) {
    if (no.acimaId !== null) maior.set(no.acimaId, Math.max(maior.get(no.acimaId)!, maior.get(no.id)!));
  }
  return maior;
}
export const comprimentoDe = ({ trecho: { comprimento } }: No) => (positivo(comprimento) ? comprimento : 0);

// Sem o comprimento de um alimentador não se sabe a parte da meta dos que estão no caminho dele: de cada um, um que falta.
// Quadro só com reservas não é dimensionado e conta como zero.
export function semComprimento(nos: No[], contam: (id: string) => boolean): Map<string, No> {
  const falta = new Map<string, No>();
  const acimaDe = new Map(nos.map((no) => [no.id, no.acimaId]));
  for (const no of nos) {
    if (positivo(no.trecho.comprimento) || !contam(no.id)) continue;
    const caminho = new Set([no.id]);
    for (const x of nos) if (x.acimaId !== null && caminho.has(x.acimaId)) caminho.add(x.id);
    for (let id = no.acimaId; id; id = acimaDe.get(id)!) caminho.add(id);
    for (const id of caminho) if (!falta.has(id)) falta.set(id, no);
  }
  return falta;
}
