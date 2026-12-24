import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { exportarBackup } from '../estudos/arquivo';
import { banco } from '../estudos/banco';
import { lerPerfil, salvarPerfil } from '../estudos/estudos';
import { abrirApp, campo, escrever, limparBanco } from '../testes/tela';

beforeEach(async () => {
  await limparBanco();
});
afterEach(() => vi.restoreAllMocks());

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

test('importar backup com Substituir atualiza a tela, e a digitação não devolve o perfil antigo', async () => {
  await salvarPerfil({ responsavel: 'Do arquivo', registro: 'CREA 9', logotipo: null });
  const backup = new File([await exportarBackup()], 'b.fengs.json');
  await salvarPerfil({ responsavel: 'Antigo', registro: 'CREA 1', logotipo: null });
  const { usuario } = await abrirConfig();
  await usuario.upload(campo('Importar arquivo'), backup);
  await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Substituir' }));
  await waitFor(() => expect(campo('Responsável técnico').value).toBe('Do arquivo'));
  await usuario.type(campo('Registro profissional'), '0');
  await waitFor(async () => expect(await lerPerfil())
    .toEqual({ responsavel: 'Do arquivo', registro: 'CREA 90', logotipo: null }));
});

test('cada alteração grava só o seu campo', async () => {
  const { usuario } = await abrirConfig();
  await salvarPerfil({ responsavel: 'De outro lugar', registro: '', logotipo: null });
  await usuario.type(campo('Registro profissional'), '7');
  await waitFor(async () => expect(await lerPerfil())
    .toEqual({ responsavel: 'De outro lugar', registro: '7', logotipo: null }));
});

test('falha ao ler o perfil é mostrada, sem “Carregando…” para sempre', async () => {
  const { usuario } = await abrirApp();
  vi.spyOn(banco.config, 'get').mockRejectedValue(new Error('Banco fechado.'));
  await usuario.click(screen.getByRole('button', { name: 'Configurações' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Banco fechado.');
  expect(screen.queryByText('Carregando…')).not.toBeInTheDocument();
});
