import type { Estudo } from '../estudos/tipos';
import { estudo } from '../estudos/modulos';
import { data, objeto } from '../estudos/validacao';

// Cópia síncrona do que ainda não está no banco. O navegador pode encerrar a página (recarregar,
// fechar, falta de memória no celular) antes de o IndexedDB concluir a gravação.
// É só uma segurança: com o localStorage bloqueado ou cheio, nada aqui pode falhar.
const PREFIXO = 'ferramentas-eng:pendente:';

export type Pendente = { quando: string; estudo: Estudo }; // quando: momento da edição

const leitor = objeto<Pendente>({ quando: data, estudo });

export function anotarPendente(e: Estudo): void {
  try {
    localStorage.setItem(PREFIXO + e.id, JSON.stringify({ quando: new Date().toISOString(), estudo: e }));
  } catch {
    // Sem a cópia nova, a antiga não pode ficar: recuperá-la desfaria edições.
    esquecerPendente(e.id);
  }
}

export function esquecerPendente(id: string): void {
  try {
    localStorage.removeItem(PREFIXO + id);
  } catch {
    // Armazenamento bloqueado: não há o que apagar.
  }
}

export function lerPendentes(): Pendente[] {
  try {
    return Object.keys(localStorage).filter((chave) => chave.startsWith(PREFIXO)).flatMap((chave) => {
      try {
        return [leitor(JSON.parse(localStorage.getItem(chave)!), '')];
      } catch {
        localStorage.removeItem(chave); // ilegível: nunca voltaria a ser lida
        return [];
      }
    });
  } catch {
    return [];
  }
}
