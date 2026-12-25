// Fator alterado que reduz o alimentador: o aviso sai sempre que a corrente fica menor que só com as tabelas.
import { carga, circuito, projeto, quadro } from '../../testes/quadros';
import { formatar } from '../../nucleo/numeros';
import { calcularProjeto } from './calculo';
import type { Projeto } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import type { Ajuste, Carga } from './tiposDeCarga';

const MARCA = 'só com os fatores da tabela';
const ajuste = (fator: number): Ajuste => ({ fator, motivo: 'Medição', daTabela: null });
const especifica = (potencia: number) => carga({ potencia });
const solda = (potencia: number) => carga({ tipo: 'solda-arco', potencia });
const motor = (cv: string) => carga({ tipo: 'motor-mono', cv });
const cadaUma = (fases: string, cargas: Carga[], quadroId = 'QDG') =>
  cargas.map((c) => circuito(`${quadroId}-${c.id}`, quadroId, fases, [c]));

const semAjustes = (p: Projeto): Projeto => ({
  ...p, ajustes: {}, quadros: p.quadros.map((q) => ({ ...q, ajuste: undefined, ajustes: undefined })),
  circuitos: p.circuitos.map((c) => ({ ...c, cargas: c.cargas.map((x) => ({ ...x, ajuste: undefined })) })),
});

// Devolve os avisos de corrente de um alimentador e as duas correntes.
function comparar(p: Projeto, id = 'QDG') {
  const r = calcularProjeto(p).quadros[id];
  return { ib: r.ib, tabela: calcularProjeto(semAjustes(p)).quadros[id].ib, avisos: r.avisos.filter((a) => a.includes(MARCA)), r };
}
const esperado = (ib: number, tabela: number) => expect.stringContaining(
  `a corrente do alimentador é de ${formatar(ib, 2)} A, contra ${formatar(tabela, 2)} A ${MARCA}.`);

test('a) fator do quadro acima da média das tabelas, mas que reduz a fase mais carregada', () => {
  const chuveiros = () => Array.from({ length: 4 }, () => carga({ tipo: 'agua', potencia: 4400 }));
  const p = projeto({
    quadros: [quadro('QDG', { ajuste: ajuste(0.75) })],
    circuitos: [...cadaUma('A', [especifica(8000), especifica(8000)]), ...cadaUma('B', chuveiros()), ...cadaUma('C', chuveiros())],
  });
  const { ib, tabela, avisos } = comparar(p);
  expect([formatar(tabela, 2), formatar(ib, 2)]).toEqual(['125,98', '103,94']);
  expect(avisos).toEqual([esperado(ib, tabela)]);
});

test('b) fator por parcela acima da média, com o fator da tabela variando por carga', () => {
  const p = projeto({
    quadros: [quadro('QDG', { ajustes: { 'd7-arco': ajuste(0.86) } })],
    circuitos: [...cadaUma('A', [solda(10000), especifica(8000)]), ...cadaUma('B', [solda(10000)])],
  });
  const { ib, tabela, avisos, r } = comparar(p);
  expect([formatar(tabela, 2), formatar(ib, 2)]).toEqual(['141,73', '130,71']);
  expect(avisos).toEqual([esperado(ib, tabela)]);
  expect(r.demanda!.parcelas.find((x) => x.id === 'd7-arco')!.faixaTabela).toEqual([0.7, 1]);
  expect(r.ibDaTabela).toBeCloseTo(tabela, 9);
});

test('motores: o mesmo, pelas Tabelas 12 e 13', () => {
  // Cinco motores: os de 10 cv têm 0,7002 na Tabela 12 e os de 1/3, 0,689; a média em kW fica abaixo de 0,6999.
  const base = projeto({ circuitos: [...cadaUma('A', [motor('1/3'), motor('1/3'), motor('1/3')]), ...cadaUma('B', [motor('10'), motor('10')])] });
  const parcela = calcularProjeto(base).quadros.QDG.demanda!.parcelas.find((x) => x.id === 'd6-mono')!;
  expect(parcela.fatorTabela).toBeLessThan(0.6999);
  const { ib, tabela, avisos } = comparar({ ...base, quadros: [quadro('QDG', { ajustes: { 'd6-mono': ajuste(0.6999) } })] });
  expect(ib).toBeLessThan(tabela);
  expect(avisos).toEqual([esperado(ib, tabela)]);
});

test('quando há um só aviso de parcela, ele leva as correntes, sem segunda frase', () => {
  const p = projeto({ quadros: [quadro('QDG', { ajustes: { d2: ajuste(0.3) } })], circuitos: cadaUma('A', [carga({ tipo: 'agua', potencia: 5000 }), especifica(1000)]) });
  const { r, avisos } = comparar(p);
  expect(avisos).toHaveLength(1);
  expect(r.avisos.filter((a) => a.includes('abaixo do da tabela'))).toEqual(avisos);
});

// Gerador com semente (mulberry32), para a falha se repetir.
function semente(inicio: number) {
  let a = inicio;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('propriedade: há o aviso se, e só se, a corrente fica menor que só com as tabelas', () => {
  const sorte = semente(20261225);
  const um = <T,>(lista: T[]) => lista[Math.floor(sorte() * lista.length)];
  const fator = () => ajuste(Math.round(sorte() * 100) / 100);
  const sortearCarga = () => um([
    () => especifica(um([1000, 3000, 8000])), () => solda(um([2000, 10000])), () => motor(um(['1/3', '1', '5', '10'])),
    () => carga({ tipo: 'agua', potencia: um([2500, 5500]), quantidade: um([1, 3]) }),
    () => carga({ potencia: um([1000, 6000]), ajuste: fator() }),
  ])();
  let com = 0;
  let sem = 0;
  for (let caso = 0; caso < 120; caso++) {
    const circuitos = ['QDG', 'QD1'].flatMap((id) => Array.from({ length: um([1, 2, 4, 6]) },
      () => sortearCarga()).flatMap((c) => cadaUma(um(['A', 'B', 'C']), [c], id)));
    const ajustes = () => Object.fromEntries(['d2', 'd6-mono', 'd7-arco'].filter(() => sorte() < 0.4).map((id) => [id, fator()]));
    const p = projeto({
      ajustes: ajustes(), // só no total: não mudam alimentador nenhum
      quadros: [quadro('QDG', { ajustes: ajustes(), ...(sorte() < 0.3 && { ajuste: fator() }) }),
        quadro('QD1', { paiId: 'QDG', ajustes: ajustes(), reservaPct: um([0, 50]) })],
      circuitos,
    });
    for (const id of ['QDG', 'QD1']) {
      const { ib, tabela, avisos } = comparar(p, id);
      const menor = ib > 0 && ib < tabela * (1 - 1e-9);
      expect({ caso, id, avisos: avisos.length }).toEqual({ caso, id, avisos: menor ? 1 : 0 });
      if (menor) com++; else sem++;
    }
  }
  expect(Math.min(com, sem)).toBeGreaterThan(30);
});

test('sem fator alterado não há aviso nem corrente à parte', () => {
  const p = projeto({ circuitos: cadaUma('A', [solda(10000), motor('1'), especifica(1000)]) });
  const { avisos, r } = comparar(p);
  expect(avisos).toEqual([]);
  expect(r).not.toHaveProperty('ibDaTabela');
  expect(r.demanda!.parcelas.every((x) => !('faixaTabela' in x))).toBe(true);
});

test('com um dado por terminar não se avisa a partir do que falta', () => {
  const p = projeto({ quadros: [quadro('QDG', { ajustes: { 'd7-arco': ajuste(0.5) } })], circuitos: cadaUma('A', [solda(10000), especifica(8000)]) });
  const [c] = p.circuitos;
  const r = calcularComRascunhos(p, { [c.cargas[0].id]: { potencia: '' } }).quadros.QDG;
  expect(r.avisos.join()).not.toContain(MARCA);
  expect(r).not.toHaveProperty('ibDaTabela');
});
