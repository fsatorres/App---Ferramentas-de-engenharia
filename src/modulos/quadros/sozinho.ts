// Num quadro com transformador dentro de circuito, o que se soma à corrente de um circuito ou quadro ligado sozinho não
// são as perdas do barramento. A folha e o relatório o dizem a partir daqui.
import type { Projeto } from './projeto';
import { subarvore } from './resumo';

export type PerdasDoSozinho = {
  proprias: boolean; // o que está ligado passa por transformador de circuito
  paradas: boolean; // há transformador de outro circuito, energizado em vazio
  entreQuadros: boolean;
};

// null: sem transformador em circuito abaixo do quadro. `antes`: a corrente é a do primário do transformador do quadro.
export function perdasDoSozinho(
  p: Projeto, quadroId: string, { tipo, id }: { tipo: 'circuito' | 'quadro'; id: string }, antes: boolean,
): PerdasDoSozinho | null {
  const abaixo = subarvore(p, quadroId);
  const dentro = p.circuitos.filter((x) => x.transformador && abaixo.circuitos.includes(x.id));
  if (!dentro.length) return null;
  const ligados = tipo === 'circuito' ? [id] : subarvore(p, id).circuitos;
  return {
    proprias: dentro.some((x) => ligados.includes(x.id)),
    paradas: dentro.some((x) => !ligados.includes(x.id) && Boolean(x.transformador!.perdasVazio)),
    entreQuadros: antes || p.quadros.some((x) => x.id !== quadroId && x.transformador && abaixo.quadros.includes(x.id)),
  };
}
