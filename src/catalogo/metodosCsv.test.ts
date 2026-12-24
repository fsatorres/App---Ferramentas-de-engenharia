import { decodificarCsv } from './csv';
import { lerMetodosCsv } from './metodosCsv';

// Descrições inventadas: o texto da norma não entra nos testes.
test('lê número e descrição, com aspas, linhas vazias e número em minúscula', () => {
  expect(lerMetodosCsv('\uFEFFnumero;descricao\r\n7;"Texto; inventado"\r\n\r\n11a;Outro\r\n21;"Duas\r\nlinhas"\r\n')).toEqual({
    ok: true, descricoes: { 7: 'Texto; inventado', '11A': 'Outro', 21: 'Duas linhas' },
  });
});

test('aceita o CSV comum do Excel (Windows-1252)', () => {
  const bytes = Uint8Array.from('numero;descricao\r\n7;Invenção\r\n', (c) => c.charCodeAt(0));
  expect(lerMetodosCsv(decodificarCsv(bytes))).toEqual({ ok: true, descricoes: { 7: 'Invenção' } });
});

test('recusa tudo e aponta as linhas', () => {
  expect(lerMetodosCsv('numero;descricao\n7;Boa\n99;Texto\n3;  \n7;De novo\n;Sem número\n5;a;b')).toEqual({
    ok: false,
    erros: [
      { linha: 3, mensagem: 'o número "99" não está na lista de métodos da Tabela 33' },
      { linha: 4, mensagem: 'a descrição do método 3 está vazia' },
      { linha: 5, mensagem: 'o método 7 já está na linha 2' },
      { linha: 6, mensagem: 'o número "" não está na lista de métodos da Tabela 33' },
      { linha: 7, mensagem: 'há mais valores que colunas no cabeçalho' },
    ],
  });
});

test.each([
  ['', 'arquivo vazio'],
  ['numero;texto\n7;a', 'coluna obrigatória ausente: descricao (o separador é ";")'],
  ['numero;descricao;Numero\n7;a;8', 'coluna repetida no cabeçalho: numero'],
  ['numero;descricao;descricao\n7;a;b', 'coluna repetida no cabeçalho: descricao'],
  ['numero;descricao', 'o arquivo só tem o cabeçalho, sem nenhuma descrição'],
  ['numero;descricao\n7;"aberta', 'aspas não fechadas'],
  ['numero;descricao\n7;Inven\uFFFDão', 'há caracteres corrompidos; salve o arquivo como "CSV UTF-8" e importe de novo'],
])('recusa %j', (texto, mensagem) => {
  expect(lerMetodosCsv(texto)).toMatchObject({ ok: false, erros: [{ mensagem }] });
});
