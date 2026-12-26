import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import { novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { estudoComQuadroAbaixo } from '../../testes/jusante';
import { corfio } from '../../testes/quadros';
import { limparBanco } from '../../testes/tela';
import { App } from '../App';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});

async function abrirAlimentador(quadro: string) {
  await banco.estudos.put(estudoComQuadroAbaixo());
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Quadro' }), quadro);
  await usuario.click(screen.getByRole('button', { name: 'Alimentador: cabo, proteção e memória' }));
  await screen.findByRole('region', { name: /^Detalhe/ });
  return usuario;
}
const gravado = async () => ((await banco.estudos.get('quadros-1')) as EstudoQuadros).projeto.quadros[1];
const marca = () => screen.getByRole<HTMLInputElement>('checkbox', { name: 'Disjuntor geral na entrada do quadro' });
const corrente = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Corrente do disjuntor geral' });

test('marcado por padrão; escolher, retirar e recolocar sem perguntar; aviso quando menor que a corrente', async () => {
  const usuario = await abrirAlimentador('QD1');
  expect(marca()).toBeChecked();
  expect(corrente()).toHaveDisplayValue(/^Automático \(\d+ A\)$/);
  await usuario.selectOptions(corrente(), '10');
  const aviso = 'Disjuntor geral de 10 A menor que a corrente do quadro, de 18,72 A.';
  expect(within(await screen.findByRole('region', { name: /^Detalhe/ })).getByText(aviso)).toBeInTheDocument();
  await usuario.click(marca());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Corrente do disjuntor geral' })).not.toBeInTheDocument();
  expect(screen.queryByText(aviso)).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Salvar' }));
  await vi.waitFor(async () => expect((await gravado()).geral).toBeNull());
  await usuario.click(marca());
  expect(corrente()).toHaveDisplayValue(/^Automático/);
  await usuario.click(screen.getByRole('button', { name: 'Salvar' }));
  await vi.waitFor(async () => expect('geral' in (await gravado())).toBe(false));
});

test('no primeiro quadro o campo não aparece', async () => {
  await abrirAlimentador('QDG');
  expect(await screen.findByRole('region', { name: /^Detalhe/ })).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: 'Disjuntor geral na entrada do quadro' })).not.toBeInTheDocument();
});

test('a aba Relatório avisa que o geral não havia na revisão emitida antes da 0.4.2', async () => {
  const e = estudoComQuadroAbaixo();
  e.emissoes = [{ ...novaEmissaoQuadros(e, 'Inicial', new Date(2026, 0, 10)), versaoApp: '0.4.1' }];
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await usuario.click(screen.getByRole('button', { name: 'Relatório' }));
  expect(await screen.findByRole('list', { name: 'Mudou desde a última emissão' }))
    .toHaveTextContent('disjuntor geral na entrada de QD1, que não havia na revisão emitida.');
});
