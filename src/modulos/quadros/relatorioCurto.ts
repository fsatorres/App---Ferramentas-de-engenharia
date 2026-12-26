// A parte do curto-circuito no relatório Word. Nenhuma conta nem veredito aqui: tudo vem de `r.curto` e do projeto.
import type { EstudoQuadros } from '../../estudos/tipos';
import { formatar, paraCampo } from '../../nucleo/numeros';
import type { Cabo, Passo } from '../../nucleo/tipos';
import type { Bloco, Tabela } from '../../relatorio/modelo';
import {
  alvosDoQuadro, capacidadeEm, casasNoPonto, serve, textoDaCorrente, textoDoConferido, verificacoesDe, type CurtoNaLinha, type ResultadoCurto, type Verificacao,
} from './curto';
import { ALFA } from '../queda-tensao/calculo';
import { classeDaIsolacao } from '../ampacidade/calculo';
import { limitesDeCurto } from './impedancia';
import { circuitosAbaixo, nomeDoAlvo, nomeDoQuadro, type LinhaDeDisjuntor, type Projeto, type Quadro } from './projeto';
import { DO_CURTO, doCurto, sugerirSecoes, type ResultadoNaTela } from './rascunhos';

export type DoCurto = { e: EstudoQuadros; p: Projeto; r: ResultadoNaTela; quadros: Quadro[] };

const VEREDITOS = { atende: 'ATENDE', 'nao-atende': 'NÃO ATENDE', pendente: 'PENDENTE' };
const veredito = (v: Verificacao | undefined) => (v ? VEREDITOS[v.classe] : '–');
const DAS_VERIFICACOES = (x: CurtoNaLinha) => ([['interrupção', x.interrupcao], ['disparo', x.disparo], ['cabo', x.cabo]] as const)
  .flatMap(([nome, v]) => (v ? [{ nome, ...v }] : []));

export const BARRAMENTO_E_DPS = 'Barramento e DPS precisam suportar a Ik de cada quadro: o app não verifica.';

const tabela = (titulo: string, colunas: string[], linhas: string[][], proporcoes: number[]): Bloco =>
  ({ tabela: { titulo, colunas, linhas, proporcoes, compacta: true } satisfies Tabela });

export const normasDoCurto = [
  'NBR 5410:2004: 5.3.5.5 (curto-circuito: interrupção e aquecimento), 6.3.4.3.2 (disparo) e Tabela 30 (k dos condutores)',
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

// `cabos`: os usados no projeto.
export function premissasDoCurto(p: Projeto, cabos: Cabo[]): string[] {
  const fonte = p.curto!.fonte;
  const daRede = fonte.modo === 'corrente'
    ? 'Fonte informada só em kA: sem o ângulo, vale em cada verificação o caso mais desfavorável; na origem se supõe Z0 = Z1.'
    : fonte.potenciaDeCurto === null
      ? 'Sem a potência de curto-circuito da média tensão, a rede é considerada infinita; a Ik mínima pode ser menor que a mostrada.'
      : 'Rede de média tensão pela potência de curto-circuito informada, com R = 0,1 X.';
  const comTrafo = fonte.modo === 'transformador' || [...p.quadros, ...p.circuitos].some((x) => x.transformador);
  return [
    'Curto-circuito: impedâncias somadas em R e X da fonte até cada ponto. Fatores de tensão da IEC 60909: 1,05 na Ik máxima e '
      + '0,95 na mínima. Com a tensão abaixo de 95% da nominal, a Ik mínima cai na mesma proporção.',
    ...(comTrafo ? ['Só na Ik máxima, a impedância de cada transformador é multiplicada por KT = 0,95 · 1,05 / (1 + 0,6 · xT), da IEC 60909, '
      + 'com xT a reatância dele em pu.'] : []),
    `${comTrafo ? 'O KT e os fatores de tensão foram conferidos' : 'Os fatores de tensão foram conferidos'} em fontes secundárias, não no texto da norma.`,
    'Ik máxima com os cabos a 20 °C. Ik mínima no fim da linha com o cabo dela na temperatura final de curto-circuito da isolação '
      + 'e os de cima na de serviço.',
    ...dosCabos(cabos),
    daRede,
    ...(fonte.modo === 'transformador' && fonte.cabo ? ['O cabo do transformador da fonte até a origem só entra na impedância: não é verificado em capacidade, queda nem curto-circuito.'] : []),
    'Interrupção: capacidade do disjuntor igual ou maior que a Ik máxima no ponto dele. Disparo: Ik mínima no fim da linha igual ou '
      + 'maior que a corrente que garante o instantâneo; sem o valor do fabricante, 5, 10 ou 20 × In (curvas B, C e D), só até 125 A.',
    'Cabo: I²t do disjuntor até k²S². Com o disparo atendido, basta I² × 0,1 s caber, supondo a abertura em até 0,1 s. Sem o I²t, '
      + 'vale a conferência no catálogo, com a referência; sem ela, fica pendente.',
    'Geradores, geração solar e baterias não entram na conta, nem a contribuição dos motores. Não se verificam a capacidade de '
      + 'interrupção do polo neutro e as faltas entre um transformador e o disjuntor do secundário dele.',
    'O aquecimento do condutor de proteção no curto-circuito não é verificado: a seção dele vem da Tabela 58 da NBR 5410.',
    `${BARRAMENTO_E_DPS} Também ficam fora a seletividade, a coordenação de retaguarda e a proteção contra choques.`,
  ];
}

// ---- Fonte e correntes ----

function fonte({ e, p }: DoCurto): Bloco {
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
  const linhas = f.modo === 'corrente' ? [
    ['Modo', 'Corrente de curto conhecida'],
    ['Ik máxima na origem (kA)', valor('maxima', f.maxima, 'não informada')],
    ['Ik mínima na origem (kA)', valor('minima', f.minima, 'não informada')],
  ] : [
    ['Modo', 'Transformador'],
    ['Ligação', 'Triângulo-estrela'],
    ['Potência (kVA)', valor('potencia', f.potencia)],
    ['Impedância (%)', valor('impedancia', f.impedancia)],
    ['Perdas em vazio (W)', valor('perdasVazio', f.perdasVazio)],
    ['Perdas totais (W)', valor('perdasTotais', f.perdasTotais)],
    ['Secundário (V)', `${paraCampo(p.tensaoLinha)}/${paraCampo(p.tensaoFase)}`],
    ['Potência de curto-circuito da média tensão (MVA)', valor('potenciaDeCurto', f.potenciaDeCurto, 'não informada: rede considerada infinita')],
    ['Cabo até a origem', doCabo()],
  ];
  return { tabela: { titulo: 'Fonte do curto-circuito', colunas: ['Item', 'Fonte do curto-circuito'], proporcoes: [2, 3], linhas } };
}

function pontos({ quadros }: DoCurto, curto: ResultadoCurto): Bloco {
  const linhas = [{ nome: 'Origem', ik: curto.origem }, ...quadros.map((q) => ({ nome: nomeDoQuadro(q), ik: curto.quadros[q.id] }))];
  return tabela('Corrente de curto-circuito máxima nos quadros', ['Ponto', 'Ik máxima', 'Falta que dá a máxima'],
    linhas.map(({ nome, ik }) => [nome, textoDaCorrente(ik?.maxima ?? null, casasNoPonto(curto, ik?.maxima ?? null)), ik?.tipo ?? '–']), [3, 2, 3]);
}

// ---- Disjuntores e conferências ----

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
    const energias = faixas.flatMap((x) => (x.faixa?.energia ? [x.faixa.energia] : []));
    const comI2t = !energias.length ? 'não informado' : energias.length === faixas.length ? 'informado' : 'em parte';
    return [[
      linha.nome.trim() || 'linha sem nome', capacidades.join('; '), disparos.join('; '), comI2t, linha.fonte.trim() || 'não informada',
      unicos(energias.map(({ fonte }) => (!fonte?.trim() ? 'fonte do I²t não informada' : fonte.trim() === linha.fonte.trim() ? 'a mesma' : fonte.trim()))).join('; ') || '–',
    ]];
  });
  return linhas.length ? [tabela('Linhas de disjuntores usadas',
    ['Linha de disjuntores', 'Capacidade de interrupção', 'Disparo instantâneo', 'I²t', 'Fonte', 'Fonte do I²t'], linhas, [16, 17, 20, 11, 18, 18])] : [];
}

// Os valores informados para um disjuntor, que passam na frente dos da linha.
function proprios({ e, p }: DoCurto, curto: ResultadoCurto): Bloco[] {
  const { particulares, disjuntores } = p.curto!;
  const linhas = Object.keys(curto.linhas).flatMap((alvo) => {
    const { linhaId, capacidade, disparo, energia } = particulares[alvo] ?? {};
    if (linhaId === undefined && capacidade === undefined && disparo === undefined && energia === undefined) return [];
    const digitando = Object.keys(e.rascunhos[alvo] ?? {}).some((campo) => doCurto(alvo, campo));
    const dito = (v: unknown, texto: () => string) => (digitando || v === undefined ? '–' : texto());
    return [[
      nomeDoAlvo(p, alvo),
      linhaId === undefined ? '–' : disjuntores.find((x) => x.id === linhaId)?.nome.trim() || 'linha sem nome',
      dito(capacidade, () => `${paraCampo(capacidade!.ka)} kA até ${paraCampo(capacidade!.tensao)} V`),
      dito(disparo, () => `${paraCampo(disparo!)} A`),
      dito(energia, () => `${formatar(energia!.i2t, 0)} A²s, até ${paraCampo(energia!.ik)} kA e ${paraCampo(energia!.tensao)} V`),
    ]];
  });
  return linhas.length ? [tabela('Valores informados para um disjuntor',
    ['Linha', 'Linha escolhida', 'Capacidade própria', 'Disparo próprio', 'I²t próprio'], linhas, [30, 17, 17, 12, 24])] : [];
}

// Só as que valem: o que a linha tem hoje e, à parte, o que foi conferido. A que deixou de valer aparece no motivo da linha.
function conferencias({ p }: DoCurto, curto: ResultadoCurto): Bloco[] {
  const linhas = Object.entries(curto.linhas).flatMap(([alvo, x]) => {
    const c = x.conferido ? p.curto!.particulares[alvo]?.conferido : undefined;
    if (!c) return [];
    const { ik, secao, neutro, in: corrente } = x.aConferir!;
    const secoes = (fase: number, doNeutro: number | null) => `${paraCampo(fase)}${doNeutro === null ? '' : ` (neutro ${paraCampo(doNeutro)})`}`;
    return [[
      nomeDoAlvo(p, alvo), c.referencia.trim(), textoDaCorrente(ik), textoDaCorrente(c.ik), secoes(secao, neutro), secoes(c.secao, c.neutro), paraCampo(corrente),
    ]];
  });
  return linhas.length ? [
    tabela('Cabos conferidos no catálogo do fabricante', ['Linha', 'Referência do catálogo', 'Ik no cabo', 'Ik conferida (até)', 'Seção (mm²)', 'Seção conferida (a partir de)', 'In (A)'],
      linhas, [23, 25, 10, 12, 12, 12, 6]),
  ] : [];
}

// ---- Resultado por quadro ----

// Sem linha no curto e só com cargas de reserva: o trecho não é dimensionado.
function soDeReserva({ p, quadros }: DoCurto, id: string): boolean {
  const circuitos = p.circuitos.some((c) => c.id === id) ? p.circuitos.filter((c) => c.id === id) : circuitosAbaixo(p, quadros, id);
  return circuitos.length > 0 && circuitos.every((c) => c.cargas.length > 0 && c.cargas.every((x) => x.reserva));
}

function doQuadro(c: DoCurto, curto: ResultadoCurto, q: Quadro): Bloco[] {
  const { p, e } = c;
  const alvos = alvosDoQuadro(p, q).filter(([alvo]) => curto.linhas[alvo] || (!alvo.includes(':') && soDeReserva(c, alvo)));
  if (!alvos.length) return [];
  const linhas = alvos.map(([alvo, titulo]) => {
    const x = curto.linhas[alvo];
    if (!x) return [titulo, 'só reserva', '–', '–', '–', '–', '–'];
    return [
      titulo, textoDoConferido(x), textoDaCorrente(x.noInicio.maxima, x.casas?.maxima),
      textoDaCorrente(x.disparo ? x.minimaNoFim : null, x.casas?.minima), veredito(x.interrupcao), veredito(x.disparo), veredito(x.cabo),
    ];
  });
  // Os motivos e o que resolve, só do que não atende ou está pendente; o mesmo texto em várias linhas sai uma vez.
  const motivos = new Map<string, string[]>();
  for (const [alvo, titulo] of alvos) {
    const x = curto.linhas[alvo];
    const falhas = verificacoesDe(x).filter((v) => v.classe !== 'atende');
    if (!falhas.length) continue;
    const secoes = x.secaoASugerir ? sugerirSecoes(p, e.rascunhos, alvo) : [];
    const texto = [...new Set([...falhas.map((v) => v.texto), ...x.sugestoes, ...secoes])].join(' ');
    motivos.set(texto, [...(motivos.get(texto) ?? []), titulo]);
  }
  return [
    tabela(`${nomeDoQuadro(q)}: curto-circuito`, ['Linha', 'Disjuntor', 'Ik máx.', 'Ik mín.', 'Interrupção', 'Disparo', 'Cabo'], linhas,
      [25, 21, 10, 10, 13, 11, 11]),
    ...(motivos.size ? [{ topicos: [...motivos].map(([texto, titulos]) => `${titulos.join(', ')}: ${texto}`) }] : []),
  ];
}

export function secaoDoCurto(c: DoCurto): Bloco[] {
  const curto = c.r.curto!;
  return [
    { texto: 'Em cada linha se verificam a interrupção, o disparo instantâneo e o aquecimento do cabo; no disjuntor geral e no do '
      + 'trecho depois de um transformador entre quadros, só a interrupção. Os fatores e as hipóteses estão nas premissas.' },
    fonte(c),
    pontos(c, curto),
    { texto: BARRAMENTO_E_DPS },
    ...linhasUsadas(c, curto),
    ...proprios(c, curto),
    { texto: 'Ik máx.: no ponto do disjuntor. Ik mín.: no fim da linha. “–”: não se aplica ou não calculado.' },
    ...c.quadros.flatMap((q) => doQuadro(c, curto, q)),
    ...conferencias(c, curto),
  ];
}

// ---- Memória ----

// O que o curto soma à memória de um trecho: os passos das três verificações e o veredito de cada uma.
export const memoriaDaLinha = (x: CurtoNaLinha | undefined): { passos: Passo[]; textos: string[] } => ({
  passos: verificacoesDe(x).flatMap((v) => v.passos),
  textos: x ? DAS_VERIFICACOES(x).map((v) => `Curto-circuito, ${v.nome}: ${v.texto}`) : [],
});
