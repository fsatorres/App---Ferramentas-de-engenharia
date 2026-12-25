// QDG com um QD1 igual abaixo, cada um com 8,5 kW: o caso medido dos quadros a jusante. Dados fictícios.
import { carga, circuito, estudoQuadros, projeto, quadro } from './quadros';

const DOIS = ['QDG', 'QD1'];
export const circuitosIguais = (quadroId: string) => [
  circuito(`${quadroId}-1`, quadroId, 'A', [carga({ id: `${quadroId}-k1`, tipo: 'iluminacao', quantidade: 10, potencia: 100, fp: 0.92 })],
    { numero: '1', nome: 'Iluminação', uso: 'iluminacao', trecho: { comprimento: 20 } }),
  circuito(`${quadroId}-2`, quadroId, 'C', [carga({ id: `${quadroId}-k2`, tipo: 'tug', quantidade: 10, potencia: 200, fp: 0.92 })],
    { numero: '2', nome: 'Tomadas', trecho: { comprimento: 25 } }),
  circuito(`${quadroId}-3`, quadroId, 'AB', [carga({ id: `${quadroId}-k3`, tipo: 'agua', potencia: 5500 })],
    { numero: '3', nome: 'Chuveiro', comNeutro: true, trecho: { comprimento: 18 } }),
];

export const estudoComQuadroAbaixo = () => estudoQuadros({
  rascunhos: {}, emissoes: [],
  projeto: projeto({
    tensaoLinha: 380, tensaoFase: 220, atividade: 'escritorio',
    quadros: [quadro('QDG', { alimentador: { comprimento: 15 } }), quadro('QD1', { paiId: 'QDG', alimentador: { comprimento: 20 } })],
    circuitos: DOIS.flatMap(circuitosIguais),
  }),
});
