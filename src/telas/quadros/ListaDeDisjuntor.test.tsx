import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import type { EstudoQuadros } from '../../estudos/tipos';
import { corfio, estudoQuadros, projetoComCurto } from '../../testes/quadros';
import { limparBanco } from '../../testes/tela';
import { App } from '../App';
import { escolhaDeDisjuntor, opcoesDeDisjuntor } from './ListaDeDisjuntor';

const SERIE = [10, 16, 20, 125, 160];
const planas = (o: ReturnType<typeof opcoesDeDisjuntor>) => o.opcoes.flatMap((x) => (Array.isArray(x) ? [x] : x.opcoes));
const textoDe = (o: ReturnType<typeof opcoesDeDisjuntor>) => planas(o).find(([v]) => v === o.valor)![1];

test('automático: os três no alto, só o atual com o resultado; depois as curvas e o que passa de 125 A', () => {
  const o = opcoesDeDisjuntor({ disjuntor: null, curva: 'C' }, 16, SERIE);
  expect(o.opcoes.slice(0, 3)).toEqual([['auto:B', 'Automático, curva B'], ['auto:C', 'Automático (C16)'], ['auto:D', 'Automático, curva D']]);
  expect(o.valor).toBe('auto:C');
  expect(o.opcoes.slice(3).map((g) => !Array.isArray(g) && g.grupo)).toEqual(['Curva B', 'Curva C', 'Curva D', 'Acima de 125 A']);
  expect(o.opcoes[3]).toEqual({ grupo: 'Curva B', opcoes: [['B:10', 'B10'], ['B:16', 'B16'], ['B:20', 'B20'], ['B:125', 'B125']] });
  expect(o.opcoes[6]).toEqual({ grupo: 'Acima de 125 A', opcoes: [[':160', '160 A']] });
});

test('fixado, acima de 125 A, fora da série e sem resultado', () => {
  const fixado = opcoesDeDisjuntor({ disjuntor: 16, curva: 'D' }, 16, SERIE);
  expect([fixado.valor, textoDe(fixado)]).toEqual(['D:16', 'D16']);
  expect(planas(fixado)[1]).toEqual(['auto:C', 'Automático, curva C']);
  expect(textoDe(opcoesDeDisjuntor({ disjuntor: 160, curva: 'B' }, 160, SERIE))).toBe('160 A');
  expect(textoDe(opcoesDeDisjuntor({ disjuntor: null, curva: 'B' }, 160, SERIE))).toBe('Automático (160 A)');
  expect(textoDe(opcoesDeDisjuntor({ disjuntor: 63, curva: 'C' }, 63, SERIE))).toBe('C63');
  expect(textoDe(opcoesDeDisjuntor({ disjuntor: null, curva: 'C' }, undefined, SERIE))).toBe('Automático, curva C');
});

test('cada valor volta ao que era; acima de 125 A a curva guardada fica', () => {
  for (const trecho of [{ disjuntor: null, curva: 'D' }, { disjuntor: 16, curva: 'B' }, { disjuntor: 160, curva: 'D' }, { disjuntor: 2.5, curva: 'C' }] as const) {
    expect(escolhaDeDisjuntor(opcoesDeDisjuntor(trecho, 16, SERIE).valor, trecho.curva)).toEqual(trecho);
  }
  expect(escolhaDeDisjuntor(':160', 'B')).toEqual({ disjuntor: 160, curva: 'B' });
  expect(escolhaDeDisjuntor('auto:B', 'D')).toEqual({ disjuntor: null, curva: 'B' });
});

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { delete (Element.prototype as Partial<Element>).scrollIntoView; });

test('na tabela e no detalhe: uma lista só, que muda corrente e curva e guarda o tipo', async () => {
  const projeto = projetoComCurto();
  projeto.circuitos[0].trecho.tipoDisjuntor = 'Caixa moldada';
  await banco.estudos.put(estudoQuadros({ id: 'lista', rascunhos: {}, emissoes: [], projeto }));
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  const trecho = async () => (await banco.estudos.get('lista') as EstudoQuadros).projeto.circuitos[0].trecho;
  const lista = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Disjuntor, circuito 1' });
  expect(lista()).toHaveValue('C:16');
  await usuario.selectOptions(lista(), 'B10');
  expect(lista()).toHaveValue('B:10');
  await waitFor(async () => expect(await trecho()).toMatchObject({ disjuntor: 10, curva: 'B', tipoDisjuntor: 'Caixa moldada' }));
  await usuario.selectOptions(lista(), 'Automático, curva D');
  expect(within(lista()).getByRole<HTMLOptionElement>('option', { name: /^Automático \(D\d/ }).selected).toBe(true);
  await waitFor(async () => expect(await trecho()).toMatchObject({ disjuntor: null, curva: 'D' }));
  // Enter desce para a linha de baixo, como nas outras colunas, e Shift+Enter volta.
  lista().focus();
  await usuario.keyboard('{Enter}');
  expect(screen.getByRole('combobox', { name: 'Disjuntor, circuito 3' })).toHaveFocus();
  await usuario.keyboard('{Shift>}{Enter}{/Shift}');
  expect(lista()).toHaveFocus();
  await usuario.click(screen.getByRole('button', { name: /detalhar circuito 1/ }));
  const detalhe = await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ });
  expect(within(detalhe).queryByRole('combobox', { name: 'Curva do disjuntor' })).not.toBeInTheDocument();
  await usuario.selectOptions(within(detalhe).getByRole('combobox', { name: 'Disjuntor' }), 'C20');
  await waitFor(async () => expect(await trecho()).toMatchObject({ disjuntor: 20, curva: 'C' }));
  expect(lista()).toHaveValue('C:20');
});
