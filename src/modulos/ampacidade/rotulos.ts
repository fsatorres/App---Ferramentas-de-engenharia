import type { Agrupamento, Instalacao } from './calculo';
import type { Metodo, TipoCabo } from './metodos';

// Como as escolhas da instalação se escrevem, na tela e no relatório.
export const TIPOS_CABO: Record<TipoCabo, string> = {
  isolado: 'Condutor isolado', unipolar: 'Cabo unipolar', multipolar: 'Cabo multipolar',
};
export const CLASSES: Record<Instalacao['classe'], string> = { 70: '70 °C', 90: '90 °C' };
export const CARREGADOS: Record<Instalacao['condutoresCarregados'], string> = { 2: '2', 3: '3', 4: '4 (com neutro carregado)' };
export const AGRUPAMENTOS: Record<Agrupamento, string> = {
  feixe: 'Mesmo eletroduto ou feixe',
  'camada-parede': 'Camada única em parede, piso ou bandeja sem furos',
  'camada-teto': 'Camada única no teto',
  'bandeja-perfurada': 'Camada única em bandeja perfurada',
  leito: 'Camada única em leito ou suporte',
  'eletrodutos-enterrados': 'Eletrodutos enterrados',
  'diretamente-enterrados': 'Diretamente enterrados',
};
export const DISPOSICOES: Record<NonNullable<Instalacao['disposicao']>, string> = {
  trifolio: 'Trifólio', plano: 'Plano', horizontal: 'Horizontal', vertical: 'Vertical',
};
export const DISTANCIAS: Record<NonNullable<Instalacao['distancia']>, string> = {
  nula: 'Nula (encostados)', diametro: 'Um diâmetro do cabo', '0,125': '0,125 m', '0,25': '0,25 m', '0,5': '0,5 m', '1,0': '1,0 m',
};

// A faixa de V/De separa métodos de mesmo número: acompanha o rótulo e também a descrição importada.
export const comCondicao = (texto: string, { condicao }: Metodo) => (condicao ? `${texto} (${condicao})` : texto);
