import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carga, circuito, corfio, estudoQuadros, projeto, trafoDaCarga } from '../../testes/quadros';
import { limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});
afterEach(() => vi.unstubAllGlobals());

// O exemplo trifásico: 10 kW, FP 0,92, 20 m até o transformador de 15 kVA e 3 m até a carga.
const pronto = (mudar: (e: EstudoQuadros) => void = () => {}, comTrafo = true) => {
  const e = estudoQuadros({
    rascunhos: {}, emissoes: [],
    projeto: projeto({
      tensaoLinha: 380, tensaoFase: 220,
      circuitos: [circuito('c1', 'QDG', 'ABC', [carga({ id: 'k1', potencia: 10000, fp: 0.92 })], {
        numero: '1', nome: 'Torno', comNeutro: !comTrafo, trecho: { comprimento: 20 },
        ...(comTrafo && { transformador: trafoDaCarga({ secundario: { comprimento: 3 } }) }),
      })],
    }),
  });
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
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  return usuario;
}
async function detalhar(e = pronto()) {
  const usuario = await abrir(e);
  await usuario.click(screen.getByRole('button', { name: 'Detalhar circuito 1' }));
  await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ });
  return usuario;
}
const bloco = (nome: string | RegExp) => within(screen.getByRole('region', { name: nome }));
const valor = (onde: ReturnType<typeof within>, rotulo: string | RegExp) => onde.getByText(rotulo, { selector: 'dt' }).nextElementSibling!;
const marca = () => screen.getByRole<HTMLInputElement>('checkbox', { name: 'Transformador antes da carga' });
const linha = () => document.querySelector<HTMLElement>('tr[data-id="c1"]')!;
const fases = () => screen.getAllByRole('combobox', { name: /^Fases/ });
const situacaoDoProjeto = () => screen.getByRole('status', { name: 'Situação do projeto' });

test('os dois trechos com a tensão deles, o resumo da queda e a linha da tabela', async () => {
  await detalhar();
  const antes = bloco('Do quadro ao transformador (380 V)');
  const depois = bloco('Do transformador à carga (220 V)');
  expect(valor(antes, 'Corrente de projeto')).toHaveTextContent('17,06 A');
  expect(valor(depois, 'Corrente de projeto')).toHaveTextContent('28,53 A');
  for (const onde of [antes, depois]) {
    for (const rotulo of ['Seção', 'Disjuntor', 'Queda do trecho']) expect(valor(onde, rotulo)).not.toHaveTextContent('–');
  }
  const queda = bloco('Queda de tensão do circuito');
  expect(valor(queda, 'Transformador (interna)')).toHaveTextContent('2,48%');
  expect(valor(queda, /^Total do circuito/)).toHaveTextContent('%');
  expect(valor(queda, /^Acumulada até a carga/)).toHaveTextContent('%');
  expect(linha()).toHaveTextContent('via TR1, 15 kVA, 380 V para 220 V');
  expect(within(linha()).getByRole('button', { name: /^ATENDE/ })).toBeInTheDocument();
  expect(linha()).toHaveTextContent(valor(queda, /^Acumulada até a carga/).textContent!);
  // As memórias dos dois trechos ficam à mão, recolhidas.
  expect(screen.getAllByText('Memória de cálculo', { selector: 'summary' })).toHaveLength(2);
});

test('marcar num circuito com neutro: placa vazia, o neutro sai e a tela diz; desmarcar sem placa volta ao que era', async () => {
  const usuario = await detalhar(pronto(() => {}, false));
  await usuario.click(marca());
  expect(screen.getByRole('textbox', { name: 'Nome do transformador' })).toHaveValue('TR1');
  expect(screen.getByRole('combobox', { name: 'Ligação' })).toHaveValue('triangulo-estrela');
  expect(screen.getByRole('combobox', { name: 'Tensão do secundário' })).toHaveValue('');
  expect(screen.getByRole('checkbox', { name: 'Com neutro' })).not.toBeChecked();
  expect(screen.getByText(/^O neutro do circuito saiu/)).toBeInTheDocument();
  expect(linha()).toHaveTextContent('via TR1, – kVA, 380 V para – V');
  expect(within(linha()).queryByRole('button', { name: /^ATENDE/ })).not.toBeInTheDocument();
  expect(valor(bloco('Queda de tensão do circuito'), /^Total do circuito/)).toHaveTextContent('–');
  await usuario.click(marca());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Com neutro' })).toBeChecked();
  await salvar(usuario);
  await waitFor(async () => expect('transformador' in (await gravado()).projeto.circuitos[0]).toBe(false));
  expect((await gravado()).rascunhos).toEqual({});
});

test('com as fases trocadas depois de marcar, desmarcar não traz o neutro antigo', async () => {
  const usuario = await detalhar(pronto(() => {}, false));
  await usuario.click(marca());
  await usuario.selectOptions(within(screen.getByRole('region', { name: /^Detalhe: Circuito 1/ })).getByRole('combobox', { name: 'Fases' }), 'A');
  expect(screen.getByText(/O circuito ganhou neutro/)).toBeInTheDocument();
  await usuario.click(marca());
  expect(screen.getByRole('checkbox', { name: 'Com neutro' })).toBeChecked();
});

test('desmarcar com a placa preenchida pede confirmação e diz o que se apaga', async () => {
  const usuario = await detalhar();
  await usuario.click(marca());
  const dialogo = within(screen.getByRole('dialog'));
  expect(dialogo.getByText(/Os dados dele e do trecho depois dele serão apagados/)).toBeInTheDocument();
  await usuario.click(dialogo.getByRole('button', { name: 'Retirar' }));
  expect(marca()).not.toBeChecked();
  // Aberto já com o transformador, não se sabe como era o neutro: a tela manda conferir.
  expect(screen.getByRole('checkbox', { name: 'Com neutro' })).not.toBeChecked();
  expect(screen.getByText(/O circuito está sem neutro/)).toBeInTheDocument();
});

test('mudar as fases na tabela acerta a ligação e avisa', async () => {
  const usuario = await abrir();
  await usuario.selectOptions(fases()[0], 'AB');
  expect(screen.getByText(/a ligação do transformador passou a monofásico; a tensão depois dele ficou em 220 V/)).toBeInTheDocument();
  expect(linha()).toHaveTextContent('380 V para 220 V');
  await usuario.click(screen.getByRole('button', { name: 'Detalhar circuito 1' }));
  expect(await screen.findByRole('textbox', { name: 'Tensão depois do transformador' })).toHaveValue('220');
  expect(screen.getByRole('combobox', { name: 'Ligação' })).toHaveValue('monofasico');
  expect(screen.getByRole('region', { name: 'Do quadro ao transformador (380 V)' })).toBeInTheDocument();
});

test('campo por terminar: “–” no que depende dele, na linha, no resumo e no quadro', async () => {
  const usuario = await detalhar();
  await usuario.type(screen.getByRole('textbox', { name: 'Potência' }), 'x');
  expect(linha()).toHaveTextContent('via TR1, – kVA, 380 V para 220 V');
  expect(within(linha()).queryByRole('button', { name: /^ATENDE/ })).not.toBeInTheDocument();
  expect(valor(bloco('Queda de tensão do circuito'), /^Total do circuito/)).toHaveTextContent('–');
  expect(situacaoDoProjeto()).not.toHaveTextContent(/^ATENDE$/);
  expect(valor(within(screen.getByRole('group', { name: 'Quadro QDG' })), 'Corrente do alimentador')).toHaveTextContent('–');
});

test('transformador sobrecarregado: NÃO ATENDE na linha, no detalhe, no quadro e no projeto', async () => {
  await detalhar(pronto((e) => { e.projeto.circuitos[0].transformador!.potencia = 9; e.projeto.circuitos[0].transformador!.perdasTotais = 200; }));
  expect(within(linha()).getByRole('button', { name: /^NÃO ATENDE/ })).toBeInTheDocument();
  const detalhe = bloco(/^Detalhe: Circuito 1/);
  expect(detalhe.getByRole('heading', { name: /^Circuito 1/ }).nextElementSibling).toHaveTextContent(/^NÃO ATENDE$/);
  expect(bloco('Do quadro ao transformador (380 V)').getByText('ATENDE (só este trecho)')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^QDG/ })).toHaveTextContent('NÃO ATENDE');
  expect(situacaoDoProjeto()).toHaveTextContent(/^NÃO ATENDE$/);
});

test('reprovado pela queda: o trecho depois do transformador mostra o motivo do circuito', async () => {
  await detalhar(pronto((e) => {
    const c = e.projeto.circuitos[0];
    Object.assign(c.trecho, { comprimento: 300, secao: 4 });
    Object.assign(c.transformador!.secundario, { comprimento: 150, secao: 6 });
  }));
  for (const nome of ['Do quadro ao transformador (380 V)', 'Do transformador à carga (220 V)']) {
    expect(bloco(nome).getByText(/^Queda de tensão do circuito de/)).toBeInTheDocument();
    expect(bloco(nome).queryByText('ATENDE', { exact: true })).not.toBeInTheDocument();
  }
});

test('só com transformador de circuito não há opção de recomeçar a queda', async () => {
  const usuario = await abrir();
  await usuario.click(screen.getByRole('button', { name: 'Cargas e demanda' }));
  expect(screen.queryByRole('combobox', { name: 'Queda de tensão depois do transformador' })).not.toBeInTheDocument();
  expect(screen.getByText('Perdas nos transformadores, à parte')).toBeInTheDocument();
});

test('“Sugerir fases” com o transformador por completar diz o que falta', async () => {
  await abrir(pronto((e) => { e.projeto.circuitos[0].transformador!.potencia = null; }));
  expect(screen.getByRole('button', { name: 'Sugerir fases' })).toBeDisabled();
  expect(screen.getByText(/dados do transformador do circuito 1/)).toBeInTheDocument();
});

test('verificações: “Ir” do transformador abre o detalhe do circuito', async () => {
  const usuario = await abrir(pronto((e) => { e.projeto.circuitos[0].transformador!.potencia = null; }));
  await usuario.click(screen.getByRole('button', { name: 'Verificações' }));
  await usuario.click(screen.getAllByRole('button', { name: /^Ir para QDG, Circuito 1 “Torno”, transformador TR1/ })[0]);
  expect(await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ })).toBeInTheDocument();
});

test('excluir um circuito só com transformador pede confirmação', async () => {
  const usuario = await abrir(pronto((e) => { Object.assign(e.projeto.circuitos[0], { nome: '', cargas: [] }); }));
  await usuario.click(screen.getByRole('button', { name: 'Excluir circuito 1' }));
  expect(within(screen.getByRole('dialog')).getByText(/e o transformador dele/)).toBeInTheDocument();
});

test('no celular, o cartão mostra o transformador e os dois trechos com a tensão de cada um', async () => {
  simularCelular();
  await abrir();
  const cartao = within(document.querySelector<HTMLElement>('li[data-alvo="c1"]')!);
  expect(document.querySelector('li[data-alvo="c1"] > .cabecalho span')).toHaveTextContent(/^ATENDE$/);
  expect(cartao.getByText('via TR1, 15 kVA, 380 V para 220 V')).toBeInTheDocument();
  expect(await cartao.findByText('Do quadro ao transformador (380 V)')).toBeInTheDocument();
  expect(cartao.getByText('Do transformador à carga (220 V)')).toBeInTheDocument();
  expect(cartao.getByText(/corrente 17,06 A/)).toBeInTheDocument();
  expect(cartao.getByText(/corrente 28,53 A/)).toBeInTheDocument();
  expect(cartao.queryByRole('textbox')).not.toBeInTheDocument();
});

test('no celular, o campo por terminar não mostra o valor antigo', async () => {
  simularCelular();
  await abrir(pronto((e) => {
    e.rascunhos = { 'c1:trafo': { potencia: '1x', tensaoLinha: '2x' }, 'c1:secundario': { comprimento: '3x' } };
  }));
  const cartao = within(document.querySelector<HTMLElement>('li[data-alvo="c1"]')!);
  expect(cartao.getByText('via TR1, – kVA, 380 V para – V')).toBeInTheDocument();
  await cartao.findByText('Do transformador à carga (– V)');
  expect(cartao.queryByText(/15 kVA|comprimento 3 m|para 220 V|220\/127/)).not.toBeInTheDocument();
  expect(cartao.queryByText('ATENDE', { exact: true })).not.toBeInTheDocument();
});

const dois = () => pronto((e) => {
  const [c] = e.projeto.circuitos;
  e.projeto.circuitos.push({ ...structuredClone(c), id: 'c2', numero: '2', nome: 'Forno', cargas: [{ ...c.cargas[0], id: 'k2' }] });
});
const avisos = () => [...document.querySelectorAll('.aviso-do-circuito')];
const faseDe = (n: number) => screen.getByRole('combobox', { name: `Fases, circuito ${n}` });

test('um aviso por circuito, na linha dele, que outro circuito, outra aba e outro quadro não apagam', async () => {
  const usuario = await abrir(dois());
  await usuario.selectOptions(faseDe(1), 'AB');
  await usuario.selectOptions(faseDe(2), 'A');
  expect(avisos()).toHaveLength(2);
  expect(linha().nextElementSibling).toHaveTextContent('As fases do circuito 1 mudaram');
  await usuario.click(screen.getByRole('button', { name: 'Verificações' }));
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  expect(avisos()).toHaveLength(2);
  await usuario.click(screen.getByRole('button', { name: 'Adicionar quadro abaixo' }));
  expect(avisos()).toHaveLength(0);
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Quadro' }), 'QDG');
  expect(avisos()).toHaveLength(2);
  await usuario.click(within(linha().nextElementSibling as HTMLElement).getByRole('button', { name: 'Entendi' }));
  expect(faseDe(1)).toHaveFocus();
  expect(avisos()).toHaveLength(1);
  await usuario.click(screen.getByRole('button', { name: 'Excluir circuito 2' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
  expect(avisos()).toHaveLength(0);
});

test('o aviso velho sai quando deixa de ser verdade, e voltar as fases devolve o circuito como era', async () => {
  const usuario = await abrir();
  const antes = structuredClone((await gravado()).projeto.circuitos[0]);
  await usuario.selectOptions(faseDe(1), 'AC');
  await usuario.selectOptions(faseDe(1), 'ABC');
  expect(avisos()).toHaveLength(1);
  expect(avisos()[0]).toHaveTextContent('220/127 V');
  await salvar(usuario);
  await waitFor(async () => expect((await gravado()).alteradoEm).not.toBe('2026-01-11T12:00:00.000Z'));
  expect((await gravado()).projeto.circuitos[0]).toEqual(antes);
  await usuario.click(screen.getByRole('button', { name: 'Detalhar circuito 1' }));
  await usuario.click(await screen.findByRole('checkbox', { name: 'Com neutro' }));
  expect(avisos()).toHaveLength(0);
});

test('no detalhe, o aviso fica junto do controle usado, também na tabela, e “Entendi” devolve o foco', async () => {
  const usuario = await detalhar();
  const detalhe = () => within(screen.getByRole('region', { name: /^Detalhe: Circuito 1/ }));
  await usuario.selectOptions(detalhe().getByRole('combobox', { name: 'Ligação' }), 'monofasico');
  expect(avisos()).toHaveLength(1);
  const daLigacao = detalhe().getByText(/^A ligação do circuito 1 mudou: a tensão depois dele ficou em 220 V/);
  expect(daLigacao.closest('fieldset')).not.toBeNull();
  await usuario.click(within(daLigacao.parentElement!).getByRole('button', { name: 'Entendi' }));
  expect(detalhe().getByRole('combobox', { name: 'Ligação' })).toHaveFocus();
  expect(avisos()).toHaveLength(0);
  await usuario.selectOptions(detalhe().getByRole('combobox', { name: 'Fases' }), 'ABC');
  await usuario.selectOptions(detalhe().getByRole('combobox', { name: 'Fases' }), 'A');
  const dasFases = detalhe().getByText(/^As fases do circuito 1 mudaram/);
  await usuario.click(within(dasFases.parentElement!).getByRole('button', { name: 'Entendi' }));
  expect(detalhe().getByRole('combobox', { name: 'Fases' })).toHaveFocus();
  // Na tabela, com o detalhe aberto, o aviso aparece nos dois lugares.
  await usuario.selectOptions(faseDe(1), 'ABC');
  expect(avisos()).toHaveLength(2);
});

test('com o trecho 2 preenchido e a placa vazia, desmarcar pede confirmação', async () => {
  await (await detalhar(pronto((e) => {
    Object.assign(e.projeto.circuitos[0].transformador!, {
      tensaoLinha: null, tensaoFase: null, potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null,
    });
  }))).click(marca());
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

test('a coluna Queda da tabela é a do circuito inteiro', async () => {
  await detalhar();
  const total = valor(bloco('Queda de tensão do circuito'), /^Total do circuito/).textContent!;
  expect([...linha().querySelectorAll('td')].map((td) => td.textContent)).toContain(total);
  expect(bloco('Do quadro ao transformador (380 V)').getByText('Tensão na chegada ao transformador', { exact: false })).toBeInTheDocument();
});
