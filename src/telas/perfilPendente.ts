import { useSyncExternalStore } from 'react';
import { banco } from '../estudos/banco';
import { lerPerfil, salvarPerfil } from '../estudos/estudos';
import type { Perfil } from '../estudos/tipos';
import { mensagemDe } from './arquivos';
import { registrarGravacao } from './pendencias';

// O que se mudou no perfil e ainda não está no banco. Fica fora da tela: sair dela não perde nada.
let estado: { pendente: Partial<Perfil>; falha: string } = { pendente: {}, falha: '' };
let fila: Promise<unknown> = Promise.resolve();
const ouvintes = new Set<() => void>();

function mudar(novo: Partial<typeof estado>): void {
  estado = { ...estado, ...novo };
  ouvintes.forEach((avisar) => avisar());
}

// Grava em fila, na ordem das alterações, junto com o que tiver falhado antes.
export function gravarPerfil(mudanca: Partial<Perfil> = {}): Promise<void> {
  mudar({ pendente: { ...estado.pendente, ...mudanca }, falha: '' });
  const vez = fila.then(async () => {
    const lote = estado.pendente;
    if (Object.keys(lote).length === 0) return;
    try {
      // Só o campo alterado vai por cima do que está gravado: o resto pode ter mudado (importação).
      await banco.transaction('rw', banco.config, async () => salvarPerfil({ ...(await lerPerfil()), ...lote }));
    } catch (erro) {
      mudar({ falha: mensagemDe(erro) });
      throw erro;
    }
    // O que mudou enquanto gravava continua pendente.
    const resto = Object.entries(estado.pendente).filter(([campo, valor]) => lote[campo as keyof Perfil] !== valor);
    // Um erro anterior (de uma gravação que esta levou junto) deixou de valer.
    mudar({ pendente: Object.fromEntries(resto), falha: '' });
  });
  fila = vez.catch(() => {});
  return vez;
}

export const perfilPorGravar = () => estado.pendente;

// O perfil foi substituído por uma importação: o que ficou por gravar não vale mais.
export const esquecerPerfilPendente = () => mudar({ pendente: {}, falha: '' });

export const useFalhaDoPerfil = () => useSyncExternalStore(
  (avisar) => {
    ouvintes.add(avisar);
    return () => void ouvintes.delete(avisar);
  },
  () => estado.falha,
);

registrarGravacao('config', () => gravarPerfil().then(() => true, () => false));
