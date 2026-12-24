import { screen, waitFor, within } from '@testing-library/react';
import { banco } from '../estudos/banco';
import type { Estudo } from '../estudos/tipos';
import * as estudos from '../estudos/estudos';
import * as grafico from '../relatorio/grafico';
import * as modelo from '../relatorio/modelo';
import { entrada, estudo } from '../testes/dados';
import { abrirApp, campo, limparBanco, simularCelular } from '../testes/tela';
import * as arquivos from './arquivos';

// jsdom não desenha: o PNG do gráfico é substituído.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGP4z8AARwzIHAAv2Af5/xqk1gAAAABJRU5ErkJggg==';

beforeEach(async () => {
  await limparBanco();
  vi.spyOn(grafico, 'svgParaPng').mockResolvedValue(Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0)));
  vi.spyOn(arquivos, 'baixar').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const guardar = (dados: Partial<Estudo> = {}) => banco.estudos.put(estudo({
  cenarios: [{ id: 'c1', nome: 'Alimentador', entrada: entrada(), rascunho: null }],
  textos: { objetivo: '', conclusao: '' }, revisao: '00', emissoes: [], ...dados,
}));
const um = async () => (await banco.estudos.toArray())[0];
const gerarWord = () => screen.getByRole('button', { name: 'Gerar Word' });
const dialogo = () => screen.getByRole('dialog');

async function emitir(usuario: Awaited<ReturnType<typeof abrirApp>>['usuario'], descricao: string) {
  if (descricao) await usuario.type(within(dialogo()).getByLabelText('Descrição da revisão'), descricao);
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Gerar' }));
}

test('no celular não há relatório', async () => {
  simularCelular();
  await guardar();
  await abrirApp();
  expect(screen.queryByRole('button', { name: 'Gerar Word' })).not.toBeInTheDocument();
});

test('pede a descrição, grava a emissão e só então baixa o arquivo', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  const noBancoAoBaixar: number[] = [];
  const baixar = vi.mocked(arquivos.baixar).mockImplementation(() => {
    void um().then((e) => noBancoAoBaixar.push(e.emissoes.length));
  });
  await usuario.click(gerarWord());
  await emitir(usuario, 'Emissão inicial');
  await waitFor(() => expect(baixar).toHaveBeenCalledOnce());
  expect(baixar.mock.calls[0][0].name).toBe('Alimentador QGBT_R00.docx');
  await waitFor(() => expect(noBancoAoBaixar).toEqual([1]));
  const salvo = await um();
  expect(salvo.emissoes).toMatchObject([{ revisao: '00', descricao: 'Emissão inicial', versaoApp: '0.1.0' }]);
  expect(salvo.emissoes[0].resultados[0].quedaPct).toBeCloseTo(1.85, 2);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('cancelar a descrição não grava nem baixa', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
  expect((await um()).emissoes).toEqual([]);
  expect(arquivos.baixar).not.toHaveBeenCalled();
});

test('cenário incompleto bloqueia com aviso que o nomeia', async () => {
  await guardar({ cenarios: [
    { id: 'c1', nome: 'Alimentador', entrada: entrada(), rascunho: null },
    { id: 'c2', nome: 'Bomba 2', entrada: null, rascunho: { tensao: '380' } },
  ] });
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  expect(screen.getByRole('alert')).toHaveTextContent('Bomba 2');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test.each([
  ['a geração', () => vi.spyOn(modelo, 'gerarWord').mockRejectedValue(new Error('falhou de propósito'))],
  ['a gravação', () => vi.spyOn(estudos, 'salvarEstudo').mockRejectedValue(new Error('falhou de propósito'))],
])('se %s falha, nada é gravado nem baixado e o erro fica na tela', async (_, falhar) => {
  await guardar();
  const { usuario } = await abrirApp();
  const falha = falhar();
  await usuario.click(gerarWord());
  await emitir(usuario, 'Inicial');
  expect(await screen.findByRole('alert')).toHaveTextContent('falhou de propósito');
  expect((await um()).emissoes).toEqual([]);
  expect(arquivos.baixar).not.toHaveBeenCalled();
  // Uma alteração posterior não grava a emissão que não houve.
  falha.mockRestore();
  await usuario.type(campo('Comprimento'), '0');
  await new Promise((r) => setTimeout(r, 700));
  expect((await um()).emissoes).toEqual([]);
});

test('reemitir a mesma revisão pede confirmação e substitui o registro', async () => {
  await guardar({ emissoes: [{ revisao: '00', data: '2026-01-10', descricao: 'Antiga', versaoApp: '0', resultados: [] }] });
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  expect(dialogo()).toHaveTextContent('revisão 00 já foi emitida');
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
  expect((await um()).emissoes[0].descricao).toBe('Antiga');

  await usuario.click(gerarWord());
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Reemitir' }));
  const descricao = within(dialogo()).getByLabelText<HTMLInputElement>('Descrição da revisão');
  expect(descricao.value).toBe('Antiga');
  await usuario.clear(descricao);
  await emitir(usuario, 'Nova');
  await waitFor(async () => expect((await um()).emissoes.map((x) => x.descricao)).toEqual(['Nova']));
});

test('sugere a próxima revisão sem mudar sozinho', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  await emitir(usuario, 'Inicial');
  const sugestao = await screen.findByRole('button', { name: 'Passar para a revisão 01' });
  expect((await um()).revisao).toBe('00');
  await usuario.click(sugestao);
  await waitFor(async () => expect((await um()).revisao).toBe('01'));
  expect((await um()).emissoes).toHaveLength(1);
});

test('a alteração ainda não gravada entra no relatório, e o salvamento automático não apaga a emissão', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  const gerar = vi.spyOn(modelo, 'gerarWord');
  await usuario.clear(campo('Comprimento'));
  await usuario.type(campo('Comprimento'), '120');
  await usuario.click(gerarWord());
  await emitir(usuario, 'Inicial');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
  expect(gerar.mock.calls[0][0].dados[0].linhas).toContainEqual(['Comprimento', '120 m']);
  await usuario.type(campo('Comprimento'), '{backspace}');
  await new Promise((r) => setTimeout(r, 700));
  const salvo = await um();
  expect(salvo.cenarios[0].entrada?.comprimento).toBe(12);
  expect(salvo.emissoes).toHaveLength(1);
});

test('textos vazios mostram o rascunho; o que o usuário escreve é guardado e não é substituído', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  expect(campo('Objetivo').value).toBe('');
  expect(screen.getByText(/No cenário Alimentador, a queda de tensão calculada é de 1,85%/)).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Editar o rascunho da conclusão' }));
  expect(campo('Conclusões').value).toContain('é de 1,85%');
  await usuario.clear(campo('Conclusões'));
  await usuario.type(campo('Conclusões'), 'Minha conclusão');
  await usuario.clear(campo('Comprimento'));
  await usuario.type(campo('Comprimento'), '90');
  expect(campo('Conclusões').value).toBe('Minha conclusão');
  await waitFor(async () => expect((await um()).textos.conclusao).toBe('Minha conclusão'));
});
