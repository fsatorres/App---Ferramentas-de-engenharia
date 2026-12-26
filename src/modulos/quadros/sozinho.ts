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

// A continuação da frase “… ligado sozinho” (ou “ligada sozinha”, o quadro). No Word, “somado”; na folha, “mais”.
export function textoDasPerdas(
  { proprias, paradas, entreQuadros }: PerdasDoSozinho, tipo: 'circuito' | 'quadro', onde: 'word' | 'folha',
): string {
  const dele = !proprias ? ''
    : tipo === 'circuito' ? ', com as perdas do transformador dele' : ', com as perdas dos transformadores dos circuitos dela';
  const a = onde === 'word' ? 'às' : 'as';
  const vazio = `${a} perdas em vazio dos transformadores dos outros circuitos`;
  const somadas = [
    paradas && (onde === 'word' ? `${vazio}, que seguem energizados` : vazio),
    entreQuadros && `${a} perdas dos transformadores entre quadros`,
  ].filter(Boolean);
  if (!somadas.length) return dele;
  // A vírgula fecha o “que seguem energizados”.
  const e = onde === 'word' && paradas ? ', e ' : ' e ';
  const verbo = onde === 'folha' ? 'mais' : tipo === 'circuito' ? 'somado' : 'somada';
  return `${dele}, ${verbo} ${somadas.join(e)}`;
}
