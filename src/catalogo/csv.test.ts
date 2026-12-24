import type { Cabo } from '../nucleo/tipos';
import { decodificarCsv, gerarCsv, lerCsv } from './csv';

const CABECALHO = 'nome;origem;material;isolacao;arranjo;secao_mm2;r_ohm_km;temp_ref_c;x_ohm_km;fonte';
const LINHA = 'Cabo A;Fabricante X;cobre;PVC;trifólio;2,5;8,5;70;0,1;EXEMPLO FICTÍCIO';
const csv = (...linhas: string[]) => [CABECALHO, ...linhas].join('\n');

function lidos(texto: string): Cabo[] {
  const res = lerCsv(texto);
  if (!res.ok) throw new Error(JSON.stringify(res.erros));
  return res.cabos;
}
function erros(texto: string) {
  const res = lerCsv(texto);
  if (res.ok) throw new Error('deveria falhar');
  return res.erros;
}
const semId = (cabos: Cabo[]) => cabos.map(({ id: _, ...resto }) => resto);

test('lê BOM, CRLF, vírgula decimal, "alumínio" e linha em branco no fim', () => {
  const texto = '\uFEFF' + [CABECALHO, LINHA.replace('cobre', 'ALUMÍNIO'), '', ''].join('\r\n');
  const [c, ...resto] = lidos(texto);
  expect(resto).toEqual([]);
  expect(c.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(semId([c])[0]).toEqual({
    nome: 'Cabo A', origem: 'Fabricante X', material: 'aluminio', isolacao: 'PVC', arranjo: 'trifólio',
    secao: 2.5, r: 8.5, tempRef: 70, x: 0.1, fonte: 'EXEMPLO FICTÍCIO',
  });
});

test.each(['cobre', 'Cobre', 'aluminio', 'Aluminio', 'alumínio'])('aceita o material %s', (m) => {
  expect(lidos(csv(LINHA.replace('cobre', m)))[0].material).toBe(m.toLowerCase() === 'cobre' ? 'cobre' : 'aluminio');
});

test('colunas em qualquer ordem, sem diferenciar maiúsculas, com coluna extra ignorada', () => {
  const texto = [
    'FONTE;obs;X_Ohm_Km;temp_ref_c;r_ohm_km;secao_mm2;arranjo;isolacao;material;origem;Nome',
    'EXEMPLO FICTÍCIO;qualquer;0;-5;1250;10;plano;XLPE;cobre;Y; Cabo B ',
  ].join('\n');
  expect(semId(lidos(texto))).toEqual([{
    nome: 'Cabo B', origem: 'Y', material: 'cobre', isolacao: 'XLPE', arranjo: 'plano',
    secao: 10, r: 1250, tempRef: -5, x: 0, fonte: 'EXEMPLO FICTÍCIO',
  }]);
});

test('campo entre aspas preserva ";", aspas dobradas e quebra de linha', () => {
  const [c] = lidos(csv(LINHA.replace('Cabo A', '"Cabo ""A""; 1 kV\nflexível"')));
  expect(c.nome).toBe('Cabo "A"; 1 kV\nflexível');
});

test('aspas no meio de um campo sem aspas são literais', () => {
  expect(lidos(csv(LINHA.replace('Cabo A', 'Cabo 1/0" nu')))[0].nome).toBe('Cabo 1/0" nu');
});

test('a linha do erro é a linha física em que o registro começa', () => {
  const comQuebra = LINHA.replace('Cabo A', '"Cabo\nA"');
  const ruim = LINHA.replace('8,5', 'abc');
  expect(erros(csv(comQuebra, ruim)).map((e) => e.linha)).toEqual([4]);
});

test('devolve todos os erros de uma vez, com coluna e texto recusado', () => {
  const lista = erros(csv(
    LINHA,
    LINHA.replace('8,5', 'abc'),
    'Cabo C;;ouro;PVC;plano;0;0;x;-1;EXEMPLO FICTÍCIO',
  ));
  expect(lista.map((e) => e.linha)).toEqual([3, 4, 4, 4, 4, 4, 4]);
  expect(lista[0].mensagem).toContain('r_ohm_km');
  expect(lista[0].mensagem).toContain('"abc"');
  const textos = lista.slice(1).map((e) => e.mensagem);
  for (const [i, coluna] of ['origem', 'material', 'secao_mm2', 'r_ohm_km', 'temp_ref_c', 'x_ohm_km'].entries()) {
    expect(textos[i]).toContain(coluna);
  }
  expect(textos[1]).toContain('"ouro"');
  expect(textos[5]).toContain('"-1"');
});

test('valor ambíguo orienta como escrever', () => {
  const [erro] = erros(csv(LINHA.replace('8,5', '1.250')));
  expect(erro.mensagem).toContain('"1.250"');
  expect(erro.mensagem).toContain('escreva 1250 ou 1,25');
});

test('coluna ausente é nomeada', () => {
  const texto = CABECALHO.replace(';r_ohm_km', '') + '\n' + LINHA.replace(';8,5', '');
  const lista = erros(texto);
  expect(lista).toHaveLength(1);
  expect(lista[0].linha).toBe(1);
  expect(lista[0].mensagem).toContain('r_ohm_km');
});

test('coluna repetida no cabeçalho é recusada', () => {
  expect(erros(csv(LINHA).replace('nome;', 'nome;Nome;'))[0].mensagem).toContain('repetida');
});

test.each(['', '\uFEFF', '\r\n\r\n', CABECALHO, CABECALHO + '\r\n;;;;;;;;;\r\n'])('recusa arquivo sem cabos: %j', (t) => {
  expect(erros(t)).toHaveLength(1);
});

test('duas linhas com a mesma chave são um erro que nomeia as duas', () => {
  const repetida = LINHA.replace('Cabo A', 'Outro').replace('Fabricante X', ' fabricante x ').replace('PVC', 'pvc');
  const lista = erros(csv(LINHA, repetida));
  expect(lista).toHaveLength(1);
  expect(lista[0].linha).toBe(3);
  expect(lista[0].mensagem).toMatch(/linhas 2 e 3/);
});

test('recusa aspas sem fechamento', () => {
  const [erro] = erros(csv(LINHA.replace('Cabo A', '"Cabo A')));
  expect(erro.linha).toBe(2);
  expect(erro.mensagem).toContain('aspas');
});

test('aspas sem fechamento num arquivo enorme viram erro, não exceção', () => {
  expect(erros(csv(LINHA.replace('Cabo A', '"' + 'x'.repeat(2e7))))).toHaveLength(1);
});

test('recusa texto depois do fechamento das aspas', () => {
  const [erro] = erros(csv(LINHA.replace('Cabo A', '"Cabo" A')));
  expect(erro.linha).toBe(2);
  expect(erro.mensagem).toContain('aspas');
});

test('recusa linha com valores além das colunas do cabeçalho', () => {
  expect(erros(csv(LINHA + ';sobra'))[0].linha).toBe(2);
  expect(lidos(csv(LINHA + ';;'))).toHaveLength(1);
});

const CABO: Cabo = {
  id: '1', nome: '=SOMA(A1); "x"', origem: '+a', material: 'aluminio', isolacao: '-b', arranjo: '@c',
  secao: 1250, r: 0.125, tempRef: -5, x: 0, fonte: 'EXEMPLO FICTÍCIO\nlinha 2',
};

test('gerarCsv escreve BOM, ";", CRLF, vírgula decimal e neutraliza fórmulas', () => {
  expect(gerarCsv([CABO])).toBe(
    '\uFEFF' + CABECALHO + '\r\n' +
    `"'=SOMA(A1); ""x""";'+a;aluminio;'-b;'@c;1250;0,125;-5;0;"EXEMPLO FICTÍCIO\nlinha 2"\r\n`,
  );
});

test('lerCsv(gerarCsv(x)) preserva os dados', () => {
  const cabos: Cabo[] = [
    CABO,
    { ...CABO, id: '2', nome: "'aspas simples", origem: 'Z', secao: 1e-7, r: 0.1 + 0.2 },
  ];
  expect(semId(lidos(gerarCsv(cabos)))).toEqual(semId(cabos));
});

// Um byte por caractere: em Windows-1252, os acentos do português têm o mesmo código do Unicode.
const bytes1252 = (texto: string) => Uint8Array.from(texto, (c) => c.charCodeAt(0));

test('o CSV comum do Excel, em Windows-1252, é lido com os acentos', () => {
  const bytes = bytes1252([CABECALHO, LINHA.replace('cobre', 'alumínio'), ''].join('\r\n'));
  const [c] = lidos(decodificarCsv(bytes));
  expect(c).toMatchObject({ material: 'aluminio', arranjo: 'trifólio', fonte: 'EXEMPLO FICTÍCIO' });
  expect(lidos(decodificarCsv(bytes.buffer))).toHaveLength(1);
});

test('decodificarCsv usa a tabela Windows-1252, não Latin-1', () => {
  expect(decodificarCsv(Uint8Array.of(0x96, 0x80))).toBe('–€');
});

test('decodificarCsv lê UTF-8 e descarta o BOM', () => {
  const texto = decodificarCsv(new TextEncoder().encode('\uFEFF' + csv(LINHA)));
  expect(texto).toBe(csv(LINHA));
  expect(lidos(texto)[0].arranjo).toBe('trifólio');
});

test('recusa registros com caractere corrompido, apontando cada linha', () => {
  const lista = erros(csv(LINHA, LINHA.replace('trifólio', 'trif\uFFFDlio'), LINHA.replace('Cabo A', '\uFFFD')));
  expect(lista.map((e) => e.linha)).toEqual([3, 4]);
  expect(lista[0].mensagem).toContain('CSV UTF-8');
});

test('recusa cabeçalho com caractere corrompido', () => {
  const [erro, ...resto] = erros(csv(LINHA).replace('fonte', 'fonte;observa\uFFFDão'));
  expect(resto).toEqual([]);
  expect(erro.linha).toBe(1);
  expect(erro.mensagem).toContain('CSV UTF-8');
});

test.each(["'=x", "''=x", "'+1", "'''@y", "'-"])('ida e volta preserva o texto %s', (nome) => {
  const texto = gerarCsv([{ ...CABO, nome }]);
  expect(texto).toContain(`\r\n'${nome};`);
  expect(lidos(texto)[0].nome).toBe(nome);
});
