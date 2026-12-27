// A fonte do curto-circuito preenchida sozinha: a tabela de transformadores, a demanda que estima a potência e a placa adotada.
// Classe 15 kV; perdas em W. Só os números e a citação de cada documento.
import { paraCampo, parComparado } from '../../nucleo/numeros';
import { TOLERANCIA } from '../queda-tensao/calculo';
import type { ResultadoProjeto, ResultadoQuadro } from './calculo';
import type { FonteDeCurto, Projeto } from './projeto';
import { ativas } from './rede';
import { faltasDaCarga } from './sanear';
import { errosDaPlaca } from './transformador';

type FonteTransformador = Extract<FonteDeCurto, { modo: 'transformador' }>;
type Tipo = NonNullable<FonteTransformador['tipo']>;
export type TrafoDeTabela = { tipo: Tipo; kva: number; impedancia: number; perdasVazio: number | null; perdasTotais: number | null; citacao: string };

const linhas = (tipo: Tipo, citacao: string, valores: [kva: number, impedancia: number, vazio: number | null, totais: number | null][]) =>
  valores.map(([kva, impedancia, perdasVazio, perdasTotais]): TrafoDeTabela => ({ tipo, kva, impedancia, perdasVazio, perdasTotais, citacao }));

// Em cada tipo, em ordem crescente de potência.
export const TRAFOS_DE_TABELA: TrafoDeTabela[] = [
  ...linhas('oleo', 'ETU-109.6 da Energisa, v2.0 (12/2023), Tabela 9, nível A', [
    [15, 3.5, 45, 265], [30, 3.5, 75, 445], [45, 3.5, 100, 610], [75, 3.5, 150, 895],
    [112.5, 3.5, 195, 1210], [150, 3.5, 245, 1500], [225, 4.5, 330, 2100], [300, 4.5, 410, 2610],
  ]),
  ...linhas('oleo', 'ES.DT.PDN.01.05.015 da EDP, v02 (10/2019), Tabela 002', [[500, 5, 1200, 6500], [750, 5, 1350, 14000]]),
  ...linhas('oleo', 'estimativa: impedância de 750 kVA, a favor da segurança', [[1000, 5, null, null], [1500, 5, null, null]]),
  ...linhas('seco', 'Especificação nº 88 da Enel, v03 (01/2021), Tabela 7 (115 °C)', [
    [75, 4.5, 480, 2170], [112.5, 5, 600, 3150], [225, 5.5, 1150, 5000], [300, 5.5, 1300, 5800],
    [500, 5.5, 1800, 9000], [750, 6, 2400, 12000], [1000, 6, 2900, 14600], [1500, 6, 4000, 18000],
  ]),
];

// O transformador da rua é uma hipótese: a demanda de uma instalação não diz o tamanho dele.
const DA_RUA = { de: 150, ate: 300 }; // kVA
// A corrente só manda quando sobra mais que isto: √3 · 127 passa de 220 V em 0,01%.
const SOBRA_DA_CORRENTE = 0.001;

// `in`: só com `de: 'disjuntor'`, a corrente nominal dele.
export type DemandaNaOrigem = { kva: number; de: 'demanda' | 'corrente' | 'disjuntor'; in?: number };

// √3 · U · I dos quadros da origem, em kVA, com I a da fase mais carregada, que dimensiona o alimentador: já traz a reserva e as perdas.
// Vários quadros se somam fase a fase, sem diversidade entre eles; o que o Ib tem acima das correntes por fase, como um circuito ligado
// sozinho, entra inteiro. NaN: há carga, e a corrente não se conhece.
function kvaPelaCorrente(p: Projeto, daOrigem: { transformador?: unknown; r: ResultadoQuadro | undefined }[]): number {
  const fases = { A: 0, B: 0, C: 0 };
  let aMais = 0;
  for (const { transformador, r } of daOrigem) {
    if (r?.demanda?.instaladaKw === 0) continue;
    const linhas = transformador ? r?.correntePorFaseNoPrimario : r?.correntePorFase;
    if (!linhas || !(r!.ib > 0)) return NaN;
    for (const f of ['A', 'B', 'C'] as const) fases[f] += linhas[f];
    aMais += Math.max(0, r!.ib - Math.max(linhas.A, linhas.B, linhas.C));
  }
  return (Math.sqrt(3) * p.tensaoLinha * (Math.max(fases.A, fases.B, fases.C) + aMais)) / 1000;
}

// A potência que a instalação pede na origem: a maior entre a demanda, com a reserva para crescimento e as perdas dos transformadores,
// a que sai da corrente e a do maior disjuntor principal fixado à mão. A demanda é a total da instalação, nunca abaixo da maior entre
// os quadros da origem. null: falta dado, e sairia menor que a real.
export function demandaNaOrigem(p: Projeto, r: Pick<ResultadoProjeto, 'demanda' | 'quadros' | 'perdas'>): DemandaNaOrigem | null {
  const daOrigem = p.quadros.filter((q) => q.paiId === null).map((q) => ({ ...q, r: r.quadros[q.id], kva: r.quadros[q.id]?.demanda?.demandaKva ?? NaN }));
  if (!daOrigem.length || !daOrigem.every((x) => x.reservaPct >= 0)) return null;
  if (p.circuitos.some((c) => ativas(c.cargas).some((x) => faltasDaCarga(x).length))) return null;
  if (!r.perdas && [...p.quadros, ...p.circuitos].some((x) => x.transformador)) return null;
  const reserva = daOrigem.reduce((total, x) => total + (x.kva * x.reservaPct) / 100, 0);
  const demanda = Math.max(r.demanda?.demandaKva ?? NaN, ...daOrigem.map((x) => x.kva)) + reserva + (r.perdas ? Math.hypot(r.perdas.kw, r.perdas.kvar) : 0);
  const corrente = kvaPelaCorrente(p, daOrigem);
  if (!Number.isFinite(demanda) || !Number.isFinite(corrente)) return null;
  const pedida: DemandaNaOrigem = corrente > demanda * (1 + SOBRA_DA_CORRENTE) ? { kva: corrente, de: 'corrente' } : { kva: demanda, de: 'demanda' };
  // Quem fixou o disjuntor conta com aquela corrente: o transformador não é menor. Vários não se somam.
  // Com transformador no quadro, também o que vem depois dele, na tensão dele.
  const fixados = daOrigem.flatMap(({ alimentador, transformador: t }) => [
    { corrente: alimentador.disjuntor ?? 0, tensao: p.tensaoLinha },
    ...(t ? [{ corrente: t.secundario.disjuntor ?? 0, tensao: t.tensaoLinha ?? 0 }] : []),
  ]).map(({ corrente, tensao }) => ({ kva: (Math.sqrt(3) * tensao * corrente) / 1000, de: 'disjuntor' as const, in: corrente }));
  return fixados.reduce<DemandaNaOrigem>((maior, x) => (x.kva > maior.kva * (1 + TOLERANCIA) ? x : maior), pedida);
}

export type PlacaAdotada = {
  potencia: number; impedancia: number; perdasVazio: number | null; perdasTotais: number | null; // sem perdas: tudo reatância
  estimada: boolean; // a potência, pela demanda
  deTabela: boolean; // a impedância e as perdas
  citacao: string | null; // de onde saíram as de tabela
};

function potenciaEstimada(tipo: Tipo, daRua: boolean, demandaKva: number | null): number | { falta: string } {
  if (demandaKva === null || !Number.isFinite(demandaKva)) {
    return { falta: 'A potência do transformador não foi estimada: a demanda da instalação ainda não está calculada. Corrija as pendências das cargas e dos quadros ou informe a potência.' };
  }
  const lista = TRAFOS_DE_TABELA.filter((x) => x.tipo === tipo && (!daRua || (x.kva >= DA_RUA.de && x.kva <= DA_RUA.ate)));
  const serve = lista.find((x) => demandaKva <= x.kva * (1 + TOLERANCIA));
  if (serve) return serve.kva;
  const maior = lista.at(-1)!.kva;
  const [qual, dele] = daRua ? ['da rua que o app supõe', 'do transformador da rua'] : ['da tabela', 'do transformador'];
  return { falta: `A potência pedida na origem, ${parComparado(demandaKva, maior, TOLERANCIA).a} kVA, passa do maior transformador ${qual}, de ${paraCampo(maior)} kVA: informe a potência ${dele}.` };
}

// Fora da tabela, a impedância da potência logo abaixo, que não passa da real, e sem perdas. Abaixo da menor, a real pode ser menor que
// a dela: só vale na rua, onde tudo já é hipótese.
function daTabela(tipo: Tipo, potencia: number, daRua: boolean): Omit<TrafoDeTabela, 'tipo' | 'kva'> | { falta: string } {
  const doTipo = TRAFOS_DE_TABELA.filter((x) => x.tipo === tipo);
  const abaixo = doTipo.findLast((x) => x.kva <= potencia);
  if (!abaixo && !daRua) {
    return { falta: `Digite a impedância do transformador: a tabela ${tipo === 'seco' ? 'a seco' : 'a óleo'} começa em ${paraCampo(doTipo[0].kva)} kVA.` };
  }
  const { kva, impedancia, perdasVazio, perdasTotais, citacao } = abaixo ?? doTipo[0];
  if (kva === potencia) return { impedancia, perdasVazio, perdasTotais, citacao };
  return {
    impedancia, perdasVazio: null, perdasTotais: null,
    // A de quem já é estimativa diz tudo.
    citacao: perdasTotais === null ? citacao : `estimativa: impedância de ${paraCampo(kva)} kVA (${citacao})${abaixo ? ', a favor da segurança' : ''}`,
  };
}

const MARCAS = ['alimenta', 'tipo', 'automatica', 'deTabela'] as const;
// Sem nenhuma delas, a fonte é como a 0.7.1 a gravou: pede as perdas e sai no relatório como saía.
export const comOsCamposNovos = (fonte: FonteTransformador): boolean => MARCAS.some((x) => fonte[x] !== undefined);

// `demandaKva`: o `kva` da `demandaNaOrigem`. As faltas saem todas de uma vez.
export function adotarPlaca(fonte: FonteTransformador, demandaKva: number | null): PlacaAdotada | { faltas: string[] } {
  const faltas: string[] = [];
  const daRua = fonte.alimenta === 'rua';
  const tipo: Tipo = fonte.tipo === 'seco' && !daRua ? 'seco' : 'oleo';
  const [estimada, deTabela] = [fonte.automatica === true, fonte.deTabela === true];

  let { potencia } = fonte;
  if (estimada) {
    const dela = potenciaEstimada(tipo, daRua, demandaKva);
    potencia = typeof dela === 'number' ? dela : null;
    if (typeof dela !== 'number') faltas.push(dela.falta);
  }
  const semPotencia = errosDaPlaca({ potencia, impedancia: 0, perdasVazio: 0, perdasTotais: 0 }).length > 0;
  // Sem a potência, só ela se pede: qualquer linha serve.
  const tabelada = deTabela ? daTabela(tipo, semPotencia ? Infinity : potencia!, daRua) : { ...fonte, citacao: null };
  if ('falta' in tabelada) return { faltas: [...faltas, tabelada.falta] };
  const { impedancia, perdasVazio, perdasTotais, citacao } = tabelada;

  // Uma fonte da 0.7.1, sem nenhuma das marcas, continua a pedir as perdas.
  const semPerdas = comOsCamposNovos(fonte) && (perdasVazio === null || perdasTotais === null);
  faltas.push(...errosDaPlaca({ potencia, impedancia, ...(semPerdas ? { perdasVazio: 0, perdasTotais: 0 } : { perdasVazio, perdasTotais }) })
    .filter((e) => !(estimada && semPotencia && e.campo === 'potencia')).map((e) => e.mensagem));
  if (semPerdas && perdasVazio !== perdasTotais) faltas.push('Informe as duas perdas do transformador, em vazio e totais, em W, ou deixe as duas em branco.');
  // Sem impedância, a corrente seria infinita.
  if (impedancia === 0) faltas.push('Informe a impedância do transformador, em %, maior que zero.');
  return faltas.length ? { faltas } : { potencia: potencia!, impedancia: impedancia!, perdasVazio, perdasTotais, estimada, deTabela, citacao };
}

// A mesma, com o que falta num texto só. É a que a tela, o Word e a folha usam: ninguém refaz a conta.
export function placaAdotada(fonte: FonteTransformador, demandaKva: number | null): PlacaAdotada | { falta: string } {
  const placa = adotarPlaca(fonte, demandaKva);
  return 'faltas' in placa ? { falta: placa.faltas.join(' ') } : placa;
}

// ---- O que a tela e o Word dizem ----

// A fonte da 0.7.1 mexida não diz o tipo: só se afirma o escolhido, ou o das tabelas usadas (a óleo).
export const tipoDito = (fonte: FonteTransformador) => fonte.tipo !== undefined || fonte.deTabela === true || fonte.automatica === true;

// Os kVA da tabela para a lista de potências. Na rua, só a óleo até 300.
export const potenciasDaTabela = (tipo: Tipo, daRua: boolean): number[] => TRAFOS_DE_TABELA
  .filter((x) => (daRua ? x.tipo === 'oleo' && x.kva <= DA_RUA.ate : x.tipo === tipo)).map((x) => x.kva);

// O documento em poucas palavras; a citação inteira vai no relatório.
const citacaoCurta = (citacao: string) => (citacao.startsWith('estimativa: ')
  ? citacao.slice('estimativa: '.length).split(/ \(|, /)[0] : citacao.split(', ')[0].replace(' da Energisa', ''));

// Arredondada para cima, para não parecer caber num transformador menor que o escolhido.
const kvaDito = (kva: number) => paraCampo(Math.ceil(kva * 10 - 1e-6) / 10);

export function deOndeAPotencia({ kva, de, in: corrente }: DemandaNaOrigem): string {
  if (de === 'demanda') return `pela demanda de ${kvaDito(kva)} kVA`;
  const qual = de === 'corrente' ? 'pela corrente do alimentador' : `pelo disjuntor principal de ${paraCampo(corrente!)} A`;
  return `${qual}, que equivale a ${kvaDito(kva)} kVA`;
}

// Sem carga nem disjuntor fixado não há demanda a citar: diz-se de onde saiu a potência.
export const semCargas = ({ kva, de }: DemandaNaOrigem) => de === 'demanda' && kva === 0;
export const MENOR_DA_TABELA = 'o menor da tabela: o projeto ainda não tem cargas';

// A linha que resume o transformador adotado.
export function resumoDaPlaca(placa: PlacaAdotada, daRua: boolean, demanda: DemandaNaOrigem | null): string {
  const potencia = `${paraCampo(placa.potencia)} kVA`;
  const comoSaiu = !placa.estimada || !demanda ? potencia
    : daRua ? `${potencia}, estimado: suposição para o transformador da rua`
      : semCargas(demanda) ? `${potencia}, ${MENOR_DA_TABELA}` : `${potencia}, estimado ${deOndeAPotencia(demanda)}`;
  const impedancia = `${paraCampo(placa.impedancia)}% (${placa.citacao === null ? 'digitado' : citacaoCurta(placa.citacao)})`;
  return `${comoSaiu} · ${impedancia}${placa.deTabela && !placa.estimada ? ', valores de tabela, a confirmar com a placa' : ''}`;
}
