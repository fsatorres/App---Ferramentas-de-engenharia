import { formatar, paraCampo } from '../../nucleo/numeros';
import type { Resultado } from './calculo';

// Como os resultados aparecem, na tela e no relatório.
export const pct = (valor: number) => `${formatar(Math.abs(valor), 2)}%`;
export const volts = (valor: number) => `${formatar(valor, 2)} V`;
export const amperes = (valor: number) => `${formatar(valor, 2)} A`;
export const metros = (valor: number) => `${formatar(valor, 1)} m`;
export const limite = (valor: number) => `${paraCampo(valor)}%`;

export const quedaPct = (r: Resultado) => `${r.quedaV < 0 ? 'Elevação ' : ''}${pct(r.quedaPct)}`;
export const quedaV = (r: Resultado) => `${r.quedaV < 0 ? 'Elevação ' : ''}${volts(Math.abs(r.quedaV))}`;
export const situacao = (r: Resultado) => (r.atende ? 'ATENDE' : 'NÃO ATENDE');

export const AVISO_CRITERIO = 'Atende somente ao critério de queda de tensão. Verifique ampacidade e proteção.';
