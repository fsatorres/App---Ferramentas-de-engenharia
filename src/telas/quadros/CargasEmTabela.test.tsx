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
  await screen.findByRole('region', { name: /^Detalhe/ });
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

test('excluir pelo teclado leva o foco à carga seguinte, à anterior ou a "Adicionar carga"', async () => {
  const usuario = await abrirDetalhe((e) => {
    e.projeto.circuitos[0].cargas = ['um', 'dois', 'três'].map((d) => carga({ id: d, descricao: d }));
  });
  const excluir = async (n: number) => {
    campo(`Excluir carga ${n}`).focus();
    await usuario.keyboard('{Enter}');
  };
  await excluir(2);
  expect(campo('Excluir carga 2')).toHaveFocus();
  expect(campo('Descrição, carga 2').value).toBe('três');
  await excluir(2);
  expect(campo('Excluir carga 1')).toHaveFocus();
  await excluir(1);
  expect(screen.getByRole('button', { name: 'Adicionar carga' })).toHaveFocus();
});

test('Enter pula as cargas sem aquele campo e para na próxima que o tem', async () => {
  const usuario = await abrirDetalhe((e) => {
    e.projeto.circuitos[0].cargas = [carga(), carga({ tipo: 'motor-mono', cv: '1/2' }), carga()];
  });
  await usuario.click(campo('FP, carga 1'));
  await usuario.keyboard('{Enter}');
  expect(campo('FP, carga 3')).toHaveFocus();
  await usuario.keyboard('{Shift>}{Enter}{/Shift}');
  expect(campo('FP, carga 1')).toHaveFocus();
});

test('na tabela de circuitos o Enter pula o circuito sem o campo e não passa aos quadros abaixo', async () => {
  const usuario = await abrir((e) => { e.projeto.circuitos[1].cargas = [carga(), carga()]; }, 'Quadros');
  const fp = (n: number) => screen.getByRole('textbox', { name: `FP, circuito ${n}` });
  await usuario.click(fp(1));
  await usuario.keyboard('{Enter}');
  expect(fp(3)).toHaveFocus();
  await usuario.keyboard('{Enter}');
  expect(fp(3)).toHaveFocus();
});
