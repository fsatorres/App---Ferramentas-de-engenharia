// O curto simplificado no Word e na folha: o que se analisa, o que se especifica e o que não se lista.
import { comEmissao } from '../../estudos/emissao';
import { novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { gerarWord } from '../../relatorio/modelo';
import { ler } from '../../testes/desenho';
import { carga, circuito, estudoQuadros, projetoComCurto, quadro } from '../../testes/quadros';
import { abrirDocx } from '../../testes/word';
import { textoDoCurto, casasNoPonto, kaMinimo } from './curto';
import type { Projeto } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { conclusaoSugerida, montarConteudo } from './relatorio';
import { desenharFolha } from './unifilar/desenho';
import { montarFolhas } from './unifilar/folhas';

const PERFIL = { responsavel: 'Responsável fictício', registro: 'CREA 0', logotipo: null };
const estudoCom = (projeto: Projeto) => estudoQuadros({ rascunhos: {}, projeto, textos: { objetivo: '', conclusao: '' } });
const calculo = (e: EstudoQuadros) => calcularComRascunhos(e.projeto, e.rascunhos);
const gerar = async (e: EstudoQuadros) => {
  const emissao = novaEmissaoQuadros(e, 'Emissão inicial', new Date(2026, 0, 5));
  return abrirDocx(await gerarWord(montarConteudo(e, { memoriaCompleta: true }), comEmissao(e, emissao), PERFIL));
};
type Doc = Awaited<ReturnType<typeof gerar>>;
const tudo = (d: Doc) => [...d.paragrafos.map((p) => p.texto), ...d.tabelas.flat().flat()].join('\n');
const tabelaDe = (d: Doc, ...colunas: string[]) => d.tabelas.find((t) => colunas.every((c) => t[0].includes(c)))!;
const ANALISADOS = ['Local', 'Disjuntor', 'Curto no ponto', 'kA do disjuntor', 'Situação'];
const folhasDe = (e: EstudoQuadros) => montarFolhas(e, calculo(e), new Date(2026, 11, 26));
const notas = (e: EstudoQuadros) => folhasDe(e).flatMap((f) => f.notas.map((n) => n.texto)).join(' ');

function semDisparo(): Projeto {
  const p = projetoComCurto();
  delete p.curto!.verificarDisparo;
  return p;
}
// Só c1 marcado; c2 e uma reserva, não.
function soC1(): Projeto {
  const p = semDisparo();
  p.curto!.particulares = { c1: { analisar: true } };
  p.circuitos.push(circuito('r1', 'QDG', 'A', [carga({ reserva: true })], { numero: '9', nome: 'Reserva', trecho: { ...p.circuitos[0].trecho } }));
  return p;
}
function comFalhas(): Projeto {
  const p = semDisparo();
  p.curto!.particulares.c1 = { analisar: true, capacidade: { ka: 1, tensao: 380 } };
  p.curto!.disjuntores = [];
  p.curto!.particulares.c2 = { analisar: true };
  return p;
}
const NAO_LISTA = /seletividade|retaguarda|contra choques|polo neutro|Barramento e DPS|Geradores|contribuição dos motores|condutor de proteção no curto|entre um transformador|entre o transformador TR\d e o disjuntor|não verifica curto|até a origem não|Curto neste quadro/i;

test('pontos: Ik máxima e o kA mínimo do disjuntor', async () => {
  const e = estudoCom(semDisparo());
  const r = calculo(e).curto!;
  const t = tabelaDe(await gerar(e), 'Ponto', 'Ik máxima');
  expect(t[0]).toEqual(['Ponto', 'Ik máxima', 'kA mínimo do disjuntor']);
  expect(t.slice(1)).toEqual([['Origem', r.origem], ['QDG', r.quadros.QDG], ['QD1', r.quadros.QD1]].map(([nome, ik]) => {
    const { maxima } = ik as typeof r.origem;
    return [nome, textoDoCurto(maxima, casasNoPonto(r, maxima)), `${String(kaMinimo(maxima!)).replace('.', ',')} kA`];
  }));
});

test('disjuntores analisados: local, disjuntor, curto, kA e situação; sem o disparo, nada dele', async () => {
  const e = estudoCom(semDisparo());
  const x = calculo(e).curto!.linhas.c1;
  const d = await gerar(e);
  const t = tabelaDe(d, ...ANALISADOS);
  expect(t[0]).toEqual(ANALISADOS);
  expect(t.slice(1).map((l) => l[0])).toEqual([
    'Disjuntor principal (alimentador de QDG)', 'QDG, Circuito 1 “Tomadas”', 'QDG, Circuito 3 “Torno”', 'QDG, Circuito 3 “Torno”, depois do transformador',
    'Alimentador de QD1', 'QD1, disjuntor geral', 'QD1, Circuito 2 “Forno”',
  ]);
  expect(t[2]).toEqual(['QDG, Circuito 1 “Tomadas”', '16 A C · Linha A', textoDoCurto(x.noInicio.maxima, x.casas?.maxima), '20 kA', 'ATENDE']);
  expect(tudo(d)).not.toMatch(/disparo|Ik mínima|6\.3\.4\.3\.2/i);
  expect(tudo(d)).toContain('Curto-circuito: capacidade de interrupção dos disjuntores analisados.');
});

test('com o disparo, a coluna dele e o escopo', async () => {
  const d = await gerar(estudoCom(projetoComCurto()));
  const t = tabelaDe(d, ...ANALISADOS);
  expect(t[0]).toEqual([...ANALISADOS, 'Disparo']);
  expect(t[2].slice(4)).toEqual(['ATENDE', 'ATENDE']);
  expect(tudo(d)).toContain('Curto-circuito: capacidade de interrupção dos disjuntores analisados e disparo no fim da linha.');
});

test('a especificação de cada um e a nota do I²t máximo, sem o tratar como verificação', async () => {
  const e = estudoCom(semDisparo());
  const linhas = calculo(e).curto!.linhas;
  const d = await gerar(e);
  const t = tabelaDe(d, 'Local', 'Especificação para compra');
  expect(t.slice(1).map((l) => l[1])).toEqual(expect.arrayContaining(Object.values(linhas).map((x) => x.especificacao)));
  expect(t).toHaveLength(Object.keys(linhas).length + 1);
  expect(tudo(d)).toContain('I²t máximo: o que o cabo suporta (k²·S², NBR 5410, Tabela 30). Compare com o catálogo do disjuntor na compra.');
  expect(tudo(d)).not.toMatch(/I²t (conferido|verificado|atende)/i);
});

test('nenhuma lista do que o curto não verifica, no Word, na conclusão, nem na folha; o aviso da tela não sai', async () => {
  const p = projetoComCurto();
  p.circuitos[1].cargas.push(carga({ id: 'm', tipo: 'motor-tri', cv: '1' }));
  delete p.curto!.particulares.c2;
  const e = estudoCom(p);
  expect(calculo(e).curto!.avisosDosQuadros).not.toEqual({});
  const texto = tudo(await gerar(e));
  expect(texto).not.toMatch(NAO_LISTA);
  expect(conclusaoSugerida(e)).not.toMatch(NAO_LISTA);
  expect(notas(e)).not.toMatch(NAO_LISTA);
  expect(notas(e)).not.toMatch(/não verifica|não se verifica/i);
  // O que é achado do projeto, ou não é do curto, fica.
  expect(texto).toContain('contribuição deles para o curto-circuito');
  expect(texto).toContain('Também não foram verificados: partida de motores');
  expect(texto).toContain('Supõe o condutor de proteção no mesmo cabo ou eletroduto das fases');
});

test('sem marca nem reserva sem marca na tabela; na folha, a capacidade só nos analisados', async () => {
  const e = estudoCom(soC1());
  const t = tabelaDe(await gerar(e), ...ANALISADOS);
  expect(t.map((l) => l[0]).join(' ')).not.toMatch(/Forno|Torno|Reserva/);
  const saidas = folhasDe(e).flatMap((f) => f.saidas);
  const sem = soC1();
  delete sem.curto;
  const semCurto = folhasDe(estudoCom(sem)).flatMap((f) => f.saidas);
  for (const s of saidas.filter((x) => x.alvoId && !['c1', 'QD1'].includes(x.alvoId))) {
    expect(s, s.alvoId!).toEqual(semCurto.find((x) => x.alvoId === s.alvoId));
  }
  expect(saidas.find((s) => s.alvoId === 'c1')!.interrupcao).toMatch(/^Int\. \d/);
  expect(folhasDe(e).map((f) => desenharFolha(f)).flatMap((svg) => [...ler(svg).querySelectorAll('text')].map((x) => x.textContent))).not.toContain('Int. –');
});

test('quem reprova ou está pendente aparece na tabela, nos motivos, na conclusão e na folha', async () => {
  const e = estudoCom(comFalhas());
  const d = await gerar(e);
  const t = tabelaDe(d, ...ANALISADOS);
  expect(t.find((l) => l[0].includes('Tomadas'))![4]).toBe('NÃO ATENDE');
  expect(t.find((l) => l[0].includes('Forno'))![3]).toBe('–');
  expect(t.find((l) => l[0].includes('Forno'))![4]).toBe('PENDENTE');
  const paragrafos = d.paragrafos.map((x) => x.texto);
  expect(paragrafos.some((x) => x.startsWith('NÃO ATENDE – QDG, Circuito 1 “Tomadas”: Capacidade de interrupção'))).toBe(true);
  expect(paragrafos.some((x) => /^PENDENTE – .*QD1, Circuito 2 “Forno”.*: Escolha o kA/.test(x))).toBe(true);
  const conclusao = conclusaoSugerida(e);
  expect(conclusao).toMatch(/NÃO ATENDE no curto-circuito: QDG, Circuito 1 “Tomadas”\./);
  expect(conclusao).toMatch(/PENDENTE no curto-circuito: .*QD1, Circuito 2 “Forno”/);
  const [qdg, qd1] = folhasDe(e);
  expect(qdg.saidas.find((s) => s.alvoId === 'c1')!.marca).toBe('NÃO ATENDE');
  expect(qd1.saidas.find((s) => s.alvoId === 'c2')!.marca).toBe('PENDENTE');
});

test('nenhum disjuntor no curto: sem tabela vazia', async () => {
  const p = semDisparo();
  p.quadros = [quadro('QDG')];
  p.circuitos = [];
  p.curto!.particulares = {};
  const d = await gerar(estudoCom(p));
  expect(tudo(d)).not.toMatch(/undefined|NaN/);
  for (const t of d.tabelas) expect(t.length).toBeGreaterThan(1);
});

test.each([
  [false, 6], [false, null], [true, 6], [true, null],
])('fonte em kA, disparo %s, mínima %s: a mínima só aparece com o disparo', async (disparo, minima) => {
  const p = semDisparo();
  if (disparo) p.curto!.verificarDisparo = true;
  p.curto!.fonte = { modo: 'corrente', maxima: 10, minima };
  const texto = tudo(await gerar(estudoCom(p)));
  expect(texto).toContain('Ik máxima na origem (kA)');
  expect(texto.includes('Ik mínima na origem')).toBe(disparo);
});
