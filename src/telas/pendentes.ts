import type { Estudo } from '../estudos/tipos';

// Cópia síncrona do que ainda não está no banco. O navegador pode encerrar a página (recarregar,
// fechar, falta de memória no celular) antes de o IndexedDB concluir a gravação.
const PREFIXO = 'ferramentas-eng:pendente:';

export function anotarPendente(e: Estudo): void {
  try {
    localStorage.setItem(PREFIXO + e.id, JSON.stringify(e));
  } catch {
    // Sem espaço ou armazenamento bloqueado: resta o salvamento normal.
  }
}

export function esquecerPendente(id: string): void {
  localStorage.removeItem(PREFIXO + id);
}

export function lerPendentes(): Estudo[] {
  return Object.keys(localStorage).filter((chave) => chave.startsWith(PREFIXO)).flatMap((chave) => {
    try {
      return [JSON.parse(localStorage.getItem(chave)!) as Estudo];
    } catch {
      return [];
    }
  });
}
