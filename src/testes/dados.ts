import type { Instalacao } from '../modulos/ampacidade/calculo';
import type { Estudo, EstudoQueda } from '../estudos/tipos';
import type { Entrada } from '../modulos/queda-tensao/calculo';
import type { Cabo } from '../nucleo/tipos';

export const cabo = (dados: Partial<Cabo> = {}): Cabo => ({
  id: 'cabo-1', nome: 'Cabo A', origem: 'Fabricante X', material: 'cobre', isolacao: 'PVC',
  arranjo: 'trifólio', secao: 25, r: 0.9, tempRef: 70, x: 0.08, fonte: 'EXEMPLO FICTÍCIO', ...dados,
});

export const entrada = (dados: Partial<Entrada> = {}): Entrada => ({
  sistema: 'tri', tensao: 380, carga: { tipo: 'corrente', a: 80 }, fp: 0.9, natureza: 'indutiva',
  comprimento: 60, cabo: cabo(), condutoresPorFase: 1, tempCondutor: 70, limitePct: 4,
  limiteReferencia: 'EXEMPLO FICTÍCIO, item 1', ...dados,
});

// Estudo com todos os campos preenchidos, para as idas e voltas.
export const estudo = (dados: Partial<EstudoQueda> = {}): EstudoQueda => ({
  id: 'estudo-1', modulo: 'queda-tensao', nome: 'Alimentador QGBT', cliente: 'Cliente & Cia <SA>',
  local: 'São Paulo', responsavel: 'Responsável', registro: 'CREA 0', art: '123', revisao: '01',
  criadoEm: '2026-01-10T12:00:00.000Z', alteradoEm: '2026-01-11T12:00:00.000Z', versaoApp: '0.0.9',
  cenarios: [
    { id: 'c1', nome: 'Cenário 1', entrada: entrada(), rascunho: null },
    {
      id: 'c2', nome: 'Cenário 2', rascunho: null,
      entrada: entrada({ carga: { tipo: 'potencia', w: 10000, rendimento: 0.92 }, natureza: 'capacitiva' }),
    },
    { id: 'c3', nome: 'Cenário 3', entrada: null, rascunho: { tensao: '38', comprimento: '1.2', corrente: '' } },
  ],
  textos: { objetivo: 'Objetivo', conclusao: 'Conclusão' },
  emissoes: [
    {
      revisao: '00', data: '2026-01-10', descricao: 'Emissão inicial', versaoApp: '0.0.9',
      resultados: [{ cenarioId: 'c1', quedaPct: 1.5 }],
    },
  ],
  ...dados,
});

// Caso do projeto: 4000 W em 220 V bifásico, 2,5 mm² em eletroduto na alvenaria com 15 circuitos.
export const instalacao = (dados: Partial<Instalacao> = {}): Instalacao => ({
  metodo: '7', tipoCabo: 'isolado', classe: 70, condutoresCarregados: 2, agrupamento: 'feixe',
  circuitos: 15, temperatura: 30, ...dados,
});

export const familia = ([
  [1.5, 14.8], [2.5, 8.87], [4, 5.52], [6, 3.69], [10, 2.19], [16, 1.38],
] as const).map(([secao, r]) => cabo({ id: `f-${secao}`, nome: `Cabo ${secao}`, secao, r, x: 0.1 }));

export const comInstalacao = (dados: Partial<Entrada> = {}): Entrada => entrada({
  sistema: 'bi', tensao: 220, carga: { tipo: 'potencia', w: 4000, rendimento: 1 }, fp: 0.92, comprimento: 10,
  cabo: familia[1], instalacao: instalacao(), ...dados,
});

// O estudo lido do banco, que nestes testes é sempre de queda de tensão.
export function comoQueda(e: Estudo | undefined): EstudoQueda {
  if (e?.modulo !== 'queda-tensao') throw new Error('esperava um estudo de queda de tensão');
  return e;
}
