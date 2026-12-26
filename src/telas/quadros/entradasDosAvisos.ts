// O que os avisos dos circuitos guardam. Quem guarda é o App, que continua na tela quando o projeto sai: fica à parte
// dos avisos para o projeto de quadros poder ser carregado só quando se abre.
import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import type { Registros } from './registros';

export type Controle = 'fases' | 'ligacao' | 'marca'; // no detalhe, o aviso fica junto dele
type Entrada = {
  registros: Registros;
  controle: Controle;
  origem: HTMLElement | null; // o controle usado
  naTabela: boolean;
  vista: boolean;
};
export type Entradas = Record<string, Entrada>;

// As entradas de um estudo; com outro na tela, ou nenhum, começam vazias.
export function useEntradasDosAvisos(estudoId: string | undefined): [Entradas, Dispatch<SetStateAction<Entradas>>] {
  const [guardadas, definir] = useState({ estudo: estudoId, entradas: {} as Entradas });
  if (guardadas.estudo !== estudoId) definir({ estudo: estudoId, entradas: {} });
  const mudar = useCallback((m: SetStateAction<Entradas>) => definir((g) => {
    const entradas = typeof m === 'function' ? m(g.entradas) : m;
    return entradas === g.entradas ? g : { ...g, entradas };
  }), []);
  return [guardadas.entradas, mudar];
}
