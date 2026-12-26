// Colar circuitos do Excel: a janela e o desfazer.
import { useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { EstudoAberto } from '../useEstudoAberto';
import { JanelaDeColagem } from './AbasSobDemanda';
import { colarCircuitos, excluirCircuitos } from './edicao';
import type { Editar } from './useProjeto';

// `projeto` e `rascunhos`: como ficaram depois de colar; outra edição os troca e o desfazer some.
type Colado = { ids: string[]; depois?: Pick<EstudoQuadros, 'projeto' | 'rascunhos'> };

export function Colar({ estudo, quadroId, editar, salvamento }: {
  estudo: EstudoQuadros; quadroId: string; editar: Editar; salvamento: EstudoAberto['salvamento'];
}) {
  const { projeto, rascunhos } = estudo;
  const [aberto, definirAberto] = useState(false);
  const [colado, definirColado] = useState<Colado>();
  if (colado && !colado.depois && projeto.circuitos.some((c) => c.id === colado.ids[0])) {
    definirColado({ ...colado, depois: { projeto, rascunhos } });
  }
  const desfazivel = colado?.depois?.projeto === projeto && colado.depois.rascunhos === rascunhos;

  return (
    <>
      <button type="button" className="ao-inicio" onClick={() => definirAberto(true)}>Colar do Excel</button>
      {desfazivel && (
        <p className="aviso" role="status">
          {colado.ids.length === 1 ? '1 circuito colado.' : `${colado.ids.length} circuitos colados.`}
          <button type="button" onClick={() => {
            definirColado(undefined);
            editar(excluirCircuitos(colado.ids));
          }}>Desfazer</button>
        </p>
      )}
      {aberto && (
        <JanelaDeColagem salvamento={salvamento} estudo={estudo} quadroId={quadroId} aoCancelar={() => definirAberto(false)}
          aoAdicionar={(dados) => {
            const ids = dados.map(() => crypto.randomUUID());
            definirAberto(false);
            definirColado({ ids });
            editar(colarCircuitos(quadroId, dados, ids));
          }} />
      )}
    </>
  );
}
