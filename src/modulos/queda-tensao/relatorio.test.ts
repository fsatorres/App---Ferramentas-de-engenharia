import { gerarWord } from '../../relatorio/modelo';
import { formatar } from '../../nucleo/numeros';
import { cabo, entrada, estudo } from '../../testes/dados';
import { abrirDocx } from '../../testes/word';
import { calcular, type Entrada } from './calculo';
import { conclusaoSugerida, montarConteudo, OBJETIVO_SUGERIDO } from './relatorio';

const AVISO = 'Atende somente ao critério de queda de tensão. Verifique ampacidade e proteção.';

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
  expect(linha('Comprimento máximo')).toEqual([`${formatar(calculado().comprimentoMax!, 1)} m`, 'não se aplica']);
  expect(linha('Situação')).toEqual(['ATENDE', 'ATENDE']);
  expect(c.resultados[0].colunas).toEqual(['Resultado', 'A', 'B']);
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
  expect(d.equacoes).toContain(`ΔV% = ${formatar(calculado().quedaPct, 2)} %`);
  expect(d.equacoes).toContain(calculado().passos[1].substituicao);
  expect(d.corrido).toContain('Açúcar & Cia <MS>');
  expect(d.corrido).toContain('ART: [preencher]');
  expect(d.corrido).toContain(AVISO);
});
