// Uma parte do app que é carregada na hora não veio (publicação no meio, rede). O navegador guarda a falha, então
// tentar de novo é recarregar a página, depois de gravar o que está pendente.
import { useState } from 'react';
import { recarregar } from './arquivos';
import { DescartarCabo } from './DescartarCabo';
import { gravarPendencias, haRascunho } from './pendencias';
import type { EstudoAberto } from './useEstudoAberto';

export function FalhaAoCarregar({ oQue, salvamento }: { oQue: string; salvamento: EstudoAberto['salvamento'] }) {
  const [etapa, definirEtapa] = useState<'' | 'gravando' | 'perguntando' | 'nao-gravou'>('');

  async function tentar(descartar = false) {
    definirEtapa('gravando');
    const [estudos, telaPendente] = await Promise.all([salvamento.gravarTudo(), gravarPendencias()]);
    if (!estudos || telaPendente) definirEtapa('nao-gravou');
    else if (!descartar && haRascunho()) definirEtapa('perguntando');
    else recarregar();
  }

  return (
    <div className="aviso" role="alert">
      <p>Não foi possível carregar {oQue}. Tentar de novo recarrega a página; antes, o que foi digitado é gravado.</p>
      {etapa === 'nao-gravou' && <p>Há dados que não puderam ser gravados: resolva isso antes de recarregar.</p>}
      <button type="button" disabled={etapa === 'gravando'} onClick={() => void tentar()}>Tentar de novo</button>
      {etapa === 'perguntando' && (
        <DescartarCabo acao="recarregar" aoCancelar={() => definirEtapa('')} aoDescartar={() => void tentar(true)} />
      )}
    </div>
  );
}
