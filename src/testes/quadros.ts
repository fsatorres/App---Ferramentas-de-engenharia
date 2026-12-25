// Projetos de quadros para os testes, sobre os cabos de fábrica.
import corfioCsv from '../catalogo/dados/cabos-corfio-bt.csv?raw';
import { lerCsv } from '../catalogo/csv';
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
