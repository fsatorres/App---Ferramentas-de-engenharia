import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import type { EstudoQuadros } from '../../estudos/tipos';
import { corfio, estudoDeExemplo } from '../../testes/quadros';
import { limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';
import * as arquivos from '../arquivos';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
  vi.spyOn(arquivos, 'baixar').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const gravado = async () => (await banco.estudos.get('exemplo')) as EstudoQuadros;
async function abrir(e = estudoDeExemplo()) {
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  return usuario;
}
const dialogo = () => screen.getByRole('dialog');
async function emitir(usuario: Awaited<ReturnType<typeof abrir>>, descricao: string) {
  await usuario.click(screen.getByRole('button', { name: 'Gerar Word' }));
  const reemitir = screen.queryByRole('button', { name: 'Reemitir' });
  if (reemitir) await usuario.click(reemitir);
  const campo = within(dialogo()).getByLabelText('Descrição da revisão');
  await usuario.clear(campo);
  await usuario.type(campo, descricao);
  const conferi = within(dialogo()).queryByRole('checkbox');
  if (conferi) await usuario.click(conferi);
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Gerar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), { timeout: 10_000 });
}

// O relatório é carregado só ao abrir a aba.
async function abrirAba(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: 'Relatório' }));
  await screen.findByRole('region', { name: 'Relatório' });
}

test('no celular o projeto não tem a aba Relatório', async () => {
  simularCelular();
  await abrir();
  expect(screen.queryByRole('button', { name: 'Relatório' })).not.toBeInTheDocument();
});

test('gera o Word, grava a revisão e a lista; o que muda depois é apontado', async () => {
  const usuario = await abrir();
  await abrirAba(usuario);
  expect(screen.getByText(/Nenhuma revisão emitida/)).toBeInTheDocument();
  await emitir(usuario, 'Emissão inicial');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalledOnce());
  expect(vi.mocked(arquivos.baixar).mock.calls[0][0].name).toBe('Edificação de exemplo_R00.docx');
  expect((await gravado()).emissoes).toMatchObject([{ revisao: '00', descricao: 'Emissão inicial', atende: true, versaoApp: '0.3.1' }]);
  const lista = screen.getByRole('table', { name: 'Revisões emitidas' });
  expect(within(lista).getByRole('cell', { name: 'Emissão inicial' })).toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Mudou desde a última emissão' })).not.toBeInTheDocument();

  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.clear(screen.getByLabelText('Potência, circuito 1'));
  await usuario.type(screen.getByLabelText('Potência, circuito 1'), '60');
  await abrirAba(usuario);
  const mudou = screen.getByRole('list', { name: 'Mudou desde a última emissão' });
  expect(mudou).toHaveTextContent('QDG');
  expect((await gravado()).emissoes).toHaveLength(1);
});

test('a conclusão do usuário é guardada, pede conferência quando os números mudam e não é trocada', async () => {
  const e = estudoDeExemplo();
  e.textos.conclusao = 'Meu texto.';
  const usuario = await abrir(e);
  await abrirAba(usuario);
  expect(screen.getByLabelText('Conclusões')).toHaveValue('Meu texto.');
  await usuario.click(screen.getByRole('button', { name: 'Gerar Word' }));
  expect(within(dialogo()).getByRole('checkbox', { name: /Conferi/ })).not.toBeChecked();
  expect(within(dialogo()).getByRole('button', { name: 'Gerar' })).toBeDisabled();
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
  await usuario.type(screen.getByLabelText('Conclusões'), ' Mais.');
  await waitFor(async () => expect((await gravado()).textos.conclusao).toBe('Meu texto. Mais.'));
});

test('com campo por terminar, emite com pendências e diz isso antes', async () => {
  const e = estudoDeExemplo();
  e.rascunhos = { 'QDG-1': { comprimento: '12,' } };
  const usuario = await abrir(e);
  await abrirAba(usuario);
  expect(screen.getByText(/O documento sai como COM PENDÊNCIAS/)).toBeInTheDocument();
  await emitir(usuario, 'Parcial');
  const [emissao] = (await gravado()).emissoes;
  expect(emissao.atende).toBe(false);
  expect(emissao.resultados.find((r) => r.alvoId === 'QDG-1')).toMatchObject({ secao: 0, atende: false });
});

test('memória completa é uma opção, avisada como longa', async () => {
  const usuario = await abrir();
  await abrirAba(usuario);
  const marca = screen.getByRole('checkbox', { name: /Memória completa/ });
  expect(marca).not.toBeChecked();
  expect(screen.getByText(/o documento fica longo/i)).toBeInTheDocument();
});

test('“Carregando” só aparece na primeira vez que se abre a aba', async () => {
  const usuario = await abrir();
  await abrirAba(usuario);
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  fireEvent.click(screen.getByRole('button', { name: 'Relatório' })); // sem esperar nada
  expect(screen.queryByText('Carregando o relatório…')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Relatório' })).toBeInTheDocument();
});
