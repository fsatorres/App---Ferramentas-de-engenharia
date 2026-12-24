import { useState } from 'react';
import { DescartarCabo } from './DescartarCabo';
import { haRascunho } from './pendencias';
import { useVersao } from './useVersao';

const Fechar = ({ aoFechar }: { aoFechar: () => void }) => (
  <button type="button" className="fechar" aria-label="Fechar aviso" onClick={aoFechar}>×</button>
);

// Avisos discretos, no fluxo da página: não cobrem o resultado nem os botões.
export function AvisoAtualizacao({ gravarTudo }: { gravarTudo: () => Promise<boolean> }) {
  const { pronto, nova, falhou, aplicar, fecharPronto, fecharNova, fecharFalhou } = useVersao();
  const [etapa, definirEtapa] = useState<'' | 'gravando' | 'perguntando'>('');

  // Primeiro grava: se não der, fica onde está, com o erro à vista, e nada é descartado.
  async function atualizar(descartar = false) {
    definirEtapa('gravando');
    if (!(await gravarTudo())) definirEtapa('');
    else if (!descartar && haRascunho()) definirEtapa('perguntando');
    else aplicar(); // a página recarrega
  }

  return (
    <>
      {nova && (
        <div className="nota" role="status">
          <span>Nova versão disponível.</span>
          <button type="button" disabled={etapa === 'gravando'} onClick={() => void atualizar()}>
            {etapa === 'gravando' ? 'Atualizando…' : 'Atualizar'}
          </button>
          <Fechar aoFechar={fecharNova} />
        </div>
      )}
      {pronto && (
        <div className="nota" role="status">
          <span>Pronto para usar sem internet.</span>
          <Fechar aoFechar={fecharPronto} />
        </div>
      )}
      {falhou && (
        <div className="nota" role="status">
          <span>Não foi possível preparar o uso sem internet. O app funciona normalmente com internet.</span>
          <Fechar aoFechar={fecharFalhou} />
        </div>
      )}
      {etapa === 'perguntando' && (
        <DescartarCabo acao="atualizar" aoCancelar={() => definirEtapa('')}
          aoDescartar={() => void atualizar(true)} />
      )}
    </>
  );
}
