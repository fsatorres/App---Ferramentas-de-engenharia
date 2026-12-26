// A meta de queda do alimentador só avisa: a seção sai da capacidade, e o que se exige é o total desde a origem.
import { carga, circuito, corfio, projeto, quadro } from '../../testes/quadros';
import { calcularProjeto, QUEDA_TOTAL, type ResultadoTrecho } from './calculo';
import { comFases, sugerirFases } from './fases';
import type { Projeto, Quadro } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { situacaoDoTrecho } from './resumo';

const situacao = (r: ResultadoTrecho, origem: Projeto['origem'] = 'entrega-bt') => situacaoDoTrecho({ origem }, r).texto;
const daMeta = (r: ResultadoTrecho) => r.avisos.filter((a) => /meta/i.test(a));

// A planilha de teste do usuário.
const planilha = (): Projeto => {
  const c = (n: number, fases: string, dados: Parameters<typeof carga>[0], eletroduto: string, comprimento: number, uso: 'forca' | 'iluminacao' = 'forca') =>
    circuito(`c${n}`, 'QDG', fases, [carga(dados)], { uso, trecho: { eletroduto, circuitosInformados: null, comprimento } });
  return projeto({
    tensaoLinha: 380, tensaoFase: 220, atividade: 'escritorio', quadros: [quadro('QDG', { alimentador: { comprimento: 15 } })],
    circuitos: [
      c(1, 'A', { tipo: 'iluminacao', quantidade: 10, potencia: 100, fp: 0.92 }, 'E1', 20, 'iluminacao'),
      c(2, 'A', { tipo: 'tug', quantidade: 10, potencia: 200, fp: 0.92 }, 'E1', 25),
      c(3, 'AB', { tipo: 'agua', potencia: 5500 }, 'E2', 18),
      c(4, 'A', { tipo: 'ar-unitario', potencia: 2000, fp: 0.92 }, 'E3', 22),
      c(5, 'ABC', { tipo: 'motor-tri', potencia: 3680, fp: 0.85, rendimento: 0.85 }, 'E4', 30),
    ],
  });
};

test('planilha do usuário: 44,84 A sai com 10 mm² e 50 A, com o aviso; depois de sugerir fases, 6 mm² e 32 A', () => {
  const p = planilha();
  const r = calcularProjeto(p);
  const { QDG } = r.quadros;
  expect(QDG.ib).toBeCloseTo(44.84, 2);
  expect(QDG.dimensionado).toMatchObject({ secao: 10, in: 50, atende: true });
  expect(daMeta(QDG)).toEqual([expect.stringMatching(/^Queda de tensão de 1,\d+% acima da meta de 1,00%: a seção de 16 mm² a cumpriria\.$/)]);
  expect(QDG.pendencias).toEqual([]);
  expect(r.atende).toBe(true);
  const depois = calcularProjeto(comFases(p, sugerirFases(p, 'QDG'))).quadros.QDG;
  expect(depois.ib).toBeCloseTo(26.46, 2);
  expect(depois.dimensionado).toMatchObject({ secao: 6, in: 32 });
});

const comUm = (potencia: number, comprimento: number, dados: Partial<Projeto> = {}, secao: number | null = null) => projeto({
  quadros: [quadro('QDG', { alimentador: { comprimento, secao } })],
  circuitos: [circuito('c1', 'QDG', 'ABC', [carga({ potencia })], { trecho: { comprimento: 5 } })], ...dados,
});

test('134 A a 80 m: a seção pela capacidade, e o aviso diz a que cumpriria a meta', () => {
  const { QDG } = calcularProjeto(comUm(51000, 80)).quadros;
  expect(QDG.ib).toBeCloseTo(133.84, 2);
  expect(QDG.dimensionado).toMatchObject({ secao: 70, in: 160, criterio: 'protecao' });
  expect(daMeta(QDG)).toEqual([expect.stringMatching(/a seção de 240 mm² a cumpriria\.$/)]);
  expect(situacao(QDG)).toBe('ATENDE');
  // Mais longe, nenhuma a cumpre.
  expect(daMeta(calcularProjeto(comUm(51000, 100)).quadros.QDG)).toEqual([expect.stringMatching(/nenhuma seção desta família a cumpre\.$/)]);
});

test('seção fixada acima da meta: o aviso também diz a que a cumpriria', () => {
  const { QDG } = calcularProjeto(comUm(51000, 80, {}, 95)).quadros;
  expect(QDG.dimensionado).toMatchObject({ secao: 95, criterio: 'fixada', atende: true });
  expect(daMeta(QDG)).toEqual([expect.stringMatching(/acima da meta de 1,00%: a seção de 240 mm² a cumpriria\.$/)]);
});

test('a automática não toma a seção com que a acumulada chega ao total, se uma maior o evita', () => {
  const { QDG } = calcularProjeto(comUm(51000, 250)).quadros;
  expect(QDG.dimensionado!.secao).toBeGreaterThan(70);
  expect(QDG.dimensionado!.criterio).toBe('queda');
  expect(QDG.quedaAcumuladaPct).toBeLessThan(5);
  // A imediatamente menor já passaria.
  const secoes = [...new Set(corfio.map((c) => c.secao))].sort((a, b) => a - b);
  const menor = secoes[secoes.indexOf(QDG.dimensionado!.secao) - 1];
  expect(calcularProjeto(comUm(51000, 250, {}, menor)).quadros.QDG.quedaAcumuladaPct).toBeGreaterThanOrEqual(5);
  // Sem nenhuma que evite, fica a da capacidade, e não atende.
  const longe = calcularProjeto(comUm(51000, 900)).quadros.QDG;
  expect(longe.dimensionado!.secao).toBe(70);
  expect(situacao(longe)).toBe('NÃO ATENDE');
});

test('sem seção que cumpra o total, a pendência diz que a mostrada atende só à corrente e à proteção, e o que rever', () => {
  const da = (p: Projeto, id = 'QDG') => calcularProjeto(p).quadros[id].pendencias.filter((x) => x.startsWith('Queda acumulada de'));
  const so = 'a de 70 mm² atende só à corrente e à proteção.';
  // O primeiro alimentador não tem trecho acima.
  expect(da(comUm(51000, 900))).toEqual([expect.stringMatching(
    new RegExp(`Nenhuma seção desta família cumpre esse total: ${so} Reveja o comprimento, a carga e os condutores por fase deste trecho\\.$`))]);
  expect(da(comUm(51000, 900, { quedaInicialPct: 1 }))).toEqual([expect.stringMatching(/Reveja a queda inicial e o comprimento, .* deste trecho\.$/)]);
  // Fixada menor que outra que cumpriria: não é o caso.
  expect(da(comUm(51000, 260, {}, 70))).toEqual([expect.stringMatching(/acima do total admitido de 5%\.$/)]);
  // Abaixo de um alimentador que já gastou o total.
  const dois = projeto({
    quadros: [quadro('QDG', { alimentador: { comprimento: 400, secao: 16 } }), quadro('QD1', { paiId: 'QDG', alimentador: { comprimento: 30 } })],
    circuitos: [circuito('c1', 'QD1', 'ABC', [carga({ potencia: 20000 })], { trecho: { comprimento: 1 } })],
  });
  expect(calcularProjeto(dois).quadros.QD1.dimensionado!.atende).toBe(true);
  expect(da(dois, 'QD1')).toEqual([expect.stringMatching(/atende só à corrente e à proteção\. Reveja os trechos acima\.$/)]);
});

test('o teto conta a queda dos alimentadores acima', () => {
  const p = (acima: number) => projeto({
    quadros: [quadro('QDG', { alimentador: { comprimento: acima } }), quadro('QD1', { paiId: 'QDG', alimentador: { comprimento: 80 } })],
    circuitos: [circuito('c1', 'QD1', 'ABC', [carga({ potencia: 20000 })], { trecho: { comprimento: 1 } })],
  });
  const [perto, longe] = [calcularProjeto(p(1)), calcularProjeto(p(110))];
  expect(longe.quadros.QD1.dimensionado!.secao).toBeGreaterThan(perto.quadros.QD1.dimensionado!.secao);
  expect(longe.quadros.QD1.quedaAcumuladaPct).toBeLessThan(5);
});

// ---- O circuito que paga pela queda dos alimentadores ----

const comTerminal = (comprimento: number, secao: number | null = null) => projeto({
  quadros: [quadro('QDG', { alimentador: { comprimento } })],
  circuitos: [
    circuito('c1', 'QDG', 'ABC', [carga({ potencia: 51000 })], { trecho: { comprimento: 5 } }),
    circuito('c2', 'QDG', 'A', [carga({ potencia: 1800 })], { numero: '2', nome: 'Copa', trecho: { comprimento: 15, secao } }),
  ],
});
const doAlimentador = (r: ResultadoTrecho) => r.avisos.filter((a) => a.includes('deixa'));

test('circuito que cresce pela queda dos alimentadores diz por quê e o que aumentar', () => {
  const r = calcularProjeto(comTerminal(60));
  expect(calcularProjeto(comTerminal(5)).circuitos.c2.dimensionado!.secao).toBeLessThan(r.circuitos.c2.dimensionado!.secao);
  expect(doAlimentador(r.circuitos.c2)).toEqual([expect.stringMatching(
    /^A queda até o quadro, de 2,\d+%, deixa só 2,\d+% para este circuito, e não 4%: a seção subiu de 2,5 para \d+ mm²\. Para evitar, aumente a seção do alimentador de QDG \(queda de 2,\d+%\)\.$/)]);
  expect(situacao(r.circuitos.c2)).toBe('ATENDE');
  expect(doAlimentador(calcularProjeto(comTerminal(5)).circuitos.c2)).toEqual([]);
});

test('circuito que deixa de atender pela queda dos alimentadores também o diz', () => {
  const r = calcularProjeto(comTerminal(60, 2.5));
  expect(situacao(r.circuitos.c2)).toBe('NÃO ATENDE');
  expect(doAlimentador(r.circuitos.c2)).toEqual([expect.stringMatching(/com 4% ele atenderia\. Para atender, aumente a seção do alimentador de QDG/)]);
  // Sem seção nenhuma que sirva.
  const semSecao = comTerminal(5);
  semSecao.quedaInicialPct = 4.7;
  semSecao.circuitos[1].trecho.comprimento = 100;
  const c2 = calcularProjeto(semSecao).circuitos.c2;
  expect(c2.dimensionado).toBeNull();
  expect(doAlimentador(c2)).toEqual([expect.stringMatching(/com 4% ele atenderia\. Para atender, reveja a queda inicial, de 4,70%, ou aumente/)]);
});

test('quem não atenderia nem com 4% não culpa o alimentador', () => {
  const p = comTerminal(60, 2.5);
  p.circuitos[1].trecho.comprimento = 200;
  const { c2 } = calcularProjeto(p).circuitos;
  expect(situacao(c2)).toBe('NÃO ATENDE');
  expect(doAlimentador(c2)).toEqual([]);
});

// ---- O que ainda espera ----

const cadeia = (comprimento: number | null) => projeto({
  quadros: [quadro('QDG', { alimentador: { comprimento: 30 } }), quadro('QD1', { paiId: 'QDG', alimentador: { comprimento } })],
  circuitos: [circuito('c1', 'QD1', 'ABC', [carga({ potencia: 15000 })]), circuito('c2', 'QDG', 'A', [carga()])],
});

test.each([
  ['em branco', () => calcularProjeto(cadeia(null))],
  ['por terminar', () => calcularComRascunhos(cadeia(10), { QD1: { comprimento: '1,' } })],
])('comprimento de um alimentador abaixo %s: o de cima não espera, mas não compara com uma meta que não se sabe', (_nome, calcular) => {
  const { QDG } = calcular().quadros;
  const pronto = calcularProjeto(cadeia(10)).quadros.QDG;
  expect(situacao(QDG)).toBe('ATENDE');
  expect(QDG.dimensionado).toMatchObject({ secao: pronto.dimensionado!.secao, in: pronto.dimensionado!.in });
  expect(QDG.quedaPct).toBe(pronto.quedaPct);
  expect(daMeta(QDG)).toEqual(['Meta de queda não conferida: falta o comprimento do alimentador de QD1.']);
  expect(QDG.dimensionado!.calculo.passos.find((x) => x.titulo === 'Queda percentual')).not.toHaveProperty('limite');
});

test('em projetos sorteados, ATENDE nunca passa de 4% no circuito nem do total', () => {
  let conferidos = 0;
  let acimaDaMeta = 0;
  let s = 7;
  const n = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 300; i++) {
    const quadros: Quadro[] = Array.from({ length: 1 + Math.floor(n() * 3) }, (_, k) =>
      quadro(`q${k}`, { paiId: k ? `q${k - 1}` : null, alimentador: { comprimento: 1 + n() * 80 } }));
    const p = projeto({
      quadros, origem: n() < 0.5 ? 'entrega-bt' : 'trafo-ou-gerador', quedaInicialPct: n() < 0.3 ? n() * 2 : 0,
      circuitos: quadros.flatMap((q, k) => [0, 1].map((j) => circuito(`c${k}${j}`, q.id, j ? 'ABC' : 'A', [carga({ potencia: 300 + n() * 6000 })], {
        trecho: { comprimento: 1 + n() * 40 },
      }))),
    });
    const r = calcularProjeto(p);
    const total = QUEDA_TOTAL[p.origem];
    for (const c of p.circuitos) {
      const t = r.circuitos[c.id];
      if (situacao(t, p.origem) !== 'ATENDE') continue;
      conferidos++;
      expect(t.quedaPct).toBeLessThanOrEqual(4 * (1 + 1e-9));
      expect(t.quedaAcumuladaPct).toBeLessThanOrEqual(total * (1 + 1e-9));
    }
    for (const q of quadros) {
      const t = r.quadros[q.id];
      if (daMeta(t).length) acimaDaMeta++;
      if (situacao(t, p.origem) === 'ATENDE') expect(t.quedaAcumuladaPct).toBeLessThanOrEqual(total * (1 + 1e-9));
      expect(daMeta(t).length).toBeLessThanOrEqual(1);
    }
  }
  expect(conferidos).toBeGreaterThan(300);
  expect(acimaDaMeta).toBeGreaterThan(50);
});
