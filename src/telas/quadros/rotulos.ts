import type { Fase } from '../../modulos/quadros/projeto';

export { ROTULOS_DE_CARGA as TIPOS_DE_CARGA } from '../../modulos/quadros/tiposDeCarga';

export { ATIVIDADES, ORIGENS } from '../../modulos/quadros/resumo';

export const FASES_POSSIVEIS = ['A', 'B', 'C', 'AB', 'BC', 'AC', 'ABC'];
export const textoDasFases = (fases: Fase[]) => [...fases].sort().join('');

export { nomeDoAlvo, nomeDoCircuito, nomeDoQuadro } from '../../modulos/quadros/resumo';
