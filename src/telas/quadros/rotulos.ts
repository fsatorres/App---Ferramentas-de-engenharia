import type { Fase, Projeto } from '../../modulos/quadros/projeto';
import type { Atividade } from '../../modulos/quadros/tiposDeCarga';

export { ROTULOS_DE_CARGA as TIPOS_DE_CARGA } from '../../modulos/quadros/tiposDeCarga';

export const ATIVIDADES: Record<Atividade, string> = {
  escritorio: 'Escritório', residencia: 'Residência', 'area-comum': 'Área comum de condomínio', auditorio: 'Auditório ou cinema',
  banco: 'Banco', clube: 'Clube', escola: 'Escola', hospital: 'Hospital ou clínica', hotel: 'Hotel ou motel', igreja: 'Igreja',
  loja: 'Loja', obra: 'Canteiro de obra', quartel: 'Quartel', restaurante: 'Restaurante', salao: 'Salão de beleza ou barbearia',
};

export const ORIGENS: Record<Projeto['origem'], string> = {
  'entrega-bt': 'Ponto de entrega em baixa tensão', 'trafo-ou-gerador': 'Transformador ou gerador próprio',
};

export const FASES_POSSIVEIS = ['A', 'B', 'C', 'AB', 'BC', 'AC', 'ABC'];
export const textoDasFases = (fases: Fase[]) => [...fases].sort().join('');

export { nomeDoAlvo, nomeDoCircuito, nomeDoQuadro } from '../../modulos/quadros/resumo';
