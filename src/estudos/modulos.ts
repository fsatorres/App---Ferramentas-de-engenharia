import { detalharDivergencias, detalharDivergenciasQuadros } from './emissao';
import type { Estudo, EstudoQueda, Versao } from './tipos';
import {
  chaveDe, estudoQuadros, estudoQueda, problemaNaQueda, problemaNosQuadros, registro, type Leitor,
} from './validacao';

// O que muda de um tipo de estudo para outro. Quem grava, lê e exporta consulta este registro, sem perguntar o tipo.

type Modulo<E extends Estudo> = {
  ler: Leitor<E>;
  problema: (e: E, caminho: string, motivo: string) => string; // diz onde está o valor recusado
  versaoMinima: (e: E) => Versao; // a menor versão de arquivo que leva o estudo inteiro
  divergencias: (e: E) => (string | null)[]; // o que mudou desde a última emissão; null: o estudo como um todo
};

// O que um app que só lê a versão 1 descartaria: a instalação, mesmo num cenário incompleto, e o Iz já emitido.
const temAmpacidade = (e: EstudoQueda) => e.cenarios.some((c) => c.entrada?.instalacao || c.rascunho?.instMetodo)
  || e.emissoes.some((x) => x.resultados.some((r) => r.iz !== undefined));

const MODULOS: { [M in Estudo['modulo']]: Modulo<Extract<Estudo, { modulo: M }>> } = {
  'queda-tensao': {
    ler: estudoQueda,
    problema: problemaNaQueda,
    versaoMinima: (e) => (temAmpacidade(e) ? 2 : 1),
    divergencias: (e) => detalharDivergencias(e).map((d) => d.cenarioId),
  },
  quadros: {
    ler: estudoQuadros,
    problema: problemaNosQuadros,
    versaoMinima: () => 3,
    divergencias: (e) => detalharDivergenciasQuadros(e).map((d) => d.alvoId),
  },
};
const moduloDe = (e: Estudo) => MODULOS[e.modulo] as Modulo<Estudo>;

export const conhecido = (modulo: string) => Object.hasOwn(MODULOS, modulo);

const nomeDoModulo = chaveDe(MODULOS);
export const estudo: Leitor<Estudo> = (v, c) =>
  MODULOS[nomeDoModulo(registro(v, c).modulo, c ? `${c}.modulo` : 'modulo')].ler(v, c);

export const problemaNoEstudo = (e: Estudo, caminho: string, motivo: string) => moduloDe(e).problema(e, caminho, motivo);
export const versaoMinima = (e: Estudo) => moduloDe(e).versaoMinima(e);
export const divergencias = (e: Estudo) => moduloDe(e).divergencias(e);
