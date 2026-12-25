import { importar, lerArquivo } from '../estudos/arquivo';
import { banco } from '../estudos/banco';
import { classeDaIsolacao, sugerirTipo } from '../modulos/ampacidade/calculo';
import type { Cabo } from '../nucleo/tipos';
import { excluirCabo, importarCabos, salvarCabo } from './catalogo';
import { chaveCabo, lerCsv } from './csv';
import corfio from './dados/cabos-corfio-bt.csv?raw';
import prysmian from './dados/cabos-prysmian-bt.csv?raw';
import { cabosDeFabricaAssentados, carregarCabosDeFabrica, ORIGEM_PADRAO, restaurarCabosDeFabrica } from './fabrica';
import { textoDoBackup } from '../testes/backup';

const lidos = (texto: string): Cabo[] => {
  const saida = lerCsv(texto);
  if (!saida.ok) throw new Error(JSON.stringify(saida.erros));
  return saida.cabos;
};
const dosCsv = () => [...lidos(corfio), ...lidos(prysmian)];
const TOTAL = 2366;

beforeEach(async () => {
  await Promise.all(banco.tables.map((t) => t.clear()));
});
afterEach(() => vi.restoreAllMocks());

const todos = () => banco.cabos.toArray();
const um = async (): Promise<Cabo> => (await banco.cabos.where('id').startsWith('fabrica:').first())!;
const porId = (id: string) => banco.cabos.get(id);
const esquecerMarca = () => banco.config.delete('cabosDeFabrica');

test('a primeira abertura grava todos os cabos das duas planilhas, sem chave repetida', async () => {
  expect(dosCsv()).toHaveLength(TOTAL);
  await carregarCabosDeFabrica();
  const gravados = await todos();
  expect(gravados).toHaveLength(TOTAL);
  expect(new Set(gravados.map(chaveCabo)).size).toBe(TOTAL);
  expect(gravados.some((c) => c.origem === ORIGEM_PADRAO)).toBe(true);
});

test('o id vem da chave: é o mesmo em qualquer aparelho', async () => {
  await carregarCabosDeFabrica();
  const primeiros = (await banco.cabos.toCollection().primaryKeys()).sort();
  await Promise.all(banco.tables.map((t) => t.clear()));
  await carregarCabosDeFabrica();
  expect((await banco.cabos.toCollection().primaryKeys()).sort()).toEqual(primeiros);
});

test('a segunda abertura não grava nada', async () => {
  await carregarCabosDeFabrica();
  const gravar = vi.spyOn(banco.cabos, 'bulkAdd');
  await carregarCabosDeFabrica();
  expect(gravar).not.toHaveBeenCalled();
});

test('duas abas ao mesmo tempo não duplicam', async () => {
  await Promise.all([carregarCabosDeFabrica(), carregarCabosDeFabrica()]);
  expect(await banco.cabos.count()).toBe(TOTAL);
});

test('cabo editado mantém o valor, mesmo numa versão nova dos dados', async () => {
  await carregarCabosDeFabrica();
  const c = await um();
  await salvarCabo({ ...c, r: 123 });
  await esquecerMarca();
  await carregarCabosDeFabrica();
  expect((await porId(c.id))!.r).toBe(123);
  expect(await banco.cabos.count()).toBe(TOTAL);
});

test('cabo excluído não volta, e volta com "restaurar", sem tocar nos editados', async () => {
  await carregarCabosDeFabrica();
  const [excluido, editado] = await todos();
  await excluirCabo(excluido.id);
  await salvarCabo({ ...editado, r: 123 });
  await carregarCabosDeFabrica();
  expect(await porId(excluido.id)).toBeUndefined();
  expect(await restaurarCabosDeFabrica()).toBe(1);
  expect(await porId(excluido.id)).toEqual(excluido);
  expect((await porId(editado.id))!.r).toBe(123);
  expect(await restaurarCabosDeFabrica()).toBe(0);
});

test('restaurar não passa por cima de um cabo de fábrica que mudou de seção', async () => {
  await carregarCabosDeFabrica();
  const c = await um();
  await salvarCabo({ ...c, secao: 999 });
  expect(await restaurarCabosDeFabrica()).toBe(1);
  expect((await porId(c.id))!.secao).toBe(999);
  expect(await banco.cabos.count()).toBe(TOTAL + 1);
});

test('um app mais antigo não recarrega os dados nem baixa a marca', async () => {
  await banco.config.put({ chave: 'cabosDeFabrica', valor: 2 });
  await carregarCabosDeFabrica();
  expect(await banco.cabos.count()).toBe(0);
  await restaurarCabosDeFabrica();
  expect((await banco.config.get('cabosDeFabrica'))!.valor).toBe(2);
});

test('quem espera o carregamento só segue depois da gravação, ou da falha', async () => {
  vi.spyOn(banco.config, 'put').mockRejectedValueOnce(new Error('Sem espaço.'));
  const falho = carregarCabosDeFabrica().catch(() => {});
  await cabosDeFabricaAssentados(); // não rejeita
  await falho;
  const carga = carregarCabosDeFabrica();
  await cabosDeFabricaAssentados();
  expect(await banco.cabos.count()).toBe(TOTAL);
  await carga;
});

test('falhando a gravação, nada fica pela metade e a abertura seguinte tenta de novo', async () => {
  vi.spyOn(banco.config, 'put').mockRejectedValueOnce(new Error('Sem espaço.'));
  await expect(carregarCabosDeFabrica()).rejects.toThrow('Sem espaço.');
  expect(await banco.cabos.count()).toBe(0);
  await carregarCabosDeFabrica();
  expect(await banco.cabos.count()).toBe(TOTAL);
});

test('catálogo já importado das mesmas planilhas não duplica nem muda', async () => {
  const importados = dosCsv();
  await importarCabos(importados);
  await carregarCabosDeFabrica();
  expect(await banco.cabos.count()).toBe(TOTAL);
  expect(await porId(importados[0].id)).toEqual(importados[0]);
});

test.each(['manter-ambos', 'substituir'] as const)('importar um backup da etapa 0 não duplica (%s)', async (modo) => {
  await importarCabos(dosCsv());
  const antigo = await textoDoBackup();
  await Promise.all(banco.tables.map((t) => t.clear()));
  await carregarCabosDeFabrica();
  const arquivo = lerArquivo(antigo);
  if (!arquivo.ok) throw new Error(arquivo.mensagem);
  await importar(arquivo.conteudo, modo);
  expect(await banco.cabos.count()).toBe(TOTAL);
});

test('o backup com os cabos de fábrica é gerado e relido', async () => {
  await carregarCabosDeFabrica();
  expect(lerArquivo(await textoDoBackup()).ok).toBe(true);
});

test('o tipo e a classe sugeridos para a ampacidade valem para cada cabo de fábrica', () => {
  const esperado = (c: Cabo) => {
    if (c.origem.endsWith('corrente contínua')) return null;
    if (c.arranjo === 'cabo bipolar' || c.arranjo === 'cabo tripolar') return 'multipolar';
    return /Superastic|Afumex Green|Corfio BWF|Corfitox/.test(c.origem) ? 'isolado' : 'unipolar';
  };
  const cabos = dosCsv();
  const errados = cabos.filter((c) => sugerirTipo(c) !== esperado(c)
    || (classeDaIsolacao(c.isolacao) === null) !== (esperado(c) === null));
  expect(errados).toEqual([]);
  // A classe segue a isolação: 70 °C para PVC e LSHF/A, 90 °C para HEPR e XLPE.
  expect([...new Set(cabos.map((c) => `${c.isolacao} ${classeDaIsolacao(c.isolacao)}`))].sort())
    .toEqual(['HEPR 90', 'LSHF/A 70', 'PVC 70', 'XLPE 90', 'não se aplica null']);
});
