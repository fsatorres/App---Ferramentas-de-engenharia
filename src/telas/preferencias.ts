import { banco } from '../estudos/banco';
import { lerNumero } from '../nucleo/numeros';
import type { Campos } from './campos';

type UltimoLimite = { limitePct: string; limiteReferencia: string };

export async function lerUltimoLimite(): Promise<UltimoLimite> {
  const registro = await banco.config.get('ultimoLimite');
  return (registro?.valor as UltimoLimite | undefined) ?? { limitePct: '', limiteReferencia: '' };
}

// Guarda o limite do usuário para os próximos estudos; o app não tem limite próprio.
export async function guardarLimite({ limitePct, limiteReferencia }: Campos): Promise<void> {
  if ((lerNumero(limitePct) ?? 0) > 0) {
    await banco.config.put({ chave: 'ultimoLimite', valor: { limitePct, limiteReferencia } });
  }
}

let pedido = false;

// Sem isso o navegador pode apagar os dados quando faltar espaço.
export function pedirPersistencia(): void {
  if (pedido) return;
  pedido = true;
  navigator.storage?.persist?.().catch(() => {});
}
