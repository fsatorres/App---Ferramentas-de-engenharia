import { estudoComQuadroAbaixo } from '../../testes/jusante';
import { carga, circuito, quadro } from '../../testes/quadros';
import { calcularComRascunhos } from './rascunhos';
import { montarConteudo } from './relatorio';
import { cargasQueImpedem, instaladaNoQuadro, linhasDosQuadrosAbaixo } from './resumo';
import { montarFolhas } from './unifilar/folhas';
import { COLUNAS } from './unifilar/tabela';

const linhasDe = (e = estudoComQuadroAbaixo(), quadroId = 'QDG') =>
  linhasDosQuadrosAbaixo(e.projeto, calcularComRascunhos(e.projeto, e.rascunhos), quadroId, e.rascunhos);

describe('linhas dos quadros abaixo', () => {
  test('o quadro ligado direto, com os números do alimentador dele', () => {
    const e = estudoComQuadroAbaixo();
    const r = calcularComRascunhos(e.projeto, {}).quadros.QD1;
    const [l, ...outras] = linhasDe(e);
    expect(outras).toEqual([]);
    expect(l).toMatchObject({
      id: 'QD1', nome: 'QD1', motivo: null, comprimento: '20', ib: '18,72 A', disjuntor: r.dimensionado!.in, classe: 'atende', situacao: 'ATENDE',
    });
    expect(l.potencia!.w).toBeCloseTo(8500);
    expect(l.secao).toMatch(/^[\d,]+$/);
  });

  test('quadro sem circuito: sem carga; comprimento por terminar não mostra o antigo', () => {
    const e = estudoComQuadroAbaixo();
    e.projeto.circuitos = e.projeto.circuitos.filter((c) => c.quadroId === 'QDG');
    e.rascunhos = { QD1: { comprimento: '12,' } };
    expect(linhasDe(e)[0]).toMatchObject({ motivo: 'sem carga: não entra na demanda', potencia: null, comprimento: '–', ib: '–' });
  });

  test('cadeia: cada quadro mostra só os filhos diretos; carga num neto conta', () => {
    const e = estudoComQuadroAbaixo();
    e.projeto.quadros.push(quadro('QD2', { paiId: 'QD1' }));
    e.projeto.circuitos = [circuito('x', 'QD2', 'A', [carga()])];
    expect(linhasDe(e).map((l) => [l.id, l.motivo])).toEqual([['QD1', null]]);
    expect(linhasDe(e, 'QD1').map((l) => l.id)).toEqual(['QD2']);
  });
});

test('instalada: a dos circuitos do quadro e a com os de baixo', () => {
  const { projeto } = estudoComQuadroAbaixo();
  const x = instaladaNoQuadro(projeto, 'QDG');
  expect([x.propria, x.total]).toEqual([expect.closeTo(8.5), expect.closeTo(17)]);
  expect(instaladaNoQuadro(projeto, 'QD1').total).toBeCloseTo(8.5);
});

test('o que impede a demanda: o circuito e o quadro da carga incompleta, também por terminar', () => {
  const e = estudoComQuadroAbaixo();
  expect(cargasQueImpedem(e.projeto, e.rascunhos, e.projeto.circuitos)).toEqual([]);
  e.projeto.circuitos[5].cargas[0].potencia = NaN;
  e.rascunhos = { 'QD1-k1': { fp: '0,' } };
  expect(cargasQueImpedem(e.projeto, e.rascunhos, e.projeto.circuitos)).toEqual([
    { alvoId: 'QD1-1', nome: 'QD1, Circuito 1 “Iluminação”' }, { alvoId: 'QD1-3', nome: 'QD1, Circuito 3 “Chuveiro”' },
  ]);
});

describe('folha: a soma é a das linhas', () => {
  const folha = (e = estudoComQuadroAbaixo()) => montarFolhas(e, calcularComRascunhos(e.projeto, e.rascunhos), new Date(2026, 11, 25))[0];
  const numero = (t: string) => (t ? Number(t.replace(/\./g, '').replace(',', '.')) : 0);

  test('com o quadro abaixo: potência e fases somam a coluna como está', () => {
    const f = folha();
    const [soma, demandada] = f.totais;
    expect(soma.rotulo).toBe('Soma total');
    expect(soma.celulas[COLUNAS.indexOf('Pot. (W)')]).toBe('17.000');
    for (const coluna of ['A (A)', 'B (A)', 'C (A)'] as const) {
      const i = COLUNAS.indexOf(coluna);
      expect(numero(soma.celulas[i])).toBeCloseTo(f.linhas.reduce((t, l) => t + numero(l.celulas[i]), 0), 2);
    }
    expect(demandada.rotulo).toMatch(/^Corrente demandada do quadro/);
  });

  test('onze circuitos e dois quadros: 146.148 W, e não só os 106.400 W dos circuitos', () => {
    const DOS_CIRCUITOS = [47000, 25000, 12000, 7000, 4000, 4500, 2600, 2600, 500, 600, 600];
    const DOS_QUADROS = [24748, 15000];
    const e = estudoComQuadroAbaixo();
    e.projeto.quadros = [quadro('QDG'), ...DOS_QUADROS.map((_, i) => quadro(`QD${i + 1}`, { paiId: 'QDG' }))];
    e.projeto.circuitos = [
      ...DOS_CIRCUITOS.map((w, i) => circuito(`c${i}`, 'QDG', 'ABC', [carga({ potencia: w })], { numero: String(i + 1) })),
      ...DOS_QUADROS.map((w, i) => circuito(`d${i}`, `QD${i + 1}`, 'ABC', [carga({ potencia: w })])),
    ];
    expect(folha(e).totais[0].celulas[COLUNAS.indexOf('Pot. (W)')]).toBe('146.148');
  });

  test('quadro abaixo sem carga: há linha “–”, e ele conta 0 na soma', () => {
    const e = estudoComQuadroAbaixo();
    e.projeto.circuitos = e.projeto.circuitos.filter((c) => c.quadroId === 'QDG');
    const [soma] = folha(e).totais;
    expect([soma.celulas[COLUNAS.indexOf('Pot. (W)')], ...soma.celulas.slice(-3)]).toEqual(['8.500', '19,41', '14,47', '9,88']);
  });
});

test('Word: o quadro abaixo entra nas duas tabelas de circuitos do quadro de cima', () => {
  const e = estudoComQuadroAbaixo();
  const tabelas = (estudo: typeof e) => montarConteudo(estudo).secoes.flatMap((s) => s.blocos).flatMap((b) => ('tabela' in b ? [b.tabela] : []));
  const de = (titulo: string, estudo = e) => tabelas(estudo).find((t) => t.titulo === titulo)!;
  const cargas = de('QDG: cargas e cabos').linhas;
  expect(cargas).toHaveLength(4);
  expect(cargas[3].slice(0, 6)).toEqual(['', 'Quadro QD1', '8.500', expect.any(String), 'ABC', '18,72']);
  expect(de('QDG: proteção e queda').linhas[3].slice(0, 2)).toEqual(['', 'Quadro QD1']);
  expect(de('QD1: cargas e cabos').linhas).toHaveLength(3);
  // Sem circuito próprio, o quadro de cima ainda tem a tabela, com o de baixo.
  const so = estudoComQuadroAbaixo();
  so.projeto.circuitos = so.projeto.circuitos.filter((c) => c.quadroId === 'QD1');
  expect(de('QDG: cargas e cabos', so).linhas.map((l) => l[1])).toEqual(['Quadro QD1']);
});
