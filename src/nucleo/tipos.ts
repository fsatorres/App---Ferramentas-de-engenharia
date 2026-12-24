export type Passo = {
  titulo: string;
  formula: string;
  substituicao: string;
  valor: number;
  unidade: string;
  referencia?: string; // só a fonte
  comparacao?: string; // o veredito do passo, para a tela; o relatório tem a sua própria verificação
  limite?: number; // limite com que o valor é comparado, na mesma unidade
  casas?: number; // casas decimais já escolhidas, para sair igual ao outro número comparado
  paraBaixo?: boolean; // máximo admissível: uma casa, nunca arredondado para cima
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
