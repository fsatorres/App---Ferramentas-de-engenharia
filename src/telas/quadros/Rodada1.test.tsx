import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import { estudoComQuadroAbaixo } from '../../testes/jusante';
import { carga, corfio, quadro } from '../../testes/quadros';
import { limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';

const rolados: Element[] = [];
beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
  rolados.length = 0;
  // O Chrome devolve uma Promise: nada disso pode voltar de um efeito do React.
  Element.prototype.scrollIntoView = function rolar(this: Element) { rolados.push(this); return Promise.resolve(); };
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView;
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

test('na folha, o quadro abre em Quadros, com as partes e o título à vista; o circuito, o detalhe', async () => {
  const usuario = await abrir(undefined, 'Unifilar');
  await usuario.click(await screen.findByRole('button', { name: 'Abrir o quadro QD1 em Quadros' }));
  expect(screen.getByRole('heading', { name: 'Circuitos de QD1' })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: /^Detalhe/ })).not.toBeInTheDocument();
  expect(rolados.at(-1)).toBe(screen.getByRole('group', { name: 'Partes do projeto' }));
  expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Quadro QD1' }));
  await usuario.click(screen.getByRole('button', { name: 'Unifilar' }));
  await usuario.click(screen.getByRole('button', { name: /^Abrir o circuito 1,/ }));
  expect(await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ })).toBeInTheDocument();
});

test('depois de "Voltar para", o foco vai para o título do quadro; a escolha da barra continua com ele', async () => {
  const usuario = await abrir();
  const barra = screen.getByRole('combobox', { name: 'Quadro' });
  await usuario.selectOptions(barra, 'QD1');
  expect(document.activeElement).toBe(barra);
  await usuario.click(screen.getByRole('button', { name: 'Voltar para QDG' }));
  expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Quadro QDG' }));
});

test('carga a distribuir incompleta: diz, com o caminho até ela', async () => {
  const e = estudoComQuadroAbaixo();
  e.projeto.aDistribuir = [carga({ id: 'solta', potencia: 0 })];
  const usuario = await abrir(e, null);
  await usuario.click(screen.getByRole('button', { name: 'Carga a distribuir 1' }));
  expect(document.activeElement).toHaveAttribute('data-alvo', 'solta');
  expect(within(document.activeElement as HTMLElement).getAllByLabelText(/potência/i).length).toBeGreaterThan(0);
});

test('nomes iguais distintos na barra, nas linhas e na tabela por quadro', async () => {
  const e = estudoComQuadroAbaixo();
  e.projeto.quadros.push(quadro('outro', { nome: 'QD1', paiId: 'QDG' }));
  const usuario = await abrir(e);
  expect(within(screen.getByRole('combobox', { name: 'Quadro' })).getByRole('option', { name: /QD1 \(2\)/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Quadro QD1 (2)' })).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Cargas e demanda' }));
  expect(within(screen.getByRole('table', { name: 'Demanda por quadro' })).getByRole('button', { name: 'QD1 (2)' })).toBeInTheDocument();
});

test('no celular, ir ao circuito a corrigir traz o cartão dele à vista', async () => {
  simularCelular();
  const e = estudoComQuadroAbaixo();
  e.projeto.circuitos[5].cargas[0].potencia = 0;
  const usuario = await abrir(e, null);
  await usuario.click(screen.getByRole('button', { name: 'QD1, Circuito 3 “Chuveiro”' }));
  expect(rolados.at(-1)).toBe(screen.getByText('Circuito 3 “Chuveiro”', { selector: 'strong' }).closest('li'));
});

test('a situação na linha do quadro abre o quadro quando o problema é nele, e o alimentador quando é no alimentador', async () => {
  const dentro = estudoComQuadroAbaixo();
  dentro.projeto.circuitos[5].trecho.comprimento = null;
  const usuario = await abrir(dentro);
  await usuario.click(screen.getByRole('button', { name: /no quadro: abrir o quadro QD1$/ }));
  expect(screen.getByRole('heading', { name: 'Circuitos de QD1' })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: /^Detalhe/ })).not.toBeInTheDocument();
});

test('com o problema no alimentador, a situação abre o detalhe dele', async () => {
  const e = estudoComQuadroAbaixo();
  e.projeto.quadros[1].alimentador.comprimento = null;
  const usuario = await abrir(e);
  await usuario.click(screen.getByRole('button', { name: /detalhar o alimentador de QD1$/ }));
  expect(await screen.findByRole('region', { name: 'Detalhe: Alimentador de QD1' })).toBeInTheDocument();
});
