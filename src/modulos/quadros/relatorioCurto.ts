// A parte do curto-circuito no relatório Word. Nenhuma conta nem veredito aqui: tudo vem de `r.curto` e do projeto.
import type { EstudoQuadros } from '../../estudos/tipos';
import { paraCampo } from '../../nucleo/numeros';
import type { Cabo, Passo } from '../../nucleo/tipos';
import type { Bloco, Tabela } from '../../relatorio/modelo';
import {
  alvosDoQuadro, capacidadeEm, casasNoPonto, escopoDoCurto, kaMinimo, nomeDoPrincipal, SEM_PERDAS, serve, textoDoConferido, textoDoCurto,
  verificacoesDe, type CurtoNaLinha, type ResultadoCurto, type Verificacao,
} from './curto';
import { comOsCamposNovos, deOndeAPotencia, MENOR_DA_TABELA, placaAdotada, semCargas, tipoDito, type PlacaAdotada } from './tabelaDeTrafos';
import { ALFA } from '../queda-tensao/calculo';
import { classeDaIsolacao } from '../ampacidade/calculo';
import { limitesDeCurto } from './impedancia';
import { circuitoAnalisado, circuitosAbaixo, nomeDoQuadro, type FonteDeCurto, type LinhaDeDisjuntor, type Projeto, type Quadro } from './projeto';
import { DO_CURTO, doCurto, sugerirSecoes, type ResultadoNaTela } from './rascunhos';

export type DoCurto = { e: EstudoQuadros; p: Projeto; r: ResultadoNaTela; quadros: Quadro[] };

const VEREDITOS = { atende: 'ATENDE', 'nao-atende': 'NÃO ATENDE', pendente: 'PENDENTE' };
const veredito = (v: Verificacao | undefined) => (v ? VEREDITOS[v.classe] : '–');
// A pior das verificações: o disjuntor não sai como ATENDE com o disparo reprovado.
const classeDe = (x: CurtoNaLinha): Verificacao['classe'] =>
  (['nao-atende', 'pendente'] as const).find((c) => verificacoesDe(x).some((v) => v.classe === c)) ?? 'atende';
const DAS_VERIFICACOES = (x: CurtoNaLinha) => ([['interrupção', x.interrupcao], ['disparo', x.disparo]] as const)
  .flatMap(([nome, v]) => (v ? [{ nome, ...v }] : []));
const comDisparo = (p: Projeto) => p.curto!.verificarDisparo === true;

const tabela = (titulo: string, colunas: string[], linhas: string[][], proporcoes: number[]): Bloco =>
  ({ tabela: { titulo, colunas, linhas, proporcoes, compacta: true } satisfies Tabela });

export const normasDoCurto = (p: Projeto) => [
  `NBR 5410:2004: 5.3.5.5 (curto-circuito: interrupção)${comDisparo(p) ? ', 6.3.4.3.2 (disparo)' : ''} e Tabela 30 (k dos condutores)`,
  'IEC 60909: fatores de tensão em baixa tensão e fator KT dos transformadores',
];

const MATERIAIS = { cobre: 'cobre', aluminio: 'alumínio' };

// As temperaturas e o k de cada isolação usada, como a conta os toma.
function dosCabos(cabos: Cabo[]): string[] {
  const deCada = new Map(cabos.flatMap((c) => {
    const limites = limitesDeCurto(c);
    const servico = classeDaIsolacao(c.isolacao);
    if (!limites || servico === null) return [];
    const nome = `${c.isolacao.trim()}, ${MATERIAIS[c.material]}${limites.temperatura === 140 ? ' acima de 300 mm²' : ''}`;
    return [[nome, `${nome}: ${servico} °C em serviço e ${limites.temperatura} °C no curto-circuito, k = ${limites.k}`] as const];
  }));
  if (!deCada.size) return [];
  const alfas = (['cobre', 'aluminio'] as const).filter((m) => cabos.some((c) => c.material === m)).map((m) => `${paraCampo(ALFA[m])} (${MATERIAIS[m]})`);
  return [`Cabos no curto-circuito: ${[...deCada.values()].join('; ')}. Vale a temperatura informada para o condutor, se for maior que a de serviço. `
    + `Resistência corrigida com α, por °C a partir de 20 °C, de ${alfas.join(' e ')}.`];
}

// ---- A fonte preenchida sozinha ----

type Transformadora = Extract<FonteDeCurto, { modo: 'transformador' }>;
// Só a fonte com os campos novos: a digitada na 0.7.1 sai como saía.
const fonteNova = (p: Projeto): Transformadora | null => {
  const f = p.curto!.fonte;
  return f.modo === 'transformador' && comOsCamposNovos(f) ? f : null;
};
// O transformador adotado, com a potência dita como estimada quando é. null: falta dado, ou há campo por terminar.
// `vazio`: a potência é a menor da tabela, por não haver cargas.
function adotadaDe({ e, p, r }: DoCurto): { placa: PlacaAdotada; comoSaiu: string | null; vazio?: true } | null {
  const f = fonteNova(p);
  if (!f || Object.keys(e.rascunhos[DO_CURTO] ?? {}).some((c) => c.startsWith('fonte.'))) return null;
  const { demandaKva, demandaDe, demandaIn } = r.curto!;
  const placa = placaAdotada(f, demandaKva);
  if ('falta' in placa) return null;
  if (!placa.estimada) return { placa, comoSaiu: null };
  if (f.alimenta === 'rua') return { placa, comoSaiu: 'suposição para o transformador da rua' };
  const demanda = { kva: demandaKva!, de: demandaDe!, in: demandaIn };
  return semCargas(demanda) ? { placa, comoSaiu: MENOR_DA_TABELA, vazio: true } : { placa, comoSaiu: deOndeAPotencia(demanda) };
}

const semPerdas = (x: PlacaAdotada) => x.perdasVazio === null || x.perdasTotais === null;

// Fora da tabela, a citação diz de que potência veio a impedância: vira frase, sem dois-pontos dobrados.
function premissaDaTabela(placa: PlacaAdotada, citacao: string): string {
  const deOutra = /^estimativa: impedância de (.+? kVA)(?: \((.+)\))?(, a favor da segurança)?$/.exec(citacao);
  if (!deOutra) return `${semPerdas(placa) ? 'Impedância' : 'Impedância e perdas'} do transformador por tabela, classe 15 kV: ${citacao}.`;
  const [, kva, documento, aFavor = ''] = deOutra;
  return `Impedância do transformador, classe 15 kV: a de ${kva}${aFavor}${documento ? ` (${documento})` : ''}.`;
}

function premissasDaFonte(c: DoCurto): string[] {
  const f = fonteNova(c.p);
  const adotada = adotadaDe(c);
  if (!f || !adotada) return [];
  const { placa, comoSaiu, vazio } = adotada;
  const daRua = f.alimenta === 'rua';
  return [
    ...(comoSaiu === null ? [] : [daRua
      ? `Rede da rua: a demanda da instalação não diz qual transformador a atende. Supõe-se um a óleo de ${paraCampo(placa.potencia)} kVA, `
        + 'de 150 kVA para cima conforme a potência pedida na origem.'
      : vazio ? `Potência do transformador estimada em ${paraCampo(placa.potencia)} kVA, ${comoSaiu}.`
        : `Potência do transformador estimada ${comoSaiu}: ${paraCampo(placa.potencia)} kVA, o menor da tabela que a atende.`]),
    ...(placa.citacao === null ? [] : [premissaDaTabela(placa, placa.citacao)]),
    ...(semPerdas(placa) ? [SEM_PERDAS] : []),
    ...(daRua && !f.cabo ? ['Sem o ramal, do transformador até a entrada, a origem é nos bornes do transformador, e o curto sai maior.'] : []),
  ];
}

// `cabos`: os usados no projeto. A Ik mínima só existe para o disparo.
export function premissasDoCurto(c: DoCurto, cabos: Cabo[]): string[] {
  const { p } = c;
  const fonte = p.curto!.fonte;
  const disparo = comDisparo(p);
  const daRede = fonte.modo === 'corrente'
    ? 'Fonte informada só em kA: sem o ângulo, vale em cada verificação o caso mais desfavorável; na origem se supõe Z0 = Z1.'
    : fonte.potenciaDeCurto === null
      ? `Sem a potência de curto-circuito da média tensão, a rede é considerada infinita${disparo ? '; a Ik mínima pode ser menor que a mostrada' : ''}.`
      : 'Rede de média tensão pela potência de curto-circuito informada, com R = 0,1 X.';
  const comTrafo = fonte.modo === 'transformador' || [...p.quadros, ...p.circuitos].some((x) => x.transformador);
  return [
    `Curto-circuito: impedâncias somadas em R e X da fonte até cada ponto. ${disparo
      ? 'Fatores de tensão da IEC 60909: 1,05 na Ik máxima e 0,95 na mínima. Com a tensão abaixo de 95% da nominal, a Ik mínima cai na mesma proporção.'
      : 'Fator de tensão da IEC 60909: 1,05 na Ik máxima.'}`,
    ...(comTrafo ? [`${disparo ? 'Só na Ik máxima, a' : 'A'} impedância de cada transformador é multiplicada por KT = 0,95 · 1,05 / (1 + 0,6 · xT), da IEC 60909, `
      + 'com xT a reatância dele em pu.'] : []),
    `${comTrafo ? 'O KT e ' : ''}${disparo ? `${comTrafo ? 'os' : 'Os'} fatores de tensão foram conferidos` : `${comTrafo ? 'o' : 'O'} fator de tensão ${comTrafo ? 'foram conferidos' : 'foi conferido'}`} `
      + 'em fontes secundárias, não no texto da norma.',
    disparo
      ? 'Ik máxima com os cabos a 20 °C. Ik mínima no fim da linha com o cabo dela na temperatura final de curto-circuito da isolação '
        + 'e os de cima na de serviço.'
      : 'Ik máxima com os cabos a 20 °C.',
    ...dosCabos(cabos),
    daRede,
    ...premissasDaFonte(c),
    ...(fonte.modo === 'transformador' && fonte.cabo
      ? [`${fonte.alimenta === 'rua' ? 'O ramal, do transformador até a entrada,' : 'O cabo do transformador da fonte até a origem'} entra na impedância.`] : []),
    `Interrupção: capacidade do disjuntor igual ou maior que a Ik máxima no ponto dele.${disparo
      ? ' Disparo: Ik mínima no fim da linha igual ou maior que a corrente que garante o instantâneo; sem o valor do fabricante, '
        + '5, 10 ou 20 × In (curvas B, C e D), só até 125 A.' : ''}`,
  ];
}

// ---- Fonte e correntes ----

function fonte(c: DoCurto): Bloco {
  const { e, p } = c;
  const f = p.curto!.fonte;
  const digitando = (campo: string) => Object.keys(e.rascunhos[DO_CURTO] ?? {}).some((c) => c === campo || c.startsWith(`${campo}.`));
  const valor = (campo: string, v: number | null, nada = '–') => (digitando(`fonte.${campo}`) ? '–' : v === null ? nada : paraCampo(v));
  const doCabo = () => {
    if (f.modo !== 'transformador' || !f.cabo) return 'não há';
    if (digitando('fonte.cabo')) return '–';
    const { origemCabo, arranjo, secao, neutro, condutoresPorFase, comprimento } = f.cabo;
    const dito = (v: number | null) => (v === null ? '–' : paraCampo(v));
    return `${origemCabo.trim() || '–'}, ${arranjo ? arranjo : 'arranjo automático'}: ${condutoresPorFase > 1 ? `${condutoresPorFase} por fase, ` : ''}`
      + `${dito(secao)} mm², neutro ${dito(neutro)} mm², ${dito(comprimento)} m`;
  };
  // As linhas do transformador que a fonte nova muda: quem alimenta, o que é estimado e de onde vieram os números.
  const nova = fonteNova(p);
  const adotada = adotadaDe(c);
  const placa = adotada?.placa;
  const dado = (campo: 'impedancia' | 'perdasVazio' | 'perdasTotais') => {
    if (!nova) return valor(campo, (f as Transformadora)[campo]);
    const v = placa ? placa[campo] : (f as Transformadora)[campo];
    return placa || !nova.deTabela ? valor(campo, v, 'não informadas') : '–';
  };
  const potencia = () => (!placa ? valor('potencia', (f as Transformadora).potencia)
    : adotada!.vazio ? `${paraCampo(placa.potencia)}, ${adotada!.comoSaiu}`
    : `${paraCampo(placa.potencia)}${adotada!.comoSaiu === null ? '' : `, estimada${nova!.alimenta === 'rua' ? ':' : ''} ${adotada!.comoSaiu}`}`);
  const deOnde = (x: PlacaAdotada): string[] => [
    semPerdas(x) ? 'Origem da impedância' : 'Origem da impedância e das perdas',
    x.citacao === null ? 'valores informados' : `${x.citacao}${x.estimada ? '' : '; valores de tabela, a confirmar com a placa'}`,
  ];
  const linhas = f.modo === 'corrente' ? [
    ['Modo', 'Corrente de curto conhecida'],
    ['Ik máxima na origem (kA)', valor('maxima', f.maxima, 'não informada')],
    ...(comDisparo(p) ? [['Ik mínima na origem (kA)', valor('minima', f.minima, 'não informada')]] : []), // só o disparo a usa
  ] : [
    ...(nova ? [
      ['Alimentação', nova.alimenta === 'rua' ? 'Rede da rua (baixa tensão)' : 'Transformador próprio'],
      ...(tipoDito(nova) ? [['Tipo', nova.tipo === 'seco' ? 'A seco' : 'A óleo']] : []),
    ] : [['Modo', 'Transformador']]),
    ['Ligação', 'Triângulo-estrela'],
    ['Potência (kVA)', potencia()],
    ['Impedância (%)', dado('impedancia')],
    ['Perdas em vazio (W)', dado('perdasVazio')],
    ['Perdas totais (W)', dado('perdasTotais')],
    ...(placa ? [deOnde(placa)] : []),
    ['Secundário (V)', `${paraCampo(p.tensaoLinha)}/${paraCampo(p.tensaoFase)}`],
    ['Potência de curto-circuito da média tensão (MVA)', valor('potenciaDeCurto', f.potenciaDeCurto, 'não informada: rede considerada infinita')],
    [nova?.alimenta === 'rua' ? 'Ramal, do transformador até a entrada' : 'Cabo até a origem', doCabo()],
  ];
  return { tabela: { titulo: 'Fonte do curto-circuito', colunas: ['Item', 'Fonte do curto-circuito'], proporcoes: [2, 3], linhas } };
}

const emKaMinimo = (ik: number | null) => (ik === null ? '–' : `${paraCampo(kaMinimo(ik))} kA`);

function pontos({ quadros }: DoCurto, curto: ResultadoCurto): Bloco {
  const linhas = [{ nome: 'Origem', ik: curto.origem }, ...quadros.map((q) => ({ nome: nomeDoQuadro(q), ik: curto.quadros[q.id] }))];
  return tabela('Corrente de curto-circuito em cada ponto', ['Ponto', 'Ik máxima', 'kA mínimo do disjuntor'],
    linhas.map(({ nome, ik }) => {
      const maxima = ik?.maxima ?? null;
      return [nome, textoDoCurto(maxima, casasNoPonto(curto, maxima)), emKaMinimo(maxima)];
    }), [3, 2, 3]);
}

// Sem linha no curto e só com cargas de reserva: o trecho não é dimensionado.
function soDeReserva({ p, quadros }: DoCurto, id: string): boolean {
  const circuito = p.circuitos.find((c) => c.id === id);
  // O circuito só de reserva que não foi marcado não é analisado: não entra.
  if (circuito && !circuitoAnalisado(p, circuito)) return false;
  const circuitos = circuito ? [circuito] : circuitosAbaixo(p, quadros, id);
  return circuitos.length > 0 && circuitos.every((c) => c.cargas.length > 0 && c.cargas.every((x) => x.reserva));
}

// Os disjuntores analisados, na ordem dos quadros, com o nome de cada um. O circuito leva o quadro: o número se repete.
export function locaisDoCurto(c: DoCurto): [alvo: string, local: string][] {
  const { p, quadros } = c;
  return quadros.flatMap((q) => alvosDoQuadro(p, q)
    .filter(([alvo]) => c.r.curto!.linhas[alvo] || (!alvo.includes(':') && soDeReserva(c, alvo)))
    .map(([alvo, titulo]): [string, string] => {
      const doCircuito = p.circuitos.some((x) => x.id === alvo.split(':')[0]);
      return [alvo, doCircuito ? `${nomeDoQuadro(q)}, ${titulo}` : (alvo === q.id && nomeDoPrincipal(q)) || titulo];
    }));
}

// ---- Disjuntores ----

// Cada linha usada sai uma vez, com o que ela tem nas correntes e tensões em que é usada.
function linhasUsadas({ p }: DoCurto, curto: ResultadoCurto): Bloco[] {
  const unicos = (v: string[]) => [...new Set(v)];
  const linhas = p.curto!.disjuntores.flatMap((linha: LinhaDeDisjuntor) => {
    const usos = Object.values(curto.linhas).flatMap((x) => (x.linha?.id === linha.id && x.disjuntor ? [x.disjuntor] : []))
      .sort((a, b) => a.in - b.in || a.tensao - b.tensao);
    if (!usos.length) return [];
    const faixas = usos.map((u) => ({ in: u.in, faixa: serve(linha, { ...u, curva: u.curva ?? 'C' }) }));
    const capacidades = unicos([...usos].sort((a, b) => a.tensao - b.tensao)
      .map((u) => `${paraCampo(capacidadeEm(linha, u.tensao)?.ka ?? NaN)} kA em ${paraCampo(u.tensao)} V`));
    const disparos = unicos(faixas.map((x) => (x.faixa?.disparo == null ? 'da curva (5, 10 ou 20 × In)' : `${paraCampo(x.in)} A: ${paraCampo(x.faixa.disparo)} A`)));
    return [[
      linha.nome.trim() || 'linha sem nome', capacidades.join('; '), ...(comDisparo(p) ? [disparos.join('; ')] : []), linha.fonte.trim() || 'não informada',
    ]];
  });
  return linhas.length ? [tabela('Linhas de disjuntores usadas',
    ['Linha de disjuntores', 'Capacidade de interrupção', ...(comDisparo(p) ? ['Disparo instantâneo'] : []), 'Fonte'], linhas,
    comDisparo(p) ? [22, 30, 24, 24] : [28, 36, 36])] : [];
}

// Os valores informados que passam na frente dos da linha de catálogo. O kA escolhido sem linha já está na tabela dos analisados.
function proprios(c: DoCurto, curto: ResultadoCurto): Bloco[] {
  const { e, p } = c;
  const { particulares, disjuntores } = p.curto!;
  const linhas = locaisDoCurto(c).flatMap(([alvo, local]) => {
    const { linhaId, capacidade, disparo } = particulares[alvo] ?? {};
    const doDisparo = comDisparo(p) ? disparo : undefined;
    if (linhaId === undefined && doDisparo === undefined && (capacidade === undefined || !curto.linhas[alvo]?.linha)) return [];
    const digitando = Object.keys(e.rascunhos[alvo] ?? {}).some((campo) => doCurto(alvo, campo));
    const dito = (v: unknown, texto: () => string) => (digitando || v === undefined ? '–' : texto());
    return [[
      local,
      linhaId === undefined ? '–' : disjuntores.find((x) => x.id === linhaId)?.nome.trim() || 'linha sem nome',
      dito(capacidade, () => `${paraCampo(capacidade!.ka)} kA até ${paraCampo(capacidade!.tensao)} V`),
      ...(comDisparo(p) ? [dito(disparo, () => `${paraCampo(disparo!)} A`)] : []),
    ]];
  });
  return linhas.length ? [tabela('Valores informados para um disjuntor',
    ['Disjuntor', 'Linha escolhida', 'Capacidade própria', ...(comDisparo(p) ? ['Disparo próprio'] : [])], linhas,
    comDisparo(p) ? [40, 22, 22, 16] : [44, 28, 28])] : [];
}

// ---- Disjuntores analisados ----

// A tabela, os motivos de quem não passa e a especificação para a compra.
function analisados(c: DoCurto, curto: ResultadoCurto): Bloco[] {
  const { p, e } = c;
  const locais = locaisDoCurto(c);
  if (!locais.length) return [];
  const disparo = comDisparo(p);
  const linhas = locais.map(([alvo, local]) => {
    const x = curto.linhas[alvo];
    if (!x) return [local, 'só reserva', '–', '–', '–', ...(disparo ? ['–'] : [])];
    return [
      local, textoDoConferido(x), textoDoCurto(x.noInicio.maxima, x.casas?.maxima), x.capacidade === null ? '–' : `${paraCampo(x.capacidade)} kA`,
      VEREDITOS[classeDe(x)], ...(disparo ? [veredito(x.disparo)] : []),
    ];
  });
  // Os motivos e o que resolve, só do que não atende ou está pendente; o mesmo texto em vários sai uma vez.
  const motivos = new Map<string, string[]>();
  for (const [alvo, local] of locais) {
    const x = curto.linhas[alvo];
    const falhas = verificacoesDe(x).filter((v) => v.classe !== 'atende');
    if (!falhas.length) continue;
    const secoes = x.secaoASugerir ? sugerirSecoes(p, e.rascunhos, alvo) : [];
    const texto = [...new Set([...falhas.map((v) => v.texto), ...x.sugestoes, ...secoes])].join(' ');
    const chave = `${VEREDITOS[classeDe(x)]}\n${texto}`;
    motivos.set(chave, [...(motivos.get(chave) ?? []), local]);
  }
  const especificados = locais.flatMap(([alvo, local]) => (curto.linhas[alvo] ? [[local, curto.linhas[alvo].especificacao ?? '–']] : []));
  const comI2t = locais.some(([alvo]) => curto.linhas[alvo]?.especificacao?.includes('I²t'));
  return [
    tabela('Disjuntores analisados', ['Local', 'Disjuntor', 'Curto no ponto', 'kA do disjuntor', 'Situação', ...(disparo ? ['Disparo'] : [])],
      linhas, disparo ? [30, 20, 13, 12, 13, 12] : [34, 24, 14, 13, 15]),
    ...(motivos.size ? [{ topicos: [...motivos].map(([chave, quais]) => {
      const [classe, texto] = chave.split('\n');
      return `${classe} – ${quais.join(', ')}: ${texto}`;
    }) }] : []),
    ...(especificados.length ? [tabela('Especificação dos disjuntores analisados', ['Local', 'Especificação para compra'], especificados, [30, 70])] : []),
    ...(comI2t ? [{ texto: 'I²t máximo: o que o cabo suporta (k²·S², NBR 5410, Tabela 30). Compare com o catálogo do disjuntor na compra.' }] : []),
  ];
}

export function secaoDoCurto(c: DoCurto): Bloco[] {
  const curto = c.r.curto!;
  return [
    { texto: `${escopoDoCurto(comDisparo(c.p))} São analisados os disjuntores dos quadros e os dos circuitos marcados. `
      + 'Os fatores e as hipóteses estão nas premissas.' },
    fonte(c),
    pontos(c, curto),
    ...analisados(c, curto),
    ...linhasUsadas(c, curto),
    ...proprios(c, curto),
  ];
}

// ---- Memória ----

// O que o curto soma à memória de um trecho: os passos das verificações e o veredito de cada uma.
export const memoriaDaLinha = (x: CurtoNaLinha | undefined): { passos: Passo[]; textos: string[] } => ({
  passos: verificacoesDe(x).flatMap((v) => v.passos),
  textos: x ? DAS_VERIFICACOES(x).map((v) => `Curto-circuito, ${v.nome}: ${v.texto}`) : [],
});
