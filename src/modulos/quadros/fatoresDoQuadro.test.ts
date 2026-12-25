// Fator de demanda alterado: o da instalação vale só para o total, e o de cada quadro, só para o alimentador dele.
import { exportarEstudo, lerArquivo } from '../../estudos/arquivo';
import { banco } from '../../estudos/banco';
import { abrirEstudo, salvarEstudo } from '../../estudos/estudos';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carga, circuito, estudoQuadros, projeto, quadro } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import type { Projeto, Quadro } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { avisosDo } from './resumo';
import type { Ajuste } from './tiposDeCarga';

const ajuste = (fator: number, daTabela: number | null = null): Ajuste => ({ fator, motivo: 'Medição', daTabela });
const agua = (id: string) => carga({ id, descricao: '', tipo: 'agua', potencia: 5000 });

// Dois chuveiros em cada um de três quadros em série.
const tres = (dados: Partial<Record<'QDG' | 'QD1' | 'QD2', Partial<Omit<Quadro, 'alimentador'>>>> = {}, doProjeto: Partial<Projeto> = {}) => projeto({
  quadros: [quadro('QDG', dados.QDG), quadro('QD1', { paiId: 'QDG', ...dados.QD1 }), quadro('QD2', { paiId: 'QD1', ...dados.QD2 })],
  circuitos: ['QDG', 'QD1', 'QD2'].flatMap((id) => ['AB', 'BC'].map((fases, i) => circuito(`${id}-${i}`, id, fases, [agua(`k-${id}-${i}`)]))),
  ...doProjeto,
});
const correntes = (p: Projeto) => Object.fromEntries(Object.entries(calcularProjeto(p).quadros).map(([id, q]) => [id, q.ib]));

test('fator da instalação: muda o total, e nenhum alimentador, nem o da origem', () => {
  const [sem, com] = [calcularProjeto(tres()), calcularProjeto(tres({}, { ajustes: { d2: ajuste(0.2) } }))];
  expect(com.demanda!.demandaKw).toBeCloseTo(30 * 0.2, 9);
  expect(sem.demanda!.demandaKw).toBeGreaterThan(com.demanda!.demandaKw);
  expect(com.quadros).toEqual(sem.quadros);
  expect(com.circuitos).toEqual(sem.circuitos);
});

test('fator de um quadro: muda só o alimentador dele, com as duas correntes no aviso', () => {
  const p = tres({ QD1: { ajustes: { d2: ajuste(0.5) } } });
  const [antes, depois] = [correntes(tres()), correntes(p)];
  expect(depois.QD1).toBeLessThan(antes.QD1);
  expect([depois.QDG, depois.QD2]).toEqual([antes.QDG, antes.QD2]);
  const r = calcularProjeto(p);
  expect(r.demanda).toEqual(calcularProjeto(tres()).demanda);
  expect(r.quadros.QD1.ibDaTabela).toBeCloseTo(antes.QD1, 9);
  expect(r.quadros.QD1.avisos.filter((a) => a.includes('abaixo do da tabela para este quadro'))).toEqual(
    [expect.stringMatching(/^Aquecimento de água: fator 0,5 .*Motivo: Medição\. .* contra [\d,]+ A só com os fatores da tabela\.$/)]);
});

test('o fator único do quadro substitui os das parcelas, que continuam guardados', () => {
  const unico = { ajuste: ajuste(0.9) };
  expect(calcularProjeto(tres({ QD1: { ...unico, ajustes: { d2: ajuste(0.1) } } })).quadros).toEqual(calcularProjeto(tres({ QD1: unico })).quadros);
});

test('o fator da carga específica vale onde ela é contada, sem que o do quadro o troque', () => {
  const p = projeto({
    quadros: [quadro('QDG', { ajustes: { 'especifico-e': ajuste(0.1) } }), quadro('QD1', { paiId: 'QDG' })],
    circuitos: [circuito('c', 'QD1', 'A', [carga({ id: 'e', potencia: 4000, ajuste: ajuste(0.5) }), carga({ id: 'f', potencia: 4000 })])],
  });
  const r = calcularProjeto(p);
  for (const { demanda } of [r, r.quadros.QDG, r.quadros.QD1]) expect(demanda!.demandaKw).toBeCloseTo(6, 9);
});

test('fator inválido de um quadro: pendência só nele; os outros seguem', () => {
  const r = calcularProjeto(tres({ QD2: { ajustes: { d2: ajuste(3) } } }));
  expect(r.quadros.QD2.pendencias.join()).toMatch(/Aquecimento de água: .*motivo/);
  expect(r.demanda).not.toBeNull();
  expect(calcularProjeto(tres({ QD2: { ajustes: [] as never } })).quadros.QD2.pendencias.join()).toMatch(/fatores de demanda alterados/i);
});

test('o fator da tabela de um quadro mudou desde a alteração: aviso no quadro', () => {
  const p = tres({ QD2: { ajustes: { d2: ajuste(0.9, 1) } } });
  const avisos = avisosDo(p, calcularProjeto(p)).filter((a) => a.mensagem.includes('mudou'));
  expect(avisos).toEqual([{ alvoId: 'QD2', mensagem: 'Aquecimento de água: o fator da tabela deste quadro mudou desde a alteração. Confira o fator usado.' }]);
});

// ---- Por terminar ----

test('fator de parcela de um quadro por terminar: esperam o alimentador dele, os de cima e o que está abaixo', () => {
  const p = projeto({ ...tres(), quadros: [...tres().quadros, quadro('OUTRO')] });
  p.circuitos.push(circuito('o', 'OUTRO', 'A', [carga()]));
  const r = calcularComRascunhos(p, { QD1: { 'fator:d2': '0,' } });
  expect(r.quadros.QD1.pendencias).toEqual(['Há um fator de demanda por terminar: informe o fator, de 0 a 1, e o motivo.']);
  for (const id of ['QDG', 'QD2']) expect(r.quadros[id]).toMatchObject({ dimensionado: null, pendencias: ['Espera o campo por terminar em Quadro QD1.'] });
  expect(r.quadros.OUTRO.dimensionado!.atende).toBe(true);
  expect(r.demanda).not.toBeNull();
});

test('fator da instalação por terminar: o total fica sem valor, e nenhum alimentador espera', () => {
  const r = calcularComRascunhos(tres(), { projeto: { 'fator:d2': '0,' } });
  expect(r.demanda).toBeNull();
  expect(r.quadros).toEqual(calcularProjeto(tres()).quadros);
  expect(r.atende).toBe(false);
});

test('fator de carga específica por terminar: esperam os quadros em que ela conta', () => {
  const p = projeto({ circuitos: [circuito('c', 'QDG', 'A', [carga({ id: 'e' })])] });
  expect(calcularComRascunhos(p, { projeto: { 'fator:especifico-e': '0,' } }).quadros.QDG.dimensionado).toBeNull();
});

test('fator por terminar de parcela que o quadro não tem, ou com o fator único: não prende o quadro', () => {
  const pronto = calcularProjeto(tres()).quadros.QD1;
  expect(calcularComRascunhos(tres(), { QD1: { 'fator:d4': '0,' } }).quadros.QD1).toEqual(pronto);
  const p = tres({ QD1: { ajuste: ajuste(1) } });
  expect(calcularComRascunhos(p, { QD1: { 'fator:d2': '0,' } }).quadros.QD1.dimensionado!.atende).toBe(true);
});

// ---- Dados ----

describe('versão dos dados', () => {
  beforeEach(() => Promise.all(banco.tables.map((t) => t.clear())));
  const estudo = (p: Projeto): EstudoQuadros => estudoQuadros({ projeto: p, rascunhos: {}, emissoes: [] });
  const versao = (e: EstudoQuadros) => (JSON.parse(exportarEstudo(e)) as { versao: number }).versao;

  test('com o campo novo, o arquivo sai na versão 4, que a 0.3.0 recusa; sem ele, na 3', () => {
    expect(versao(estudo(tres()))).toBe(3);
    expect(versao(estudo(tres({}, { ajustes: { d2: ajuste(0.5) } })))).toBe(3); // como a 0.3.0 o gravou
    expect(versao(estudo(tres({ QD1: { ajustes: { d2: ajuste(0.5) } } })))).toBe(4);
    expect(versao(estudo(tres({ QD1: { ajustes: {} } })))).toBe(4);
    expect(versao(estudo(tres({}, { ajustes: { d2: ajuste(0.5) }, fatoresSoNoTotal: true })))).toBe(4);
  });

  test('ida e volta pelo banco e por arquivo, e forma errada recusada', async () => {
    const e = estudo(tres({ QD1: { ajustes: { d2: ajuste(0.5, 0.75) } } }, { ajustes: { d2: ajuste(0.4) }, fatoresSoNoTotal: true }));
    await salvarEstudo(e);
    expect(((await abrirEstudo(e.id)) as EstudoQuadros).projeto).toEqual(e.projeto);
    const lido = lerArquivo(exportarEstudo(e));
    expect(lido).toMatchObject({ ok: true, conteudo: { estudo: { projeto: { quadros: e.projeto.quadros, fatoresSoNoTotal: true } } } });
    const ruim = structuredClone(e) as any;
    ruim.projeto.quadros[1].ajustes.d2.fator = '0,5';
    const r = lerArquivo(JSON.stringify({ formato: 'ferramentas-eng', versao: 4, tipo: 'estudo', estudo: ruim }));
    expect(r).toMatchObject({ ok: false, mensagem: expect.stringContaining('quadro 2 “QD1”: fator (valor inválido)') });
  });
});
