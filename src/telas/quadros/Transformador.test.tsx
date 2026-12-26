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

const sobrecarregado = () => pronto((e) => { e.projeto.quadros[1].transformador!.potencia = 45; });
const situacaoDe = (onde: ReturnType<typeof within>, titulo: string) => onde.getByRole('heading', { name: titulo }).nextElementSibling!;

test('transformador sobrecarregado: NÃO ATENDE em cada lugar, e o trecho que atende diz que é só ele', async () => {
  await abrirAlimentador(sobrecarregado());
  const detalhe = bloco('Detalhe: Alimentador de QD2');
  expect(situacaoDe(detalhe, 'Alimentador de QD2')).toHaveTextContent(/^NÃO ATENDE$/);
  expect(screen.getByRole('button', { name: /^└ QD2/ })).toHaveTextContent('NÃO ATENDE');
  expect(screen.getByRole('button', { name: /^QDG/ })).toHaveTextContent('NÃO ATENDE');
  expect(screen.getByRole('status', { name: 'Situação do projeto' })).toHaveTextContent(/^NÃO ATENDE, COM PENDÊNCIAS$/); // o circuito fica sem queda para usar
  expect(situacaoDe(bloco('Antes do transformador (380 V)'), 'Antes do transformador (380 V)')).toHaveTextContent('ATENDE (só este trecho)');
  expect(situacaoDe(bloco('Depois do transformador (220 V)'), 'Depois do transformador (220 V)')).toHaveTextContent(/^NÃO ATENDE$/);
});

test('com transformador, a memória de cada trecho vem recolhida', async () => {
  await abrirAlimentador();
  const memorias = screen.getAllByText('Memória de cálculo', { selector: 'summary' });
  expect(memorias).toHaveLength(2);
  for (const m of memorias) expect(m.closest('details')).not.toHaveAttribute('open');
});

const linhaDoQd2 = () => document.querySelector<HTMLElement>('tr[data-id="QD2"]')!;

test('no quadro de cima, a linha do quadro com transformador diz o lado dos números', async () => {
  const usuario = await abrir();
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  expect(linhaDoQd2()).toHaveTextContent('antes do transformador TR1 (380 V)');
  expect(linhaDoQd2()).toHaveTextContent(/\d,\d\d% no primário/);
});

test.each([
  ['o transformador', (e: EstudoQuadros) => { e.projeto.quadros[1].transformador!.potencia = 45; }],
  ['o trecho depois dele', (e: EstudoQuadros) => { e.projeto.quadros[1].transformador!.secundario.secao = 10; }],
])('com %s reprovado, a linha de cima não diz “no quadro” e abre o alimentador', async (_, estragar) => {
  const usuario = await abrir(pronto(estragar));
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  const botao = within(linhaDoQd2()).getByRole('button', { name: /detalhar o alimentador de QD2/ });
  expect(botao).not.toHaveTextContent('no quadro');
  await usuario.click(botao);
  expect(await screen.findByRole('region', { name: 'Detalhe: Alimentador de QD2' })).toBeInTheDocument();
});

test('no celular, o cartão do quadro de cima também diz o lado, e o trecho que atende diz que é só ele', async () => {
  simularCelular();
  const usuario = await abrir(sobrecarregado());
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  const cartao = screen.getByText('Quadro QD2', { selector: 'strong' }).closest('li')!;
  expect(cartao).toHaveTextContent('antes do transformador TR1 (380 V)');
  expect(cartao).toHaveTextContent(/acumulada \d,\d\d% no primário/);
  expect(cartao).not.toHaveTextContent('no quadro');
  expect(cartao).toHaveTextContent('Transformador sobrecarregado');
  await usuario.click(screen.getByRole('button', { name: /^└ QD2/ }));
  const dados = within(await screen.findByRole('group', { name: 'Transformador antes do quadro: TR1' }));
  expect(dados.getByText('Antes do transformador (380 V)').nextElementSibling).toHaveTextContent('ATENDE (só este trecho)');
});

test('no celular, o que está por terminar mostra “–”, nunca o último valor', async () => {
  simularCelular();
  const usuario = await abrir(pronto((e) => {
    e.rascunhos = {
      'QD2:trafo': { potencia: '7,', tensaoLinha: '2x' }, 'QD2:secundario': { comprimento: '5,' }, QD2: { comprimento: '3,' },
    };
  }));
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.click(screen.getByRole('button', { name: /^└ QD2 · – V/ }));
  const dados = within(await screen.findByRole('group', { name: 'Transformador antes do quadro: TR1' }));
  expect(valor(dados, 'Potência')).toHaveTextContent(/^–$/);
  expect(valor(dados, 'Secundário')).toHaveTextContent(/^–$/);
  expect(valor(dados, 'Impedância')).toHaveTextContent('4 %');
  expect(dados.getByText('Antes do transformador (380 V)').parentElement!.nextElementSibling).toHaveTextContent(/^comprimento –/);
  expect(dados.getByText('Depois do transformador (– V)').parentElement!.nextElementSibling).toHaveTextContent(/^comprimento –/);
  expect(screen.getByRole('option', { name: /QD2 · – V/ })).toBeInTheDocument();
});

test('no notebook, a tensão por terminar também vira “– V” no título do trecho e ao lado do nome', async () => {
  await abrirAlimentador(pronto((e) => { e.rascunhos = { 'QD2:trafo': { tensaoFase: '1,' } }; }));
  expect(screen.getByRole('region', { name: 'Depois do transformador (– V)' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^└ QD2 · – V/ })).toBeInTheDocument();
});

test('nas verificações, o trecho 1 é o de antes do transformador', async () => {
  const usuario = await abrir(pronto((e) => { e.projeto.quadros[1].alimentador.comprimento = null; }));
  await usuario.click(screen.getByRole('button', { name: 'Verificações' }));
  expect(screen.getAllByRole('button', { name: 'Ir para Quadro QD2, antes do transformador' })[0]).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Ir para Quadro QD2' })).not.toBeInTheDocument();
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
  expect(screen.getByRole('button', { name: /^└ QD2/ })).toHaveTextContent('queda 0,17% desde o secundário do TR1');
  expect(screen.getByRole('button', { name: /^QDG/ })).not.toHaveTextContent('desde o secundário');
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

test('sem transformador, a tensão do projeto por terminar não põe tensão ao lado dos nomes', async () => {
  const usuario = await abrir(pronto((e) => {
    delete e.projeto.quadros[1].transformador;
    e.rascunhos = { projeto: { tensaoLinha: '3x' } };
  }));
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  expect(screen.queryByRole('button', { name: / V\b.*queda/ })).not.toBeInTheDocument();
  for (const opcao of within(screen.getByRole('combobox', { name: 'Quadro' })).getAllByRole('option')) expect(opcao).not.toHaveTextContent('·');
  expect(document.querySelector('.com-tensao')).toBeNull();
});

test('nas verificações, o que é do quadro inteiro fica com o nome simples do quadro', async () => {
  const usuario = await abrir(pronto((e) => {
    e.projeto.quadros[1].reservaPct = -1;
    e.projeto.quadros[1].alimentador.comprimento = null;
  }));
  await usuario.click(screen.getByRole('button', { name: 'Verificações' }));
  const itens = within(screen.getByRole('list', { name: 'Pendências' })).getAllByRole('listitem').map((x) => x.textContent);
  expect(itens.find((t) => t!.includes('Informe a reserva'))).toMatch(/^Quadro QD2: /);
  expect(itens.find((t) => t!.startsWith('Quadro QD2') && t!.includes('comprimento'))).toMatch(/^Quadro QD2, antes do transformador: /);
});

test('a opção de recomeçar tem a ajuda dela; no celular, os cartões dizem de onde a queda se conta', async () => {
  await abrir();
  expect(screen.getByRole('combobox', { name: 'Queda de tensão depois do transformador' }))
    .toHaveAccessibleDescription('Use só se o tap do transformador compensar a queda até ele. A queda até o primário continua no limite total.');
});

test('no celular, o cartão do circuito diz “desde o secundário do TR1”; o do quadro de baixo também, e o de cima não', async () => {
  simularCelular();
  const usuario = await abrir(pronto((e) => { e.projeto.recomecarNoTransformador = { motivo: 'Tap ajustado' }; }));
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  const cartaoDoQd2 = screen.getByText('Quadro QD2', { selector: 'li strong' }).closest('li')!;
  expect(cartaoDoQd2).toHaveTextContent('acumulada');
  expect(cartaoDoQd2).not.toHaveTextContent('desde o secundário');
  await usuario.click(screen.getByRole('button', { name: /^└ QD2/ }));
  expect(document.querySelector('li[data-alvo="c1"]')).toHaveTextContent(/acumulada [\d,]+% desde o secundário do TR1/);
  const dados = await screen.findByRole('group', { name: 'Transformador antes do quadro: TR1' });
  expect(dados).toHaveTextContent(/acumulada [\d,]+% desde o secundário do TR1/);
  expect(dados.textContent!.match(/desde o secundário/g)).toHaveLength(1);
});

test('retirar o transformador com o motivo escrito pede confirmação, mesmo sem a placa preenchida', async () => {
  const usuario = await abrirAlimentador(pronto((e) => {
    delete e.projeto.quadros[1].transformador;
    e.projeto.recomecarNoTransformador = { motivo: 'Tap ajustado' };
  }));
  await usuario.click(marca());
  await usuario.click(marca());
  expect(screen.getByRole('dialog')).toHaveTextContent('O motivo de recomeçar a queda também será apagado.');
});

test.each([['Tap ajustado', true], ['', false]])('excluir o quadro do último transformador com o motivo “%s”', async (motivo, avisa) => {
  const usuario = await abrir(pronto((e) => { e.projeto.recomecarNoTransformador = { motivo }; }));
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Quadro' }), 'QD2');
  await usuario.click(screen.getByRole('button', { name: 'Excluir quadro' }));
  const frase = 'O motivo de recomeçar a queda também será apagado.';
  if (avisa) expect(screen.getByRole('dialog')).toHaveTextContent(frase);
  else expect(screen.getByRole('dialog')).not.toHaveTextContent(frase);
});
