import { screen, waitFor, within } from '@testing-library/react';
import Dexie from 'dexie';
import * as estudos from '../estudos/estudos';
import { abrirApp, campo, escrever, limparBanco } from '../testes/tela';

const versao = vi.hoisted(() => ({ aplicar: vi.fn() }));
vi.mock('./useVersao', () => ({
  useVersao: () => ({
    pronto: false, nova: true, falhou: false, aplicar: versao.aplicar,
    fecharPronto: () => {}, fecharNova: () => {}, fecharFalhou: () => {},
  }),
}));

beforeEach(async () => {
  await limparBanco();
  versao.aplicar.mockReset();
});
afterEach(() => vi.restoreAllMocks());

const atualizar = () => screen.getByRole('button', { name: 'Atualizar' });
const ir = (usuario: Awaited<ReturnType<typeof abrirApp>>['usuario'], tela: string) =>
  usuario.click(screen.getByRole('button', { name: tela }));

test('enquanto grava, o botão mostra "Atualizando…" e fica desativado', async () => {
  const { usuario } = await abrirApp();
  await ir(usuario, 'Configurações');
  let concluir!: () => void;
  vi.spyOn(estudos, 'salvarPerfil').mockImplementation(
    () => Dexie.waitFor(new Promise<void>((ok) => { concluir = ok; }))); // mantém a transação aberta
  await usuario.type(await screen.findByLabelText('Responsável técnico'), 'A');
  await usuario.click(atualizar());
  expect(screen.getByRole('button', { name: 'Atualizando…' })).toBeDisabled();
  expect(versao.aplicar).not.toHaveBeenCalled();
  await waitFor(() => expect(concluir).toBeDefined());
  concluir();
  await waitFor(() => expect(versao.aplicar).toHaveBeenCalledOnce());
});

test('perfil que não gravou é tentado de novo, impede a atualização e continua à vista', async () => {
  const { usuario } = await abrirApp();
  await ir(usuario, 'Configurações');
  const salvar = vi.spyOn(estudos, 'salvarPerfil').mockRejectedValue(new Error('disco cheio'));
  await escrever(usuario, 'Responsável técnico', 'Ana');
  expect(await screen.findByRole('alert')).toHaveTextContent('disco cheio');
  await ir(usuario, 'Cabos'); // sair da tela não pode perder o que se digitou
  const antes = salvar.mock.calls.length;
  await usuario.click(atualizar());
  await waitFor(() => expect(campo('Responsável técnico').value).toBe('Ana'));
  expect(salvar.mock.calls.length).toBeGreaterThan(antes);
  expect(screen.getByRole('alert')).toHaveTextContent('disco cheio');
  expect(versao.aplicar).not.toHaveBeenCalled();
  salvar.mockRestore();
  await usuario.click(atualizar());
  await waitFor(() => expect(versao.aplicar).toHaveBeenCalledOnce());
  expect((await estudos.lerPerfil()).responsavel).toBe('Ana');
});

test('cabo começado: pergunta antes de atualizar, e dá para voltar', async () => {
  const { usuario } = await abrirApp();
  await ir(usuario, 'Cabos');
  await usuario.click(screen.getByRole('button', { name: 'Novo cabo' }));
  await escrever(usuario, 'Nome', 'Cabo pela metade');
  await usuario.click(atualizar());
  const pergunta = await screen.findByRole('dialog', { name: 'Descartar o cabo em edição e atualizar?' });
  await usuario.click(within(pergunta).getByRole('button', { name: 'Cancelar' }));
  expect(campo('Nome').value).toBe('Cabo pela metade');
  expect(versao.aplicar).not.toHaveBeenCalled();
  await usuario.click(atualizar());
  await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Descartar' }));
  await waitFor(() => expect(versao.aplicar).toHaveBeenCalledOnce());
});

test('formulário de cabo só aberto não gera pergunta', async () => {
  const { usuario } = await abrirApp();
  await ir(usuario, 'Cabos');
  await usuario.click(screen.getByRole('button', { name: 'Novo cabo' }));
  await usuario.click(atualizar());
  await waitFor(() => expect(versao.aplicar).toHaveBeenCalledOnce());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
