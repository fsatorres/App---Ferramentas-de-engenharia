import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import { banco } from '../estudos/banco';
import { exportarEstudo } from '../estudos/arquivo';
import { marcaDe } from '../estudos/estudos';
import type { Estudo } from '../estudos/tipos';
import { comoQueda, entrada, estudo } from '../testes/dados';
import { estudoQuadros } from '../testes/quadros';
import { abrirApp, campo, escrever, limparBanco } from '../testes/tela';
import { useEstudoAberto } from './useEstudoAberto';

beforeEach(limparBanco);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const queda = (dados = {}) => estudo({ cenarios: [{ id: 'c1', nome: 'Cenário 1', entrada: entrada(), rascunho: null }], emissoes: [], ...dados });

// Cada montagem é uma janela, com a sua memória; o banco é um só.
async function janela() {
  const { result, unmount } = renderHook(() => useEstudoAberto());
  await waitFor(() => expect(result.current.estudo).toBeDefined());
  return { tela: result, fechar: unmount };
}
type Janela = Awaited<ReturnType<typeof janela>>;
const mudar = async ({ tela }: Janela, meta: { nome?: string; cliente?: string }) => {
  act(() => tela.current.mudarMeta(meta));
  await act(async () => tela.current.salvamento.descarregar());
};
const falhas = ({ tela }: Janela) => tela.current.salvamento.falhas;
const gravado = (id: string) => banco.estudos.get(id);

describe.each<[string, () => Estudo]>([['queda de tensão', () => queda()], ['quadros', () => estudoQuadros()]])('%s em duas janelas', (_, criar) => {
  const id = criar().id;
  let a: Janela;
  let b: Janela;
  beforeEach(async () => {
    await banco.estudos.put(criar());
    [a, b] = [await janela(), await janela()];
  });

  test('a segunda gravação não passa por cima da primeira, e a edição fica na tela', async () => {
    await mudar(a, { cliente: 'De A' });
    await mudar(b, { nome: 'De B' });
    await mudar(b, { nome: 'De B, mais' });
    expect(await gravado(id)).toMatchObject({ nome: criar().nome, cliente: 'De A' });
    expect(b.tela.current.estudo!.nome).toBe('De B, mais');
    expect(b.tela.current.salvamento.situacao).toBe('Não salvo');
    expect(falhas(b)).toMatchObject([{ id, nome: 'De B, mais', acao: 'conflito', mensagem: expect.stringMatching(/outra janela/) }]);
    // Quem gravou primeiro segue gravando, sem aviso.
    await mudar(a, { cliente: 'De A, mais' });
    expect(await gravado(id)).toMatchObject({ cliente: 'De A, mais' });
    expect(falhas(a)).toEqual([]);
  });

  test('gravações no mesmo milissegundo também se distinguem', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-07-01T10:00:00.000Z') });
    await mudar(a, { cliente: 'De A' });
    await mudar(b, { nome: 'De B' });
    await mudar(b, { nome: 'De B, mais' });
    expect(await gravado(id)).toMatchObject({ nome: criar().nome, cliente: 'De A' });
    expect(falhas(b)).toHaveLength(1);
  });

  test('guardar a minha como cópia: ficam os dois, e a tela segue na cópia', async () => {
    await mudar(a, { cliente: 'De A' });
    await mudar(b, { nome: 'De B' });
    await act(async () => b.tela.current.guardarComoCopia(id));
    const copia = b.tela.current.estudo!;
    expect(copia.id).not.toBe(id);
    expect(copia.nome).toBe('De B (cópia)');
    await mudar(b, { cliente: 'Na cópia' });
    expect(await gravado(copia.id)).toMatchObject({ nome: 'De B (cópia)', cliente: 'Na cópia' });
    expect(await gravado(id)).toMatchObject({ nome: criar().nome, cliente: 'De A' });
    expect(await banco.estudos.count()).toBe(2);
    expect(falhas(b)).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  test('se a cópia não puder ser gravada, a edição continua à mão', async () => {
    await mudar(a, { cliente: 'De A' });
    await mudar(b, { nome: 'De B' });
    vi.spyOn(banco.estudos, 'put').mockRejectedValue(new Error('disco cheio'));
    await expect(act(async () => b.tela.current.guardarComoCopia(id))).rejects.toThrow('disco cheio');
    expect(b.tela.current.estudo).toMatchObject({ id, nome: 'De B' });
    expect(falhas(b)).toMatchObject([{ acao: 'conflito' }]);
    expect(localStorage.length).toBe(1);
  });

  test('abrir a versão salva: a tela passa a ser a do banco e volta a gravar', async () => {
    await mudar(a, { cliente: 'De A' });
    await mudar(b, { nome: 'De B' });
    await act(async () => b.tela.current.abrirSalva(id));
    expect(b.tela.current.estudo).toMatchObject({ nome: criar().nome, cliente: 'De A' });
    expect(falhas(b)).toEqual([]);
    expect(localStorage.length).toBe(0);
    await mudar(b, { nome: 'De B' });
    expect(await gravado(id)).toMatchObject({ nome: 'De B', cliente: 'De A' });
    expect(falhas(b)).toEqual([]);
  });

  test('trocar de estudo e voltar não perde a edição em conflito', async () => {
    await mudar(a, { cliente: 'De A' });
    await mudar(b, { nome: 'De B' });
    await act(async () => b.tela.current.novo());
    await act(async () => b.tela.current.abrir(id));
    expect(b.tela.current.estudo!.nome).toBe('De B');
    await mudar(b, { nome: 'De B, mais' });
    expect(await gravado(id)).toMatchObject({ cliente: 'De A', nome: criar().nome });
  });

  test('a emissão não grava por cima, nem fica registrada', async () => {
    await mudar(a, { cliente: 'De A' });
    const emissao = { revisao: '01', data: '2026-07-01', descricao: '', versaoApp: '0', resultados: [], atende: true, demandaKva: 0 };
    await expect(act(async () => b.tela.current.gravarEmissao(id, emissao))).rejects.toThrow(/outra janela/);
    expect(await gravado(id)).toMatchObject({ cliente: 'De A' });
    expect((await gravado(id))!.emissoes.some((x) => x.revisao === '01')).toBe(false);
    expect(b.tela.current.estudo!.emissoes.some((x) => x.revisao === '01')).toBe(false);
  });

  test('as duas janelas caem com edições por gravar: nenhuma se perde na abertura seguinte', async () => {
    await mudar(a, { cliente: 'De A' });
    await mudar(b, { nome: 'De B' }); // em conflito
    b.fechar();
    a.fechar();
    const c = await janela();
    expect(await gravado(id)).toMatchObject({ cliente: 'De A', nome: criar().nome });
    expect(falhas(c)).toMatchObject([{ id, nome: 'De B', acao: 'conflito' }]);
    await act(async () => c.tela.current.guardarComoCopia(id));
    expect((await banco.estudos.toArray()).map((e) => e.nome).sort()).toEqual([criar().nome, 'De B (cópia)'].sort());
    expect(localStorage.length).toBe(0);
  });

  test('o que só repete o conteúdo gravado não é conflito', async () => {
    await mudar(a, { cliente: 'Igual' });
    await mudar(b, { cliente: 'Igual' });
    await mudar(b, { cliente: 'Outro' });
    expect(falhas(b)).toEqual([]);
    expect(await gravado(id)).toMatchObject({ cliente: 'Outro' });
  });

  test('excluído na outra janela: a edição daqui grava-o de novo', async () => {
    await act(async () => a.tela.current.excluir(id));
    await mudar(b, { nome: 'De B' });
    expect(await gravado(id)).toMatchObject({ nome: 'De B' });
    expect(falhas(b)).toEqual([]);
  });
});

describe('uma janela só: sem alarme falso', () => {
  test('gravações seguidas, sem esperar uma pela outra', async () => {
    await banco.estudos.put(queda());
    const a = await janela();
    const esperas: Promise<void>[] = [];
    act(() => {
      for (let i = 0; i < 30; i++) {
        a.tela.current.mudarMeta({ nome: `Nome ${i}` });
        esperas.push(a.tela.current.salvamento.descarregar());
      }
    });
    await act(async () => { await Promise.all(esperas); });
    expect(falhas(a)).toEqual([]);
    expect(await gravado('estudo-1')).toMatchObject({ nome: 'Nome 29' });
  });

  test('depois de uma gravação que falhou, a seguinte entra', async () => {
    await banco.estudos.put(queda());
    const a = await janela();
    const falha = vi.spyOn(banco.estudos, 'put').mockRejectedValueOnce(new Error('disco cheio'));
    await mudar(a, { nome: 'Um' });
    expect(falhas(a)).toHaveLength(1);
    falha.mockRestore();
    await mudar(a, { nome: 'Dois' });
    expect(falhas(a)).toEqual([]);
    expect(await gravado('estudo-1')).toMatchObject({ nome: 'Dois' });
  });

  test('emissão com edição no meio, e estudo novo', async () => {
    const a = await janela();
    await mudar(a, { nome: 'Novo' });
    const { id } = a.tela.current.estudo!;
    const emissao = { revisao: '00', data: '2026-07-01', descricao: '', versaoApp: '0', resultados: [] };
    await act(async () => {
      const gravando = a.tela.current.gravarEmissao(id, emissao);
      a.tela.current.mudarMeta({ cliente: 'Durante' });
      await gravando;
    });
    await mudar(a, { nome: 'Depois' });
    expect(falhas(a)).toEqual([]);
    expect(await gravado(id)).toMatchObject({ nome: 'Depois', cliente: 'Durante', emissoes: [{ revisao: '00' }] });
  });

  test('importar por cima do estudo aberto e continuar editando', async () => {
    await banco.estudos.put(queda({ nome: 'Atual' }));
    const { usuario } = await abrirApp();
    await escrever(usuario, 'Comprimento', '75');
    const arquivo = new File([exportarEstudo(queda({ nome: 'Do arquivo' }))], 'e.json');
    await usuario.upload(screen.getByLabelText('Importar arquivo'), arquivo);
    await usuario.click(await screen.findByRole('button', { name: 'Substituir' }));
    await waitFor(() => expect(campo('Nome do estudo').value).toBe('Do arquivo'));
    await escrever(usuario, 'Comprimento', '33');
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(comoQueda(await gravado('estudo-1')).cenarios[0].entrada!.comprimento).toBe(33);
  });

  test('a página cai com uma gravação em andamento e outra por fazer: a última é recuperada', async () => {
    await banco.estudos.put(queda());
    const a = await janela();
    act(() => a.tela.current.mudarMeta({ nome: 'Em andamento' }));
    let gravando!: Promise<void>;
    act(() => { gravando = a.tela.current.salvamento.descarregar(); });
    act(() => a.tela.current.mudarMeta({ nome: 'Última' }));
    await act(async () => gravando);
    vi.spyOn(banco.estudos, 'put').mockReturnValue(new Promise(() => {}) as never);
    a.fechar();
    vi.restoreAllMocks();
    const b = await janela();
    await waitFor(async () => expect(await gravado('estudo-1')).toMatchObject({ nome: 'Última' }));
    expect(falhas(b)).toEqual([]);
    expect(localStorage.length).toBe(0);
  });
});

test('na tela: o aviso nomeia o estudo, e abrir a versão salva diz antes o que se perde', async () => {
  await banco.estudos.put(queda({ nome: 'Atual' }));
  const { usuario } = await abrirApp();
  await banco.estudos.put(queda({ nome: 'Da outra janela', alteradoEm: new Date().toISOString() }));
  await escrever(usuario, 'Comprimento', '75');
  const alerta = await screen.findByRole('alert');
  expect(alerta).toHaveTextContent(/“Atual”.*outra janela/);
  await usuario.click(within(alerta).getByRole('button', { name: 'Abrir a versão salva' }));
  const dialogo = screen.getByRole('dialog');
  expect(dialogo).toHaveTextContent(/perde.*nome.*cenários/i);
  await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
  expect(campo('Comprimento').value).toBe('75');
  await usuario.click(within(alerta).getByRole('button', { name: 'Guardar a minha como cópia' }));
  await waitFor(() => expect(campo('Nome do estudo').value).toBe('Atual (cópia)'));
  expect(campo('Comprimento').value).toBe('75');
  expect((await banco.estudos.toArray()).map((e) => e.nome).sort()).toEqual(['Atual (cópia)', 'Da outra janela']);
});

describe('edições deixadas por outras janelas', () => {
  const PREFIXO = 'ferramentas-eng:pendente:estudo-1:';
  const deixar = (nome: string, quando: string, vistas?: string[]) =>
    localStorage.setItem(PREFIXO + nome, JSON.stringify({ quando, estudo: queda({ nome }), ...(vistas && { vistas }) }));

  test('gravar nesta janela não apaga a edição guardada por outra', async () => {
    await banco.estudos.put(queda());
    const a = await janela();
    deixar('Da outra', '2026-07-01T10:00:00.000Z', []);
    await mudar(a, { nome: 'Daqui' });
    expect(Object.keys(localStorage)).toEqual([`${PREFIXO}Da outra`]);
  });

  test('duas que caíram juntas: a mais nova segue no estudo e a outra vira cópia', async () => {
    const base = queda({ nome: 'Base' });
    await banco.estudos.put(base);
    deixar('Antiga', '2026-07-01T10:00:00.000Z', [marcaDe(base)]);
    deixar('Nova', '2026-07-01T10:00:05.000Z', [marcaDe(base)]);
    const a = await janela();
    expect((await banco.estudos.toArray()).map((e) => e.nome).sort()).toEqual(['Antiga (edição recuperada)', 'Nova']);
    expect(falhas(a)).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  test('a edição que partiu de uma versão que já não é a do banco não passa por cima, mesmo sendo mais nova', async () => {
    await banco.estudos.put(queda({ nome: 'Da outra janela' }));
    deixar('Minha', '2099-07-01T10:00:00.000Z', [marcaDe(queda({ nome: 'Base' }))]);
    const a = await janela();
    expect(await gravado('estudo-1')).toMatchObject({ nome: 'Da outra janela' });
    expect(falhas(a)).toMatchObject([{ nome: 'Minha', acao: 'conflito' }]);
    expect(localStorage.length).toBe(1);
  });
});
