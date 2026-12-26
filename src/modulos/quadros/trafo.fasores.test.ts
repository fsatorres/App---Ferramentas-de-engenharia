// Projetos sorteados, com e sem transformadores, conferidos por uma conta com fasores que não usa nada do cálculo: só as
// cargas, os dados da placa e os cabos escolhidos.
import { carga, circuito, monofasico, projeto, quadro, trafoDaCarga, transformador } from '../../testes/quadros';
import { calcularProjeto, type ResultadoTrecho } from './calculo';
import type { Circuito, Fase, Projeto, Quadro, Trecho } from './projeto';

function sorteio(semente: number) { // mulberry32
  let s = semente;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Fasor = [number, number];
type Tres = [Fasor, Fasor, Fasor]; // A, B e C
const FASES: Fase[] = ['A', 'B', 'C'];
const TERCO = (2 * Math.PI) / 3;
const polar = (modulo: number, angulo: number): Fasor => [modulo * Math.cos(angulo), modulo * Math.sin(angulo)];
const mais = (a: Fasor, b: Fasor): Fasor => [a[0] + b[0], a[1] + b[1]];
const vezes = (a: Fasor, b: Fasor): Fasor => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const menos = (a: Fasor, b: Fasor): Fasor => [a[0] - b[0], a[1] - b[1]];
const modulo = (a: Fasor) => Math.hypot(a[0], a[1]);
const tres = (f: (i: number) => Fasor): Tres => [f(0), f(1), f(2)];
const somar = (a: Tres, b: Tres): Tres => tres((i) => mais(a[i], b[i]));
const equilibrado = (valor: number, atraso = 0): Tres => tres((i) => polar(valor, -i * TERCO - atraso));
const NADA: Tres = [[0, 0], [0, 0], [0, 0]];
const depois = (i: number) => (i + 1) % 3;

// A maior queda, em %, entre as tensões de fase e as de linha.
const pior = (v: Tres, linha: number) => 100 * Math.max(...[0, 1, 2].flatMap((i) => [
  1 - modulo(v[i]) / (linha / Math.sqrt(3)), 1 - modulo(menos(v[i], v[depois(i)])) / linha,
]));

type Sorteado = { p: Projeto; grupo: Record<string, number>; entreFases: Record<string, boolean> };
function sortear(semente: number, naCarga: boolean): Sorteado {
  const r = sorteio(semente);
  const um = <T,>(lista: readonly T[]): T => lista[Math.floor(r() * lista.length)];
  const misto = r() < 0.5;
  const fpComum = 0.6 + 0.4 * r();
  const trecho = (): Partial<Trecho> => ({ comprimento: um([1, 5, 20, 40]), secao: um([null, null, 95, 185]) });
  const trafo = () => {
    const [tensaoLinha, tensaoFase] = um([[220, 127], [380, 220], [440, 254]] as const);
    const impedancia = 1 + 5 * r();
    const potencia = 45 + 150 * r();
    const perdasVazio = potencia * 5 * r();
    const auto = r() < 0.2;
    return transformador({
      tipo: auto ? 'auto' : 'isolador', ligacao: auto || r() < 0.35 ? 'estrela-estrela' : 'triangulo-estrela', tensaoLinha, tensaoFase, potencia, impedancia, perdasVazio,
      perdasTotais: perdasVazio + potencia * 10 * impedancia * r(), secundario: trecho(),
    });
  };
  // O fator do quadro vale para todas as cargas dele, e a conta de conferência o sabe sem as tabelas de demanda.
  const uso = () => ({ reservaPct: um([0, 0, 10, 25]), ajuste: { fator: um([0.4, 0.6, 0.8, 1, 1]), motivo: 'medição', daTabela: null } });
  // QDG -> Q1 -> Q2, com 0 a 2 transformadores em série, e às vezes um terceiro ao lado do Q1.
  const quadros = [quadro('QDG', { ...uso(), alimentador: trecho() }), quadro('Q1', { ...uso(), paiId: 'QDG', alimentador: trecho(), ...(r() < 0.7 && { transformador: trafo() }) }),
    quadro('Q2', { ...uso(), paiId: 'Q1', alimentador: trecho(), ...(r() < 0.6 && { transformador: trafo() }) }),
    ...(r() < 0.4 ? [quadro('Q3', { ...uso(), paiId: 'QDG', alimentador: trecho(), transformador: trafo() })] : [])];
  const circuitos = quadros.flatMap((q) => Array.from({ length: (q.id === 'Q2' || q.id === 'Q3' ? 1 : 0) + Math.floor(r() * 3) }, (_, i) => {
    const fases = um(['A', 'B', 'C', 'AB', 'BC', 'CA', 'ABC']);
    const cargas = Array.from({ length: um([1, 1, 2]) }, () => carga({ potencia: 500 + 7000 * r(), unidade: 'VA', fp: misto ? 0.5 + 0.5 * r() : fpComum }));
    return circuito(`${q.id}-${i}`, q.id, fases, cargas, { ...(fases.length === 2 && { comNeutro: r() < 0.5 }) });
  }));
  if (naCarga) porNosCircuitos(circuitos, sorteio(semente + 1e6));
  return {
    p: projeto({ tensaoLinha: 380, tensaoFase: 220, quadros, circuitos, origem: 'trafo-ou-gerador' }),
    grupo: Object.fromEntries(quadros.map((q) => [q.id, Math.floor(r() * 3)])),
    entreFases: Object.fromEntries(circuitos.map((c) => [c.id, r() < 0.5])),
  };
}

// Transformadores dentro dos circuitos, à parte do sorteio acima, que não muda.
function porNosCircuitos(circuitos: Circuito[], r: () => number) {
  for (const c of circuitos) {
    if (r() < 0.3) continue;
    const potencia = 5 + 20 * r();
    const impedancia = 1 + 5 * r();
    const perdasVazio = potencia * 10 * r();
    const dados = { potencia, impedancia, perdasVazio, perdasTotais: perdasVazio + potencia * 10 * impedancia * r() };
    const delta = r() < 0.5;
    c.transformador = c.fases.length === 3 ? trafoDaCarga({ ...dados, ligacao: delta ? 'triangulo-estrela' : 'estrela-estrela' }) : monofasico(dados);
    c.comNeutro = c.fases.length === 1 || (c.fases.length === 3 && !delta);
  }
}

// Uma carga indutiva na A e outras entre B e C, ao lado de um triângulo-estrela num circuito: a maior queda pode ser a das
// tensões de fase sem a média das três, que só depois dele aparece.
function comTriangulo(semente: number): Sorteado {
  const r = sorteio(semente);
  const curto = { comprimento: 1, secao: 240 };
  const ligar = (id: string, fases: string, potencia: number, fp: number) => circuito(id, 'QDG', fases, [carga({ potencia, unidade: 'VA', fp })], { trecho: curto });
  const trafo = trafoDaCarga({ potencia: 30, impedancia: 0.5, perdasVazio: 0, perdasTotais: 0, secundario: curto });
  return {
    p: projeto({
      tensaoLinha: 380, tensaoFase: 220, origem: 'trafo-ou-gerador',
      quadros: [quadro('QDG', { ajuste: { fator: 1, motivo: 'medição', daTabela: null }, alimentador: { comprimento: 150, secao: 95 } })],
      circuitos: [ligar('a', 'A', 8000 + 8000 * r(), 0.2 + 0.2 * r()), ligar('b', 'BC', 10000 + 10000 * r(), 1), ligar('c', 'BC', 5000 + 10000 * r(), 0.9 + 0.1 * r()),
        circuito('t', 'QDG', 'ABC', [carga({ potencia: 3000, unidade: 'VA' })], { comNeutro: false, transformador: trafo, trecho: curto })],
    }),
    grupo: { QDG: 0 }, entreFases: {},
  };
}

// As correntes de um circuito, na tensão nominal do quadro. O transformador nele é a carga somada às perdas: desligada a carga,
// ele continua energizado, com as em vazio.
function doCircuito(c: Circuito, linha: number, fase: number, entreFases: boolean, inversa: boolean, vezes: number): Tres {
  if (c.transformador) {
    const { potencia, impedancia, perdasVazio, perdasTotais } = c.transformador;
    const [w, q] = [Math.cos, Math.sin].map((f) => c.cargas.reduce((s, x) => s + x.potencia * vezes * f(Math.acos(x.fp)), 0));
    const quadrado = (Math.hypot(w, q) / (potencia! * 1000)) ** 2;
    const rPct = (perdasTotais! - perdasVazio!) / (10 * potencia!);
    const [ativa, reativa] = [w + perdasVazio! + (perdasTotais! - perdasVazio!) * quadrado,
      q + Math.sqrt(Math.max(0, impedancia! ** 2 - rPct ** 2)) * 10 * potencia! * quadrado];
    const total = Math.hypot(ativa, reativa);
    return doCircuito({ ...c, transformador: undefined, cargas: [carga({ potencia: total, unidade: 'VA', fp: total ? ativa / total : 1 })] }, linha, fase, entreFases, inversa, 1);
  }
  return c.cargas.map((x): Tres => {
    const [va, atraso] = [x.potencia * vezes, Math.acos(x.fp)];
    // Sequência A-C-B: as cargas de B e C trocam de lugar. Com os três grupos de ligação, é a rede inteira invertida.
    const ligadas = c.fases.map((f) => (inversa ? [0, 2, 1] : [0, 1, 2])[FASES.indexOf(f)]);
    if (ligadas.length === 2 && (!c.comNeutro || entreFases)) {
      const [de, para] = ligadas;
      const u = menos(polar(1, -de * TERCO), polar(1, -para * TERCO));
      const i = polar(va / linha, Math.atan2(u[1], u[0]) - atraso);
      return tres((k) => (k === de ? i : k === para ? menos([0, 0], i) : [0, 0]));
    }
    const valor = ligadas.length === 3 ? va / (Math.sqrt(3) * linha) : va / ligadas.length / fase;
    return tres((k) => (ligadas.includes(k) ? polar(valor, -k * TERCO - atraso) : [0, 0]));
  }).reduce(somar, NADA);
}

type Falha = { semente: number; caso: string; onde: string; app: number; real: number };

function conferir(semente: number, naCarga = false, sorteado = sortear(semente, naCarga)): { falhas: Falha[]; trechos: number; acumuladas: number; triangulos: number; semTrafo: boolean } {
  const { p, grupo, entreFases } = sorteado;
  const r = calcularProjeto(p);
  const falhas: Falha[] = [];
  let [trechos, acumuladas, triangulos] = [0, 0, 0];
  let caso = '';
  let inversa = false;
  let ligado: (c: Circuito) => number = () => 1; // que parte de cada circuito está ligada
  const naoAbaixo = (onde: string, app: number, real: number) => {
    if (!(app >= real * (1 - 1e-9) - 1e-9)) falhas.push({ semente, caso, onde, app, real });
  };
  const tensaoDe = (q: Quadro): { linha: number; fase: number } => (q.transformador ? { linha: q.transformador.tensaoLinha!, fase: q.transformador.tensaoFase! }
    : q.paiId === null ? { linha: p.tensaoLinha, fase: p.tensaoFase } : tensaoDe(p.quadros.find((x) => x.id === q.paiId)!));
  const filhos = (id: string) => p.quadros.filter((q) => q.paiId === id);

  // Do secundário para o primário. A fase k do secundário é alimentada pelo par (k + g, k + g + 1) do primário.
  const passar = (i: Tres, a: number, delta: boolean, g: number): Tres => {
    if (!delta) return tres((k) => polar(modulo(i[k]) / a, Math.atan2(i[k][1], i[k][0])));
    // Referida ao próprio par: a tensão do par (m, m + 1) está em 30° - 120°·m; a da fase k, em -120°·k.
    const enrolamento = tres((m) => {
      const k = (m - g + 3) % 3;
      return vezes(i[k], polar(1 / (Math.sqrt(3) * a), Math.PI / 6 - m * TERCO + k * TERCO));
    });
    return tres((m) => menos(enrolamento[m], enrolamento[(m + 2) % 3]));
  };

  // Até a origem, contando o próprio.
  const caminho = (id: string | null): string[] => (id === null ? [] : [id, ...caminho(p.quadros.find((q) => q.id === id)!.paiId)]);
  const barra: Record<string, Tres> = {};
  const primario: Record<string, Tres> = {};
  const subir = (q: Quadro): Tres => {
    const t = tensaoDe(q);
    const proprias = p.circuitos.filter((c) => c.quadroId === q.id).map((c) => doCircuito(c, t.linha, t.fase, entreFases[c.id], inversa, ligado(c))).reduce(somar, NADA);
    const i = filhos(q.id).map(subir).reduce(somar, proprias);
    barra[q.id] = i;
    if (!q.transformador) return primario[q.id] = i;
    const { potencia, impedancia, perdasVazio, perdasTotais, ligacao } = q.transformador;
    const entrada = tensaoDe(p.quadros.find((x) => x.id === q.paiId)!);
    const quadrados = i.reduce((s, x) => s + (modulo(x) / ((potencia! * 1000) / (Math.sqrt(3) * t.linha))) ** 2, 0) / 3;
    const rPct = (perdasTotais! - perdasVazio!) / (10 * potencia!);
    const w = perdasVazio! + (perdasTotais! - perdasVazio!) * quadrados;
    const x = Math.sqrt(Math.max(0, impedancia! ** 2 - rPct ** 2)) * 10 * potencia! * quadrados;
    const dasPerdas = equilibrado(Math.hypot(w, x) / (Math.sqrt(3) * entrada.linha), Math.atan2(x, w));
    return primario[q.id] = somar(passar(i, entrada.linha / t.linha, ligacao === 'triangulo-estrela', grupo[q.id]), dasPerdas);
  };

  // As tensões, da origem às pontas, com as correntes acima: cada uma relativa à da origem do sistema dela.
  const cair = (v: Tres, i: Tres, t: Trecho, { dimensionado }: ResultadoTrecho, comNeutro: boolean): Tres => {
    const { secao, neutro, calculo } = dimensionado!;
    const cabo = p.cabos.find((c) => c.origem === t.origemCabo && c.secao === secao && c.arranjo === '3 condutores em trifólio')!;
    const z: Fasor = [(calculo.rCorrigido * t.comprimento!) / 1000, (cabo.x * t.comprimento!) / 1000];
    const doNeutro: Fasor = comNeutro ? vezes([secao / neutro!, 0], vezes(z, i.reduce<Fasor>(mais, [0, 0]))) : [0, 0];
    return tres((k) => menos(menos(v[k], vezes(z, i[k])), doNeutro));
  };
  // Do quadro à carga, por um triângulo-estrela no circuito, com a carga dele inteira. As tensões entre fases do secundário
  // saem das de fase do quadro sem a média das três: o desequilíbrio dos outros circuitos chega a elas.
  const noTriangulo = (c: Circuito, t: { linha: number; fase: number }, noQuadro: Tres) => {
    const [x, trafo] = [r.circuitos[c.id], c.transformador!];
    if (!x.dimensionado || !x.quedaAcumuladaPct) return;
    const chega = cair(noQuadro, doCircuito(c, t.linha, t.fase, false, inversa, 1), c.trecho, x, false);
    const base = trafo.tensaoLinha! ** 2 / (trafo.potencia! * 1000) / 100;
    const rPct = (trafo.perdasTotais! - trafo.perdasVazio!) / (10 * trafo.potencia!);
    const z: Fasor = [rPct * base, Math.sqrt(Math.max(0, trafo.impedancia! ** 2 - rPct ** 2)) * base];
    const i = doCircuito({ ...c, transformador: undefined }, trafo.tensaoLinha!, trafo.tensaoFase!, false, inversa, 1);
    const saida = tres((k) => menos(vezes(menos(chega[k], chega[depois(k)]), polar(trafo.tensaoLinha! / Math.sqrt(3) / t.linha, -Math.PI / 6)), vezes(z, i[k])));
    triangulos++;
    naoAbaixo(`${c.id} transformador acumulada`, x.trafo!.quedaAcumuladaPct, pior(saida, trafo.tensaoLinha!));
    if (!x.secundario!.dimensionado) return;
    naoAbaixo(`${c.id} trecho 2 acumulada`, x.secundario!.quedaAcumuladaPct, pior(cair(saida, i, trafo.secundario, x.secundario!, false), trafo.tensaoLinha!));
  };
  const descer = (q: Quadro, chega: Tres | null, conferidos: string[]) => {
    if (!conferidos.includes(q.id)) return;
    const t = tensaoDe(q);
    const entrada = q.paiId === null ? { linha: p.tensaoLinha, fase: p.tensaoFase } : tensaoDe(p.quadros.find((x) => x.id === q.paiId)!);
    const doQuadro = r.quadros[q.id];
    const { transformador: trafo } = q;
    const delta = trafo?.ligacao === 'triangulo-estrela';
    naoAbaixo(`${q.id} ib`, doQuadro.ib, Math.max(...primario[q.id].map(modulo)));
    let v: Tres | null = null;
    const trecho = (onde: string, x: ResultadoTrecho, dados: Trecho, i: Tres, linha: number, comNeutro: boolean, antes: Tres | null) => {
      if (!x.dimensionado) return null;
      trechos++;
      naoAbaixo(`${onde} queda`, x.quedaPct, pior(cair(equilibrado(linha / Math.sqrt(3)), i, dados, x, comNeutro), linha));
      return antes && cair(antes, i, dados, x, comNeutro);
    };
    const acumulada = (onde: string, valor: number, linha: number) => {
      if (!v || !valor) return;
      acumuladas++;
      naoAbaixo(`${onde} acumulada`, valor, pior(v, linha));
    };
    v = trecho(`${q.id} trecho 1`, doQuadro, q.alimentador, primario[q.id], entrada.linha, !delta, chega);
    acumulada(`${q.id} trecho 1`, doQuadro.quedaAcumuladaPct, entrada.linha);
    if (trafo) {
      naoAbaixo(`${q.id} secundário ib`, doQuadro.secundario!.ib, Math.max(...barra[q.id].map(modulo)));
      const base = t.linha ** 2 / (trafo.potencia! * 1000) / 100;
      const rPct = (trafo.perdasTotais! - trafo.perdasVazio!) / (10 * trafo.potencia!);
      const z: Fasor = [rPct * base, Math.sqrt(Math.max(0, trafo.impedancia! ** 2 - rPct ** 2)) * base];
      const interna = (u: Tres) => tres((k) => menos(u[k], vezes(z, barra[q.id][k])));
      naoAbaixo(`${q.id} interna`, doQuadro.trafo!.quedaPct, pior(interna(equilibrado(t.linha / Math.sqrt(3))), t.linha));
      if (v) {
        const u: Tres = v;
        const g = grupo[q.id];
        const vazio = delta ? tres((k) => {
          const m = (k + g) % 3;
          return vezes(menos(u[m], u[depois(m)]), polar(t.linha / Math.sqrt(3) / entrada.linha, -(Math.PI / 6 - m * TERCO + k * TERCO)));
        }) : tres((k) => vezes(u[k], [t.linha / entrada.linha, 0]));
        v = interna(vazio);
        acumulada(`${q.id} transformador`, doQuadro.trafo!.quedaAcumuladaPct, t.linha);
      }
      v = trecho(`${q.id} trecho 2`, doQuadro.secundario!, trafo.secundario, barra[q.id], t.linha, true, v);
      acumulada(`${q.id} trecho 2`, doQuadro.secundario!.quedaAcumuladaPct, t.linha);
    }
    if (v) for (const c of p.circuitos) if (c.quadroId === q.id && c.transformador?.ligacao === 'triangulo-estrela') noTriangulo(c, t, v);
    for (const filho of filhos(q.id)) descer(filho, v, conferidos);
  };
  const [raiz] = p.quadros;
  const ver = (nome: string, quadroId: string, parte: typeof ligado) => {
    [caso, ligado] = [nome, parte];
    for (inversa of [false, true]) {
      subir(raiz);
      descer(raiz, equilibrado(p.tensaoLinha / Math.sqrt(3)), caminho(quadroId));
    }
  };
  // A demanda de cada quadro, com a reserva, e cada circuito cheio, com todo o resto desligado: valem dali para cima.
  for (const q of p.quadros) {
    const vezes = q.ajuste!.fator * (1 + q.reservaPct / 100);
    ver(`demanda ${q.id}`, q.id, (c) => (caminho(c.quadroId).includes(q.id) ? vezes : 0));
  }
  for (const c of p.circuitos) ver(`só ${c.id}`, c.quadroId, (x) => (x === c ? 1 : 0));
  return { falhas, trechos, acumuladas, triangulos, semTrafo: !p.quadros.some((q) => q.transformador) };
}

test('correntes e quedas nunca abaixo das calculadas com fasores, em qualquer grupo de ligação', () => {
  const total = { trechos: 0, acumuladas: 0, semTrafo: 0 };
  const falhas: Falha[] = [];
  // 2049: uma carga só, adiantada numa linha do triângulo, em que as perdas com menos kvar somam mais.
  for (const semente of [...Array.from({ length: 400 }, (_, i) => i + 1), 2049]) {
    const x = conferir(semente);
    falhas.push(...x.falhas);
    total.trechos += x.trechos;
    total.semTrafo += Number(x.semTrafo);
    total.acumuladas += x.acumuladas;
  }
  expect(falhas.slice(0, 8)).toEqual([]);
  expect(total.semTrafo).toBeGreaterThan(20);
  expect(total.trechos).toBeGreaterThan(1500);
  expect(total.acumuladas).toBeGreaterThan(400);
}, 30000);

test('o mesmo com transformadores também dentro dos circuitos', () => {
  const falhas: Falha[] = [];
  let [trechos, triangulos] = [0, 0];
  for (let semente = 1; semente <= 200; semente++) {
    const x = conferir(semente, true);
    falhas.push(...x.falhas);
    trechos += x.trechos;
    triangulos += x.triangulos;
  }
  expect(falhas.slice(0, 8)).toEqual([]);
  expect(trechos).toBeGreaterThan(700);
  expect(triangulos).toBeGreaterThan(300);
}, 30000);

test('um triângulo-estrela num circuito, ao lado de cargas desequilibradas', () => {
  const falhas: Falha[] = [];
  let triangulos = 0;
  for (let semente = 1; semente <= 50; semente++) {
    const x = conferir(semente, false, comTriangulo(semente));
    falhas.push(...x.falhas);
    triangulos += x.triangulos;
  }
  expect(falhas.slice(0, 8)).toEqual([]);
  expect(triangulos).toBeGreaterThan(400);
});
