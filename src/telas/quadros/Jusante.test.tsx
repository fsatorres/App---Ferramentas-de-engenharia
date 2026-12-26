import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import { estudoComQuadroAbaixo } from '../../testes/jusante';
import { corfio } from '../../testes/quadros';
import { limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function abrir(e = estudoComQuadroAbaixo(), aba: string | null = 'Quadros') {
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  if (aba) await usuario.click(screen.getByRole('button', { name: aba }));
  return usuario;
}
const circuitos = () => screen.getByRole('region', { name: 'Circuitos do quadro' });
const doQuadro = (nome: string) => within(circuitos()).queryByRole('button', { name: `Quadro ${nome}` })?.closest('tr') ?? null;
const celulas = (l: HTMLElement) => [...l.querySelectorAll('th,td')].map((c) => c.textContent!.trim());

test('o quadro abaixo é uma linha dos circuitos, abre o quadro e o detalhe do alimentador', async () => {
  const usuario = await abrir();
  const l = celulas(doQuadro('QD1')!);
  expect([l[1], l[5], l[7], l[8], l[10], l[18]]).toEqual(['Quadro QD1', '8.500', 'ABC', '20', '18,72 A', 'ATENDE']);
  await usuario.click(within(doQuadro('QD1')!).getByRole('button', { name: /detalhar o alimentador de QD1/ }));
  expect(await screen.findByRole('region', { name: 'Detalhe: Alimentador de QD1' })).toBeInTheDocument();
  // Enter entre os circuitos não entra na linha do quadro.
  const tres = screen.getByLabelText('Comprimento, circuito 3');
  await usuario.click(tres);
  await usuario.keyboard('{Enter}');
  expect(tres).toHaveFocus();
  await usuario.click(within(circuitos()).getByRole('button', { name: 'Quadro QD1' }));
  expect(screen.getByRole('heading', { name: 'Circuitos de QD1' })).toBeInTheDocument();
  expect(doQuadro('QD1')).toBeNull();
});

test('quadro novo aparece sem carga; renomear, mudar o "Ligado a" e excluir mudam a linha', async () => {
  const usuario = await abrir();
  await usuario.click(screen.getByRole('button', { name: 'Adicionar quadro abaixo' }));
  await usuario.clear(screen.getByLabelText('Nome do quadro'));
  await usuario.type(screen.getByLabelText('Nome do quadro'), 'QD9');
  expect(screen.queryByText('Nenhum circuito neste quadro.')).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: /^QDG/ }));
  expect(doQuadro('QD9')).toHaveTextContent('sem carga: não entra na demanda');
  expect(doQuadro('QD1')).not.toBeNull();

  await usuario.click(screen.getByRole('button', { name: /^└ QD9/ }));
  await usuario.selectOptions(screen.getByLabelText('Ligado a'), 'QD1');
  await usuario.click(screen.getByRole('button', { name: /^QDG/ }));
  expect(doQuadro('QD9')).toBeNull();
  await usuario.click(within(circuitos()).getByRole('button', { name: 'Quadro QD1' }));
  expect(doQuadro('QD9')).not.toBeNull();
  await usuario.click(within(circuitos()).getByRole('button', { name: 'Quadro QD9' }));
  await usuario.click(screen.getByRole('button', { name: 'Excluir quadro' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
  await usuario.click(screen.getByRole('button', { name: /^└ QD1/ }));
  expect(doQuadro('QD9')).toBeNull();
});

test('dois quadros na origem não são linha um do outro; só quadros abaixo já não é "nenhum circuito"', async () => {
  const e = estudoComQuadroAbaixo();
  e.projeto.quadros[1].paiId = null;
  const usuario = await abrir(e);
  expect(doQuadro('QD1')).toBeNull();
  await usuario.selectOptions(screen.getByLabelText('Ligado a'), '');
  await usuario.click(screen.getByRole('button', { name: /^QD1/ }));
  await usuario.selectOptions(screen.getByLabelText('Ligado a'), 'QDG');
  await usuario.click(screen.getByRole('button', { name: /^QDG/ }));
  expect(doQuadro('QD1')).not.toBeNull();
});

test('só com quadros abaixo, sem a frase de quadro vazio; e a carga instalada diz o que é de baixo', async () => {
  const e = estudoComQuadroAbaixo();
  e.projeto.circuitos = e.projeto.circuitos.filter((c) => c.quadroId === 'QD1');
  await abrir(e);
  expect(screen.queryByText('Nenhum circuito neste quadro.')).not.toBeInTheDocument();
  expect(screen.getByText('Carga instalada').nextElementSibling).toHaveTextContent('8,50 kW, sendo 8,50 kW dos quadros abaixo');
});

const porQuadro = () => screen.getByRole('table', { name: 'Demanda por quadro' });
const linhasPorQuadro = () => within(porQuadro()).getAllByRole('row').slice(1).map(celulas);

test('demanda por quadro: como a do projeto se forma', async () => {
  await abrir(undefined, null);
  expect(linhasPorQuadro()).toEqual([
    ['QDG', '8,50', '17,00', '14,58', expect.stringMatching(/ A$/)],
    ['└ QD1', '8,50', '8,50', '8,78', '18,72 A'],
  ]);
  expect(screen.getByText(/não somam a da instalação/)).toBeInTheDocument();
});

test('a barra do quadro escolhe e volta ao de cima, em Quadros e no Unifilar', async () => {
  const usuario = await abrir();
  const barra = () => screen.getByRole('combobox', { name: 'Quadro' });
  expect(screen.queryByRole('button', { name: /^Voltar para/ })).not.toBeInTheDocument();
  await usuario.selectOptions(barra(), 'QD1');
  expect(screen.getByRole('heading', { name: 'Circuitos de QD1' })).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Voltar para QDG' }));
  expect(screen.getByRole('heading', { name: 'Circuitos de QDG' })).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Unifilar' }));
  await usuario.selectOptions(barra(), 'QD1');
  expect(await screen.findByRole('heading', { name: 'Unifilar do quadro QD1' })).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Voltar para QDG' }));
  expect(screen.getByRole('heading', { name: 'Unifilar do quadro QDG' })).toBeInTheDocument();
});

test('Cargas e demanda é a instalação toda; o nome na tabela por quadro abre o quadro', async () => {
  const usuario = await abrir(undefined, null);
  expect(screen.getByRole('heading', { name: 'Demanda da instalação, com todos os quadros' })).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Quadro' })).not.toBeInTheDocument();
  await usuario.click(within(porQuadro()).getByRole('button', { name: 'QD1' }));
  expect(screen.getByRole('heading', { name: 'Circuitos de QD1' })).toBeInTheDocument();
});

test('com um quadro só, sem a tabela por quadro', async () => {
  const e = estudoComQuadroAbaixo();
  e.projeto.quadros = e.projeto.quadros.slice(0, 1);
  e.projeto.circuitos = e.projeto.circuitos.filter((c) => c.quadroId === 'QDG');
  await abrir(e, null);
  expect(screen.queryByRole('table', { name: 'Demanda por quadro' })).not.toBeInTheDocument();
});

const incompleto = () => {
  const e = estudoComQuadroAbaixo();
  e.projeto.circuitos[5].cargas[0].potencia = 0;
  return e;
};

test('demanda “–”: ao lado diz o circuito e o quadro a corrigir, e leva até lá', async () => {
  const usuario = await abrir(incompleto(), null);
  await usuario.click(screen.getByRole('button', { name: 'QD1, Circuito 3 “Chuveiro”' }));
  expect(screen.getByRole('heading', { name: 'Circuitos de QD1' })).toBeInTheDocument();
  expect(await screen.findByRole('region', { name: /^Detalhe: Circuito 3/ })).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: /^QDG/ }));
  expect(screen.getByRole('button', { name: 'QD1, Circuito 3 “Chuveiro”' })).toBeInTheDocument();
});

test('no celular: cartão do quadro abaixo, tabela por quadro e o que impede a demanda', async () => {
  simularCelular();
  const usuario = await abrir(estudoComQuadroAbaixo(), null);
  expect(linhasPorQuadro()).toHaveLength(2);
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  const cartao = screen.getByText('Quadro QD1', { selector: 'strong' }).closest('li')!;
  expect(cartao).toHaveTextContent('8.500 W');
  expect(cartao).toHaveTextContent('Ib 18,72 A');
  await usuario.click(within(cartao).getByRole('button', { name: 'Abrir o quadro QD1' }));
  expect(screen.getByRole('heading', { name: 'Quadro QD1' })).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Voltar para QDG' })); // também na consulta
  expect(screen.getByRole('heading', { name: 'Quadro QDG' })).toBeInTheDocument();
});
