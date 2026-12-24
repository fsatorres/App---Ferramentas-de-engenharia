import { fireEvent, screen, waitFor } from '@testing-library/react';
import { banco } from '../estudos/banco';
import { lerPerfil } from '../estudos/estudos';
import { abrirApp, campo, escrever, limparBanco } from '../testes/tela';

beforeEach(async () => {
  await limparBanco();
});

async function abrirConfig() {
  const saida = await abrirApp();
  await saida.usuario.click(screen.getByRole('button', { name: 'Configurações' }));
  await screen.findByLabelText('Escolher imagem');
  return saida;
}
const enviar = (bytes: number[], tipo: string, tamanho = bytes.length) => {
  const dados = new Uint8Array(tamanho);
  dados.set(bytes);
  fireEvent.change(campo('Escolher imagem'), { target: { files: [new File([dados], 'l', { type: tipo })] } });
};
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

test('grava o perfil em config', async () => {
  const { usuario } = await abrirConfig();
  await escrever(usuario, 'Responsável técnico', 'Ana');
  await escrever(usuario, 'Registro profissional', 'CREA 1');
  await waitFor(async () => expect(await lerPerfil()).toEqual({ responsavel: 'Ana', registro: 'CREA 1', logotipo: null }));
  expect(await banco.config.get('perfil')).toBeDefined();
});

test('logotipo: pré-visualiza e remove', async () => {
  const { usuario } = await abrirConfig();
  enviar(PNG, 'image/png');
  const imagem = await screen.findByRole('img', { name: 'Logotipo atual' });
  expect(imagem.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
  await usuario.click(screen.getByRole('button', { name: 'Remover logotipo' }));
  await waitFor(async () => expect((await lerPerfil()).logotipo).toBeNull());
});

test.each([
  ['maior que 1 MB', PNG, 'image/png', 1024 * 1024 + 1, 'O logotipo passa de 1 MB.'],
  ['SVG', [0x3c, 0x73, 0x76, 0x67], 'image/svg+xml', 4, 'Use uma imagem PNG ou JPEG.'],
  ['falso PNG', [0x3c, 0x73, 0x76, 0x67], 'image/png', 4, 'Use uma imagem PNG ou JPEG.'],
])('recusa logotipo %s', async (_, bytes, tipo, tamanho, mensagem) => {
  await abrirConfig();
  enviar(bytes, tipo, tamanho);
  expect(await screen.findByRole('alert')).toHaveTextContent(mensagem);
  expect((await lerPerfil()).logotipo).toBeNull();
});
