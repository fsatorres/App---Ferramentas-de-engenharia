export type TipoCarga =
  | 'iluminacao' | 'tug' | 'agua' | 'lavanderia' | 'fogao' | 'ar-unitario' | 'ar-central'
  | 'motor-mono' | 'motor-tri' | 'solda-arco' | 'solda-resistencia' | 'raios-x' | 'especifico';

// Como cada tipo se escreve na tela e na colagem.
export const ROTULOS_DE_CARGA: Record<TipoCarga, string> = {
  iluminacao: 'Iluminação', tug: 'Tomadas de uso geral', agua: 'Aquecimento de água',
  lavanderia: 'Secadora, lava-louça, micro-ondas, hidro', fogao: 'Fogão ou forno elétrico',
  'ar-unitario': 'Ar-condicionado janela ou split', 'ar-central': 'Ar-condicionado central', 'motor-mono': 'Motor monofásico',
  'motor-tri': 'Motor trifásico', 'solda-arco': 'Solda a arco ou galvanização', 'solda-resistencia': 'Solda a resistência',
  'raios-x': 'Raios X', especifico: 'Específica ou outra',
};

// Orientação de classificação para o formulário de carga.
export const DICAS_DE_CARGA: Partial<Record<TipoCarga, string>> = {
  iluminacao: 'Letreiro e iluminação de vitrine ficam fora da Tabela 5: lance como Específica.',
  'motor-mono': 'Máquina de solda com motor-gerador conta como motor.',
  'motor-tri': 'Máquina de solda com motor-gerador conta como motor.',
  'solda-arco': 'Inclui galvanização. Solda com motor-gerador não entra aqui: lance como motor.',
  'solda-resistencia': 'Solda com motor-gerador não entra aqui: lance como motor.',
};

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
  // Só motores sem `cv`, com a potência no eixo: maior que 0 e até 1. null (ou ausente): não informado, é pendência.
  rendimento?: number | null;
  reserva: boolean;
  ajuste?: Ajuste; // só em 'especifico'; nas demais o ajuste é da parcela
};

export const eMotor = (tipo: TipoCarga): tipo is 'motor-mono' | 'motor-tri' => tipo === 'motor-mono' || tipo === 'motor-tri';
// O motor que não vem da tabela: só dele se pede o rendimento.
export const pedeRendimento = ({ tipo, cv }: Pick<Carga, 'tipo' | 'cv'>) => eMotor(tipo) && !cv;

export type Grupo = 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6' | 'd7' | 'outros';

export type Atividade =
  | 'residencia' | 'restaurante' | 'loja' | 'igreja' | 'hospital' | 'hotel' | 'area-comum' | 'escritorio'
  | 'escola' | 'clube' | 'salao' | 'banco' | 'obra' | 'auditorio' | 'quartel';
