// Projetos de quadros para os testes, sobre os cabos de fábrica.
import corfioCsv from '../catalogo/dados/cabos-corfio-bt.csv?raw';
import { lerCsv } from '../catalogo/csv';
import type { EstudoQuadros } from '../estudos/tipos';
import {
  novoCircuito, novoProjeto, type Circuito, type Fase, type Projeto, type Quadro, type Trecho,
} from '../modulos/quadros/projeto';
import type { Carga } from '../modulos/quadros/tiposDeCarga';

const lido = lerCsv(corfioCsv);
if (!lido.ok) throw new Error('planilha de cabos');
export const corfio = lido.cabos;
export const HEPR = 'Corfio HEPR Flexível 0,6/1 kV unipolar';

const vazio = novoProjeto(corfio);
const base: Projeto = { ...vazio, cabos: corfio };

let contador = 0;
export const carga = (dados: Partial<Carga> = {}): Carga => ({
  id: `carga-${++contador}`, descricao: 'Equipamento', tipo: 'especifico', quantidade: 1, potencia: 1000, unidade: 'W',
  fp: 1, reserva: false, ...dados,
});

const trecho = (dados: Partial<Trecho> = {}): Trecho => ({
  ...structuredClone(vazio.quadros[0].alimentador), comprimento: 1, circuitosInformados: 1, ...dados,
});
export const trechoHepr = (dados: Partial<Trecho> = {}): Trecho => {
  const t = trecho({ origemCabo: HEPR, tempCondutor: 90, ...dados });
  return { ...t, instalacao: { ...t.instalacao, tipoCabo: 'unipolar', classe: 90 } };
};

export const quadro = (id: string, dados: Partial<Omit<Quadro, 'alimentador'>> & { alimentador?: Partial<Trecho> } = {}): Quadro => ({
  id, nome: id, local: '', paiId: null, reservaPct: 0, ...dados, alimentador: trecho(dados.alimentador),
});

export const circuito = (
  id: string, quadroId: string, fases: string, cargas: Carga[],
  { trecho: doTrecho, ...dados }: Partial<Omit<Circuito, 'trecho'>> & { trecho?: Partial<Trecho> } = {},
): Circuito => ({
  ...novoCircuito(base, quadroId), id, nome: id, fases: [...fases] as Fase[], comNeutro: fases.length !== 2, cargas,
  ...dados, trecho: trecho(doTrecho),
});

export const projeto = (dados: Partial<Projeto> = {}): Projeto => ({ ...base, quadros: [quadro('QDG')], ...dados });

// Estudo com todos os campos preenchidos, inclusive os opcionais, para as idas e voltas. Nomes fictícios.
// Uma cópia a cada chamada: os testes alteram o que recebem.
export const estudoQuadros = (dados: Partial<EstudoQuadros> = {}): EstudoQuadros => structuredClone({
  id: 'quadros-1', modulo: 'quadros', nome: 'Galpão de exemplo', cliente: 'Cliente fictício', local: 'Local',
  responsavel: 'Responsável', registro: 'CREA 0', art: '1', revisao: '00',
  criadoEm: '2026-01-10T12:00:00.000Z', alteradoEm: '2026-01-11T12:00:00.000Z', versaoApp: '0.2.0',
  projeto: projeto({
    ajustes: { d1: { fator: 0.9, motivo: 'Medição', daTabela: 0.86 } },
    quadros: [
      quadro('QDG', { alimentador: { comprimento: 12.5, secao: 25, disjuntor: 63 } }),
      quadro('QD1', { paiId: 'QDG', local: 'Sala', reservaPct: 20, ajuste: { fator: 1, motivo: 'Uso contínuo', daTabela: null } }),
      quadro('QD2', { paiId: 'QD1' }),
    ],
    circuitos: [
      circuito('c1', 'QDG', 'ABC', [
        carga({ id: 'k1', tipo: 'motor-tri', cv: '7.1/2' }),
        carga({ id: 'k2', reserva: true, ajuste: { fator: 0.5, motivo: 'Simultaneidade', daTabela: null } }),
      ], { trecho: { eletroduto: 'E1', circuitosInformados: null, arranjo: '3 condutores em trifólio' } }),
      circuito('c2', 'QD2', 'A', [carga({ id: 'k3', tipo: 'iluminacao', unidade: 'VA', fp: 0.92 })], { uso: 'iluminacao' }),
    ],
    aDistribuir: [carga({ id: 'k4' })],
    cabos: corfio.slice(0, 3),
  }),
  rascunhos: { c2: { comprimento: '12,' }, k3: { potencia: '1.250' } },
  textos: { objetivo: 'Objetivo', conclusao: 'Conclusão' },
  emissoes: [{
    revisao: '00', data: '2026-01-10', descricao: 'Emissão inicial', versaoApp: '0.2.0', atende: false, demandaKva: 12.5,
    resultados: [{ alvoId: 'QDG', nome: 'QDG', secao: 25, in: 63, ib: 40.5, iz: 89, quedaAcumuladaPct: 0.7, atende: true }],
  }],
  ...dados,
});
