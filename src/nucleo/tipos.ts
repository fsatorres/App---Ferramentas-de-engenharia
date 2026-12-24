export type Passo = {
  titulo: string;
  formula: string;
  substituicao: string;
  valor: number;
  unidade: string;
  referencia?: string;
};

export type Erro = { campo: string; mensagem: string };

export type Cabo = {
  id: string;
  nome: string;
  origem: string;
  material: 'cobre' | 'aluminio';
  isolacao: string;
  arranjo: string;
  secao: number; // mm²
  r: number; // Ω/km
  tempRef: number; // °C
  x: number; // Ω/km
  fonte: string;
};
