import { chaveCabo } from '../catalogo/csv';
import { ORIGEM_PADRAO } from '../catalogo/fabrica';
import type { Cenario } from '../estudos/tipos';
import { calcular, type Entrada, type Resultado, type Sistema } from '../modulos/queda-tensao/calculo';
import { lerNumero, paraCampo } from '../nucleo/numeros';
import type { Cabo, Erro } from '../nucleo/tipos';
import {
  campoDaInstalacao, comInstalacaoGravada, comMudancaNaInstalacao, ehNumerico, instalacaoDosCampos,
  porConferir, valorInst, type CampoInst,
} from './camposInstalacao';

// Texto de cada campo do formulário, exatamente como foi digitado.
export type Campos = Record<string, string>;

export const ID_MANUAL = 'manual';
const NOME_MANUAL = 'Cabo informado';

export const PADROES: Campos = {
  sistema: 'tri', tensao: '380', cargaTipo: 'corrente', corrente: '', potencia: '', rendimento: '',
  fp: '0,92', natureza: 'indutiva', comprimento: '', condutores: '1', tempCondutor: '70',
  limitePct: '', limiteReferencia: '',
  caboModo: '', caboId: '', caboNome: '', origem: '', material: 'cobre', isolacao: '', arranjo: '',
  secao: '', r: '', tempRef: '', x: '', fonte: '',
  instMetodo: '',
};

export function camposDoCabo(c: Cabo): Campos {
  return {
    caboId: c.id, caboNome: c.nome, origem: c.origem, material: c.material, isolacao: c.isolacao,
    arranjo: c.arranjo, secao: paraCampo(c.secao), r: paraCampo(c.r), tempRef: paraCampo(c.tempRef),
    x: paraCampo(c.x), fonte: c.fonte,
  };
}

// A escolha de um cabo do catálogo, com os filtros que levam a ele.
export const escolhaDoCabo = (c: Cabo): Campos => ({
  ...camposDoCabo(c), caboModo: 'catalogo', filtroOrigem: c.origem, filtroArranjo: c.arranjo,
});

// Sem cabo escolhido (ao trocar a origem ou o arranjo).
export const SEM_CABO: Campos = {
  caboId: '', caboNome: '', isolacao: '', secao: '', r: '', tempRef: '', x: '', fonte: '',
};

const TRIFOLIO = '3 condutores em trifólio';
const JUSTAPOSTOS = '2 condutores justapostos';

// O arranjo de partida de cada sistema; em CC não há.
const arranjoDo = (sistema: string) =>
  sistema === 'tri' ? TRIFOLIO : sistema === 'mono' || sistema === 'bi' ? JUSTAPOSTOS : '';

// Os filtros do catálogo quando nada foi escolhido (estudo novo, volta do cabo à mão): falta só a seção.
export const filtrosPadrao = (sistema: string): Campos => ({
  filtroOrigem: ORIGEM_PADRAO, filtroArranjo: arranjoDo(sistema),
});

const fase = (sistema: string) => sistema === 'mono' || sistema === 'bi';

// Entre trifásico e mono ou bifásico, o arranjo de partida do sistema anterior vai para o do novo, com a
// mesma origem e a mesma seção. Em qualquer outra troca, o cabo fica como está.
export function trocaDeSistema(c: Campos, sistema: string, catalogo: Cabo[]): Campos {
  const temCabo = c.caboId !== '' && c.caboId !== ID_MANUAL;
  const atual = temCabo ? c.arranjo : c.filtroArranjo;
  const entreTriEFase = (c.sistema === 'tri' && fase(sistema)) || (fase(c.sistema) && sistema === 'tri');
  if (!entreTriEFase || atual !== arranjoDo(c.sistema)) return { sistema };
  const novo = arranjoDo(sistema);
  if (temCabo) {
    const chave = chaveCabo({ ...caboDosCampos(c), arranjo: novo });
    const equivalente = catalogo.find((cabo) => chaveCabo(cabo) === chave);
    return equivalente
      ? { sistema, ...camposDoCabo(equivalente), filtroOrigem: equivalente.origem, filtroArranjo: novo }
      : { sistema };
  }
  // Sem nenhum cabo da origem (ainda carregando), o filtro acompanha o sistema.
  const daOrigem = catalogo.filter((cabo) => cabo.origem === c.filtroOrigem);
  return daOrigem.length === 0 || daOrigem.some((cabo) => cabo.arranjo === novo)
    ? { sistema, filtroArranjo: novo }
    : { sistema };
}

function camposDaEntrada(e: Entrada): Campos {
  return comInstalacaoGravada({
    ...PADROES,
    sistema: e.sistema,
    tensao: paraCampo(e.tensao),
    cargaTipo: e.carga.tipo,
    ...(e.carga.tipo === 'corrente'
      ? { corrente: paraCampo(e.carga.a) }
      : { potencia: paraCampo(e.carga.w), rendimento: paraCampo(e.carga.rendimento) }),
    fp: paraCampo(e.fp),
    natureza: e.natureza,
    comprimento: paraCampo(e.comprimento),
    condutores: paraCampo(e.condutoresPorFase),
    tempCondutor: paraCampo(e.tempCondutor),
    limitePct: paraCampo(e.limitePct),
    limiteReferencia: e.limiteReferencia,
    ...camposDoCabo(e.cabo),
    caboModo: e.cabo.id === ID_MANUAL ? 'manual' : 'catalogo',
    // Em CC, o que não foi digitado foi gravado com um valor neutro: volta vazio, para não valer em CA.
    ...(e.sistema === 'cc' && e.cabo.id === ID_MANUAL && e.cabo.x === 0 ? { x: '' } : {}),
    ...(e.sistema === 'cc' && e.fp === 1 ? { fp: '' } : {}),
  }, e.instalacao);
}

export function camposDoCenario(c: Cenario): Campos {
  return c.entrada ? camposDaEntrada(c.entrada) : { ...PADROES, ...c.rascunho };
}

// Campo vazio ou ilegível vira NaN, que o cálculo recusa apontando o campo.
const n = (texto: string) => lerNumero(texto) ?? NaN;

function caboDosCampos(c: Campos): Cabo {
  const manual = c.caboModo === 'manual' || c.caboId === ID_MANUAL;
  return {
    id: manual ? ID_MANUAL : c.caboId || ID_MANUAL,
    nome: c.caboNome || NOME_MANUAL,
    origem: c.origem,
    material: c.material === 'aluminio' ? 'aluminio' : 'cobre',
    isolacao: c.isolacao,
    arranjo: c.arranjo,
    secao: n(c.secao),
    r: n(c.r),
    tempRef: n(c.tempRef),
    x: n(c.x),
    fonte: c.fonte,
  };
}

function candidata(c: Campos): Entrada {
  const cc = c.sistema === 'cc';
  const cabo = caboDosCampos(c);
  // Em CC, fp e X não entram na conta nem aparecem na tela; só precisam ser números para gravar.
  if (cc && !Number.isFinite(cabo.x)) cabo.x = 0;
  // No catálogo sem cabo escolhido, o que ficou digitado à mão não está na tela e não vale.
  if (c.caboModo === 'catalogo' && c.caboId === ID_MANUAL) Object.assign(cabo, { secao: NaN, r: NaN, tempRef: NaN, x: NaN });
  const fp = n(c.fp);
  const instalacao = instalacaoDosCampos(c);
  return {
    sistema: c.sistema as Sistema,
    tensao: n(c.tensao),
    carga: c.cargaTipo === 'potencia'
      ? { tipo: 'potencia', w: n(c.potencia), rendimento: n(c.rendimento) }
      : { tipo: 'corrente', a: n(c.corrente) },
    fp: cc && !Number.isFinite(fp) ? 1 : fp,
    natureza: c.natureza === 'capacitiva' ? 'capacitiva' : 'indutiva',
    comprimento: n(c.comprimento),
    cabo,
    condutoresPorFase: n(c.condutores),
    tempCondutor: n(c.tempCondutor),
    limitePct: n(c.limitePct),
    limiteReferencia: c.limiteReferencia,
    ...(instalacao && { instalacao }),
  };
}

// Nome do campo do formulário para cada campo apontado pelo cálculo.
const DO_FORMULARIO: Record<string, (c: Campos) => string> = {
  carga: (c) => (c.cargaTipo === 'potencia' ? 'potencia' : 'corrente'),
  condutoresPorFase: () => 'condutores',
};

export type Avaliacao =
  | { entrada: Entrada; resultado: Resultado; erros: null }
  | { entrada: null; resultado: null; erros: Record<string, string> };

function nomeNoFormulario(campo: string, c: Campos): string {
  const daInstalacao = /^instalacao\.(.+)$/.exec(campo)?.[1];
  return daInstalacao ? campoDaInstalacao(daInstalacao, c) : DO_FORMULARIO[campo]?.(c) ?? campo;
}

// Os textos em que se digita um número; nos da instalação, o que vale pode ser a sugestão.
function textoDe(nome: string, c: Campos): string {
  if (!nome.startsWith('inst')) return (c[nome] ?? '').trim();
  return ehNumerico(nome) ? valorInst(nome as CampoInst, c).trim() : '';
}

function errosDosCampos(c: Campos, doCalculo: Erro[]): Record<string, string> {
  const erros = Object.fromEntries(doCalculo.map(({ campo, mensagem }) => {
    const nome = nomeNoFormulario(campo, c);
    const texto = textoDe(nome, c);
    return [nome, texto && lerNumero(texto) === null
      ? `"${texto}" não é um número claro. Use vírgula nas casas decimais (ex.: 2,5 ou 1250).`
      : mensagem];
  }));
  if (erros.instTipoCabo && !valorInst('instTipoCabo', c)) erros.instTipoCabo = 'Escolha o tipo de cabo.';
  return erros;
}

const DADOS_DO_CABO = ['secao', 'r', 'x', 'tempRef'];

// `temCatalogo` decide o modo de um formulário que ainda não escolheu um.
export function avaliar(c: Campos, temCatalogo = false): Avaliacao {
  const entrada = candidata(c);
  const saida = calcular(entrada);
  const conferir = porConferir(c);
  if (saida.ok && Object.keys(conferir).length === 0) return { entrada, resultado: saida.resultado, erros: null };

  const erros = {
    ...conferir,
    ...errosDosCampos(c, saida.ok ? [] : saida.erros),
  };
  const modo = c.caboModo || (temCatalogo ? 'catalogo' : 'manual');
  if (modo === 'catalogo' && (!c.caboId || c.caboId === ID_MANUAL)) {
    // O que falta é escolher o cabo, não digitar os dados dele.
    for (const nome of DADOS_DO_CABO) delete erros[nome];
    // O tipo e a classe virão dele.
    for (const nome of ['instTipoCabo', 'instClasse'] as const) if (!valorInst(nome, c)) delete erros[nome];
    erros.cabo = 'Escolha o cabo no catálogo (origem, arranjo e seção).';
  }
  return { entrada: null, resultado: null, erros };
}

// Toda alteração do formulário passa por aqui: as sugestões da instalação acompanham, as escolhas ficam.
export const comMudanca = (c: Campos, mudanca: Campos): Campos =>
  comMudancaNaInstalacao(c, mudanca, (estado) => {
    // Menos circuitos que condutores por fase não é impossível: o número fica, e falta só conferir.
    const saida = calcular(candidata({ ...estado, instParalelosConferidos: 'sim' }));
    return saida.ok ? {} : errosDosCampos(estado, saida.erros);
  });

// Como o cenário é gravado: a entrada só quando completa; senão, o texto digitado.
export function cenarioComCampos(cenario: Cenario, c: Campos): Cenario {
  const { entrada } = avaliar(c);
  return { ...cenario, entrada, rascunho: entrada ? null : c };
}
