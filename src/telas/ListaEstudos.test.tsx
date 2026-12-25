import { render, screen, waitFor, within } from '@testing-library/react';
import { exportarEstudo } from '../estudos/arquivo';
import { banco } from '../estudos/banco';
import type { EstudoQueda } from '../estudos/tipos';
import { comoQueda, entrada, estudo } from '../testes/dados';
import { estudoQuadros } from '../testes/quadros';
import { abrirApp, campo, escrever, limparBanco } from '../testes/tela';
import { App } from './App';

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

const valido = (dados: Partial<EstudoQueda> = {}) =>
  estudo({ cenarios: [{ id: 'c1', nome: 'Cenário 1', entrada: entrada(), rascunho: null }], emissoes: [], ...dados });
const arquivo = (e: EstudoQueda) => new File([exportarEstudo(e)], 'x.fengs.json', { type: 'application/json' });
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
    expect(comoQueda(await banco.estudos.get('estudo-1')).cenarios[0].entrada!.comprimento).toBe(75);
  });

  test('Cancelar não grava', async () => {
    const { usuario, dialogo } = await importarSobreAberto();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(await banco.estudos.count()).toBe(1);
    expect((await banco.estudos.get('estudo-1'))!.nome).toBe('Local');
  });
});

describe('mensagem de falha na importação', () => {
  test('quando a gravação falha, diz que nada foi alterado', async () => {
    const { usuario } = await abrirApp();
    vi.spyOn(banco.estudos, 'bulkPut').mockRejectedValue(new Error('Sem espaço.'));
    await usuario.upload(campo('Importar arquivo'), arquivo(valido()));
    expect(await screen.findByRole('alert')).toHaveTextContent('nada foi alterado');
  });

  test('quando o erro vem depois de gravar, não diz isso', async () => {
    const { usuario } = await abrirApp();
    const original = banco.estudos.toCollection.bind(banco.estudos);
    let chamadas = 0;
    // 1ª: antes de importar; 2ª: depois de gravado.
    vi.spyOn(banco.estudos, 'toCollection').mockImplementation(() => {
      if (++chamadas === 2) throw new Error('Leitura falhou.');
      return original();
    });
    await usuario.upload(campo('Importar arquivo'), arquivo(valido()));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Leitura falhou.');
    expect(alerta).not.toHaveTextContent('nada foi alterado');
    expect(await banco.estudos.count()).toBe(1);
  });
});

test('o diálogo prende o foco e fecha com Esc', async () => {
  await banco.estudos.put(valido({ nome: 'Atual' }));
  const { usuario } = await abrirApp();
  await usuario.click(await screen.findByRole('button', { name: /^Excluir Atual/ }));
  const dialogo = screen.getByRole('dialog');
  for (let i = 0; i < 4; i++) {
    await usuario.tab();
    expect(dialogo).toContainElement(document.activeElement as HTMLElement);
  }
  await usuario.tab({ shift: true });
  expect(dialogo).toContainElement(document.activeElement as HTMLElement);
  (document.activeElement as HTMLElement).blur(); // clique fora
  await usuario.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

describe('lista grande', () => {
  const muitos = () => banco.estudos.bulkPut([
    ...Array.from({ length: 30 }, (_, i) => valido({ id: `e${i}`, nome: `Estudo ${i}`, cliente: '' })),
    valido({ id: 'sj', nome: 'Alimentação', cliente: 'São João Ltda' }),
  ]);
  const antes = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  test('as ações ficam acima da lista', async () => {
    await muitos();
    await abrirApp();
    const primeiro = (await screen.findAllByRole('button', { name: /^Abrir / }))[0];
    for (const acao of [
      screen.getByRole('button', { name: 'Novo estudo' }), campo('Importar arquivo'),
      screen.getByRole('button', { name: 'Fazer backup' }), campo('Filtrar por nome ou cliente'),
    ]) expect(antes(acao, primeiro)).toBe(true);
  });

  test('filtra por nome ou cliente sem ligar para caixa e acentos, e diz quando não acha', async () => {
    await muitos();
    const { usuario } = await abrirApp();
    await screen.findAllByRole('button', { name: /^Abrir / });
    const abrir = () => screen.queryAllByRole('button', { name: /^Abrir / }).map((b) => b.getAttribute('aria-label'));
    for (const busca of ['ALIMENTACAO', 'sao joao', '  São  João ']) {
      await escrever(usuario, 'Filtrar por nome ou cliente', busca);
      expect(abrir()).toEqual(['Abrir Alimentação, São João Ltda']);
    }
    await escrever(usuario, 'Filtrar por nome ou cliente', 'nada disso');
    expect(abrir()).toEqual([]);
    expect(screen.getByText('Nenhum estudo com “nada disso” no nome ou no cliente.')).toBeInTheDocument();
    await escrever(usuario, 'Filtrar por nome ou cliente', '');
    expect(abrir()).toHaveLength(31);
  });
});

describe('backup com algo por gravar', () => {
  const recusado = async () => {
    expect(await screen.findByText(/O backup não foi feito/)).toBeInTheDocument();
    expect(baixados).toEqual([]);
    expect(await ultimoBackup()).toBeUndefined();
  };

  test('estudo que não salva: não faz o backup; depois de resolvido, faz com a edição', async () => {
    await banco.estudos.put(valido());
    const { usuario } = await abrirApp();
    const gravar = vi.spyOn(banco.estudos, 'put').mockRejectedValue(new Error('Sem espaço.'));
    await escrever(usuario, 'Comprimento', '75');
    await usuario.click(screen.getByRole('button', { name: 'Fazer backup' }));
    await recusado();
    expect(screen.getByText(/O backup não foi feito/)).toHaveTextContent('estudo');
    gravar.mockRestore();
    await usuario.click(screen.getByRole('button', { name: 'Fazer backup' }));
    await waitFor(async () => expect(await ultimoBackup()).toBeDefined());
    expect(screen.queryByText(/O backup não foi feito/)).not.toBeInTheDocument();
    expect(comoQueda(await banco.estudos.get('estudo-1')).cenarios[0].entrada!.comprimento).toBe(75);
  });

  test('perfil que não salva: também não faz o backup', async () => {
    await banco.estudos.put(valido());
    const { usuario } = await abrirApp();
    vi.spyOn(banco.config, 'put').mockRejectedValue(new Error('Sem espaço.'));
    await usuario.click(screen.getByRole('button', { name: 'Configurações' }));
    await usuario.type(await screen.findByLabelText('Responsável técnico'), 'A');
    await usuario.click(screen.getByRole('button', { name: 'Fazer backup' }));
    await recusado();
    expect(screen.getByText(/O backup não foi feito/)).toHaveTextContent('perfil');
  });
});

describe('quando o arquivo é baixado', () => {
  const ENVIO = 'Arquivo baixado. Procure em Downloads e envie-o ao outro aparelho.';
  const COPIA = 'Backup baixado. Procure em Downloads e guarde-o fora deste aparelho.';

  test('Enviar e o backup dizem onde procurar; o aviso fecha', async () => {
    await banco.estudos.put(valido());
    const { usuario } = await abrirApp();
    await usuario.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText(ENVIO)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Fazer backup' }));
    expect(await screen.findByText(COPIA)).toBeInTheDocument();
    expect(screen.queryByText(ENVIO)).not.toBeInTheDocument();
    await usuario.click(within(screen.getByText(COPIA).parentElement!).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByText(COPIA)).not.toBeInTheDocument();
  });

  test('compartilhado pelo aparelho, não há o que procurar', async () => {
    await banco.estudos.put(valido());
    const share = compartilhar(() => Promise.resolve());
    const { usuario } = await abrirApp();
    await usuario.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(screen.queryByText(ENVIO)).not.toBeInTheDocument();
  });
});

describe('backup com um estudo que este app não lê', () => {
  const ilegivel = () => ({ ...valido({ id: 'novo', nome: 'Do app novo', alteradoEm: '2020-01-01T00:00:00.000Z' }), campoNovo: 1 });
  let conteudos: string[];
  beforeEach(() => { conteudos = []; });
  async function pedir() {
    await banco.estudos.bulkPut([valido({ nome: 'Bom' }), ilegivel()]);
    const entregue = vi.fn(async ({ files }: { files: File[] }) => { conteudos.push(await files[0].text()); });
    Object.assign(navigator, { share: entregue, canShare: () => true });
    const { usuario } = await abrirApp();
    await usuario.click(screen.getByRole('button', { name: 'Fazer backup' }));
    const dialogo = await screen.findByRole('dialog', { name: 'O backup não leva todos os estudos' });
    expect(within(dialogo).getAllByRole('listitem').map((x) => x.textContent)).toEqual(['Do app novo']);
    expect(entregue).not.toHaveBeenCalled();
    expect(await ultimoBackup()).toBeUndefined();
    return { usuario, dialogo };
  }

  test('mostra a lista e só entrega depois de confirmado', async () => {
    const { usuario, dialogo } = await pedir();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Fazer backup sem eles' }));
    await waitFor(() => expect(conteudos).toHaveLength(1));
    expect(JSON.parse(conteudos[0]).estudos.map((e: EstudoQueda) => e.nome)).toEqual(['Bom']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await banco.estudos.get('novo')).toEqual(ilegivel());
    // Só o backup completo cala o lembrete.
    await new Promise((fim) => setTimeout(fim, 100));
    expect(await ultimoBackup()).toBeUndefined();
  });

  test('Cancelar não entrega nem registra', async () => {
    const { usuario, dialogo } = await pedir();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(conteudos).toEqual([]);
    expect(await ultimoBackup()).toBeUndefined();
  });
});

test('um registro com o nome danificado aparece na lista sem derrubar o app', async () => {
  await banco.estudos.bulkPut([valido({ nome: 'Bom' }), { ...valido({ id: 'x' }), nome: 7, cliente: null, alteradoEm: '' } as never]);
  const { usuario } = await abrirApp();
  expect(await screen.findByRole('button', { name: 'Abrir Estudo sem nome legível' })).toBeInTheDocument();
  await escrever(usuario, 'Filtrar por nome ou cliente', 'bom');
  expect(screen.queryByRole('button', { name: 'Abrir Estudo sem nome legível' })).not.toBeInTheDocument();
});

describe('projeto de quadros, antes de ter a sua tela', () => {
  test('aparece na lista; abrir mostra o aviso e não o altera; volta-se à queda de tensão', async () => {
    await banco.estudos.bulkPut([valido({ nome: 'Queda' }), estudoQuadros({ alteradoEm: '2020-01-01T00:00:00.000Z' })]);
    const antes = await banco.estudos.get('quadros-1');
    const { usuario } = await abrirApp();
    await usuario.click(await screen.findByRole('button', { name: /^Abrir Galpão de exemplo/ }));
    expect(await screen.findByRole('heading', { name: 'Galpão de exemplo' })).toBeInTheDocument();
    expect(screen.getByText(/Este estudo é um projeto de quadros/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Entradas' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: /^Abrir Queda/ }));
    await waitFor(() => expect(campo('Nome do estudo').value).toBe('Queda'));
    expect(await banco.estudos.get('quadros-1')).toEqual(antes);
  });

  test('sendo o mais recente, o app abre nele', async () => {
    await banco.estudos.put(estudoQuadros());
    render(<App />);
    expect(await screen.findByText(/Este estudo é um projeto de quadros/)).toBeInTheDocument();
  });
});

describe('com uma edição guardada que não foi gravada', () => {
  const reter = () => localStorage.setItem('ferramentas-eng:pendente:outro', JSON.stringify({
    quando: '2026-05-01T00:00:00.000Z', estudo: { ...valido({ id: 'outro', nome: 'Editado' }), novo: 1 },
  }));
  const FORA = /edição não gravada de “Editado” não está neste nem em nenhum outro backup/;

  test('o backup sai, diz que ela não está nele e não cala o lembrete', async () => {
    await banco.estudos.put(antigo());
    reter();
    const { usuario } = await abrirApp();
    await usuario.click(screen.getByRole('button', { name: 'Fazer backup' }));
    expect(await screen.findByText(FORA)).toBeInTheDocument();
    expect(baixados).toHaveLength(1);
    await new Promise((fim) => setTimeout(fim, 100));
    expect(await ultimoBackup()).toBeUndefined();
  });

  test('compartilhado, também diz', async () => {
    await banco.estudos.put(valido());
    reter();
    compartilhar(() => Promise.resolve());
    const { usuario } = await abrirApp();
    await usuario.click(screen.getByRole('button', { name: 'Fazer backup' }));
    expect(await screen.findByText(FORA)).toBeInTheDocument();
  });

  test('importar um backup também não cala o lembrete', async () => {
    reter();
    const { usuario } = await abrirApp();
    const texto = JSON.stringify({
      formato: 'ferramentas-eng', versao: 1, tipo: 'backup', criadoEm: '2026-02-01T00:00:00.000Z', estudos: [valido()], cabos: [],
      perfil: { responsavel: '', registro: '', logotipo: null },
    });
    await usuario.upload(campo('Importar arquivo'), new File([texto], 'b.fengs.json'));
    expect(await screen.findByText('Backup importado.')).toBeInTheDocument();
    expect(await ultimoBackup()).toBeUndefined();
  });
});
