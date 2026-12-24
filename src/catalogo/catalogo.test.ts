import { banco } from '../estudos/banco';
import type { Cabo } from '../nucleo/tipos';
import { excluirCabo, importarCabos, listarCabos, salvarCabo } from './catalogo';
import { gerarCsv, lerCsv } from './csv';

const cabo = (dados: Partial<Cabo> = {}): Cabo => ({
  id: crypto.randomUUID(), nome: 'Cabo A', origem: 'Fabricante X', material: 'cobre', isolacao: 'PVC',
  arranjo: 'plano', secao: 2.5, r: 8, tempRef: 70, x: 0.1, fonte: 'EXEMPLO FICTÍCIO', ...dados,
});

beforeEach(() => banco.cabos.clear());

test('o banco tem o nome, a versão e as tabelas combinados', async () => {
  await banco.open();
  expect(banco.name).toBe('ferramentas-eng');
  expect(banco.verno).toBe(1);
  expect(banco.tables.map((t) => t.name).sort()).toEqual(['cabos', 'config', 'estudos']);
});

test('salva, altera e exclui um cabo', async () => {
  const c = cabo();
  await salvarCabo(c);
  await salvarCabo({ ...c, r: 9 });
  expect(await listarCabos()).toEqual([{ ...c, r: 9 }]);
  await excluirCabo(c.id);
  expect(await listarCabos()).toEqual([]);
});

test('salvarCabo apara os textos', async () => {
  const c = cabo();
  await salvarCabo({
    ...c, nome: ' Cabo A ', origem: 'Fabricante X\t', isolacao: ' PVC', arranjo: 'plano ', fonte: ' EXEMPLO FICTÍCIO ',
  });
  expect(await listarCabos()).toEqual([c]);
});

test('salvarCabo recusa outro cabo com a mesma chave e não grava', async () => {
  const original = cabo();
  await salvarCabo(original);
  await expect(salvarCabo(cabo({ origem: ' FABRICANTE X ', isolacao: 'pvc', r: 7 })))
    .rejects.toThrow('Já existe outro cabo');
  expect(await listarCabos()).toEqual([original]);
});

test('salvarCabo recusa a alteração que colide com outro cabo', async () => {
  const [a, b] = [cabo(), cabo({ secao: 4 })];
  await salvarCabo(a);
  await salvarCabo(b);
  await expect(salvarCabo({ ...b, secao: 2.5 })).rejects.toThrow('Já existe outro cabo');
  expect(await listarCabos()).toEqual([a, b]);
});

test('duas gravações simultâneas da mesma chave deixam um só cabo', async () => {
  const res = await Promise.allSettled([salvarCabo(cabo()), salvarCabo(cabo())]);
  expect(res.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(await listarCabos()).toHaveLength(1);
});

test('lista por origem, arranjo e seção, com ordenação em português', async () => {
  await importarCabos([
    cabo({ origem: 'Zeta' }),
    cabo({ origem: 'Ébano', arranjo: 'trifólio', secao: 1.5 }),
    cabo({ origem: 'Ébano', arranjo: 'plano', secao: 10 }),
    cabo({ origem: 'Ébano', arranjo: 'plano', secao: 4 }),
    cabo({ origem: 'alfa' }),
  ]);
  expect((await listarCabos()).map((c) => `${c.origem} ${c.arranjo} ${c.secao}`)).toEqual([
    'alfa plano 2.5', 'Ébano plano 4', 'Ébano plano 10', 'Ébano trifólio 1.5', 'Zeta plano 2.5',
  ]);
});

test('reimportar substitui pela chave, mantém o id e não duplica', async () => {
  const original = cabo();
  await importarCabos([original]);
  const novo = cabo({ nome: 'Novo', origem: ' FABRICANTE X ', isolacao: 'pvc', arranjo: 'Plano', r: 7 });
  await importarCabos([novo, cabo({ secao: 4 })]);
  const lista = await listarCabos();
  expect(lista).toHaveLength(2);
  expect(lista.find((c) => c.secao === 2.5)).toEqual({ ...novo, id: original.id });
});

test.each([
  { origem: 'Y' }, { material: 'aluminio' as const }, { isolacao: 'XLPE' }, { arranjo: 'trifólio' }, { secao: 4 },
])('%j muda a chave', async (dif) => {
  await importarCabos([cabo()]);
  await importarCabos([cabo(dif)]);
  expect(await listarCabos()).toHaveLength(2);
});

test('importar o mesmo CSV duas vezes não duplica', async () => {
  const texto = gerarCsv([cabo(), cabo({ secao: 4 })]);
  for (let i = 0; i < 2; i++) {
    const res = lerCsv(texto);
    expect(res.ok).toBe(true);
    if (res.ok) await importarCabos(res.cabos);
  }
  expect(await listarCabos()).toHaveLength(2);
});

test('CSV com R inválido na linha 3 aponta a linha e não entrega cabo para gravar', async () => {
  const res = lerCsv(gerarCsv([cabo(), cabo({ secao: 4, r: -1 })]));
  expect(res).toMatchObject({ ok: false, erros: [{ linha: 3 }] });
  expect(res).not.toHaveProperty('cabos');
});

test('falha na gravação não deixa importação parcial', async () => {
  const semChave = { ...cabo({ secao: 4 }), id: undefined } as unknown as Cabo;
  await expect(importarCabos([cabo(), semChave])).rejects.toThrow();
  expect(await listarCabos()).toEqual([]);
});

test('gravar e importar recusam cabo inválido, sem gravar nada', async () => {
  const antes = await banco.cabos.toArray();
  await expect(salvarCabo(cabo({ id: 'ruim', r: NaN }))).rejects.toThrow('valor inválido no campo r');
  await expect(importarCabos([cabo({ id: 'bom', secao: 999 }), cabo({ id: 'ruim', secao: 998, x: Infinity })]))
    .rejects.toThrow('valor inválido no campo x');
  expect(await banco.cabos.toArray()).toEqual(antes);
});
