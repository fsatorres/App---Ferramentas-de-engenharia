// O disjuntor em uma lista só, corrente e curva juntas: a mesma na tabela dos circuitos e no detalhe de um trecho.
import type { Trecho } from '../../modulos/quadros/projeto';
import { paraCampo } from '../../nucleo/numeros';
import type { Opcao } from '../Campo';

const CURVAS = ['B', 'C', 'D'] as const;
const MAXIMO_DA_CURVA = 125; // A: acima, a curva não se escolhe nem se mostra

type Escolha = Pick<Trecho, 'disjuntor' | 'curva'>;

// “auto:C”, “B:10” e, acima de 125 A, “:160”.
const valorDe = ({ disjuntor, curva }: Escolha) =>
  (disjuntor === null ? `auto:${curva}` : `${disjuntor > MAXIMO_DA_CURVA ? '' : curva}:${disjuntor}`);
// Sem a curva no valor, fica a que o trecho já tinha.
export function escolhaDeDisjuntor(valor: string, atual: Trecho['curva']): Escolha {
  const [curva, corrente] = valor.split(':');
  return curva === 'auto' ? { disjuntor: null, curva: corrente as Trecho['curva'] }
    : { disjuntor: Number(corrente), curva: (curva || atual) as Trecho['curva'] };
}

// `automatico`: o que o cálculo deu, mostrado só na escolha atual. A corrente fixada fora da série continua na lista.
export function opcoesDeDisjuntor(trecho: Escolha, automatico: number | undefined, serie: number[]): { valor: string; opcoes: Opcao[] } {
  const { disjuntor, curva } = trecho;
  const todas = [...new Set([...serie, ...(disjuntor === null ? [] : [disjuntor])])].sort((a, b) => a - b);
  const ate = todas.filter((x) => x <= MAXIMO_DA_CURVA);
  const acima = todas.filter((x) => x > MAXIMO_DA_CURVA);
  const doAutomatico = (x: Trecho['curva']) => {
    if (disjuntor !== null || x !== curva || automatico === undefined) return `Automático, curva ${x}`;
    return automatico > MAXIMO_DA_CURVA ? `Automático (${paraCampo(automatico)} A)` : `Automático (${x}${paraCampo(automatico)})`;
  };
  return {
    valor: valorDe(trecho),
    opcoes: [
      ...CURVAS.map((x): [string, string] => [`auto:${x}`, doAutomatico(x)]),
      ...CURVAS.map((x) => ({ grupo: `Curva ${x}`, opcoes: ate.map((c): [string, string] => [`${x}:${c}`, `${x}${paraCampo(c)}`]) })),
      ...(acima.length ? [{ grupo: 'Acima de 125 A', opcoes: acima.map((c): [string, string] => [`:${c}`, `${paraCampo(c)} A`]) }] : []),
    ],
  };
}
