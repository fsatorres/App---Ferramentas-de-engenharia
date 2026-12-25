import { carga, circuito, projeto, trechoHepr } from '../../testes/quadros';
import { CABECALHO, conferirCabecalho, COLUNAS, lerColagem, modeloDoQuadro, numerosRepetidos, separarColagem } from './colar';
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

const cabecalho = (coluna: number, nome: string) => linhaDe(...COLUNAS.with(coluna, nome));

test.each([
  [5, 'Potência (kW)'], [5, 'Potencia kW'], [5, 'Potência (VA)'], [5, 'Potência (kVA)'], [5, 'Potência em CV'], [5, 'Carga (HP)'],
  [9, 'Comprimento (cm)'], [9, 'Distância km'],
])('cabeçalho com outra unidade recusa a colagem inteira: coluna %i, “%s”', (coluna, nome) => {
  const linhas = ler(`${cabecalho(coluna, nome)}\n${linhaDe(...BOA)}`);
  expect(linhas).toMatchObject([{ linha: 1, ok: false }]);
  expect(motivoDe(`${cabecalho(coluna, nome)}\n${linhaDe(...BOA)}`))
    .toContain(`coluna ${coluna + 1}: veio “${nome}”, esperado “${COLUNAS[coluna]}”`);
});

test('colunas trocadas recusam a colagem, dizendo cada uma', () => {
  const trocado = linhaDe(...COLUNAS.with(4, 'Potência (W)').with(5, 'Quantidade'));
  const linhas = ler(`${trocado}\n${linhaDe(...BOA)}`);
  expect(linhas).toMatchObject([{ linha: 1, ok: false }]);
  const motivo = motivoDe(`${trocado}\n${linhaDe(...BOA)}`);
  expect(motivo).toContain('coluna 5: veio “Potência (W)”, esperado “Quantidade”');
  expect(motivo).toContain('coluna 6: veio “Quantidade”, esperado “Potência (W)”');
});

test('cabeçalho quase todo desconhecido, mas com kW, também recusa', () => {
  const texto = `Item\tAmbiente\tI/F\tCarga\tQ\tPot. (kW)\n${linhaDe(...BOA)}`;
  expect(ler(texto)).toMatchObject([{ linha: 1, ok: false }]);
});

test('sinônimos, acentos e caixa são aceitos sem aviso', () => {
  const texto = ['Nº', 'NOME', 'uso', 'Tipo', 'Qtde', 'Pot. (W)', 'Fator de potência', 'Fase', 'ELETRODUTO', 'Compr. (metros)'];
  expect(conferirCabecalho(linhaDe(...texto))).toEqual({ temCabecalho: true, recusa: null, avisos: [] });
  expect(ler(`${linhaDe(...texto)}\n${linhaDe(...BOA)}`)).toMatchObject([{ linha: 2, ok: true }]);
});

test('palavra desconhecida numa posição avisa, sem recusar', () => {
  const texto = `${cabecalho(1, 'Ambiente')}\n${linhaDe(...BOA)}`;
  expect(conferirCabecalho(texto).avisos).toEqual(['Cabeçalho, coluna 2: “Ambiente” não é conhecido e foi lido como “Descrição”. Confira.']);
  expect(ler(texto)).toMatchObject([{ linha: 2, ok: true }]);
});

test('sem cabeçalho, isso é dito', () => {
  expect(conferirCabecalho(linhaDe(...BOA))).toEqual({ temCabecalho: false, recusa: null, avisos: [] });
});

test.each([
  [5, 'Potência (BTU/h)'], [5, 'Potência (quilowatts)'], [5, 'Potência (MVA)'], [5, 'Potência (k W)'], [5, 'Potência [kW]'],
  [5, 'Potência (W) (mil)'], [5, 'Potência em quilowatts'], [9, 'Comprimento (ft)'], [9, 'Comprimento (centímetros)'],
  [9, 'Comprimento [pol]'],
])('unidade desconhecida no cabeçalho recusa a colagem: coluna %i, “%s”', (coluna, nome) => {
  const texto = `${cabecalho(coluna, nome)}\n${linhaDe(...BOA)}`;
  expect(ler(texto)).toMatchObject([{ linha: 1, ok: false }]);
  expect(motivoDe(texto)).toContain(`coluna ${coluna + 1}: veio “${nome}”, esperado “${COLUNAS[coluna]}”`);
});

test.each([
  [5, 'Potência (watts)'], [5, 'Potência ( W )'], [5, 'Potência [Watt]'], [9, 'Comprimento (METROS)'], [9, 'Comprimento [ m ]'],
])('W e m entre parênteses são aceitos: coluna %i, “%s”', (coluna, nome) => {
  expect(ler(`${cabecalho(coluna, nome)}\n${linhaDe(...BOA)}`)).toMatchObject([{ linha: 2, ok: true }]);
});

test.each([
  ['cabeçalho não reconhecido', linhaDe('Item', 'Ambiente', 'Circ', 'Carga', 'Qt', 'P (kW)'), 'coluna 6'],
  ['fora da posição', linhaDe('Item', 'P (kW)', 'Local'), 'coluna 2'],
  ['linha de unidades com kW', linhaDe('', '', '', '', '', '(kW)', '', '', '', '(m)'), 'coluna 6'],
  ['linha de unidades com pés', linhaDe('', '', '', '', '', '(W)', '', '', '', '(ft)'), 'coluna 10'],
  ['linha de dados com cv na potência', com(5, '5 cv'), 'coluna 6'],
])('antes da primeira linha aceita, outra unidade recusa a colagem: %s', (_, antes, onde) => {
  for (const texto of [`${antes}\n${linhaDe(...BOA)}`, `${CABECALHO}\n${antes}\n${linhaDe(...BOA)}`]) {
    const linhas = ler(texto);
    expect(linhas).toMatchObject([{ ok: false }]);
    expect(motivoDe(texto)).toContain(onde);
  }
});

test('parênteses e unidades na descrição não recusam a colagem', () => {
  for (const descricao of ['Bomba (5 cv)', 'Tomada (cozinha)']) {
    expect(ler(`${com(1, descricao)}\n${linhaDe(...BOA)}`)).toMatchObject([{ ok: true }, { ok: true }]);
    // Nem quando a linha é recusada por outro motivo, antes de qualquer aceita.
    const recusada = linhaDe(...BOA.with(1, descricao).with(2, 'X'));
    expect(ler(`${recusada}\n${linhaDe(...BOA)}`)).toMatchObject([{ ok: false }, { ok: true }]);
  }
});

test('linha de unidades em W e m só é recusada ela mesma; depois da primeira aceita, nada recusa a colagem', () => {
  const unidades = linhaDe('', '', '', '', '', '(W)', '', '', '', '(m)');
  expect(ler(`${unidades}\n${linhaDe(...BOA)}`)).toMatchObject([{ ok: false }, { ok: true }]);
  expect(ler(`${linhaDe(...BOA)}\n${com(5, '5 cv')}`)).toMatchObject([{ ok: true }, { ok: false }]);
});

test.each([
  ['título', 'Quadro geral - demanda 30 kVA'], ['título em duas células', linhaDe('Demanda', '30,5 kVA (28 kW)')],
  ['reserva', linhaDe('C1', 'Reserva (bomba 5 cv)')], ['reserva com fração', linhaDe('C1', 'Reserva: motor de 1.1/2 cv')],
])('%s antes dos dados: só a linha é recusada', (_, antes) => {
  for (const texto of [`${antes}\n${linhaDe(...BOA)}`, `${antes}\n${CABECALHO}\n${linhaDe(...BOA)}`]) {
    expect(conferirCabecalho(texto).recusa).toBeNull();
    const linhas = ler(texto);
    expect(linhas).toHaveLength(2);
    expect(linhas).toMatchObject([{ linha: 1, ok: false }, { ok: true }]);
  }
});

test('título que diz a unidade das colunas, sem número, ainda recusa: os valores não estariam em W', () => {
  expect(ler(`Quadro de cargas (kW)\n${linhaDe(...BOA)}`)).toMatchObject([{ linha: 1, ok: false }]);
});

test('unidade fora da posição: a mensagem diz a coluna em que veio e a que devia ser', () => {
  const motivo = motivoDe(`${linhaDe('Item', 'P (kW)', 'Local')}\n${linhaDe(...BOA)}`);
  expect(motivo).toContain('coluna 2: veio “P (kW)”, mas “Potência (W)” é a coluna 6');
  expect(motivo).not.toContain('esperado');
});
