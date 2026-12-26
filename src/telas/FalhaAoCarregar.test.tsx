// Uma parte do app que não carrega (publicação no meio, rede) não pode derrubar a tela.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../estudos/banco';
import type { EstudoQuadros } from '../estudos/tipos';
import { corfio, estudoDeExemplo } from '../testes/quadros';
import { abrirApp, campo, escrever, limparBanco, simularTela } from '../testes/tela';
import { App } from './App';
import * as arquivos from './arquivos';

vi.mock('./quadros/RelatorioQuadros', () => {
  throw new Error('Failed to fetch dynamically imported module');
});
vi.mock('./Relatorio', () => {
  throw new Error('Failed to fetch dynamically imported module');
});
vi.mock('./quadros/DetalheTrecho', () => {
  throw new Error('Failed to fetch dynamically imported module');
});
vi.mock('./quadros/JanelaDeColagem', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});
afterEach(() => vi.restoreAllMocks());

test('a aba Relatório que não carrega diz isso, deixa usar o resto e recarrega depois de gravar', async () => {
  const recarregar = vi.spyOn(arquivos, 'recarregar').mockImplementation(() => {});
  await banco.estudos.put(estudoDeExemplo());
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  // O que acabou de ser digitado é gravado antes de recarregar.
  await usuario.type(screen.getByLabelText('Nome do projeto'), ' 2');
  await usuario.click(screen.getByRole('button', { name: 'Relatório' }));
  expect(await screen.findByText(/Não foi possível carregar o relatório/)).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Tentar de novo' }));
  await waitFor(() => expect(recarregar).toHaveBeenCalledOnce());
  expect(((await banco.estudos.get('exemplo')) as EstudoQuadros).nome).toBe('Edificação de exemplo 2');
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  expect(screen.queryByText(/Não foi possível carregar o relatório/)).not.toBeInTheDocument();
  expect(within(screen.getByRole('main')).getAllByRole('button').length).toBeGreaterThan(0);
});

test('na queda de tensão, sem o relatório o cálculo e a gravação continuam, e o botão leva à mensagem', async () => {
  simularTela({ ponteiroFino: true });
  const rolar = vi.fn();
  Element.prototype.scrollIntoView = rolar;
  try {
    const { usuario } = await abrirApp();
    const falha = await screen.findByText(/Não foi possível carregar o relatório/);
    await escrever(usuario, 'Nome do estudo', 'Sem relatório');
    await usuario.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => expect((await banco.estudos.toArray()).map((e) => e.nome)).toEqual(['Sem relatório']));
    expect(campo('Comprimento')).toBeEnabled();
    await usuario.click(screen.getByRole('button', { name: 'Ir para o relatório' }));
    expect(rolar.mock.contexts.at(-1)).toContainElement(falha);
  } finally {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
    vi.unstubAllGlobals();
  }
});

test('a janela de colar que não carrega diz isso, e os circuitos continuam à vista', async () => {
  await banco.estudos.put(estudoDeExemplo());
  const usuario = userEvent.setup();
  render(<App />);
  await usuario.click(within(await screen.findByRole('group', { name: 'Partes do projeto' })).getByRole('button', { name: 'Quadros' }));
  await usuario.click(screen.getByRole('button', { name: 'Colar do Excel' }));
  expect(await screen.findByText(/Não foi possível carregar a janela de colar/)).toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Quadros' })).toBeInTheDocument();
});

test('o detalhe que não carrega diz isso, e a tabela de circuitos continua em uso', async () => {
  await banco.estudos.put(estudoDeExemplo());
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.click(screen.getByRole('button', { name: 'Detalhar circuito 1' }));
  expect(await screen.findByText(/Não foi possível carregar o detalhe/)).toBeInTheDocument();
  expect(screen.getByLabelText('Potência, circuito 1')).toBeEnabled();
});
