import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carga, circuito, corfio, estudoQuadros, projeto, quadro } from '../../testes/quadros';
import { campo, limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pronto = (dados: Partial<EstudoQuadros> = {}) => estudoQuadros({
  rascunhos: {}, emissoes: [],
  projeto: projeto({
    quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' })],
    circuitos: [
      circuito('c1', 'QDG', 'A', [carga({ id: 'k1' })], { numero: '1', nome: 'Um' }),
      circuito('c2', 'QDG', 'B', [carga({ id: 'k2' })], { numero: '2', nome: 'Dois' }),
      circuito('c3', 'QD1', 'C', [carga({ id: 'k3' })], { numero: '1', nome: 'Três' }),
    ],
    cabos: corfio,
  }),
  ...dados,
});
const gravado = async () => (await banco.estudos.get('quadros-1')) as EstudoQuadros;

async function abrir(e = pronto()) {
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  const saida = render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  return { usuario, ...saida };
}
type Usuario = Awaited<ReturnType<typeof abrir>>['usuario'];
const aba = (usuario: Usuario, nome: string) => usuario.click(screen.getByRole('button', { name: nome }));
const situacao = () => screen.getByRole('status', { name: 'Situação do projeto' });
const linha = (numero: number) => within(screen.getByLabelText(`Nome, circuito ${numero}`).closest('tr')!);

test('novo estudo de quadros nasce com o QDG e a cópia do cabo, e grava na primeira alteração', async () => {
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'Entradas' });
  await usuario.click(screen.getByRole('button', { name: 'Novo estudo' }));
  await usuario.click(screen.getByRole('button', { name: 'Quadros e demanda' }));
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await aba(usuario, 'Quadros');
  expect(screen.getByRole('button', { name: /^QDG/ })).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Adicionar circuito' }));
  await usuario.type(screen.getByLabelText('Nome, circuito 1'), 'Tomadas');
  await usuario.type(screen.getByLabelText('Potência, circuito 1'), '1000');
  await usuario.type(screen.getByLabelText('Comprimento, circuito 1'), '12,50');
  expect(screen.getByLabelText('Comprimento, circuito 1')).toHaveValue('12,50'); // sem perder o que se digita
  await usuario.type(screen.getByLabelText('Eletroduto, circuito 1'), 'E1');
  // Falta o alimentador: a queda acumulada ainda não existe.
  expect(linha(1).getByRole('button', { name: /detalhar circuito 1/ })).toHaveTextContent('1 pendência');
  await usuario.click(screen.getByRole('button', { name: /^Alimentador/ }));
  const alimentador = within(screen.getByRole('region', { name: 'Detalhe: Alimentador de QDG' }));
  await usuario.type(alimentador.getByLabelText('Comprimento'), '10');
  await usuario.type(alimentador.getByLabelText('Circuitos agrupados'), '1');
  expect(linha(1).getByRole('button', { name: /detalhar circuito 1/ })).toHaveTextContent('ATENDE');
  await waitFor(async () => {
    const [e] = await banco.estudos.toArray() as EstudoQuadros[];
    expect(e.projeto.circuitos[0]).toMatchObject({ nome: 'Tomadas', trecho: { comprimento: 12.5, eletroduto: 'E1' } });
    expect(e.projeto.cabos.length).toBeGreaterThan(0);
  });
});

test('Enter vai ao mesmo campo da linha seguinte, e Shift+Enter volta', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  const [um, dois] = screen.getAllByLabelText<HTMLInputElement>(/^Comprimento, circuito/);
  await usuario.click(um);
  await usuario.keyboard('{Enter}');
  expect(dois).toHaveFocus();
  await usuario.keyboard('25');
  expect(dois).toHaveValue('25'); // o conteúdo vem selecionado
  await usuario.keyboard('{Shift>}{Enter}{/Shift}');
  expect(um).toHaveFocus();
});

test('texto por terminar: o circuito não mostra ATENDE, fica gravado e reaparece', async () => {
  const { usuario, unmount } = await abrir();
  expect(situacao()).toHaveTextContent('ATENDE');
  await aba(usuario, 'Quadros');
  const comprimento = () => screen.getByLabelText('Comprimento, circuito 1');
  await usuario.clear(comprimento());
  await usuario.type(comprimento(), '12,');
  expect(linha(1).getByRole('button', { name: /detalhar/ })).toHaveTextContent(/pendência/);
  expect(situacao()).toHaveTextContent(/pendência/);
  await waitFor(async () => expect((await gravado()).rascunhos.c1.comprimento).toBe('12,'));
  unmount();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await aba(usuario, 'Quadros');
  expect(comprimento()).toHaveValue('12,');
  expect(comprimento()).toBeInvalid();
});

test('seção fixada que não atende: o detalhe diz por quê e oferece a que atende', async () => {
  const { usuario } = await abrir(pronto());
  await aba(usuario, 'Quadros');
  await usuario.clear(screen.getByLabelText('Potência, circuito 1'));
  await usuario.type(screen.getByLabelText('Potência, circuito 1'), '6000');
  await usuario.selectOptions(screen.getByLabelText('Seção, circuito 1'), '2,5 mm²');
  const botao = linha(1).getByRole('button', { name: /detalhar/ });
  expect(botao).toHaveTextContent('NÃO ATENDE');
  await usuario.click(botao);
  const detalhe = within(screen.getByRole('region', { name: /^Detalhe: Circuito 1/ }));
  expect(detalhe.getAllByText(/maior que a capacidade do cabo/).length).toBeGreaterThan(0);
  await usuario.click(detalhe.getByRole('button', { name: /^Usar .* mm² e .* A$/ }));
  expect(linha(1).getByRole('button', { name: /detalhar/ })).toHaveTextContent('ATENDE');
});

test('excluir um quadro diz o que vai junto; o último não se exclui', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  expect(screen.getByRole('button', { name: 'Excluir quadro' })).toBeDisabled(); // levaria todos
  await usuario.click(screen.getByRole('button', { name: /^└ QD1/ }));
  await usuario.click(screen.getByRole('button', { name: 'Excluir quadro' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('1 circuito e 0 quadros abaixo dele');
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
  expect(screen.queryByRole('button', { name: /QD1/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Excluir quadro' })).toBeDisabled();
});

test('o fator da demanda exige o motivo, e a tabela continua à vista enquanto ele falta', async () => {
  const { usuario } = await abrir();
  const fator = () => screen.getByLabelText('Alterar o fator, Equipamento', { selector: 'input' });
  const primeiro = () => screen.getAllByLabelText(/^Alterar o fator/)[0];
  expect(fator).toBeDefined();
  await usuario.type(primeiro(), '0,5');
  expect(primeiro()).toHaveValue('0,5');
  expect(screen.getByText('Informe o motivo.')).toBeInTheDocument();
  expect(situacao()).toHaveTextContent(/pendência/);
  await usuario.type(screen.getAllByLabelText(/^Motivo,/)[0], 'Medição');
  expect(screen.queryByText('Informe o motivo.')).not.toBeInTheDocument();
  expect(situacao()).toHaveTextContent('ATENDE');
  await usuario.click(screen.getByRole('button', { name: 'Voltar ao da tabela' }));
  expect(primeiro()).toHaveValue('');
});

test('verificações: as pendências levam ao trecho, e o aviso geral aparece uma vez', async () => {
  const e = pronto();
  e.projeto.circuitos[2].trecho.comprimento = null;
  const { usuario } = await abrir(e);
  await aba(usuario, 'Verificações');
  expect(screen.getAllByText(/Não verifica curto-circuito/)).toHaveLength(1);
  expect(screen.getByText(/monofásica a três fios/)).toBeInTheDocument();
  await usuario.click(screen.getAllByRole('button', { name: 'Ir para QD1, Circuito 1 “Três”' })[0]);
  expect(screen.getByRole('region', { name: /^Detalhe: Circuito 1 “Três”/ })).toBeInTheDocument();
});

test('duplicar e excluir circuito', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: 'Duplicar circuito 1' }));
  expect(screen.getAllByDisplayValue('Um')).toHaveLength(2);
  await usuario.click(screen.getByRole('button', { name: 'Excluir circuito 3' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
  expect(screen.getAllByDisplayValue('Um')).toHaveLength(1);
});

test('no celular é só consulta', async () => {
  simularCelular();
  const { usuario } = await abrir();
  expect(screen.getByText('A edição é feita no notebook.')).toBeInTheDocument();
  await aba(usuario, 'Quadros');
  expect(screen.getByText('Circuito 1 “Um”')).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});

test('importar por cima de um estudo com edição guardada diz que ela vai junto', async () => {
  await banco.estudos.put(pronto({ nome: 'Daqui', alteradoEm: '2026-01-01T00:00:00.000Z' }));
  localStorage.setItem('ferramentas-eng:pendente:quadros-1', JSON.stringify({
    quando: '2026-05-01T00:00:00.000Z', estudo: { ...pronto({ nome: 'Guardado' }), novo: 1 },
  }));
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  const texto = JSON.stringify({ formato: 'ferramentas-eng', versao: 3, tipo: 'estudo', estudo: pronto({ nome: 'Do arquivo' }) });
  await usuario.upload(campo('Importar arquivo'), new File([texto], 'b.fengs.json'));
  expect(await screen.findByRole('dialog')).toHaveTextContent(/vai junto a edição guardada.*“Guardado”/);
});
