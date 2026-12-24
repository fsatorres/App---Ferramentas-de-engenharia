import { useSyncExternalStore } from 'react';

// Notebook a partir de 900 px (o mesmo corte de estilos.css).
const CONSULTA = '(min-width: 900px)';

function assinar(avisar: () => void) {
  const midia = window.matchMedia?.(CONSULTA);
  midia?.addEventListener('change', avisar);
  return () => midia?.removeEventListener('change', avisar);
}

export const useLargo = () => useSyncExternalStore(assinar, () => window.matchMedia?.(CONSULTA).matches ?? true);
