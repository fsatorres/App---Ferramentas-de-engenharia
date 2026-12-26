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
  expect(screen.getByText(/^O app tirou o neutro do circuito 1: no triângulo-estrela, o trecho antes do transformador não leva neutro\.$/)).toBeInTheDocument();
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
  // O neutro voltou a ser como antes de marcar: não se fala dele.
  expect(screen.getByText(/^O app ajustou o circuito 1: a ligação do transformador passou a monofásico/)).not.toHaveTextContent('circuito ganhou neutro');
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
  expect(linha().nextElementSibling).toHaveTextContent('O app ajustou o circuito 1: ');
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
  expect(avisos()).toHaveLength(0);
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
  const daLigacao = detalhe().getByText(/^O app ajustou o circuito 1: a tensão depois do transformador ficou em 220 V/);
  expect(daLigacao.closest('fieldset')).not.toBeNull();
  await usuario.click(within(daLigacao.parentElement!).getByRole('button', { name: 'Entendi' }));
  expect(detalhe().getByRole('combobox', { name: 'Ligação' })).toHaveFocus();
  expect(avisos()).toHaveLength(0);
  await usuario.selectOptions(detalhe().getByRole('combobox', { name: 'Fases' }), 'ABC');
  await usuario.selectOptions(detalhe().getByRole('combobox', { name: 'Fases' }), 'A');
  const dasFases = detalhe().getByText(/^O app ajustou o circuito 1: /);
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

const TRIFASICO_PARA_MONO = /a ligação do transformador passou a monofásico; a tensão depois dele ficou em 220 V.*confira a placa/;
const faseDoDetalhe = () => within(screen.getByRole('region', { name: /^Detalhe: Circuito 1/ })).getByRole('combobox', { name: 'Fases' });

const comNeutroNaCarga = () => pronto((e) => {
  e.projeto.circuitos[0].transformador!.comNeutro = true;
});

describe.each([
  ['na tabela', () => abrir(comNeutroNaCarga()), () => faseDe(1)],
  ['no detalhe', () => detalhar(comNeutroNaCarga()), () => faseDoDetalhe()],
])('o aviso %s compara com o circuito de antes da primeira mudança', (_, comecar, controle) => {
  test('a segunda mudança, com o mesmo número de fases, não apaga o que continua verdade', async () => {
    const usuario = await comecar();
    await usuario.selectOptions(controle(), 'AC');
    await usuario.selectOptions(controle(), 'BC');
    expect(avisos().length).toBeGreaterThan(0);
    expect(avisos()[0]).toHaveTextContent(TRIFASICO_PARA_MONO);
    expect(avisos()[0]).toHaveTextContent('A carga ficou sem neutro');
  });

  test('com outra mudança, diz a ligação, a tensão, os neutros e que se confira a placa', async () => {
    const usuario = await comecar();
    await usuario.selectOptions(controle(), 'AC');
    await usuario.selectOptions(controle(), 'A');
    expect(avisos()[0]).toHaveTextContent(TRIFASICO_PARA_MONO);
    expect(avisos()[0]).toHaveTextContent('O circuito ganhou neutro. A carga ficou sem neutro.');
  });

  test('de volta ao que era, o aviso some', async () => {
    const usuario = await comecar();
    await usuario.selectOptions(controle(), 'AC');
    await usuario.selectOptions(controle(), 'ABC');
    expect(avisos()).toHaveLength(0);
  });
});

test('“Entendi” recomeça a contagem', async () => {
  const usuario = await abrir();
  await usuario.selectOptions(faseDe(1), 'AC');
  await usuario.click(screen.getByRole('button', { name: 'Entendi' }));
  await usuario.selectOptions(faseDe(1), 'A');
  expect(avisos()[0]).toHaveTextContent('O app ajustou o circuito 1: o circuito ganhou neutro.');
  expect(avisos()[0]).not.toHaveTextContent('monofásico');
  // A volta ao de antes das trocas continua valendo.
  await usuario.selectOptions(faseDe(1), 'ABC');
  expect(screen.getByRole('button', { name: /^ATENDE: detalhar circuito 1/ })).toBeInTheDocument();
});

const tres = () => pronto((e) => {
  const [c] = e.projeto.circuitos;
  for (const [n, potencia, fase] of [[2, 9000, 'AC'], [3, 5000, 'C']] as const) {
    const { transformador: _, ...semTrafo } = structuredClone(c);
    e.projeto.circuitos.push({
      ...semTrafo, id: `c${n}`, numero: String(n), fases: [...fase] as ('A' | 'B' | 'C')[], cargas: [{ ...c.cargas[0], id: `k${n}`, potencia }],
    });
  }
});

test('“Sugerir fases” de AC para AB mantém o aviso: ligação, tensões e neutros não mudaram', async () => {
  const usuario = await abrir(tres());
  await usuario.selectOptions(faseDe(1), 'AC');
  await usuario.click(screen.getByRole('button', { name: 'Sugerir fases' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Aplicar' }));
  expect(faseDe(1)).toHaveValue('AB');
  expect(avisos()[0]).toHaveTextContent(TRIFASICO_PARA_MONO);
});

test('com a tensão sendo digitada, o aviso não afirma a antiga', async () => {
  const usuario = await detalhar();
  await usuario.selectOptions(faseDoDetalhe(), 'AC');
  const campo = screen.getByRole('textbox', { name: 'Tensão depois do transformador' });
  await usuario.type(campo, 'x');
  expect(avisos()[0]).toHaveTextContent('passou a monofásico; confira a placa');
  expect(avisos()[0]).not.toHaveTextContent('220 V');
});

test('o aviso e o circuito de antes passam por “Cabos” e “Configurações”; trocar de estudo os descarta', async () => {
  const usuario = await abrir();
  await usuario.selectOptions(faseDe(1), 'AC');
  for (const pagina of ['Cabos', 'Configurações']) {
    await usuario.click(screen.getByRole('button', { name: pagina }));
    await usuario.click(screen.getByRole('button', { name: 'Projeto' }));
    expect((await screen.findAllByRole('combobox', { name: 'Fases, circuito 1' }))[0]).toHaveValue('AC');
    expect(avisos()[0]).toHaveTextContent(TRIFASICO_PARA_MONO);
  }
  // O de antes também passou: a volta devolve a estrela ou o triângulo de antes e apaga o aviso.
  await usuario.selectOptions(faseDe(1), 'ABC');
  expect(avisos()).toHaveLength(0);
  await usuario.selectOptions(faseDe(1), 'AC');
  await usuario.click(screen.getByRole('button', { name: 'Novo estudo' }));
  await usuario.click(screen.getByRole('button', { name: 'Quadros e demanda' }));
  await usuario.click(await screen.findByRole('button', { name: /^Abrir Galpão de exemplo/ }));
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  expect(avisos()).toHaveLength(0);
});

test('a volta é à última situação com aquelas fases, mesmo depois de uma ligação escolhida à mão', async () => {
  const usuario = await detalhar();
  await usuario.selectOptions(faseDoDetalhe(), 'AC');
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Ligação' }), 'triangulo-estrela');
  await usuario.selectOptions(faseDoDetalhe(), 'ABC');
  while (avisos().length) await usuario.click(within(avisos()[0] as HTMLElement).getByRole('button', { name: 'Entendi' }));
  await usuario.selectOptions(faseDoDetalhe(), 'AC');
  expect(screen.getByRole('combobox', { name: 'Ligação' })).toHaveValue('monofasico');
  await usuario.selectOptions(faseDoDetalhe(), 'ABC');
  expect(avisos()).toHaveLength(0);
});

describe('o aviso pela tela', () => {
  const caixa = (nome: string) => screen.getByRole('textbox', { name: nome });
  const escolher = (nome: string) => screen.getByRole('combobox', { name: nome });
  const escrever = async (usuario: ReturnType<typeof userEvent.setup>, nome: string, texto: string) => {
    await usuario.clear(caixa(nome));
    await usuario.type(caixa(nome), texto);
  };

  test('N4 e N5: a tensão meio digitada é dita ao ser descartada, e o monofásico não fica com tensão de fase', async () => {
    const usuario = await detalhar();
    await usuario.selectOptions(faseDoDetalhe(), 'AC');
    await usuario.click(screen.getAllByRole('button', { name: 'Entendi' })[0]);
    await escrever(usuario, 'Tensão depois do transformador', '11x');
    await usuario.selectOptions(faseDoDetalhe(), 'ABC');
    expect(avisos()[0]).toHaveTextContent('o que estava digitado na tensão (“11x”) foi descartado; informe a tensão de novo; confira a placa.');
    await usuario.selectOptions(escolher('Tensão do secundário'), 'outra');
    await escrever(usuario, 'Tensão de linha do secundário', '21x');
    await escrever(usuario, 'Tensão de fase do secundário', '127');
    await usuario.selectOptions(faseDoDetalhe(), 'AC');
    expect(avisos()[0]).toHaveTextContent('(“21x”) foi descartado');
    await escrever(usuario, 'Tensão depois do transformador', '380');
    await salvar(usuario);
    await waitFor(async () => expect((await gravado()).projeto.circuitos[0].transformador).toMatchObject({
      ligacao: 'monofasico', tensaoLinha: 380, tensaoFase: null,
    }));
  });

  test('N6 e N8: o neutro que saiu continua dito com outra ligação e com outro tipo, junto do controle usado', async () => {
    const usuario = await detalhar(pronto(() => {}, false));
    await usuario.click(marca());
    await usuario.selectOptions(escolher('Tipo'), 'auto');
    const aviso = screen.getByText(/^O app ajustou o circuito 1: a ligação do transformador passou a estrela-estrela; confira a placa\. O circuito ficou sem neutro\.$/, { selector: 'fieldset *' });
    await usuario.click(within(aviso.parentElement!).getByRole('button', { name: 'Entendi' }));
    expect(escolher('Tipo')).toHaveFocus();
    expect(avisos()).toHaveLength(0);
  });

  test('N6: desmarcado sem se saber como era o neutro, trocar as fases não apaga o aviso', async () => {
    const usuario = await detalhar();
    await usuario.click(marca());
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar' }));
    await usuario.selectOptions(faseDoDetalhe(), 'AC');
    expect(avisos()[0]).toHaveTextContent('O circuito está sem neutro: confira a marca “Com neutro”.');
  });

  test('N7 e N9: a tensão perdida é dita, e trocar a ligação não culpa as fases', async () => {
    const usuario = await detalhar();
    await usuario.selectOptions(faseDoDetalhe(), 'AC');
    await usuario.selectOptions(faseDoDetalhe(), 'ABC');
    await usuario.selectOptions(escolher('Tensão do secundário'), 'outra');
    await escrever(usuario, 'Tensão de linha do secundário', '21x');
    await usuario.selectOptions(escolher('Ligação'), 'monofasico');
    expect(avisos()[0]).toHaveTextContent('O app ajustou o circuito 1: o que estava digitado na tensão (“21x”) foi descartado; '
      + 'informe a tensão de novo; confira a placa.');
  });
});

test('com a queda até o quadro comendo o total, o limite do circuito é o que sobra, e diz de onde vem', async () => {
  await detalhar(pronto((e) => { e.projeto.quedaInicialPct = 2; }));
  const queda = bloco('Queda de tensão do circuito');
  expect(queda.getByText(/^Total do circuito \(limite 2,\d\d%: o que sobra dos 5% do total\)$/, { selector: 'dt' })).toBeInTheDocument();
});

const NA_SAIDA = /^NÃO ATENDE: queda acumulada de [\d,]+% na saída, acima do total de 5%$/;

test('a reprovação do próprio transformador sai no bloco dele, no detalhe', async () => {
  await detalhar(pronto((e) => { e.projeto.quedaInicialPct = 4; }));
  expect(screen.getByText(NA_SAIDA)).toBeInTheDocument();
});

test('a reprovação do próprio transformador sai no bloco dele, no celular', async () => {
  simularCelular();
  await abrir(pronto((e) => { e.projeto.quedaInicialPct = 4; }));
  expect(await screen.findByText(NA_SAIDA)).toBeInTheDocument();
});
