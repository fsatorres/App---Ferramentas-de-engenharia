import { gerarWord } from '../../relatorio/modelo';
import { comEmissao } from '../../estudos/emissao';
import { detalharDivergenciasQuadros, novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carga, circuito, estudoQuadros, projetoComCurto } from '../../testes/quadros';
import { abrirDocx } from '../../testes/word';
import { casasNoPonto, textoDaCorrente } from './curto';
import { LINHAS_PRONTAS } from './linhasProntas';
import type { Projeto } from './projeto';
import { calcularComRascunhos, sugerirSecoes } from './rascunhos';
import { conclusaoSugerida, montarConteudo, resumoDosResultados } from './relatorio';

const PERFIL = { responsavel: 'Responsável fictício', registro: 'CREA 0', logotipo: null };
const gerar = async (e: EstudoQuadros, opcoes = {}) => {
  const emissao = novaEmissaoQuadros(e, 'Emissão inicial', new Date(2026, 0, 5));
  return abrirDocx(await gerarWord(montarConteudo(e, opcoes), comEmissao(e, emissao), PERFIL));
};
type Doc = Awaited<ReturnType<typeof gerar>>;
const estudoCom = (projeto: Projeto, dados: Partial<EstudoQuadros> = {}) => estudoQuadros({ rascunhos: {}, projeto, ...dados });
const calculo = (e: EstudoQuadros) => calcularComRascunhos(e.projeto, e.rascunhos);
const tudo = (d: Doc) => d.paragrafos.map((p) => p.texto).join('\n');
const tabelaCom = (d: Doc, ...colunas: string[]) => d.tabelas.filter((t) => colunas.every((c) => t[0].includes(c)));
const titulos = (d: Doc) => d.paragrafos.filter((p) => p.estilo === 'Heading1').map((p) => p.texto);
const RESULTADO = ['Linha', 'Disjuntor', 'Ik máx.', 'Ik mín.', 'Interrupção', 'Disparo', 'Cabo'];

// c1 não interrompe e c2 fica sem o cabo conferido; o resto atende.
function comProblemas(): Projeto {
  const p = projetoComCurto();
  p.curto!.particulares.c1 = { capacidade: { ka: 1, tensao: 380 } };
  return p;
}

test('a seção do curto diz a fonte, o que se verifica e o que se deixa de fora', async () => {
  const d = await gerar(estudoCom(projetoComCurto()));
  expect(titulos(d)).toContain('11 Curto-circuito');
  const [fonte] = tabelaCom(d, 'Item', 'Fonte do curto-circuito');
  expect(fonte.map((l) => l.join(': '))).toEqual(expect.arrayContaining([
    'Modo: Transformador', 'Potência (kVA): 150', 'Impedância (%): 3,5', 'Perdas totais (W): 2150',
    'Potência de curto-circuito da média tensão (MVA): 100',
  ]));
  expect(fonte.map((l) => l[1]).join(' ')).toContain('95 mm²');
  const texto = tudo(d);
  for (const dito of [
    'da IEC 60909', '1,05', '0,95', 'fontes secundárias', '20 °C', 'KT', 'motores', 'polo neutro',
    'entre um transformador e o disjuntor do secundário', 'Barramento e DPS precisam suportar a Ik de cada quadro: o app não verifica.',
    'seletividade', 'coordenação de retaguarda', 'proteção contra choques',
  ]) expect(texto).toContain(dito);
  expect(texto).not.toContain('Não verifica curto-circuito');
  expect(texto).not.toContain('nem o curto-circuito');
  expect(texto).not.toContain('a curva é registrada, não verificada');
});

test('rede infinita e fonte só em kA entram nas premissas', async () => {
  const p = projetoComCurto();
  Object.assign(p.curto!.fonte, { potenciaDeCurto: null });
  expect(tudo(await gerar(estudoCom(p)))).toContain('a rede é considerada infinita');
  p.curto!.fonte = { modo: 'corrente', maxima: 10, minima: 6 };
  const d = await gerar(estudoCom(p));
  expect(tudo(d)).toContain('sem o ângulo');
  expect(tabelaCom(d, 'Item', 'Fonte do curto-circuito')[0].map((l) => l.join(': '))).toEqual(expect.arrayContaining([
    'Ik máxima na origem (kA): 10', 'Ik mínima na origem (kA): 6',
  ]));
});

test('correntes por quadro e uma tabela de vereditos por quadro, com os números das telas', async () => {
  const e = estudoCom(comProblemas());
  const r = calculo(e);
  const d = await gerar(e);
  const [pontos] = tabelaCom(d, 'Ponto', 'Ik máxima');
  for (const [i, id] of ['QDG', 'QD1'].entries()) {
    const { maxima } = r.curto!.quadros[id];
    expect(pontos[i + 2][1]).toBe(textoDaCorrente(maxima, casasNoPonto(r.curto!, maxima)));
  }
  const [qdg, qd1] = tabelaCom(d, ...RESULTADO);
  expect(qdg.map((l) => l[0])).toEqual([
    'Linha', 'Alimentador de QDG', 'Circuito 1 “Tomadas”', 'Circuito 3 “Torno”', 'Circuito 3 “Torno”, depois do transformador',
  ]);
  expect(qd1.map((l) => l[0])).toEqual(['Linha', 'Alimentador de QD1', 'QD1, disjuntor geral', 'Circuito 2 “Forno”']);
  const l = r.curto!.linhas.c1;
  expect(qdg[2].slice(1)).toEqual([
    '16 A C · Linha A', textoDaCorrente(l.noInicio.maxima, l.casas?.maxima), textoDaCorrente(l.minimaNoFim, l.casas?.minima),
    'NÃO ATENDE', 'ATENDE', expect.stringMatching(/ATENDE|PENDENTE/),
  ]);
  expect(qd1[2].slice(3)).toEqual(['–', 'ATENDE', '–', '–']);
});

test('motivos e sugestões só do que não atende ou está pendente', async () => {
  const e = estudoCom(comProblemas());
  const r = calculo(e);
  const d = await gerar(e);
  const topicos = d.paragrafos.map((p) => p.texto);
  const doC1 = topicos.find((t) => t.startsWith('Circuito 1 “Tomadas”:'))!;
  expect(doC1).toContain(r.curto!.linhas.c1.interrupcao.texto);
  for (const s of [...r.curto!.linhas.c1.sugestoes, ...sugerirSecoes(e.projeto, e.rascunhos, 'c1')]) expect(doC1).toContain(s);
  expect(topicos.filter((t) => t.startsWith('Circuito 3 “Torno”:'))).toEqual([]);
});

test('os disjuntores saem uma vez, com a fonte; no texto de cada linha, só o nome', async () => {
  const d = await gerar(estudoCom(projetoComCurto()));
  const [linhas] = tabelaCom(d, 'Linha de disjuntores', 'Fonte', 'Fonte do I²t');
  expect(linhas.map((l) => l[0])).toEqual(['Linha de disjuntores', 'Linha A', 'Linha B']);
  expect(linhas[1]).toEqual(['Linha A', '30 kA em 220 V; 20 kA em 380 V', expect.stringContaining('da curva'), 'não informado', 'Catálogo fictício, p. 1', '–']);
  expect(linhas[2][1]).toBe('20 kA em 380 V');
  expect(linhas[2][5]).toBe('fonte do I²t não informada');
  const [proprios] = tabelaCom(d, 'Linha', 'Capacidade própria', 'Disparo próprio', 'I²t próprio');
  expect(proprios.map((l) => l.join(' | '))).toEqual(expect.arrayContaining([
    expect.stringContaining('15 kA até 380 V'), expect.stringContaining('200 A'),
  ]));
});

test('as conferências saem com a referência e com o que foi conferido', async () => {
  const e = estudoCom(projetoComCurto());
  const { conferido } = e.projeto.curto!.particulares.c1;
  const d = await gerar(e);
  const [conferencias] = tabelaCom(d, 'Linha', 'Referência do catálogo');
  expect(conferencias[1]).toEqual([
    'QDG, Circuito 1 “Tomadas”', 'Catálogo fictício, p. 3', textoDaCorrente(conferido!.ik), '4 (neutro 4)', '16',
  ]);
  // Vencida, não é citada como conferida: o motivo sai na linha.
  e.projeto.curto!.particulares.c1.conferido!.secao = 6;
  const vencida = await gerar(e);
  expect(tabelaCom(vencida, 'Referência do catálogo')).toEqual([]);
  expect(tudo(vencida)).toContain('A conferência do cabo no catálogo não vale mais');
});

test('a memória de cada linha vai com a das outras verificações', async () => {
  const d = await gerar(estudoCom(projetoComCurto()), { memoriaCompleta: true });
  const texto = tudo(d);
  for (const dito of ['Ik máxima no quadro QDG', 'Ik mínima no fim da linha', 'Disparo instantâneo', 'Energia que o cabo suporta',
    'Curto-circuito, interrupção:', 'Curto-circuito, disparo:', 'Curto-circuito, cabo: Conferido no catálogo']) expect(texto).toContain(dito);
  expect(d.paragrafos.filter((p) => p.estilo === 'Heading2').map((p) => p.texto).join('\n')).toContain('Quadro QD1, disjuntor geral');
});

test('só reserva aparece como tal, e nunca ATENDE', async () => {
  const p = projetoComCurto();
  p.circuitos.push(circuito('r1', 'QDG', 'A', [carga({ reserva: true })], { numero: '9', nome: 'Reserva' }));
  const d = await gerar(estudoCom(p));
  const linha = tabelaCom(d, ...RESULTADO)[0].find((l) => l[0] === 'Circuito 9 “Reserva”')!;
  expect(linha.slice(1)).toEqual(['só reserva', '–', '–', '–', '–', '–']);
  expect(tudo(d)).toContain('só há cargas de reserva, e o trecho não tem o que verificar no curto-circuito');
});

test('sem curva, sem letra; e os avisos do curto', async () => {
  const p = projetoComCurto();
  p.curto!.disjuntores.push({ id: 'cx', ...structuredClone(LINHAS_PRONTAS.find((x) => x.nome === 'ComPacT NSXm E')!) });
  p.curto!.particulares.c1 = { linhaId: 'cx' };
  p.circuitos[1].cargas.push(carga({ id: 'm', tipo: 'motor-tri', cv: '1' }));
  const d = await gerar(estudoCom(p));
  expect(tabelaCom(d, ...RESULTADO)[0][2][1]).toBe('16 A · ComPacT NSXm E');
  const protecao = tabelaCom(d, 'Nº', 'Disjuntor (In, curva, polos)')[0];
  expect(protecao[1][2]).toBe('16, 1P (fixado)');
  const texto = tudo(d) + d.tabelas.flat().flat().join(' ');
  for (const aviso of ['contribuição deles para o curto-circuito', 'polo neutro', 'abaixo de 10 mm²']) expect(texto).toContain(aviso);
});

test('a conclusão e a situação consideram o curto', () => {
  const ok = conclusaoSugerida(estudoCom(projetoComCurto()));
  expect(ok).toContain('Situação do projeto: ATENDE.');
  expect(ok).toContain('interrupção, disparo instantâneo e aquecimento do cabo');
  expect(ok).not.toContain('Não verifica curto-circuito');
  expect(ok).toContain('coordenação de retaguarda');
  const ruim = conclusaoSugerida(estudoCom(comProblemas()));
  expect(ruim).toContain('NÃO ATENDE');
  expect(ruim).toContain('Curto-circuito (interrupção');
  expect(ruim).toMatch(/1 não atende/);
  // Um texto sobre o projeto pede conferência quando o curto muda.
  const p = projetoComCurto();
  const antes = resumoDosResultados(estudoCom(p));
  Object.assign(p.curto!.fonte, { potencia: 225 });
  expect(resumoDosResultados(estudoCom(p))).not.toBe(antes);
});

test('o Word da revisão emitida concorda com o que foi emitido', async () => {
  const e = estudoCom(comProblemas());
  const emissao = novaEmissaoQuadros(e, 'R0', new Date(2026, 0, 5));
  const emitido = emissao.curto!;
  const d = await abrirDocx(await gerarWord(montarConteudo(e), comEmissao(e, emissao), PERFIL));
  const linhas = tabelaCom(d, ...RESULTADO).flatMap((t) => t.slice(1));
  expect(linhas).toHaveLength(emitido.linhas.length);
  const dito = { atende: 'ATENDE', 'nao-atende': 'NÃO ATENDE', pendente: 'PENDENTE' };
  const vereditos = (x: (string | null)[]) => x.join('|');
  expect(linhas.map((l) => vereditos([l[2], l[4], l[5], l[6]])).sort()).toEqual(emitido.linhas.map((l) => vereditos([
    textoDaCorrente(l.maxima), dito[l.interrompe], l.dispara ? dito[l.dispara] : '–', l.aquece ? dito[l.aquece] : '–',
  ])).sort());
  expect(detalharDivergenciasQuadros({ ...e, emissoes: [emissao] })).toEqual([]);
});

test('com o curto desligado, o documento não fala dele além do que já falava', async () => {
  const desligado = projetoComCurto();
  desligado.curto!.ligado = false;
  const { curto: _, ...sem } = desligado;
  const conteudo = (p: Projeto) => montarConteudo(estudoCom(p), { memoriaCompleta: true });
  expect(conteudo(desligado)).toEqual(conteudo(sem));
  expect(JSON.stringify(conteudo(sem))).toContain('Não verifica curto-circuito');
  expect(JSON.stringify(conteudo(sem))).not.toMatch(/IEC 60909|Ik /);
});

test('campo do curto por terminar não conta com ele desligado', () => {
  const p = projetoComCurto();
  p.curto!.ligado = false;
  const { curto: _, ...sem } = p;
  const rascunhos = { curto: { 'fonte.potencia': '1,' }, c1: { 'curto:capacidade': '1,' } };
  expect(montarConteudo(estudoCom(p, { rascunhos }))).toEqual(montarConteudo(estudoCom(sem)));
});
