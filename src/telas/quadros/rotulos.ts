import type { Fase, Projeto } from '../../modulos/quadros/projeto';
import type { Atividade, TipoCarga } from '../../modulos/quadros/tiposDeCarga';

export const TIPOS_DE_CARGA: Record<TipoCarga, string> = {
  iluminacao: 'Iluminação', tug: 'Tomadas de uso geral', agua: 'Aquecimento de água',
  lavanderia: 'Secadora, lava-louça, micro-ondas, hidro', fogao: 'Fogão ou forno elétrico',
  'ar-unitario': 'Ar-condicionado janela ou split', 'ar-central': 'Ar-condicionado central', 'motor-mono': 'Motor monofásico',
  'motor-tri': 'Motor trifásico', 'solda-arco': 'Solda a arco ou galvanização', 'solda-resistencia': 'Solda a resistência',
  'raios-x': 'Raios X', especifico: 'Específica ou outra',
};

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

export const nomeDoQuadro = ({ nome }: { nome: string }) => nome.trim() || 'sem nome';
export const nomeDoCircuito = ({ numero, nome }: { numero: string; nome: string }) =>
  ['Circuito', numero.trim() || 'sem número', nome.trim() && `“${nome.trim()}”`].filter(Boolean).join(' ');

export function nomeDoAlvo(p: Projeto, alvoId: string | null): string {
  const quadro = p.quadros.find((q) => q.id === alvoId);
  if (quadro) return `Quadro ${nomeDoQuadro(quadro)}`;
  const circuito = p.circuitos.find((c) => c.id === alvoId);
  if (!circuito) return 'Projeto';
  const dono = p.quadros.find((q) => q.id === circuito.quadroId);
  return `${dono ? `${nomeDoQuadro(dono)}, ` : ''}${nomeDoCircuito(circuito)}`;
}
