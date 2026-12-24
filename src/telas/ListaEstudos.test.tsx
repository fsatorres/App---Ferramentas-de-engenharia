import { screen, waitFor, within } from '@testing-library/react';
import { exportarEstudo } from '../estudos/arquivo';
import { banco } from '../estudos/banco';
import type { Estudo } from '../estudos/tipos';
import { entrada, estudo } from '../testes/dados';
import { abrirApp, campo, escrever, limparBanco } from '../testes/tela';

let baixados: string[];
beforeEach(async () => {
  await limparBanco();
  baixados = [];
  URL.createObjectURL = () => 'blob:teste';
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    baixados.push(this.download);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'canShare');
});

const valido = (dados: Partial<Estudo> = {}) =>
  estudo({ cenarios: [{ id: 'c1', nome: 'Cenário 1', entrada: entrada(), rascunho: null }], emissoes: [], ...dados });
const arquivo = (e: Estudo) => new File([exportarEstudo(e)], 'x.fengs.json', { type: 'application/json' });
const antigo = () => valido({ criadoEm: '2020-01-01T00:00:00.000Z' });
const ultimoBackup = () => banco.config.get('ultimoBackup');

function compartilhar(acao: () => Promise<void>) {
  const share = vi.fn(acao);
  Object.assign(navigator, { share, canShare: () => true });
  return share;
}

test('Enviar baixa o arquivo quando não há compartilhamento', async () => {
  await banco.estudos.put(valido({ nome: 'Obra: A/B' }));
  const { usuario } = await abrirApp();
  await usuario.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(baixados).toEqual(['Obra- A-B.fengs.json']));
});

test('lembrete de backup; só registra depois de entregar', async () => {
  await banco.estudos.put(antigo());
  const share = compartilhar(() => Promise.reject(new DOMException('cancelado', 'AbortError')));
  const { usuario } = await abrirApp();
  expect(await screen.findByText(/mais de 30 dias sem backup/i)).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Fazer backup agora' }));
  await waitFor(() => expect(share).toHaveBeenCalled());
  expect(await ultimoBackup()).toBeUndefined();
  expect(baixados).toEqual([]);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();

  share.mockImplementation(() => Promise.resolve());
  await usuario.click(screen.getByRole('button', { name: 'Fazer backup agora' }));
  await waitFor(async () => expect(await ultimoBackup()).toBeDefined());
  await waitFor(() => expect(screen.queryByText(/mais de 30 dias sem backup/i)).not.toBeInTheDocument());
});

test('importar sem conflito grava direto', async () => {
  const { usuario } = await abrirApp();
  await usuario.upload(campo('Importar arquivo'), arquivo(valido({ nome: 'De fora' })));
  await waitFor(() => expect(campo('Nome do estudo').value).toBe('De fora'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('arquivo inválido é recusado sem alterar nada', async () => {
  const { usuario } = await abrirApp();
  await usuario.upload(campo('Importar arquivo'), new File(['oi'], 'x.fengs.json'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Este não é um arquivo deste app.');
  expect(await banco.estudos.count()).toBe(0);
});

describe('conflito', () => {
  async function importarSobreAberto() {
    await banco.estudos.put(valido({ nome: 'Local' }));
    const { usuario } = await abrirApp();
    await escrever(usuario, 'Comprimento', '75'); // pendente no salvamento automático
    await usuario.upload(campo('Importar arquivo'), arquivo(valido({ nome: 'Do arquivo' })));
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent(/Substituir/);
    expect(dialogo).toHaveTextContent(/Manter ambos/);
    expect((await banco.estudos.get('estudo-1'))!.nome).toBe('Local'); // nada gravado antes da resposta
    return { usuario, dialogo };
  }

  test('Substituir troca o estudo aberto, e a edição pendente não volta por cima', async () => {
    const { usuario, dialogo } = await importarSobreAberto();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Substituir' }));
    await waitFor(() => expect(campo('Nome do estudo').value).toBe('Do arquivo'));
    await new Promise((fim) => setTimeout(fim, 700));
    expect((await banco.estudos.get('estudo-1'))!.nome).toBe('Do arquivo');
    expect(campo('Comprimento').value).toBe('60');
  });

  test('Manter ambos preserva o local com a edição', async () => {
    const { usuario, dialogo } = await importarSobreAberto();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Manter ambos' }));
    await waitFor(async () => expect(await banco.estudos.count()).toBe(2));
    expect((await banco.estudos.get('estudo-1'))!.cenarios[0].entrada!.comprimento).toBe(75);
  });

  test('Cancelar não grava', async () => {
    const { usuario, dialogo } = await importarSobreAberto();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(await banco.estudos.count()).toBe(1);
    expect((await banco.estudos.get('estudo-1'))!.nome).toBe('Local');
  });
});
