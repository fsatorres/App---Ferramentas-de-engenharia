import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import { estudoComQuadroAbaixo } from '../../testes/jusante';
import { corfio } from '../../testes/quadros';
import { limparBanco } from '../../testes/tela';
import { App } from '../App';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});

test('a ampacidade aparece na seção: na linha, no quadro abaixo e no detalhe', async () => {
  await banco.estudos.put(estudoComQuadroAbaixo());
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  const secao = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Seção, circuito 1' });
  const dita = /mm², cobre, .*condutores carregados: B1 [\d,]+ A · B2 [\d,]+ A · D [\d,]+ A\..*Neste circuito, já com os fatores: [\d,]+ A\./;
  expect(secao.title).toMatch(dita);
  await usuario.click(secao);
  expect(document.getElementById('dica-da-secao')).toHaveTextContent(secao.title);
  expect(secao).toHaveAccessibleDescription(secao.title);

  const abaixo = screen.getByRole('button', { name: /detalhar o alimentador de QD1/ }).closest('tr')!;
  const doQuadro = abaixo.querySelector<HTMLElement>('[data-col="Seção"]')!;
  expect(doQuadro.tabIndex).toBe(0);
  expect(doQuadro.title).toMatch(dita);
  doQuadro.focus();
  await vi.waitFor(() => expect(document.getElementById('dica-da-secao')).toHaveTextContent(doQuadro.title));

  await usuario.click(screen.getByRole('button', { name: 'Detalhar circuito 1' }));
  const detalhe = within(await screen.findByRole('region', { name: /^Detalhe/ }));
  expect(detalhe.getByRole('combobox', { name: 'Seção' })).toHaveAccessibleDescription(secao.title);
});
