import { useVersao } from './useVersao';

const Fechar = ({ aoFechar }: { aoFechar: () => void }) => (
  <button type="button" className="fechar" aria-label="Fechar aviso" onClick={aoFechar}>×</button>
);

// Avisos discretos, no fluxo da página: não cobrem o resultado nem os botões.
export function AvisoAtualizacao({ gravarTudo }: { gravarTudo: () => Promise<boolean> }) {
  const { pronto, nova, aplicar, fecharPronto, fecharNova } = useVersao();

  // Se não der para gravar, fica onde está: o aviso de "Não salvo" já diz o motivo.
  async function atualizar() {
    if (await gravarTudo()) aplicar();
  }

  return (
    <>
      {nova && (
        <div className="nota" role="status">
          <span>Nova versão disponível.</span>
          <button type="button" onClick={() => void atualizar()}>Atualizar</button>
          <Fechar aoFechar={fecharNova} />
        </div>
      )}
      {pronto && (
        <div className="nota" role="status">
          <span>Pronto para usar sem internet.</span>
          <Fechar aoFechar={fecharPronto} />
        </div>
      )}
    </>
  );
}
