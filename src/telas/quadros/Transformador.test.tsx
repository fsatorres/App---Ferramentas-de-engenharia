import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import type { EstudoQuadros } from '../../estudos/tipos';
import { corfio, estudoQuadros, projetoComTrafo, transformador } from '../../testes/quadros';
import { limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});
afterEach(() => vi.unstubAllGlobals());

const pronto = (mudar: (e: EstudoQuadros) => void = () => {}) => {
  const e = estudoQuadros({ rascunhos: {}, emissoes: [], projeto: projetoComTrafo() });
  mudar(e);
  return e;
};
const gravado = async () => (await banco.estudos.get('quadros-1')) as EstudoQuadros;
const salvar = (usuario: ReturnType<typeof userEvent.setup>) => usuario.click(screen.getByRole('button', { name: 'Salvar' }));

async function abrir(e = pronto()) {
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  return usuario;
}
async function abrirAlimentador(e = pronto(), quadro = 'QD2') {
  const usuario = await abrir(e);
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Quadro' }), quadro);
  await usuario.click(screen.getByRole('button', { name: 'Alimentador: cabo, proteção e memória' }));
  await screen.findByRole('region', { name: `Detalhe: Alimentador de ${quadro}` });
  return usuario;
}
const bloco = (nome: string) => within(screen.getByRole('region', { name: nome }));
const valor = (onde: ReturnType<typeof within>, rotulo: string) => onde.getByText(rotulo, { selector: 'dt' }).nextElementSibling!;
const marca = () => screen.getByRole<HTMLInputElement>('checkbox', { name: 'Transformador antes deste quadro' });

test('o exemplo do projeto: os dois trechos com a tensão deles, o transformador e a tensão ao lado dos quadros', async () => {
  // Com o alimentador do QDG quase sem comprimento, a queda até o QD2 é a do exemplo.
  await abrirAlimentador(pronto((e) => { e.projeto.quadros[0].alimentador.comprimento = 0.01; }));
  const antes = bloco('Antes do transformador (380 V)');
  const depois = bloco('Depois do transformador (220 V)');
  expect(valor(antes, 'Corrente de projeto')).toHaveTextContent('78,11 A');
  expect(valor(depois, 'Corrente de projeto')).toHaveTextContent('131,22 A');
  expect(valor(depois, 'Queda acumulada')).toHaveTextContent('%');
  expect(screen.getByText('2,07%', { selector: 'dd' })).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: 'Disjuntor geral na entrada do quadro' })).not.toBeInTheDocument();
  expect(depois.getByRole('combobox', { name: 'Disjuntor' })).toHaveAccessibleDescription(/geral do quadro/);
  expect(antes.queryByRole('checkbox', { name: 'Neutro carregado por harmônicas' })).not.toBeInTheDocument();

  const quadro = within(screen.getByRole('group', { name: 'Quadro QD2' }));
  expect(valor(quadro, 'Corrente do alimentador antes do transformador (380 V)')).toHaveTextContent('78,11 A');
  expect(valor(quadro, 'Corrente depois do transformador (220 V)')).toHaveTextContent('131,22 A');
  expect(valor(quadro, 'Fases A / B / C (A) antes do transformador (380 V)')).toHaveTextContent(/^7\d,\d \/ 7\d,\d \/ 7\d,\d$/);
  expect(screen.getByRole('button', { name: /^└ QD2 · 220\/127 V/ })).toHaveTextContent('queda 3,20%');
  expect(screen.getByRole('option', { name: /QD2 · 220\/127 V/ })).toBeInTheDocument();
});

test('marcar cria o transformador com a placa vazia, e nada vale ATENDE; desmarcar sem nada preenchido não pergunta', async () => {
  const usuario = await abrirAlimentador(pronto((e) => { delete e.projeto.quadros[1].transformador; }));
  expect(marca()).not.toBeChecked();
  await usuario.click(marca());
  expect(screen.getByRole('textbox', { name: 'Nome do transformador' })).toHaveValue('TR1');
  expect(screen.getByRole('combobox', { name: 'Tensão do secundário' })).toHaveValue('220/127');
  const detalhe = bloco('Detalhe: Alimentador de QD2');
  expect(detalhe.queryByText('ATENDE', { selector: '.cabecalho:first-child span' })).not.toBeInTheDocument();
  expect(valor(detalhe, 'Carregamento')).toHaveTextContent('–');
  expect(valor(detalhe, 'Queda interna')).toHaveTextContent('–');
  await usuario.click(marca());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: /^Antes do transformador/ })).not.toBeInTheDocument();
});

test('autotransformador fixa a ligação; "Outra" tensão abre os campos; desmarcar preenchido pede confirmação', async () => {
  const usuario = await abrirAlimentador();
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'auto');
  expect(screen.getByRole('combobox', { name: 'Ligação' })).toBeDisabled();
  expect(screen.getByRole('combobox', { name: 'Ligação' })).toHaveValue('estrela-estrela');
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Tensão do secundário' }), 'outra');
  expect(screen.getByRole('textbox', { name: 'Tensão de linha do secundário' })).toHaveValue('220');
  await usuario.click(marca());
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
  expect(marca()).toBeChecked();
  await usuario.click(marca());
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar' }));
  expect(marca()).not.toBeChecked();
  await salvar(usuario);
  await waitFor(async () => expect('transformador' in (await gravado()).projeto.quadros[1]).toBe(false));
});

test('transformador sobrecarregado não atende em lugar nenhum', async () => {
  await abrirAlimentador(pronto((e) => { e.projeto.quadros[1].transformador!.potencia = 45; }));
  expect(screen.getAllByText(/^Transformador sobrecarregado/).length).toBeGreaterThan(0);
  expect(screen.getByRole('status', { name: 'Situação do projeto' })).toHaveTextContent('NÃO ATENDE');
  expect(bloco('Detalhe: Alimentador de QD2').getAllByText(/NÃO ATENDE/).length).toBeGreaterThan(0);
});

test('Cargas e demanda: perdas à parte, coluna de perdas e a opção de recomeçar com motivo', async () => {
  const usuario = await abrir();
  const escolha = screen.getByRole('combobox', { name: 'Queda de tensão depois do transformador' });
  expect(escolha).toHaveDisplayValue('Somar desde a origem (padrão)');
  expect(screen.getByText('Perdas nos transformadores, à parte').nextElementSibling).toHaveTextContent(/\d,\d\d kW/);
  const tabela = within(screen.getByRole('table', { name: 'Demanda por quadro' }));
  expect(tabela.getByRole('columnheader', { name: 'Perdas do transformador antes dele (kW)' })).toBeInTheDocument();
  expect(tabela.getByRole('button', { name: 'QD2 · 220/127 V' })).toBeInTheDocument();
  await usuario.selectOptions(escolha, 'recomecar');
  expect(screen.getByRole('textbox', { name: 'Motivo' })).toHaveAccessibleDescription('Informe o motivo.');
  await usuario.type(screen.getByRole('textbox', { name: 'Motivo' }), 'Tap ajustado');
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Quadro' }), 'QD2');
  expect(screen.getByRole('button', { name: /^└ QD2/ })).toHaveTextContent('queda 0,17%');
});

test('projeto sem transformador: sem tensão nos nomes, sem coluna de perdas e sem a escolha da queda', async () => {
  const usuario = await abrir(pronto((e) => { delete e.projeto.quadros[1].transformador; }));
  expect(screen.queryByRole('combobox', { name: 'Queda de tensão depois do transformador' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Perdas/)).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  expect(screen.getByRole('button', { name: /^└ QD2 [^·]/ })).not.toHaveTextContent('antes do transformador');
});

test('nas verificações, a pendência do transformador leva ao alimentador do quadro', async () => {
  const usuario = await abrir(pronto((e) => { e.projeto.quadros[1].transformador = transformador({ potencia: null }); }));
  await usuario.click(screen.getByRole('button', { name: 'Verificações' }));
  await usuario.click(screen.getAllByRole('button', { name: 'Ir para Quadro QD2, transformador TR1' })[0]);
  expect(await screen.findByRole('region', { name: 'Detalhe: Alimentador de QD2' })).toBeInTheDocument();
});

test('no celular é só leitura, com os mesmos dados', async () => {
  simularCelular();
  const usuario = await abrir(pronto((e) => { e.projeto.recomecarNoTransformador = { motivo: 'Tap ajustado' }; }));
  expect(screen.getByText(/Recomeçar no secundário. Motivo: Tap ajustado/)).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.click(screen.getByRole('button', { name: /^└ QD2/ }));
  const dados = within(await screen.findByRole('group', { name: 'Transformador antes do quadro: TR1' }));
  expect(valor(dados, 'Potência')).toHaveTextContent('75 kVA');
  expect(valor(dados, 'Queda interna')).toHaveTextContent('2,07%');
  expect(dados.getByText('Antes do transformador (380 V)')).toBeInTheDocument();
  expect(dados.getByText('Depois do transformador (220 V)')).toBeInTheDocument();
  expect(dados.queryByRole('textbox')).not.toBeInTheDocument();
});
