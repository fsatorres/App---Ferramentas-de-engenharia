import type { Estudo } from '../estudos/tipos';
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
export const estudo = (dados: Partial<Estudo> = {}): Estudo => ({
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
