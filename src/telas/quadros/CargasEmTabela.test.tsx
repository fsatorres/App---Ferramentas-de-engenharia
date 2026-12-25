import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import type { EstudoQuadros } from '../../estudos/tipos';
import { estudoComQuadroAbaixo } from '../../testes/jusante';
import { carga, corfio } from '../../testes/quadros';
import { limparBanco } from '../../testes/tela';
import { App } from '../App';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});

async function abrir(mudar: (e: EstudoQuadros) => void, aba: string) {
  const e = estudoComQuadroAbaixo();
  mudar(e);
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await usuario.click(screen.getByRole('button', { name: aba }));
  return usuario;
}
const comCargas = (e: EstudoQuadros) => {
  e.projeto.circuitos[0].cargas = [
    carga({ id: 'k1', descricao: 'Lâmpadas', tipo: 'iluminacao', quantidade: 10, potencia: 100 }),
    carga({ id: 'k2', descricao: 'Bomba', tipo: 'motor-tri', potencia: 3000, fp: 0.85, rendimento: null }),
  ];
};
async function abrirDetalhe(mudar = comCargas) {
  const usuario = await abrir(mudar, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: 'Detalhar circuito 1' }));
  return usuario;
}
const tabela = () => screen.getByRole('table', { name: 'Cargas do circuito' });
const campo = (nome: string) => within(tabela()).getByLabelText<HTMLInputElement>(nome);

test('as cargas do circuito são uma tabela, uma linha por carga', async () => {
  await abrirDetalhe();
  expect(within(tabela()).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(
    ['Descrição', 'Tipo', 'Qtd', 'Potência', 'Unidade', 'FP', 'Rendimento', 'Reserva', 'Excluir']);
  expect(within(tabela()).getAllByRole('row')).toHaveLength(3);
  expect(campo('Descrição, carga 1').value).toBe('Lâmpadas');
  expect(campo('Potência, carga 2').value).toBe('3000');
  // Rendimento só no motor sem cv; nos outros, um traço.
  expect(within(tabela()).queryByLabelText('Rendimento, carga 1')).not.toBeInTheDocument();
  expect(within(tabela()).getAllByRole('row')[1]).toHaveTextContent('–');
});

test('o erro e a ajuda de hoje aparecem sob a tabela, ligados ao campo', async () => {
  await abrirDetalhe();
  const erro = 'Informe o rendimento, ou 1 se a potência já for a elétrica absorvida.';
  expect(campo('Rendimento, carga 2')).toHaveAccessibleDescription(`Carga 2, rendimento: ${erro}`);
  expect(campo('Rendimento, carga 2')).toBeInvalid();
  expect(screen.getByText(/De 0 a 1, da placa do motor/)).toBeInTheDocument();
  expect(screen.getByText('Letreiro e iluminação de vitrine ficam fora da Tabela 5: lance como Específica.')).toBeInTheDocument();
});

test('motor da tabela: o cv no lugar da potência, da unidade e do FP', async () => {
  const usuario = await abrirDetalhe();
  await usuario.selectOptions(campo('Potência do motor, carga 2'), '10');
  for (const nome of ['Potência, carga 2', 'FP, carga 2', 'Unidade, carga 2', 'Rendimento, carga 2']) {
    expect(within(tabela()).queryByLabelText(nome)).not.toBeInTheDocument();
  }
  await usuario.selectOptions(campo('Potência do motor, carga 2'), '');
  expect(campo('Potência, carga 2')).toBeInTheDocument();
});

test('Enter e Shift+Enter andam na mesma coluna; adicionar leva o foco à descrição nova', async () => {
  const usuario = await abrirDetalhe();
  await usuario.click(campo('Qtd, carga 1'));
  await usuario.keyboard('{Enter}');
  expect(campo('Qtd, carga 2')).toHaveFocus();
  await usuario.keyboard('{Shift>}{Enter}{/Shift}');
  expect(campo('Qtd, carga 1')).toHaveFocus();
  await usuario.click(screen.getByRole('button', { name: 'Adicionar carga' }));
  expect(campo('Descrição, carga 3')).toHaveFocus();
  await usuario.click(campo('Excluir carga 3'));
  expect(within(tabela()).queryByLabelText('Descrição, carga 3')).not.toBeInTheDocument();
});

test('a distribuir: a mesma tabela, com o mover', async () => {
  const usuario = await abrir((e) => { e.projeto.aDistribuir = [carga({ id: 'solta', descricao: 'Forno', tipo: 'fogao' })]; }, 'Cargas e demanda');
  const solta = () => within(screen.getByRole('table', { name: 'Cargas a distribuir' }));
  expect(solta().getByLabelText<HTMLInputElement>('Descrição, carga a distribuir 1').value).toBe('Forno');
  expect(solta().getByLabelText('Excluir carga a distribuir 1')).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Adicionar carga a distribuir' }));
  expect(solta().getByLabelText('Descrição, carga a distribuir 2')).toHaveFocus();
  await usuario.selectOptions(solta().getByLabelText('Mover a carga a distribuir 1 para um circuito'),
    estudoComQuadroAbaixo().projeto.circuitos[0].id);
  expect(solta().queryByLabelText('Descrição, carga a distribuir 2')).not.toBeInTheDocument();
});
