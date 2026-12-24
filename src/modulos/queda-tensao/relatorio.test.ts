import { gerarWord } from '../../relatorio/modelo';
import { formatar, numeroDoPasso } from '../../nucleo/numeros';
import { cabo, comInstalacao, entrada, estudo, familia } from '../../testes/dados';
import { abrirDocx } from '../../testes/word';
import { calcular, type Entrada } from './calculo';
import * as formato from './formato';
import { conclusaoSugerida, montarConteudo, OBJETIVO_SUGERIDO } from './relatorio';

const AVISO = 'Verificação restrita ao critério de queda de tensão. Verifique ampacidade e proteção.';

const cenario = (id: string, nome: string, dados: Partial<Entrada> = {}) =>
  ({ id, nome, entrada: entrada(dados), rascunho: null });

const base = (cenarios = [cenario('c1', 'Alimentador')]) =>
  estudo({ cenarios, textos: { objetivo: '', conclusao: '' }, emissoes: [], art: '', cliente: 'Açúcar & Cia <MS>' });

const calculado = (dados: Partial<Entrada> = {}) => {
  const saida = calcular(entrada(dados));
  if (!saida.ok) throw new Error('entrada inválida');
  return saida.resultado;
};

const capacitivo: Partial<Entrada> = { natureza: 'capacitiva', fp: 0.2, cabo: cabo({ r: 0.1 }) };

test('a conclusão sugerida traz a frase de cada cenário e, ao fim, o aviso', () => {
  const e = base([
    cenario('c1', 'A'), cenario('c2', 'B', { limitePct: 1 }), cenario('c3', 'C', capacitivo),
  ]);
  const pct = (dados: Partial<Entrada> = {}) => formatar(Math.abs(calculado(dados).quedaPct), 2);
  expect(conclusaoSugerida(e)).toBe([
    `No cenário A, a queda de tensão calculada é de ${pct()}%, inferior ou igual ao limite adotado de 4%.`,
    `No cenário B, a queda de tensão calculada é de ${pct({ limitePct: 1 })}%, superior ao limite adotado de 1%.`,
    `No cenário C, a elevação de tensão calculada é de ${pct(capacitivo)}%, inferior ou igual ao limite adotado de 4%.`,
  ].join('\n'));
  const c = montarConteudo(e, []);
  expect(c.conclusao).toBe(`${conclusaoSugerida(e)}\n${AVISO}`);
  expect(c.objetivo).toBe(OBJETIVO_SUGERIDO);
});

test('o texto escrito pelo usuário vale, com o aviso ao fim', () => {
  const c = montarConteudo({ ...base(), textos: { objetivo: 'Meu objetivo', conclusao: 'Minha conclusão' } }, []);
  expect(c.objetivo).toBe('Meu objetivo');
  expect(c.conclusao).toBe(`Minha conclusão\n${AVISO}`);
  const jaTem = montarConteudo({ ...base(), textos: { objetivo: '', conclusao: `Ok. ${AVISO}` } }, []);
  expect(jaTem.conclusao).toBe(`Ok. ${AVISO}`);
});

test.each([
  ['sem entrada', null],
  ['com entrada que o cálculo recusa', entrada({ comprimento: 0 })],
])('cenário %s bloqueia a emissão e é nomeado', (_, invalida) => {
  const e = base([cenario('c1', 'A'), { id: 'c2', nome: 'Bomba 2', entrada: invalida as Entrada, rascunho: null }]);
  expect(() => montarConteudo(e, [])).toThrow(/Bomba 2/);
  expect(conclusaoSugerida(e)).toBe('');
});

test('os passos e os resultados são os de calcular, com o arredondamento da tela', () => {
  const e = base([cenario('c1', 'A'), cenario('c2', 'B', capacitivo)]);
  const c = montarConteudo(e, []);
  expect(c.memoria.map((m) => m.titulo)).toEqual(['A', 'B']);
  expect(c.memoria[0].passos).toEqual(calculado().passos);
  const linha = (nome: string) => c.resultados[0].linhas.find((l) => l[0] === nome)!.slice(1);
  expect(linha('Queda de tensão (%)')).toEqual(['1,85%', `Elevação ${formatar(-calculado(capacitivo).quedaPct, 2)}%`]);
  expect(linha('Queda de tensão (V)')[0]).toBe('7,02 V');
  expect(linha('Comprimento máximo')).toEqual([formato.metros(calculado().comprimentoMax!), 'não se aplica']);
  expect(linha('Situação')).toEqual(['ATENDE', 'ATENDE']);
  expect(c.resultados[0].colunas).toEqual(['Resultado', '1 – A', '2 – B']);
});

test('normas e premissas citam só o que o estudo tem', () => {
  const tri = montarConteudo(base(), []);
  expect(tri.normas.join('\n')).toContain('4% — EXEMPLO FICTÍCIO, item 1');
  expect(tri.normas.join('\n')).toContain('EXEMPLO FICTÍCIO');
  expect(tri.normas.join('\n') + tri.premissas.join('\n')).not.toMatch(/NBR|ABNT|IEC/);
  expect(tri.premissas.join('\n')).toMatch(/equilibrados/);
  expect(tri.premissas.join('\n')).toMatch(/0,00393/);
  expect(tri.premissas.join('\n')).not.toMatch(/0,00403|contínua|paralelo/);
  const cc = montarConteudo(base([cenario('c1', 'A', {
    sistema: 'cc', limiteReferencia: ' ', condutoresPorFase: 2, cabo: cabo({ material: 'aluminio', fonte: '' }),
  })]), []);
  expect(cc.normas.join('\n')).toContain('4% — [preencher]');
  expect(cc.normas.join('\n')).toContain('Dados do cabo: [preencher]');
  expect(cc.premissas.join('\n')).toMatch(/0,00403/);
  expect(cc.premissas.join('\n')).toMatch(/contínua/);
  expect(cc.premissas.join('\n')).toMatch(/paralelo/);
  expect(cc.premissas.join('\n')).not.toMatch(/equilibrados|reatância|cos φ/i);
});

test('o anexo mostra o cabo como está no estudo', () => {
  const manual = cabo({ id: 'manual', nome: 'Cabo informado', origem: '', isolacao: '', arranjo: '', x: 0, fonte: '' });
  const c = montarConteudo(base([cenario('c1', 'A'), cenario('c2', 'B', { sistema: 'cc', cabo: manual })]), []);
  const valores = (i: number) => Object.fromEntries(c.anexos[i].linhas);
  expect(valores(0)).toEqual({
    'Cabo': 'Cabo A', 'Origem': 'Fabricante X', 'Material': 'Cobre', 'Isolação': 'PVC', 'Arranjo': 'trifólio',
    'Seção': '25 mm²', 'Resistência (R)': '0,9 Ω/km', 'Temperatura de referência de R': '70 °C',
    'Reatância (X)': '0,08 Ω/km', 'Fonte': 'EXEMPLO FICTÍCIO',
  });
  expect(valores(1)).toMatchObject({
    'Origem': 'não informada', 'Isolação': 'não informada', 'Arranjo': 'não informado',
    'Reatância (X)': 'não informada (não entra no cálculo em CC)', 'Fonte': '[preencher]',
  });
});

test('no Word, a queda é a de calcular, o cliente aparece íntegro e a ART vazia pede preenchimento', async () => {
  const d = await abrirDocx(await gerarWord(montarConteudo(base(), []), base(),
    { responsavel: '', registro: '', logotipo: null }));
  const pct = `${formatar(calculado().quedaPct, 2)}%`;
  expect(d.corrido).toContain(pct);
  expect(d.equacoes).toContain(`ΔV% = ${formatar(calculado().quedaPct, 2)}%`);
  expect(d.equacoes).toContain(calculado().passos[1].substituicao);
  expect(d.corrido).toContain('Açúcar & Cia <MS>');
  expect(d.corrido).toContain('ART: [preencher]');
  expect(d.corrido).toContain(AVISO);
});

const tabelaDe = (t: { colunas: string[]; linhas: string[][] }, nome: string) =>
  t.linhas.find((l) => l[0] === nome)!.slice(1);

test('a menor seção usa a família do catálogo, com a regra da tela', () => {
  const e = base([
    cenario('c1', 'Atendida'),
    cenario('c2', 'Nenhuma', { comprimento: 100000 }),
    cenario('c3', 'Sem origem', { cabo: cabo({ origem: '' }) }),
    cenario('c4', 'Outra família', { cabo: cabo({ arranjo: 'outro' }) }),
  ]);
  const catalogo = [cabo({ id: 'p', secao: 6, r: 3 }), cabo({ id: 'm', secao: 16, r: 1.4 }), cabo({ id: 'g', secao: 35, r: 0.65 })];
  const linha = (c: ReturnType<typeof montarConteudo>) => tabelaDe(c.resultados[0], 'Menor seção (só queda de tensão)');
  expect(linha(montarConteudo(e, [], catalogo)))
    .toEqual(['16 mm²', 'nenhuma da família atende', 'não avaliada', 'não avaliada']);
  expect(linha(montarConteudo(e, []))).toEqual(Array(4).fill('não avaliada'));
});

test('o comprimento máximo é um só em todo lugar, com uma casa e para baixo', () => {
  expect(formato.metros(127.66)).toBe('127,6 m');
  expect(formato.metros(89.99999999999999)).toBe('90,0 m');
  expect(formato.metros(90)).toBe('90,0 m');
  const r = calculado();
  const passo = r.passos.find((p) => p.titulo === 'Comprimento máximo')!;
  expect(`${numeroDoPasso(passo)} m`).toBe(formato.metros(r.comprimentoMax!));
  expect(Number(numeroDoPasso(passo).replace(',', '.'))).toBeLessThanOrEqual(r.comprimentoMax!);
});

// Corrente escolhida para a queda ficar em 4,004% com limite de 4%.
const quase = (alvo: number): Partial<Entrada> => ({ carga: { tipo: 'corrente', a: 80 * alvo / calculado().quedaPct } });

test('quando o arredondamento esconderia a comparação com o limite, a queda ganha casas', () => {
  expect(formato.quedaDe(4.004, 4)).toBe('4,004%');
  expect(formato.quedaDe(-4.00001, 4)).toBe('4,00001%');
  expect(formato.quedaDe(4, 4)).toBe('4,00%');
  expect(formato.quedaDe(3.996, 4)).toBe('4,00%');
  expect(formato.quedaDe(3.9955, 3.996)).toBe('3,996%');
  const e = base([cenario('c1', 'A', quase(4.004))]);
  expect(conclusaoSugerida(e)).toContain('é de 4,004%, superior ao limite adotado de 4%');
  const c = montarConteudo(e, []);
  expect(tabelaDe(c.resultados[0], 'Queda de tensão (%)')).toEqual(['4,004%']);
  expect(c.memoria[0].verificacao).toContain('4,004%');
  const passo = c.memoria[0].passos.find((p) => p.titulo === 'Queda percentual')!;
  expect(numeroDoPasso(passo)).toBe('4,004');
});

test('com tensão na carga nula ou negativa, a frase não diz que está dentro do limite', () => {
  const e = base([cenario('c1', 'A', { comprimento: 5000, limitePct: 500 })]);
  expect(conclusaoSugerida(e)).toContain('a tensão na carga é nula ou negativa');
  expect(conclusaoSugerida(e)).not.toMatch(/inferior ou igual|superior/);
});

test('cenário sem nome é chamado pelo número, em toda parte', () => {
  const e = base([cenario('c1', 'A'), cenario('c2', '  \u0001 ')]);
  const c = montarConteudo(e, []);
  expect(c.conclusao).toContain('No Cenário 2, a queda');
  expect(c.memoria[1].titulo).toBe('Cenário 2');
  expect(c.resultados[0].colunas).toEqual(['Resultado', '1 – A', 'Cenário 2']);
  expect(c.dados[0].colunas).toEqual(['Dado', '1 – A', 'Cenário 2']);
  expect(c.anexos[1].titulo).toBe('Cabo do Cenário 2');
  const incompleto = base([cenario('c1', 'A'), { id: 'c2', nome: ' ', entrada: null as unknown as Entrada, rascunho: null }]);
  expect(() => montarConteudo(incompleto, [])).toThrow('O “Cenário 2” está incompleto');
});

test('premissas citam os cenários pelo número, e a entrada mostra potência e fator de potência', () => {
  const nomes = ['Primeiro', 'Segundo', 'Terceiro'];
  const e = base(nomes.map((n, i) => cenario(`c${i}`, n, i === 1
    ? { natureza: 'capacitiva', fp: 0.92, carga: { tipo: 'potencia', w: 18500, rendimento: 0.9 } } : { fp: 0.92 })));
  const c = montarConteudo(e, []);
  expect(c.normas.join('\n')).toContain('(cenários 1, 2 e 3)');
  expect(c.premissas.join('\n')).toContain('70 °C (cenários 1, 2 e 3)');
  expect(c.normas.join('\n') + c.premissas.join('\n')).not.toMatch(/Primeiro|Segundo/);
  expect(c.anexos[0].titulo).toBe('Cabo do cenário 1 – Primeiro');
  expect(c.anexos.map((a) => a.proporcoes)).toEqual([[1, 1], [1, 1], [1, 1]]);
  expect(tabelaDe(c.dados[0], 'Carga')[1]).toBe('18.500 W');
  expect(tabelaDe(c.dados[0], 'Fator de potência').slice(0, 2)).toEqual(['0,92 (carga indutiva)', '0,92 (carga capacitiva)']);
});

test('rótulo que já começa com "Cenário" não repete a palavra, em qualquer caixa', () => {
  const e = base([cenario('c1', 'CENÁRIO de pico'), cenario('c2', 'Cenários')]);
  const c = montarConteudo(e, []);
  expect(c.conclusao).toContain('No CENÁRIO de pico, a queda');
  expect(c.conclusao).toContain('No cenário Cenários, a queda');
  expect(c.anexos.map((a) => a.titulo)).toEqual(['Cabo do CENÁRIO de pico', 'Cabo do cenário 2 – Cenários']);
});

test('o rótulo de um cenário sem nome não repete o de outro cenário do estudo', () => {
  const e = base([cenario('c1', 'cenário 2'), cenario('c2', ' '), cenario('c3', ''), cenario('c4', 'Cenário 4')]);
  const c = montarConteudo(e, []);
  // Com os números trocados, a posição acompanha o rótulo nos títulos.
  expect(c.memoria.map((m) => m.titulo))
    .toEqual(['1 – cenário 2', '2 – Cenário 3', '3 – Cenário 5', '4 – Cenário 4']);
  expect(c.anexos[1].titulo).toBe('Cabo: 2 – Cenário 3');
  expect(formato.nomeDoCenario(e.cenarios, 2)).toBe('Cenário 5');
});

test('a citação do cenário entre aspas não repete a palavra', () => {
  expect(formato.citarCenario('Bomba')).toBe('cenário “Bomba”');
  expect(formato.citarCenario('Cenário 3')).toBe('“Cenário 3”');
});

test('"cenario" sem acento, em qualquer caixa, também não se repete', () => {
  const c = montarConteudo(base([cenario('c1', 'cenario 1'), cenario('c2', 'CENARIO 2'), cenario('c3', ' ')]), []);
  expect(c.conclusao).toContain('No cenario 1, a queda');
  expect(c.conclusao).toContain('No CENARIO 2, a queda');
  expect(c.anexos[0].titulo).toBe('Cabo do cenario 1');
  expect(formato.citarCenario('Cenario 3')).toBe('“Cenario 3”');
  expect(formato.nomesDosCenarios([{ nome: 'cenario 2' }, { nome: '' }])).toEqual(['cenario 2', 'Cenário 3']);
});

test('com um rótulo "Cenário N" fora da posição N, nada no relatório cita cenário por número solto', () => {
  const e = base([
    cenario('c1', 'Cenário 2'), cenario('c2', ' ', { limitePct: 3 }), cenario('c3', 'Bomba', { tempCondutor: 90 }),
  ]);
  const c = montarConteudo(e, []);
  const colunas = ['1 – Cenário 2', '2 – Cenário 3', '3 – Bomba'];
  expect(c.dados[0].colunas).toEqual(['Dado', ...colunas]);
  expect(c.resultados[0].colunas).toEqual(['Resultado', ...colunas]);
  expect(c.memoria.map((m) => m.titulo)).toEqual(colunas);
  expect(c.anexos.map((a) => a.titulo)).toEqual(colunas.map((n) => `Cabo: ${n}`));
  expect(c.premissas).toContain('Temperatura do condutor: 70 °C (“Cenário 2” e “Cenário 3”)');
  expect(c.premissas).toContain('Temperatura do condutor: 90 °C (cenário “Bomba”)');
  expect(c.normas).toContain('Limite de queda de tensão adotado: 4% — EXEMPLO FICTÍCIO, item 1 (cenários “Cenário 2” e “Bomba”)');
  expect(c.normas).toContain('Limite de queda de tensão adotado: 3% — EXEMPLO FICTÍCIO, item 1 (“Cenário 3”)');
  expect(c.normas.join('\n') + c.premissas.join('\n')).not.toMatch(/\(cenários? \d/);
  expect(c.conclusao).toContain('No Cenário 2, a queda');
  expect(c.conclusao).toContain('No Cenário 3, a queda');
  expect(c.conclusao).toContain('No cenário Bomba, a queda');
});

test('com rótulos "Cenário N" na própria posição, o relatório fica como antes', () => {
  const c = montarConteudo(base([cenario('c1', 'Cenário 1'), cenario('c2', ''), cenario('c3', 'Bomba')]), []);
  expect(c.resultados[0].colunas).toEqual(['Resultado', '1 – Cenário 1', 'Cenário 2', '3 – Bomba']);
  expect(c.memoria.map((m) => m.titulo)).toEqual(['Cenário 1', 'Cenário 2', 'Bomba']);
  expect(c.anexos.map((a) => a.titulo)).toEqual(['Cabo do Cenário 1', 'Cabo do Cenário 2', 'Cabo do cenário 3 – Bomba']);
  expect(c.premissas).toContain('Temperatura do condutor: 70 °C (cenários 1, 2 e 3)');
});

describe('nomes que confundem: a citação leva a posição e o rótulo', () => {
  const tudo = (c: ReturnType<typeof montarConteudo>) => [...c.normas, ...c.premissas, c.conclusao].join('\n');

  test('dois cenários com o mesmo nome', () => {
    const e = base([cenario('c1', 'Bomba'), cenario('c2', ' bomba ', { limitePct: 3 }), cenario('c3', 'Luz')]);
    const c = montarConteudo(e, []);
    expect(c.premissas).toContain('Temperatura do condutor: 70 °C (cenários “1 – Bomba”, “2 – bomba” e “3 – Luz”)');
    expect(c.normas).toContain('Limite de queda de tensão adotado: 3% — EXEMPLO FICTÍCIO, item 1 (cenário “2 – bomba”)');
    expect(c.conclusao).toContain('No cenário 1 – Bomba, a queda');
    expect(c.conclusao).toContain('No cenário 2 – bomba, a queda');
    expect(c.conclusao).toContain('No cenário 3 – Luz, a queda');
    expect(tudo(c)).not.toMatch(/\(cenários? \d/);
    expect(c.memoria.map((m) => m.titulo)).toEqual(['1 – Bomba', '2 – bomba', '3 – Luz']);
    expect(conclusaoSugerida(e)).toContain('No cenário 2 – bomba, a queda');
  });

  test.each(['3', '2,5', '1.'])('um nome que é só número (%s)', (numero) => {
    const c = montarConteudo(base([cenario('c1', numero), cenario('c2', 'Luz')]), []);
    expect(c.premissas).toContain(`Temperatura do condutor: 70 °C (cenários “1 – ${numero}” e “2 – Luz”)`);
    expect(c.conclusao).toContain(`No cenário 1 – ${numero}, a queda`);
    expect(c.anexos[0].titulo).toBe(`Cabo do cenário 1 – ${numero}`);
  });

  test('o mesmo nome "Cenário N" duas vezes não repete a palavra', () => {
    const c = montarConteudo(base([cenario('c1', 'Cenário 1'), cenario('c2', 'Cenário 1')]), []);
    expect(c.conclusao).toContain('Em 1 – Cenário 1, a queda');
    expect(c.conclusao).toContain('Em 2 – Cenário 1, a queda');
    expect(c.premissas).toContain('Temperatura do condutor: 70 °C (“1 – Cenário 1” e “2 – Cenário 1”)');
    expect(c.memoria.map((m) => m.titulo)).toEqual(['1 – Cenário 1', '2 – Cenário 1']);
    expect(c.anexos.map((a) => a.titulo)).toEqual(['Cabo: 1 – Cenário 1', 'Cabo: 2 – Cenário 1']);
  });

  test('cenários sem nome ou com nomes diferentes: tudo como antes', () => {
    const c = montarConteudo(base([cenario('c1', ''), cenario('c2', ''), cenario('c3', 'Bomba 2')]), []);
    expect(c.premissas).toContain('Temperatura do condutor: 70 °C (cenários 1, 2 e 3)');
    expect(c.conclusao).toContain('No cenário Bomba 2, a queda');
    expect(c.memoria.map((m) => m.titulo)).toEqual(['Cenário 1', 'Cenário 2', 'Bomba 2']);
  });
});

test('quando só a ampacidade não atende, nenhum texto diz que a queda não atende', () => {
  const e = base([{ id: 'c1', nome: 'A', entrada: comInstalacao(), rascunho: null }]);
  expect(conclusaoSugerida(e)).toContain('inferior ou igual ao limite adotado de 4%');
  const c = montarConteudo(e, [], familia);
  expect(c.memoria[0].verificacao).toContain('Situação da queda de tensão: ATENDE. Situação geral: NÃO ATENDE.');
  const linha = (nome: string) => c.resultados[0].linhas.find((l) => l[0] === nome)![1];
  expect(linha('Situação')).toBe('NÃO ATENDE');
  expect(linha('Menor seção (só queda de tensão)')).toBe('1,5 mm²');
});
