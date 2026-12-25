export type TipoCarga =
  | 'iluminacao' | 'tug' | 'agua' | 'lavanderia' | 'fogao' | 'ar-unitario' | 'ar-central'
  | 'motor-mono' | 'motor-tri' | 'solda-arco' | 'solda-resistencia' | 'raios-x' | 'especifico';

// Fator de 0 a 1. daTabela guarda o valor que a tabela dava quando o usuário alterou.
export type Ajuste = { fator: number; motivo: string; daTabela: number | null };

export type Carga = {
  id: string;
  descricao: string;
  tipo: TipoCarga;
  quantidade: number;
  potencia: number; // por unidade; potência, unidade e fp são ignorados quando `cv` vem das Tabelas 12 e 13
  unidade: 'W' | 'VA';
  fp: number;
  cv?: string; // só motores: rótulo da linha da tabela, ex. '7.1/2'
  reserva: boolean;
  ajuste?: Ajuste; // só em 'especifico'; nas demais o ajuste é da parcela
};

export type Grupo = 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6' | 'd7' | 'outros';

export type Atividade =
  | 'residencia' | 'restaurante' | 'loja' | 'igreja' | 'hospital' | 'hotel' | 'area-comum' | 'escritorio'
  | 'escola' | 'clube' | 'salao' | 'banco' | 'obra' | 'auditorio' | 'quartel';
