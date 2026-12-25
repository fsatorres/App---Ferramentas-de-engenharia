// O projeto na tela: o resultado e a forma de alterá-lo. Salvamento, edição guardada e troca de estudo são os
// mesmos da queda de tensão (useEstudoAberto e useSalvamento).
import { useCallback, useMemo } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { calcularComRascunhos } from '../../modulos/quadros/rascunhos';
import type { EstudoAberto } from '../useEstudoAberto';
import { enxugar, type Mudanca } from './edicao';

export type Editar = (mudanca: Mudanca) => void;

export function useProjeto({ mudarQuadros }: EstudoAberto, estudo: EstudoQuadros) {
  const { projeto, rascunhos } = estudo;
  const resultado = useMemo(() => calcularComRascunhos(projeto, rascunhos), [projeto, rascunhos]);
  // Nunca muda: as linhas da tabela não se redesenham por causa dela.
  const editar: Editar = useCallback((mudanca) => mudarQuadros((e) => {
    const novo = mudanca(e);
    return novo === e ? e : enxugar(novo);
  }), [mudarQuadros]);
  return { resultado, editar };
}
