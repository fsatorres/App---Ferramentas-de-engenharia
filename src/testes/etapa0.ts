import type { EstudoQueda } from '../estudos/tipos';
import type { Entrada } from '../modulos/queda-tensao/calculo';
import { cabo, entrada, estudo } from './dados';

// Estudos sem instalação, com dados fictícios. O relatório de cada um em `etapa0.json` foi gerado pelo código da
// etapa 0 e não deve ser refeito: é a prova de que esses estudos saem iguais.
const cenario = (nome: string, dados: Partial<Entrada> = {}, i = 0) =>
  ({ id: `c${i}`, nome, entrada: entrada(dados), rascunho: null });

const sistemas: Partial<Entrada>[] = [
  { fp: 0.92 },
  {
    sistema: 'bi', carga: { tipo: 'potencia', w: 18500, rendimento: 0.88 }, comprimento: 210,
    cabo: cabo({ secao: 16, r: 1.4 }), tempCondutor: 90,
  },
  {
    sistema: 'mono', tensao: 220, carga: { tipo: 'corrente', a: 32 }, fp: 0.2, natureza: 'capacitiva', comprimento: 140,
    condutoresPorFase: 2,
    cabo: cabo({ secao: 10, r: 0.09, x: 0.35, material: 'aluminio', arranjo: 'justapostos', isolacao: 'XLPE', tempRef: 20 }),
  },
  {
    sistema: 'cc', tensao: 48, carga: { tipo: 'corrente', a: 12.5 }, comprimento: 25, limitePct: 5, limiteReferencia: '',
    cabo: cabo({ id: 'manual', origem: '', isolacao: '', arranjo: '', secao: 6, r: 3.1, x: 0, fonte: '' }),
  },
];
const nomeados = (nomes: string[]) => nomes.map((nome, i) => cenario(nome, sistemas[i], i));
const semTextos = { textos: { objetivo: '', conclusao: '' }, emissoes: [], art: '' };

export const ESTUDOS_ETAPA_0: Record<string, EstudoQueda> = {
  um: estudo({ ...semTextos, cenarios: [cenario('Alimentador')] }),
  quatro: estudo({ ...semTextos, cenarios: nomeados(['Bombas', 'Recalque <reserva>', '', 'Painel CC']) }),
  trocados: estudo({ ...semTextos, cenarios: nomeados(['Cenário 2', ' ', 'Bomba', 'bomba']) }),
  escrito: estudo({ cenarios: nomeados(['A', 'B']) }),
  extremos: estudo({
    ...semTextos,
    cenarios: [
      cenario('Longe', { comprimento: 5000, limitePct: 500 }, 0), cenario('Nenhuma', { comprimento: 100000 }, 1),
      cenario('Quase', { carga: { tipo: 'corrente', a: 173.3 } }, 2),
    ],
  }),
};
export const CATALOGO_ETAPA_0 = [
  cabo({ id: 'p', secao: 6, r: 3 }), cabo({ id: 'm', secao: 16, r: 1.4 }), cabo({ id: 'g', secao: 35, r: 0.65 }),
];
