import { useCallback, useSyncExternalStore } from 'react';

// Sem matchMedia, o app assume o notebook.
function useMidia(consulta: string): boolean {
  const assinar = useCallback((avisar: () => void) => {
    const midia = window.matchMedia?.(consulta);
    midia?.addEventListener('change', avisar);
    return () => midia?.removeEventListener('change', avisar);
  }, [consulta]);
  return useSyncExternalStore(assinar, () => window.matchMedia?.(consulta).matches ?? true);
}

// Duas colunas a partir de 900 px (o mesmo corte de estilos.css).
export const useLargo = () => useMidia('(min-width: 900px)');

// O Word depende do aparelho, não da largura: com mouse, sai em qualquer janela. Uma tela larga de toque
// também o tem.
export function usePodeGerarWord(): boolean {
  const ponteiroFino = useMidia('(pointer: fine)');
  return useLargo() || ponteiroFino;
}
