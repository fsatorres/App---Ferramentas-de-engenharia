import { screen, waitFor, within } from '@testing-library/react';
import { banco } from '../estudos/banco';
import { lerDescricoes } from '../estudos/estudos';
import { abrirApp, campo, limparBanco } from '../testes/tela';

beforeEach(async () => { await limparBanco(); });
afterEach(() => vi.restoreAllMocks());

const csv = (linhas: string) => new File([`numero;descricao\r\n${linhas}`], 'd.csv', { type: 'text/csv' });
async function abrir() {
  const saida = await abrirApp();
  await saida.usuario.click(screen.getByRole('button', { name: 'Configurações' }));
  await screen.findByRole('heading', { name: 'Descrições da Tabela 33' });
  return saida;
}

test('importa, diz quantas há, troca e remove com confirmação', async () => {
  const { usuario } = await abrir();
  expect(screen.getByText('Nenhuma descrição carregada: aparece o rótulo curto.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Remover descrições' })).not.toBeInTheDocument();
  await usuario.upload(campo('Importar descrições (CSV)'), csv('7;Texto inventado\r\n3;Outro texto'));
  expect(await screen.findByText('2 descrições carregadas.')).toBeInTheDocument();
  expect(await lerDescricoes()).toEqual({ 7: 'Texto inventado', 3: 'Outro texto' });

  await usuario.click(screen.getByRole('button', { name: 'Remover descrições' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
  expect(await lerDescricoes()).toBeDefined();
  await usuario.click(screen.getByRole('button', { name: 'Remover descrições' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));
  await waitFor(async () => expect(await lerDescricoes()).toBeUndefined());
  expect(await screen.findByText(/Nenhuma descrição carregada/)).toBeInTheDocument();
});

test('arquivo com erro: nada muda, e as linhas são ditas', async () => {
  const { usuario } = await abrir();
  await usuario.upload(campo('Importar descrições (CSV)'), csv('7;Texto inventado'));
  await screen.findByText('1 descrição carregada.');
  await usuario.upload(campo('Importar descrições (CSV)'), csv('3;Bom\r\n99;Ruim\r\n5;'));
  const alerta = await screen.findByRole('alert');
  expect(alerta).toHaveTextContent('Nada foi importado');
  expect(alerta).toHaveTextContent('Linha 3: o número "99"');
  expect(alerta).toHaveTextContent('Linha 4: a descrição do método 5 está vazia');
  expect(await lerDescricoes()).toEqual({ 7: 'Texto inventado' });
});

test('falha ao gravar é mostrada', async () => {
  const { usuario } = await abrir();
  vi.spyOn(banco.config, 'put').mockRejectedValue(new Error('Sem espaço.'));
  await usuario.upload(campo('Importar descrições (CSV)'), csv('7;Texto inventado'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Sem espaço.');
});
