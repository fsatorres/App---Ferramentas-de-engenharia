import { gerarWord } from '../../relatorio/modelo';
import { comEmissao } from '../../estudos/emissao';
import { detalharDivergenciasQuadros, novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carga, circuito, estudoQuadros, HEPR, projetoComCurto, quadro, transformador } from '../../testes/quadros';
import { abrirDocx } from '../../testes/word';
import { formatar } from '../../nucleo/numeros';
import { casasNoPonto, textoDaCorrente } from './curto';
import { LINHAS_PRONTAS } from './linhasProntas';
import type { Projeto } from './projeto';
import { calcularComRascunhos, sugerirSecoes } from './rascunhos';
import { conclusaoSugerida, montarConteudo, OBJETIVO_SUGERIDO, resumoDosResultados } from './relatorio';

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
  const ik = textoDaCorrente(conferido!.ik);
  expect(conferencias.map((l) => l.slice(0, 7))).toEqual([
    ['Linha', 'Referência do catálogo', 'Ik no cabo', 'Ik conferida (até)', 'Seção (mm²)', 'Seção conferida (a partir de)', 'In (A)'],
    ['QDG, Circuito 1 “Tomadas”', 'Catálogo fictício, p. 3', ik, ik, '4 (neutro 4)', '4 (neutro 4)', '16'],
  ]);
  // Vencida, não é citada como conferida: o motivo sai na linha.
  e.projeto.curto!.particulares.c1.conferido!.secao = 6;
  const vencida = await gerar(e);
  expect(tabelaCom(vencida, 'Referência do catálogo')).toEqual([]);
  expect(tudo(vencida)).toContain('A conferência do cabo no catálogo não vale mais');
});

test('com a seção maior e a corrente menor depois da conferência, a tabela separa o que há do que foi conferido', async () => {
  const e = estudoCom(projetoComCurto());
  const antes = e.projeto.curto!.particulares.c1.conferido!.ik;
  e.projeto.circuitos[0].trecho.secao = 6;
  Object.assign(e.projeto.curto!.fonte, { potencia: 112.5 });
  const agora = calculo(e).curto!.linhas.c1.aConferir!.ik;
  expect(agora).toBeLessThan(antes * 0.95);
  const [conferencias] = tabelaCom(await gerar(e), 'Linha', 'Referência do catálogo');
  expect(conferencias[1].slice(2, 7)).toEqual([textoDaCorrente(agora), textoDaCorrente(antes), '6 (neutro 6)', '4 (neutro 4)', '16']);
});

// Cada passo como o Word o recebe: a fórmula, a conta, o resultado com a unidade e a referência.
type NoWord = { conta: string[]; referencia: string };
async function passosNoWord(p: Projeto, ondeComeca: string): Promise<Record<string, NoWord>> {
  const { paragrafos } = await gerar(estudoCom(p), { memoriaCompleta: true });
  const inicio = paragrafos.findIndex((x) => x.estilo === 'Heading2' && x.texto.includes(ondeComeca));
  const fim = paragrafos.findIndex((x, i) => i > inicio && /^Heading[12]$/.test(x.estilo));
  const passos: Record<string, NoWord> = {};
  let ultimo = '';
  for (const { estilo, texto, conta } of paragrafos.slice(inicio + 1, fim)) {
    if (estilo === 'Formula') (passos[ultimo] ??= { conta: [], referencia: '' }).conta.push(conta);
    else if (estilo === 'Nota' && passos[ultimo]) passos[ultimo].referencia = texto;
    else ultimo = texto;
  }
  return passos;
}

describe('a memória que o Word recebe', () => {
  const semEspaco = (x: NoWord) => x.conta.map((t) => t.replaceAll(' ', ''));

  test('todo passo do curto tem fórmula, conta, resultado e unidade', async () => {
    for (const onde of ['Alimentador de QDG', 'Tomadas”', 'Forno”', 'antes do transformador TR1', 'depois do transformador TR1', 'disjuntor geral']) {
      const passos = await passosNoWord(projetoComCurto(), onde);
      const doCurto = Object.entries(passos).filter(([t]) => /^(Ik |Impedância máxima|Disparo|Comprimento máximo|Energia|I²t|Corrente do neutro)/.test(t));
      expect(doCurto.length, onde).toBeGreaterThan(0);
      for (const [titulo, { conta }] of doCurto) {
        expect(conta, `${onde}: ${titulo}`).toHaveLength(3);
        for (const linha of conta) expect(linha, `${onde}: ${titulo}`).toContain('=');
        expect(conta[2], `${onde}: ${titulo}`).toMatch(/=\s?[\d.,]+ (A²s|A|m|Ω)$/);
      }
    }
  });

  test('k²S² também com o cabo conferido, e o comprimento máximo com a conta de onde sai', async () => {
    const passos = await passosNoWord(projetoComCurto(), 'Tomadas”');
    expect(semEspaco(passos['Energia que o cabo suporta'])).toEqual(['Ecabo=k²·S²', 'Ecabo=115²·4²', 'Ecabo=211.600A²s']);
    const lmax = passos['Comprimento máximo pelo disparo'];
    const { comprimentoMaximo } = calculo(estudoCom(projetoComCurto())).curto!.linhas.c1;
    expect(semEspaco(lmax)[2]).toMatch(/^Lmax=[\d,]+m$/);
    expect(Number(semEspaco(lmax)[2].slice(5, -1).replace(',', '.'))).toBeCloseTo(Math.floor(comprimentoMaximo! * 10) / 10, 6);
    // A conta escrita dá o resultado escrito.
    const n = (t: string) => Number(t.replaceAll('.', '').replace(',', '.'));
    const [z, r, x] = [/Zmax²|Zmax/.test(lmax.conta[0]) ? n(semEspaco(passos['Impedância máxima para o disparo'])[2].replace(/^Zmax=|Ω$/g, '')) : NaN,
      n(/R = (\d+,?\d*)/.exec(lmax.referencia)![1]), n(/X = (\d+,?\d*)/.exec(lmax.referencia)![1])];
    const [dr, dx] = [n(/r = (\d+,?\d*)/.exec(lmax.referencia)![1]) / 1000, n(/x = (\d+,?\d*)/.exec(lmax.referencia)![1]) / 1000];
    expect(Math.hypot(r + dr * comprimentoMaximo!, x + dx * comprimentoMaximo!) / z).toBeCloseTo(1, 4);
  });

  test('o disparo do catálogo sai em A; o I²t, com o ponto usado', async () => {
    const depois = await passosNoWord(projetoComCurto(), 'depois do transformador TR1');
    expect(semEspaco(depois['Disparo instantâneo'])[2]).toBe('Id=200A');
    const p = projetoComCurto();
    p.curto!.particulares.c1 = { linhaId: 'l2' };
    Object.assign(p.circuitos[0].trecho, { secao: 2.5 });
    const passos = await passosNoWord(p, 'Tomadas”');
    const doDisjuntor = passos['I²t do disjuntor'];
    expect(semEspaco(doDisjuntor)).toEqual(['Edisj=I²t(Ik)', 'Edisj=I²t(20kA)', 'Edisj=40.000A²s']);
    expect(doDisjuntor.referencia).toContain('Ponto usado: 20 kA');
  });

  test('a energia em 0,1 s', async () => {
    const p = projetoComCurto();
    p.curto!.disjuntores = [p.curto!.disjuntores[0]];
    p.curto!.particulares = {};
    p.circuitos[1].trecho.secao = 25;
    const { conta } = (await passosNoWord(p, 'Forno”'))['Energia em 0,1 s'];
    expect(conta[0].replaceAll(' ', '')).toBe('E=I²·t');
    expect(conta[1].replaceAll(' ', '')).toMatch(/^E=[\d.,]+²·0,1$/);
    expect(conta[2]).toMatch(/A²s$/);
  });

  test('o R e o X do cabo da linha, por km e na temperatura usada', async () => {
    const p = projetoComCurto();
    const { referencia } = (await passosNoWord(p, 'Tomadas”'))['Ik mínima no fim da linha'];
    const doCabo = p.cabos.find((c) => c.secao === 4 && c.arranjo === '3 condutores em trifólio')!;
    const r = doCabo.r * (1 + 0.00393 * (160 - 20)) / (1 + 0.00393 * (doCabo.tempRef - 20));
    expect(referencia).toContain(`Cabo da linha a 160 °C: R = ${formatar(r, 4)} e X = ${formatar(doCabo.x, 4)} Ω/km`);
  });
});

test('a citação do catálogo sai uma vez, na tabela: na memória, só o nome da linha', async () => {
  const p = projetoComCurto();
  p.curto!.disjuntores[1].correntes[0].energia!.fonte = ' Catálogo fictício, p. 1 ';
  const d = await gerar(estudoCom(p), { memoriaCompleta: true });
  const memoria = d.paragrafos.slice(d.paragrafos.findIndex((x) => x.estilo === 'Heading1' && x.texto.includes('Memória de cálculo'))).map((x) => x.texto).join('\n');
  expect(memoria).not.toContain('Catálogo fictício, p. 1');
  expect(memoria).toContain('Linha B, ver a tabela de disjuntores');
  expect(tabelaCom(d, 'Linha de disjuntores', 'Fonte', 'Fonte do I²t')[0][2].slice(4)).toEqual(['Catálogo fictício, p. 1', 'a mesma']);
});

test('na memória, a situação não repete o que o curto já disse acima dela', async () => {
  const e = estudoCom(comProblemas());
  const { paragrafos } = await gerar(e, { memoriaCompleta: true });
  const { texto } = calculo(e).curto!.linhas.c1.interrupcao;
  expect(paragrafos.filter((x) => x.texto === `Curto-circuito, interrupção: ${texto}`)).toHaveLength(1);
  const situacoes = paragrafos.filter((x) => x.texto.startsWith('Situação: '));
  expect(situacoes.map((x) => x.texto)).toContainEqual(expect.stringMatching(/^Situação: NÃO ATENDE/));
  expect(situacoes.filter((x) => x.texto.includes(texto.replace(/\.$/, '')))).toEqual([]);
});

test('o objetivo sugerido cita o curto só com ele ligado; o do usuário não muda', () => {
  const p = projetoComCurto();
  const textos = { objetivo: '', conclusao: '' };
  const { objetivo } = montarConteudo(estudoCom(p, { textos }));
  for (const dito of ['curto-circuito', 'correntes', 'capacidade de interrupção', 'disparo', 'aquecimento dos cabos']) expect(objetivo).toContain(dito);
  const meu = estudoCom(p);
  meu.textos.objetivo = 'Meu objetivo.';
  expect(montarConteudo(meu).objetivo).toBe('Meu objetivo.');
  p.curto!.ligado = false;
  expect(montarConteudo(estudoCom(p, { textos })).objetivo).toBe(OBJETIVO_SUGERIDO);
});

test('as premissas dizem as temperaturas, o α e o k de cada isolação usada, e as fontes secundárias uma vez', async () => {
  const p = projetoComCurto();
  p.circuitos[1].trecho.origemCabo = HEPR;
  p.circuitos[1].trecho.arranjo = null;
  const d = await gerar(estudoCom(p));
  const texto = tudo(d);
  expect(texto).toMatch(/LSHF\/A, cobre: 70 °C em serviço e 160 °C no curto-circuito, k = 115/);
  expect(texto).toMatch(/HEPR, cobre: 90 °C em serviço e 250 °C no curto-circuito, k = 143/);
  expect(texto).toContain('0,00393');
  expect(texto).not.toContain('0,00403'); // não há alumínio
  expect(texto.match(/fontes secundárias/g)).toHaveLength(1);
});

test('as premissas do KT, da tensão, da Z0, dos geradores, do condutor de proteção e do cabo até a origem', async () => {
  const p = projetoComCurto();
  const premissas = montarConteudo(estudoCom(p)).premissas.join('\n');
  expect(premissas).toContain('KT = 0,95 · 1,05 / (1 + 0,6 · xT)');
  expect(premissas).not.toMatch(/Não entram na conta:[^\n]*KT/);
  expect(premissas).toMatch(/abaixo de 95% da nominal, a Ik mínima cai na mesma proporção/);
  expect(premissas).toMatch(/Geradores, geração solar e baterias não entram na conta/);
  expect(premissas).toMatch(/condutor de proteção.*Tabela 58/);
  expect(premissas).toMatch(/cabo do transformador da fonte até a origem.*não é verificad/i);
  p.curto!.fonte = { modo: 'corrente', maxima: 10, minima: 6 };
  const emKa = montarConteudo(estudoCom(p)).premissas.join('\n');
  expect(emKa).toContain('Z0 = Z1');
  expect(emKa).not.toContain('até a origem');
});

test('a linha do transformador ao quadro: aviso no Word, e a conclusão ressalva em vez de dizer que todas atendem', async () => {
  const p = projetoComCurto();
  p.quadros.push(quadro('QD9', { paiId: 'QDG', alimentador: { ...p.quadros[1].alimentador },
    transformador: transformador({ secundario: { ...p.quadros[1].alimentador, comprimento: 7, secao: 70, disjuntor: 125 } }) }));
  p.circuitos.push(circuito('c9', 'QD9', 'ABC', [carga({ id: 'k9', potencia: 3000 })], { numero: '9', trecho: { ...p.circuitos[1].trecho, secao: 25 } }));
  p.curto!.particulares['QD9:secundario'] = { capacidade: { ka: 50, tensao: 220 } };
  p.curto!.particulares.QD9 = { linhaId: 'l2' };
  const e = estudoCom(p, { textos: { objetivo: '', conclusao: '' } });
  expect(calculo(e).curto!.linhas['QD9:secundario'].interrupcao.classe).toBe('atende');
  const sugerida = conclusaoSugerida(e);
  expect(sugerida).toMatch(/Ressalva: a linha de 7 m entre o transformador.* e o quadro QD9/);
  expect(sugerida).not.toMatch(/^Todos os trechos dimensionados atendem/m);
  const meu = estudoCom(p, { textos: { objetivo: '', conclusao: 'Está tudo certo.' } });
  expect(montarConteudo(meu).conclusao).toContain('Ressalva: a linha de 7 m');
  expect(tudo(await gerar(e))).toContain('5.3.5.3 a)');
  expect(conclusaoSugerida(estudoCom(projetoComCurto()))).not.toContain('Ressalva');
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
