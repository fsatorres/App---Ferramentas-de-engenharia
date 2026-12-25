import { screen, waitFor, within } from '@testing-library/react';
import { exportarEstudo } from '../estudos/arquivo';
import { banco } from '../estudos/banco';
import { comEmissao, novaEmissao } from '../estudos/emissao';
import type { EstudoQueda } from '../estudos/tipos';
import { entrada, estudo } from '../testes/dados';
import { estudoQuadros } from '../testes/quadros';
import { abrirApp, campo, limparBanco, simularCelular } from '../testes/tela';
import { textoDoBackup } from '../testes/backup';

beforeEach(async () => {
  await limparBanco();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const cenario = (id: string, nome: string) => ({ id, nome, entrada: entrada(), rascunho: null });
const doCelular = (dados: Partial<EstudoQueda> = {}) => estudo({
  cliente: '', art: '', revisao: '00', textos: { objetivo: '', conclusao: '' }, emissoes: [],
  cenarios: [cenario('c1', 'Cenário 1')], alteradoEm: '2026-01-11T12:00:00.000Z', ...dados,
});
// O mesmo estudo depois do trabalho no notebook, com duas revisões emitidas.
function doNotebook(): EstudoQueda {
  let e = doCelular({
    cliente: 'Cliente de exemplo', art: '999', textos: { objetivo: '', conclusao: 'Conclusão do notebook' },
    cenarios: [cenario('c1', 'Cenário 1'), cenario('c2', 'Cenário 2')], alteradoEm: '2026-03-05T12:00:00.000Z',
  });
  for (const revisao of ['00', '01']) e = comEmissao(e, novaEmissao({ ...e, revisao }, revisao, new Date(2026, 2, 5)));
  return { ...e, revisao: '01' };
}
const arquivo = (texto: string) => new File([texto], 'x.fengs.json', { type: 'application/json' });
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

async function importarArquivo(texto: string) {
  const saida = await abrirApp();
  await saida.usuario.upload(campo('Importar arquivo'), arquivo(texto));
  return saida;
}

test('celular → notebook → emitir → celular → substituir → reemitir pede confirmação', async () => {
  await banco.estudos.put(doNotebook());
  const { usuario } = await importarArquivo(exportarEstudo(doCelular()));
  await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Substituir' }));
  await waitFor(() => expect(campo('Cliente').value).toBe(''));
  expect((await banco.estudos.get('estudo-1'))!.emissoes.map((x) => x.revisao)).toEqual(['00', '01']);
  await usuario.click(screen.getByRole('button', { name: 'Gerar Word' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('A revisão 00 já foi emitida. Reemitir substitui o registro dela.');
});

test('o diálogo diz as duas datas, qual é a mais recente e o que há só aqui', async () => {
  await banco.estudos.put(doNotebook());
  await importarArquivo(exportarEstudo(doCelular()));
  const dialogo = await screen.findByRole('dialog');
  expect(dialogo).toHaveTextContent(`neste aparelho, ${quando('2026-03-05T12:00:00.000Z')}`);
  expect(dialogo).toHaveTextContent(`no arquivo, ${quando('2026-01-11T12:00:00.000Z')}`);
  expect(dialogo).toHaveTextContent('O deste aparelho é o mais recente.');
  expect(dialogo).toHaveTextContent('tem revisões emitidas (00, 01): o registro delas é mantido');
  expect(dialogo).toHaveTextContent('tem 2 cenários, e o do arquivo, 1: ao substituir, ficam os do arquivo');
  expect(dialogo).toHaveTextContent('Preenchidos aqui e diferentes no arquivo: cliente, ART, conclusão. Ao substituir, são trocados.');
});

test('com o arquivo mais novo e nada a perder, o diálogo não alarma', async () => {
  await banco.estudos.put(doCelular());
  await importarArquivo(exportarEstudo(doNotebook()));
  const dialogo = await screen.findByRole('dialog');
  expect(dialogo).toHaveTextContent('O do arquivo é o mais recente.');
  expect(dialogo).not.toHaveTextContent(/tem revisões emitidas|Preenchidos aqui|tem 1 cenário/);
});

test('backup: quantos são mais novos aqui e quantos têm revisões emitidas', async () => {
  await banco.estudos.bulkPut([doCelular(), doCelular({ id: 'b' }), doCelular({ id: 'c' })]);
  const texto = await textoDoBackup();
  await banco.estudos.bulkPut([
    doNotebook(), doCelular({ id: 'b', alteradoEm: '2026-04-01T00:00:00.000Z' }),
  ]);
  await importarArquivo(texto);
  const dialogo = await screen.findByRole('dialog');
  expect(dialogo).toHaveTextContent('3 estudos do arquivo já existem neste aparelho.');
  expect(dialogo).toHaveTextContent('Mais recentes aqui do que no arquivo: 2.');
  expect(dialogo).toHaveTextContent('Com revisões emitidas aqui: 1 (o registro delas é mantido).');
});

test('Manter ambos com backup diz quantos idênticos não foram duplicados', async () => {
  await banco.estudos.bulkPut([doCelular(), doCelular({ id: 'b' })]);
  const { usuario } = await importarArquivo(await textoDoBackup());
  await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Manter ambos' }));
  expect(await screen.findByText(
    'Backup importado. 2 estudos idênticos aos deste aparelho não foram duplicados.',
  )).toBeInTheDocument();
  expect(await banco.estudos.count()).toBe(2);
});

test('no celular, Manter ambos com um estudo idêntico avisa e fica na lista', async () => {
  simularCelular();
  await banco.estudos.put(doCelular());
  const { usuario } = await abrirApp();
  await usuario.click(screen.getByRole('button', { name: 'Estudos' }));
  await usuario.upload(campo('Importar arquivo'), arquivo(exportarEstudo(doCelular())));
  await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Manter ambos' }));
  expect(await screen.findByText('O estudo é idêntico ao deste aparelho e não foi duplicado.')).toBeInTheDocument();
  expect(await banco.estudos.count()).toBe(1);
});

describe('Substituir fica desativado quando a troca estragaria o estudo daqui', () => {
  const abrirDialogo = async (texto: string) => {
    const saida = await abrirApp();
    await saida.usuario.upload(await screen.findByLabelText('Importar arquivo'), arquivo(texto));
    return { ...saida, dialogo: await screen.findByRole('dialog') };
  };
  const antigo = { alteradoEm: '2020-01-01T00:00:00.000Z' };

  test.each([
    ['gravado por um app mais novo', { ...doCelular({ id: 'x', nome: 'Daqui', ...antigo }), campoNovo: 1 }, /“Daqui” foi gravado por uma versão mais nova/],
    ['danificado', { ...doCelular({ id: 'x', nome: 'Daqui', ...antigo }), emissoes: null }, /“Daqui” foi gravado .* ou está danificado/],
    ['de outro tipo', estudoQuadros({ id: 'x', nome: 'Daqui', ...antigo }), /“Daqui” deste aparelho é de outro tipo/],
  ])('%s: diz qual e por quê; Manter ambos funciona', async (_, local, motivo) => {
    await banco.estudos.bulkPut([doCelular(), local as never]);
    const { usuario, dialogo } = await abrirDialogo(exportarEstudo(doCelular({ id: 'x', nome: 'Do arquivo' })));
    expect(dialogo).toHaveTextContent(motivo);
    expect(within(dialogo).getByRole('button', { name: 'Substituir' })).toBeDisabled();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Manter ambos' }));
    await waitFor(async () => expect(await banco.estudos.count()).toBe(3));
    expect(await banco.estudos.get('x')).toEqual(local);
  });

  test('num backup, com os outros estudos resumidos', async () => {
    await banco.estudos.bulkPut([doCelular(), doCelular({ id: 'x' })]);
    const texto = await textoDoBackup();
    await banco.estudos.put({ ...doCelular({ id: 'x', nome: 'Daqui', ...antigo }), emissoes: null } as never);
    const { dialogo } = await abrirDialogo(texto);
    expect(dialogo).toHaveTextContent('“Daqui” foi gravado');
    expect(within(dialogo).getByRole('button', { name: 'Substituir' })).toBeDisabled();
  });
});

test('projeto de quadros importado sobre o daqui: resume pelos circuitos e substitui', async () => {
  await banco.estudos.bulkPut([doCelular(), estudoQuadros({ alteradoEm: '2020-01-01T00:00:00.000Z' })]);
  const outro = estudoQuadros({ nome: 'Do arquivo' });
  outro.projeto.circuitos.pop();
  const { usuario } = await importarArquivo(exportarEstudo(outro));
  const dialogo = await screen.findByRole('dialog');
  expect(dialogo).toHaveTextContent('tem 2 circuitos, e o do arquivo, 1: ao substituir, ficam os do arquivo');
  await usuario.click(within(dialogo).getByRole('button', { name: 'Substituir' }));
  expect(await screen.findByRole('heading', { name: 'Do arquivo' })).toBeInTheDocument();
  expect(await banco.estudos.get('quadros-1')).toEqual(outro);
});
