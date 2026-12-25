import { carga, circuito, projeto, trechoHepr } from '../../testes/quadros';
import { CABECALHO, lerColagem, modeloDoQuadro, numerosRepetidos, separarColagem } from './colar';
import { novoCircuito } from './projeto';

const p = projeto({ circuitos: [circuito('m', 'QDG', 'A', [carga()], {
  numero: '7', trecho: trechoHepr({ secao: 25, disjuntor: 63, condutoresPorFase: 2, paralelosConferidos: true }),
})] });
const modelo = p.circuitos[0];
const ler = (texto: string, m = modelo) => lerColagem(texto, m);
const linhaDe = (...celulas: string[]) => celulas.join('\t');
const BOA = ['1', 'Sala', 'F', 'Tomadas de uso geral', '4', '100', '0,92', 'A', 'E1', '12,5'];
const com = (coluna: number, valor: string) => linhaDe(...BOA.with(coluna, valor));
const circuitoDe = (texto: string, m = modelo) => {
  const [l] = ler(texto, m);
  if (!l.ok) throw new Error(l.motivo);
  return l.circuito;
};
const motivoDe = (texto: string) => {
  const [l] = ler(texto);
  return l.ok ? '' : l.motivo;
};

test('aspas do Excel: quebra de linha, tabulação e aspas dentro da célula', () => {
  expect(separarColagem('1\t"Sala\r\nde ""espera"""\t2\r\n3\t1/2"\t"a" b\r\n'))
    .toEqual([['1', 'Sala\r\nde "espera"', '2'], ['3', '1/2"', '"a" b']]);
  expect(circuitoDe(com(1, '"Sala\r\nde ""espera"""')).nome).toBe('Sala de "espera"');
  expect(circuitoDe(com(1, '\u00a0 Copa\u00a0e\u00a0cozinha \u00a0')).nome).toBe('Copa e cozinha');
});

test('linha completa: carga, fases, comprimento, e o cabo do modelo com seção e disjuntor automáticos', () => {
  const c = circuitoDe(linhaDe(...BOA));
  expect(c).toMatchObject({
    numero: '1', nome: 'Sala', uso: 'forca', fases: ['A'], comNeutro: true,
    cargas: [{ descricao: 'Sala', tipo: 'tug', quantidade: 4, potencia: 100, unidade: 'W', fp: 0.92, reserva: false }],
  });
  expect(c.trecho).toEqual({
    ...modelo.trecho, eletroduto: 'E1', comprimento: 12.5, secao: null, disjuntor: null, condutoresPorFase: 1,
    paralelosConferidos: false, neutroReduzido: false, circuitosInformados: 1,
    instalacao: { ...modelo.trecho.instalacao, agrupamento: 'feixe' },
  });
  expect(c).not.toHaveProperty('id');
  expect(c).not.toHaveProperty('quadroId');
});

test('com eletroduto o agrupamento é em feixe; sem ele, fica o do modelo', () => {
  const m = structuredClone(modelo);
  m.trecho.instalacao.agrupamento = 'camada-parede';
  expect(circuitoDe(linhaDe(...BOA), m).trecho.instalacao.agrupamento).toBe('feixe');
  expect(circuitoDe(com(8, ''), m).trecho.instalacao.agrupamento).toBe('camada-parede');
  // Número guardado por baixo de um nome de eletroduto não passa para os colados.
  m.trecho.eletroduto = 'E9';
  expect(circuitoDe(com(8, ''), m).trecho.circuitosInformados).toBeNull();
});

test('o cabeçalho é reconhecido pelas palavras; a primeira linha de dados não se perde', () => {
  expect(ler(`${CABECALHO}\r\n${linhaDe(...BOA)}`)).toMatchObject([{ linha: 2, ok: true }]);
  expect(ler('NUMERO\tdescricao\tUso\tTipo\tQtd\tPotencia\tfp\tFase\tObs')).toEqual([]);
  expect(ler(linhaDe(...BOA))).toMatchObject([{ linha: 1, ok: true }]);
});

test('linhas vazias são ignoradas e o número da linha é o do texto colado', () => {
  expect(ler(`\r\n${linhaDe(...BOA)}\r\n\t\t\r\n${com(5, '')}\r\n`)).toMatchObject([
    { linha: 2, ok: true }, { linha: 4, ok: false },
  ]);
});

test('uso, tipo e fases em várias grafias', () => {
  for (const [uso, esperado] of [['i', 'iluminacao'], ['Iluminação', 'iluminacao'], ['forca', 'forca'], ['FORÇA', 'forca']]) {
    expect(circuitoDe(com(2, uso)).uso).toBe(esperado);
  }
  expect(circuitoDe(com(2, '')).uso).toBe('forca');
  expect(circuitoDe(linhaDe('1', '', '', 'ILUMINACAO', '', '100', '1', 'B')).uso).toBe('iluminacao');
  expect(circuitoDe(com(3, 'tug')).cargas[0].tipo).toBe('tug');
  expect(circuitoDe(com(3, 'ar-condicionado janela ou split')).cargas[0].tipo).toBe('ar-unitario');
  for (const [fases, esperado] of [['b', 'B'], ['CA', 'AC'], ['a/b', 'AB'], ['B-C', 'BC'], ['A, B, C', 'ABC']]) {
    expect(circuitoDe(com(7, fases)).fases.join('')).toBe(esperado);
  }
});

test('colunas finais ausentes: quantidade 1, sem eletroduto e sem comprimento', () => {
  const c = circuitoDe(linhaDe('1', 'Sala', 'F', 'tug', '', '100', '0,92', 'A'));
  expect(c.cargas[0].quantidade).toBe(1);
  expect(c.trecho).toMatchObject({ eletroduto: '', comprimento: null });
});

test.each([
  [0, '', 'Número'], [2, 'X', 'Uso'], [3, 'geladeira', 'Tipo de carga'], [3, '', 'Tipo de carga'],
  [4, '1,5', 'Quantidade'], [4, '0', 'Quantidade'], [5, '', 'Potência'], [5, '0', 'Potência'], [5, '-10', 'Potência'],
  [6, '', 'FP'], [6, '92', 'FP'], [7, '', 'Fases'], [7, 'R', 'Fases'], [7, 'AA', 'Fases'],
  [9, 'dez', 'Comprimento'], [9, '0', 'Comprimento'],
])('coluna %i com “%s”: a linha é recusada e diz a coluna', (coluna, valor, nome) => {
  expect(motivoDe(com(coluna, valor))).toMatch(new RegExp(`^${nome}`));
});

test('os valores aceitos aparecem no motivo, e o número ambíguo diz por quê', () => {
  expect(motivoDe(com(2, 'X'))).toContain('I ou F');
  expect(motivoDe(com(3, 'x'))).toContain('Tomadas de uso geral');
  expect(motivoDe(com(7, 'R'))).toContain('A, B, C, AB, BC, CA, AC ou ABC');
  expect(motivoDe(com(5, '1.250'))).toMatch(/Potência: “1\.250” é ambíguo/);
  expect(motivoDe(linhaDe(...BOA, 'sobra'))).toMatch(/colunas a mais/);
});

test('o modelo é o último circuito do quadro ou, sem circuitos, um novo', () => {
  expect(modeloDoQuadro(p, 'QDG')).toEqual({ modelo, proprio: true });
  const vazio = projeto();
  const { modelo: novo, proprio } = modeloDoQuadro(vazio, 'QDG');
  expect(proprio).toBe(false);
  expect(novo.trecho).toEqual(novoCircuito(vazio, 'QDG').trecho);
});

test('números que já há no quadro ou se repetem na colagem', () => {
  const linhas = ler([com(0, '7'), com(0, '8'), com(0, '9'), com(0, '9')].join('\n'));
  expect(numerosRepetidos(p, 'QDG', linhas)).toEqual(['7', '9']);
});
