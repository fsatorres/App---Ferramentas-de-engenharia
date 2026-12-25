// O gerador do Word também é carregado na hora: se não vier, a tela diz o que fazer.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../estudos/banco';
import { corfio, estudoDeExemplo } from '../testes/quadros';
import { limparBanco } from '../testes/tela';
import { App } from './App';
import * as arquivos from './arquivos';

vi.mock('./gerarRelatorio', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});
afterEach(() => vi.restoreAllMocks());

test('sem o gerador, nada é emitido e se oferece recarregar', async () => {
  const recarregar = vi.spyOn(arquivos, 'recarregar').mockImplementation(() => {});
  await banco.estudos.put(estudoDeExemplo());
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await usuario.click(screen.getByRole('button', { name: 'Relatório' }));
  await usuario.click(await screen.findByRole('button', { name: 'Gerar Word' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Gerar' }));
  expect(await screen.findByText(/Não foi possível carregar o gerador do Word/)).toBeInTheDocument();
  expect((await banco.estudos.get('exemplo'))!.emissoes).toEqual([]);
  await usuario.click(screen.getByRole('button', { name: 'Tentar de novo' }));
  await waitFor(() => expect(recarregar).toHaveBeenCalledOnce());
});
