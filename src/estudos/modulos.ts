import { doUnifilar, type Curto } from '../modulos/quadros/projeto';
import type { Estudo, EstudoQuadros, EstudoQueda, Versao } from './tipos';
import {
  chaveDe, estudoQuadros, estudoQueda, lugarNaQueda, lugarNosQuadros, problemaNaQueda, problemaNosQuadros, registro, type Leitor,
  type ValorInvalido,
} from './validacao';

// O que muda de um tipo de estudo para outro. Quem grava, lê e exporta consulta este registro, sem perguntar o tipo.

type Modulo<E extends Estudo> = {
  ler: Leitor<E>;
  problema: (e: E, caminho: string, motivo: string) => string; // diz onde está o valor recusado
  lugar?: (e: unknown, caminho: string, motivo: string) => string; // idem, de um registro que pode estar danificado
  lugarNaEdicao: (e: unknown, caminho: string, motivo: string) => string; // idem, de uma edição que não chegou ao banco
  versaoMinima: (e: E) => Versao; // a menor versão de arquivo que leva o estudo inteiro
};

// O que um app que só lê a versão 1 descartaria: a instalação, mesmo num cenário incompleto, e o Iz já emitido.
const temAmpacidade = (e: EstudoQueda) => e.cenarios.some((c) => c.entrada?.instalacao || c.rascunho?.instMetodo)
  || e.emissoes.some((x) => x.resultados.some((r) => r.iz !== undefined));

// O que a 0.3.0 descartaria, ou calcularia de outro modo: os fatores por parcela de cada quadro, e os da instalação já
// só no total.
const temFatoresPorQuadro = ({ projeto: p }: EstudoQuadros) => p.fatoresSoNoTotal !== undefined || p.quadros.some((q) => q.ajustes);

// O que a 0.3.1 descartaria: os dados do unifilar. Um texto por terminar deles ela tomaria por pendência do cálculo.
const temUnifilar = ({ projeto: p, rascunhos, emissoes }: EstudoQuadros) => p.semMedidor !== undefined || p.quadros.some((q) => q.unifilar)
  || emissoes.some((x) => x.unifilar !== undefined)
  || p.circuitos.some((c) => c.observacao !== undefined) || Object.values(rascunhos).some((campos) => Object.keys(campos).some(doUnifilar));

// O que a 0.4.1 descartaria: o disjuntor geral na entrada dos quadros, mesmo retirado.
const temGeral = ({ projeto: p }: EstudoQuadros) => p.quadros.some((q) => q.geral !== undefined);

// O que a 0.4.3 não conhece: o transformador entre quadros e a escolha de recomeçar a queda nele, também no que já se emitiu.
// Ela já lia `trafo` e `recomecarNoTrafo`, sem os mostrar nem emitir: por isso os campos gravados têm outros nomes, e ela
// recusa o estudo guardado no aparelho em vez de o alterar.
const temTrafo = ({ projeto: p, emissoes }: EstudoQuadros) => p.recomecarNoTransformador !== undefined || p.quadros.some((q) => q.transformador !== undefined)
  || emissoes.some((x) => x.trafos !== undefined);

// O que a 0.5.0 não conhece: o transformador dentro de um circuito, também no que já se emitiu. Os dois campos são novos
// para ela, que assim recusa também o estudo guardado no aparelho.
const temTrafoEmCircuito = ({ projeto: p, emissoes }: EstudoQuadros) => p.circuitos.some((c) => c.transformador !== undefined)
  || emissoes.some((x) => x.trafosDosCircuitos !== undefined);

// O que a 0.6.0 não conhece: o curto-circuito, mesmo desligado, também no que já se emitiu. O campo é novo para ela, que assim
// recusa também o estudo guardado no aparelho.
const temCurto = ({ projeto: p, emissoes }: EstudoQuadros) => p.curto !== undefined || emissoes.some((x) => x.curto !== undefined);

// O que a 0.7.0 não conhece: a escolha dos circuitos analisados e a do disparo, também no que já se emitiu. Antes da
// conferência do leitor, o curto pode estar danificado.
const escolheNoCurto = (c: Pick<Curto, 'verificarDisparo' | 'particulares'> | null | undefined) =>
  c?.verificarDisparo !== undefined || Object.values(c?.particulares ?? {}).some((x) => x?.analisar !== undefined);
const temEscolhaNoCurto = ({ projeto: p, emissoes }: EstudoQuadros) => escolheNoCurto(p.curto) || emissoes.some((x) => escolheNoCurto(x.curto));

// O que a 0.7.1 não conhece: a fonte estimada ou de tabela, também no que já se emitiu.
const fonteNova = (c: Pick<Curto, 'fonte'> | null | undefined) =>
  c?.fonte?.modo === 'transformador' && [c.fonte.alimenta, c.fonte.tipo, c.fonte.automatica, c.fonte.deTabela].some((x) => x !== undefined);
const temFonteNova = ({ projeto: p, emissoes }: EstudoQuadros) => fonteNova(p.curto) || emissoes.some((x) => fonteNova(x.curto));

export const MODULOS: { [M in Estudo['modulo']]: Modulo<Extract<Estudo, { modulo: M }>> } = {
  'queda-tensao': {
    ler: estudoQueda,
    problema: problemaNaQueda,
    lugarNaEdicao: lugarNaQueda,
    versaoMinima: (e) => (temAmpacidade(e) ? 2 : 1),
  },
  quadros: {
    ler: estudoQuadros,
    problema: problemaNosQuadros,
    lugar: lugarNosQuadros,
    lugarNaEdicao: lugarNosQuadros,
    versaoMinima: (e) => (temFonteNova(e) ? 11 : temEscolhaNoCurto(e) ? 10 : temCurto(e) ? 9 : temTrafoEmCircuito(e) ? 8 : temTrafo(e) ? 7 : temGeral(e) ? 6 : temUnifilar(e) ? 5 : temFatoresPorQuadro(e) ? 4 : 3),
  },
};
const moduloDe = (e: Estudo) => MODULOS[e.modulo] as Modulo<Estudo>;

export const conhecido = (modulo: string) => Object.hasOwn(MODULOS, modulo);

const nomeDoModulo = chaveDe(MODULOS);
export const estudo: Leitor<Estudo> = (v, c) =>
  MODULOS[nomeDoModulo(registro(v, c).modulo, c ? `${c}.modulo` : 'modulo')].ler(v, c);

export const problemaNoEstudo = (e: Estudo, caminho: string, motivo: string) => moduloDe(e).problema(e, caminho, motivo);

// O que impediu a leitura de um estudo que veio de fora ou do banco. `inicio`: onde o estudo fica no caminho do erro.
export function explicar(bruto: unknown, { caminho, motivo, message }: ValorInvalido, inicio = ''): string {
  const modulo = (bruto as { modulo?: unknown } | null | undefined)?.modulo;
  if (typeof modulo !== 'string' || !conhecido(modulo)) return message;
  return MODULOS[modulo as Estudo['modulo']].lugar?.(bruto, caminho.slice(inicio.length), motivo) ?? message;
}

export function explicarEdicao(bruto: { modulo: string }, { caminho, motivo, message }: ValorInvalido): string {
  return conhecido(bruto.modulo) ? MODULOS[bruto.modulo as Estudo['modulo']].lugarNaEdicao(bruto, caminho, motivo) : message;
}

export const versaoMinima = (e: Estudo) => moduloDe(e).versaoMinima(e);
