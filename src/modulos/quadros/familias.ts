// A família de cabos de um trecho: a mesma origem, no arranjo escolhido ou no automático.
import type { Cabo } from '../../nucleo/tipos';
import { ARRANJO_AUTOMATICO, chaveDeTexto, type Trecho } from './projeto';

// Condutores carregados de um trecho; o alimentador é sempre de três fases.
export function carregadosDe(fases: number, comNeutro: boolean, neutroCarregado: boolean): 2 | 3 | 4 {
  if (fases === 3) return neutroCarregado ? 4 : 3;
  return fases === 2 && comNeutro ? 3 : 2;
}

export function indexarCabos(cabos: Cabo[]) {
  const porOrigem = new Map<string, Map<string, Cabo[]>>();
  for (const cabo of cabos) {
    const origem = chaveDeTexto(cabo.origem);
    const arranjos = porOrigem.get(origem) ?? new Map<string, Cabo[]>();
    porOrigem.set(origem, arranjos);
    const arranjo = chaveDeTexto(cabo.arranjo);
    arranjos.set(arranjo, [...(arranjos.get(arranjo) ?? []), cabo]);
  }
  return porOrigem;
}
export type Indice = ReturnType<typeof indexarCabos>;

export function familiaDoTrecho({ origemCabo, arranjo }: Pick<Trecho, 'origemCabo' | 'arranjo'>, carregados: number, indice: Indice): Cabo[] | string {
  if (!origemCabo.trim()) return 'Escolha o cabo.';
  const arranjos = indice.get(chaveDeTexto(origemCabo));
  if (!arranjos) return `O cabo “${origemCabo.trim()}” não está no projeto: escolha-o de novo no catálogo.`;
  const usado = arranjo ?? (carregados === 2 ? ARRANJO_AUTOMATICO.dois : ARRANJO_AUTOMATICO.tres);
  const familia = arranjos.get(chaveDeTexto(usado));
  if (!familia) return `O cabo “${origemCabo.trim()}” não tem o arranjo “${usado}” no projeto: escolha outro arranjo ou cabo.`;
  if (new Set(familia.map((c) => JSON.stringify([c.material, chaveDeTexto(c.isolacao)]))).size > 1) {
    return `O cabo “${origemCabo.trim()}” tem mais de um material ou isolação no arranjo “${usado}”: corrija a origem no catálogo.`;
  }
  return familia;
}
