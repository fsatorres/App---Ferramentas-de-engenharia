// A fonte do curto-circuito preenchida sozinha: potência pela demanda, impedância e perdas de tabela.
import corfioCsv from '../../catalogo/dados/cabos-corfio-bt.csv?raw';
import prysmianCsv from '../../catalogo/dados/cabos-prysmian-bt.csv?raw';
import { lerCsv } from '../../catalogo/csv';
import type { Cabo } from '../../nucleo/tipos';
import { carga, circuito, projeto, projetoComCurto, quadro } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import { daMediaTensao, estender, faltasNaMaxima, piorFalta, type Rede } from './impedancia';
import { atualizarCurto, FONTE_AUTOMATICA, type Curto, type FonteDeCurto, type Projeto } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { TRAFOS_DE_TABELA } from './tabelaDeTrafos';

type DoTrafo = Extract<FonteDeCurto, { modo: 'transformador' }>;
const fonte = (dados: Partial<DoTrafo> = {}): DoTrafo => ({ ...FONTE_AUTOMATICA, ...dados });
const escolhida = (potencia: number, dados: Partial<DoTrafo> = {}) => fonte({ automatica: undefined, potencia, ...dados });
const DIGITADA: DoTrafo = escolhida(150, { deTabela: undefined, impedancia: 3.5 });
const SEM_MARCAS: DoTrafo = { modo: 'transformador', potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null, potenciaDeCurto: null, cabo: null };
const SEM_PERDAS = 'Sem as perdas do transformador, o curto real pode ser até cerca de 5% maior que o calculado.';
const ESTIMADA = 'Potência do transformador estimada. Se a real for maior, o curto é maior: confirme com a placa ou com a concessionária.';

// Um quadro com `kw` de carga específica, FP 1: a demanda em kVA é kw / 0,92.
const com = (f: FonteDeCurto, { kva = 60, ...dados }: Partial<Curto> & { kva?: number } = {}, resto: Partial<Projeto> = {}) => projeto({
  tensaoLinha: 380, tensaoFase: 220, quadros: [quadro('QDG', { alimentador: { comprimento: 15 } })],
  circuitos: [circuito('c', 'QDG', 'ABC', [carga({ id: 'k', potencia: kva * 920 })], { trecho: { comprimento: 10 } })],
  curto: { ligado: true, fonte: f, disjuntores: [], particulares: {}, ...dados }, ...resto,
});
const calcular = (...x: Parameters<typeof com>) => calcularProjeto(com(...x)).curto!;
const daFonte = ({ pendencias }: { pendencias: { alvoId: string | null; mensagem: string }[] }) => pendencias.filter((x) => x.alvoId === null).map((x) => x.mensagem);

test.each<[number, 'oleo' | 'seco', number, number]>([
  [380, 'oleo', 75, 3.496], [380, 'oleo', 150, 6.994], [380, 'oleo', 225, 8.209], [380, 'oleo', 500, 16.462], [380, 'oleo', 1000, 32.946], [380, 'seco', 300, 9],
  [220, 'oleo', 75, 6.039], [220, 'oleo', 150, 12.08], [220, 'oleo', 225, 14.179], [220, 'oleo', 500, 28.434], [220, 'oleo', 1000, 56.906], [220, 'seco', 300, 15.546],
])('%s V, %s de %s kVA: %s kA na origem', (tensaoLinha, tipo, kva, ka) => {
  const { origem } = calcular(escolhida(kva, { tipo }), {}, { tensaoLinha, tensaoFase: tensaoLinha === 380 ? 220 : 127 });
  expect(Math.abs(origem.maxima! / 1000 - ka)).toBeLessThanOrEqual(0.01);
});

test('ligar basta: a corrente sai em cada ponto, a placa vem no resultado e o aviso diz que é estimativa', () => {
  const curto = calcular(fonte());
  expect(curto.demandaKva).toBeCloseTo(60, 9);
  expect(curto.demandaDe).toBe('demanda');
  expect(curto.fonte).toMatchObject({ potencia: 75, impedancia: 3.5, perdasVazio: 150, perdasTotais: 895, estimada: true, deTabela: true });
  expect(curto.origem.maxima).toBeGreaterThan(curto.quadros.QDG.maxima!);
  expect(daFonte(curto)).toEqual([]);
  expect(curto.avisos.filter((x) => x === ESTIMADA)).toHaveLength(1);
});

test('a demanda que muda muda o kVA e a corrente', () => {
  const [antes, depois] = [60, 76].map((kva) => calcular(fonte(), { kva }));
  expect([antes.fonte!.potencia, depois.fonte!.potencia]).toEqual([75, 112.5]);
  expect(depois.origem.maxima! / antes.origem.maxima!).toBeGreaterThan(1.4);
  // Com a carga ainda por terminar, nada do valor antigo.
  const r = calcularComRascunhos(com(fonte()), { k: { potencia: '7x' } });
  expect(r.curto!.origem.maxima).toBeNull();
  expect(daFonte(r.curto!)).toEqual([expect.stringMatching(/^Fonte do curto-circuito: a potência do transformador não foi estimada/)]);
});

test('demanda acima da maior: pendência que pede a potência; com ela escolhida, calcula', () => {
  const curto = calcular(fonte(), { kva: 1600 });
  expect(curto.origem.maxima).toBeNull();
  expect(curto).not.toHaveProperty('fonte');
  expect(daFonte(curto)).toEqual(['Fonte do curto-circuito: a potência pedida na origem, 1.600,00 kVA, passa do maior transformador da tabela, de 1500 kVA: informe a potência do transformador.']);
  expect(calcular(escolhida(2000), { kva: 1600 }).origem.maxima).toBeGreaterThan(0);
});

test.each([[0.001, 150], [100, 150], [200, 225], [400, null]])('rede da rua, demanda de %s kVA: %s kVA', (kva, potencia) => {
  expect(calcular(fonte({ alimenta: 'rua', tipo: undefined }), { kva }).fonte?.potencia ?? null).toBe(potencia);
});

describe('avisos', () => {
  const avisos = (f: DoTrafo) => calcular(f).avisos.filter((x) => x === ESTIMADA || x === SEM_PERDAS || x.includes('valores de tabela'));
  test('estimada, de tabela ou digitada', () => {
    expect(avisos(fonte())).toEqual([ESTIMADA]);
    expect(avisos(fonte({ alimenta: 'rua' }))).toEqual([ESTIMADA]);
    expect(avisos(escolhida(150))).toEqual(['Fonte do curto-circuito: impedância e perdas do transformador com valores de tabela, a confirmar com a placa.']);
    expect(avisos(escolhida(1000))).toEqual(['Fonte do curto-circuito: impedância do transformador com valores de tabela, a confirmar com a placa.', SEM_PERDAS]);
    expect(avisos(DIGITADA)).toEqual([SEM_PERDAS]);
    expect(avisos({ ...DIGITADA, perdasVazio: 245, perdasTotais: 1500 })).toEqual([]);
  });

  test('com origem em transformador ou gerador, não chama de informado o que é estimado', () => {
    const dito = (f: DoTrafo) => calcular(f, {}, { origem: 'trafo-ou-gerador' }).avisos.find((x) => x.startsWith('O curto-circuito foi calculado para'));
    expect(dito(fonte())).toMatch(/para o transformador estimado\./);
    expect(dito(escolhida(150))).toMatch(/para o transformador informado\./);
  });

  test('a estimativa não impede ATENDE', () => {
    const p = projetoComCurto();
    delete p.curto!.verificarDisparo;
    p.curto!.fonte = fonte();
    expect(calcularProjeto(p)).toMatchObject({ atende: true, pendencias: [] });
  });
});

describe('perdas', () => {
  const PERDAS = 'Fonte do curto-circuito: informe as perdas em vazio e totais do transformador. Sem elas, o disparo dos disjuntores fica pendente.';
  const PROPRIO = 'Fonte do curto-circuito: informe a potência do transformador. Sem ela, o disparo dos disjuntores fica pendente.';
  const RUA = 'Fonte do curto-circuito: informe a potência do transformador da rua. Sem ela, o disparo dos disjuntores fica pendente.';
  const ANALISAR = { particulares: { c: { analisar: true as const } } };

  test('sem as duas: calcula a máxima; com o disparo ligado, ele fica pendente', () => {
    const sem = calcular(DIGITADA, ANALISAR);
    expect(sem.origem.maxima).toBeGreaterThan(0);
    expect(daFonte(sem)).toEqual([]);
    const comDisparo = calcular(DIGITADA, { ...ANALISAR, verificarDisparo: true });
    expect(comDisparo.origem).toEqual(sem.origem);
    expect(daFonte(comDisparo)).toEqual([PERDAS]);
    expect(comDisparo.linhas.c).toMatchObject({ minimaNoFim: null, disparo: { classe: 'pendente' } });
  });

  test('uma só: pendência, com ou sem o disparo, e nada calculado', () => {
    for (const verificarDisparo of [undefined, true] as const) {
      for (const uma of [{ perdasVazio: 300 }, { perdasTotais: 1500 }]) {
        const curto = calcular({ ...DIGITADA, ...uma }, { verificarDisparo });
        expect(curto.origem.maxima).toBeNull();
        expect(daFonte(curto)).toEqual(['Fonte do curto-circuito: informe as duas perdas do transformador, em vazio e totais, em W, ou deixe as duas em branco.']);
      }
    }
  });

  test('com o disparo: a potência estimada, própria ou da rua, não serve, e a máxima continua; a escolhida com as perdas de tabela, sim; a de 1000 kVA não as tem', () => {
    const disparo = (f: DoTrafo) => {
      const curto = calcular(f, { ...ANALISAR, verificarDisparo: true });
      expect(curto.origem.maxima).toBeGreaterThan(0);
      expect(curto.linhas.c.kaMinimo).toBeGreaterThan(0);
      return [daFonte(curto), curto.linhas.c.minimaNoFim === null];
    };
    expect(disparo(fonte())).toEqual([[PROPRIO], true]);
    expect(disparo(escolhida(75))).toEqual([[], false]);
    expect(disparo(fonte({ alimenta: 'rua' }))).toEqual([[RUA], true]);
    expect(disparo(escolhida(225, { alimenta: 'rua' }))).toEqual([[], false]);
    expect(disparo(escolhida(1000))).toEqual([[PERDAS], true]);
  });

  // Percursos sorteados com os cabos do catálogo, em corrente alternada.
  const cabos = [corfioCsv, prysmianCsv].flatMap((texto) => { const lido = lerCsv(texto); return lido.ok ? lido.cabos : []; }).filter((c) => c.x > 0);
  const nomeDaFamilia = (c: Cabo) => `${c.origem} ${c.arranjo}`;
  const familias = [...new Set(cabos.map(nomeDaFamilia))].map((nome) => cabos.filter((c) => nomeDaFamilia(c) === nome));
  const COM_PERDAS = TRAFOS_DE_TABELA.filter((x) => x.perdasVazio !== null);
  const semSobre = (t: (typeof COM_PERDAS)[number], trechos: { fase: Cabo; neutro: Cabo; porFase: number; metros: number }[], mva: number | null, fases: number) => {
    const ik = (perdasVazio: number, perdasTotais: number) => {
      const rede = trechos.reduce<Rede>((x, { fase, neutro, porFase, metros }) => estender(x, { fase: [fase], neutro: [neutro], porFase, servico: 70 }, metros, 'maxima', 'fria'),
        daMediaTensao({ potencia: t.kva, impedancia: t.impedancia, perdasVazio, perdasTotais }, mva, 380, 'maxima'));
      return piorFalta(faltasNaMaxima(rede, { fases, neutro: true })!, 'maxima').ik;
    };
    return ik(0, 0) / ik(t.perdasVazio!, t.perdasTotais!);
  };

  test('sem elas, a Ik máxima não sai menor em cabos de X até 3 vezes R; fora disso, a diferença fica abaixo de 3%', () => {
    expect(familias.length).toBeGreaterThan(50);
    let s = 7;
    const n = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
    const um = <T,>(v: T[]) => v[Math.floor(n() * v.length)];
    for (let i = 0; i < 20000; i++) {
      const trechos = Array.from({ length: um([1, 2, 3]) }, () => {
        const familia = um(familias);
        const fase = um(familia);
        return { fase, neutro: um(familia.filter((x) => x.secao <= fase.secao && x.secao >= fase.secao / 2)), porFase: um([1, 1, 2, 3]), metros: 10 ** (n() * 2.7) };
      });
      const [t, mva, fases] = [um(COM_PERDAS), um([null, 100, 500]), um([1, 2, 3])];
      const comum = mva === null && trechos.every(({ fase, neutro }) => fase.x <= 3 * fase.r && neutro.x <= 3 * neutro.r);
      expect(semSobre(t, trechos, mva, fases), `caso ${i}`).toBeGreaterThanOrEqual(comum ? 1 - 1e-9 : 0.97);
    }
  });

  // O limite conhecido da regra: o cabo tem X/R maior que o do transformador, e tirar o R afasta os ângulos.
  test('exceção: 75 kVA a seco e 50 m de 500 mm² com os eixos a 20 cm dão uma Ik até 3% menor sem as perdas', () => {
    const cabo = cabos.find((c) => c.origem === 'Prysmian Voltenax' && c.arranjo === '3 condutores em plano, eixos a 20 cm' && c.secao === 500)!;
    const razao = semSobre(COM_PERDAS.find((x) => x.tipo === 'seco')!, [{ fase: cabo, neutro: cabo, porFase: 1, metros: 50 }], null, 3);
    expect(razao).toBeLessThan(1);
    expect(razao).toBeGreaterThan(0.97);
  });
});

describe('projetos de antes', () => {
  test('a fonte vazia passa à automática; com texto por terminar, um valor ou uma das marcas, fica', () => {
    const vazio = com(SEM_MARCAS);
    // Pela origem do projeto: no ponto de entrega, a rede da rua.
    expect(atualizarCurto(vazio, {}).curto!.fonte).toEqual({ ...FONTE_AUTOMATICA, alimenta: 'rua' });
    expect(atualizarCurto({ ...vazio, origem: 'trafo-ou-gerador' }, {}).curto!.fonte).toEqual(FONTE_AUTOMATICA);
    expect(atualizarCurto(vazio, { curto: { 'disjuntores.l1.ka': '1,' } }).curto!.fonte).toEqual({ ...FONTE_AUTOMATICA, alimenta: 'rua' });
    expect(atualizarCurto(vazio, { curto: { 'fonte.potencia': '15,' } })).toBe(vazio);
    const cabo = { origemCabo: '', arranjo: null, secao: null, neutro: null, condutoresPorFase: 1, comprimento: null };
    const outras: FonteDeCurto[] = [
      ...(['potencia', 'impedancia', 'perdasVazio', 'perdasTotais', 'potenciaDeCurto'] as const).map((campo) => ({ ...SEM_MARCAS, [campo]: 0 })),
      { ...SEM_MARCAS, cabo }, { ...SEM_MARCAS, alimenta: 'proprio' }, { modo: 'corrente', maxima: null, minima: null },
    ];
    for (const f of outras) { const p = com(f); expect(atualizarCurto(p, {})).toBe(p); }
    const desligado = com(SEM_MARCAS, { ligado: false });
    expect(atualizarCurto(desligado, {})).toBe(desligado);
  });
});

test('arquivo com uma marca ilegível: pendência, e nada quebra', () => {
  for (const [marca, dito] of [
    [{ alimenta: 'vizinho' }, 'Diga quem alimenta a instalação'], [{ tipo: 1 }, 'a óleo ou a seco'], [{ automatica: 'sim' }, 'estimados ou digitados'], [{ deTabela: false }, 'estimados ou digitados'],
  ] as const) {
    const r = calcularProjeto(com({ ...fonte(), ...marca } as unknown as FonteDeCurto));
    expect(r.atende).toBe(false);
    expect(daFonte(r).some((x) => x.includes(dito)), JSON.stringify(marca)).toBe(true);
  }
});
