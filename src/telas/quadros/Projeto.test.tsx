import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carga, circuito, corfio, estudoQuadros, HEPR, projeto, quadro, transformador } from '../../testes/quadros';
import { campo, limparBanco, simularCelular, simularTela } from '../../testes/tela';
import { PREMISSAS_DO_CALCULO } from '../../modulos/quadros/resumo';
import { App } from '../App';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pronto = (dados: Partial<EstudoQuadros> = {}) => estudoQuadros({
  rascunhos: {}, emissoes: [],
  projeto: projeto({
    quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' })],
    circuitos: [
      circuito('c1', 'QDG', 'A', [carga({ id: 'k1' })], { numero: '1', nome: 'Um' }),
      circuito('c2', 'QDG', 'B', [carga({ id: 'k2' })], { numero: '2', nome: 'Dois' }),
      circuito('c3', 'QD1', 'C', [carga({ id: 'k3' })], { numero: '1', nome: 'Três' }),
    ],
    cabos: corfio,
  }),
  ...dados,
});
const gravado = async () => (await banco.estudos.get('quadros-1')) as EstudoQuadros;

async function abrir(e = pronto()) {
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  const saida = render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  return { usuario, ...saida };
}
type Usuario = Awaited<ReturnType<typeof abrir>>['usuario'];
const aba = (usuario: Usuario, nome: string) => usuario.click(screen.getByRole('button', { name: nome }));
const situacao = () => screen.getByRole('status', { name: 'Situação do projeto' });
const linha = (numero: number) => within(screen.getByLabelText(`Nome, circuito ${numero}`).closest('tr')!);

test('novo estudo de quadros nasce com o QDG e a cópia do cabo, e grava na primeira alteração', async () => {
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'Entradas' });
  await usuario.click(screen.getByRole('button', { name: 'Novo estudo' }));
  await usuario.click(screen.getByRole('button', { name: 'Quadros e demanda' }));
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await aba(usuario, 'Quadros');
  expect(screen.getByRole('button', { name: /^QDG/ })).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Adicionar circuito' }));
  await usuario.type(screen.getByLabelText('Nome, circuito 1'), 'Tomadas');
  await usuario.type(screen.getByLabelText('Potência, circuito 1'), '1000');
  await usuario.type(screen.getByLabelText('Comprimento, circuito 1'), '12,50');
  expect(screen.getByLabelText('Comprimento, circuito 1')).toHaveValue('12,50'); // sem perder o que se digita
  await usuario.type(screen.getByLabelText('Eletroduto, circuito 1'), 'E1');
  // Falta o alimentador: a queda acumulada ainda não existe.
  expect(linha(1).getByRole('button', { name: /detalhar circuito 1/ })).toHaveTextContent('1 pendência');
  await usuario.click(screen.getByRole('button', { name: /^Alimentador/ }));
  const alimentador = within(await screen.findByRole('region', { name: 'Detalhe: Alimentador de QDG' }));
  await usuario.type(alimentador.getByLabelText('Comprimento'), '10');
  await usuario.type(alimentador.getByLabelText('Circuitos agrupados'), '1');
  expect(linha(1).getByRole('button', { name: /detalhar circuito 1/ })).toHaveTextContent('ATENDE');
  await waitFor(async () => {
    const [e] = await banco.estudos.toArray() as EstudoQuadros[];
    expect(e.projeto.circuitos[0]).toMatchObject({ nome: 'Tomadas', trecho: { comprimento: 12.5, eletroduto: 'E1' } });
    expect(e.projeto.cabos.length).toBeGreaterThan(0);
  });
});

test('Enter vai ao mesmo campo da linha seguinte, e Shift+Enter volta', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  const [um, dois] = screen.getAllByLabelText<HTMLInputElement>(/^Comprimento, circuito/);
  await usuario.click(um);
  await usuario.keyboard('{Enter}');
  expect(dois).toHaveFocus();
  await usuario.keyboard('25');
  expect(dois).toHaveValue('25'); // o conteúdo vem selecionado
  await usuario.keyboard('{Shift>}{Enter}{/Shift}');
  expect(um).toHaveFocus();
});

test('texto por terminar: o circuito não mostra ATENDE, fica gravado e reaparece', async () => {
  const { usuario, unmount } = await abrir();
  expect(situacao()).toHaveTextContent('ATENDE');
  await aba(usuario, 'Quadros');
  const comprimento = () => screen.getByLabelText('Comprimento, circuito 1');
  await usuario.clear(comprimento());
  await usuario.type(comprimento(), '12,');
  expect(linha(1).getByRole('button', { name: /detalhar/ })).toHaveTextContent(/pendência/);
  expect(situacao()).toHaveTextContent(/pendência/);
  await waitFor(async () => expect((await gravado()).rascunhos.c1.comprimento).toBe('12,'));
  unmount();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  await aba(usuario, 'Quadros');
  expect(comprimento()).toHaveValue('12,');
  expect(comprimento()).toBeInvalid();
});

test('seção fixada que não atende: o detalhe diz por quê e oferece a que atende', async () => {
  const { usuario } = await abrir(pronto());
  await aba(usuario, 'Quadros');
  await usuario.clear(screen.getByLabelText('Potência, circuito 1'));
  await usuario.type(screen.getByLabelText('Potência, circuito 1'), '6000');
  await usuario.selectOptions(screen.getByLabelText('Seção, circuito 1'), '2,5 mm²');
  const botao = linha(1).getByRole('button', { name: /detalhar/ });
  expect(botao).toHaveTextContent('NÃO ATENDE');
  await usuario.click(botao);
  const detalhe = within(await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ }));
  expect(detalhe.getAllByText(/maior que a capacidade do cabo/).length).toBeGreaterThan(0);
  await usuario.click(detalhe.getByRole('button', { name: /^Usar .* mm² e .* A$/ }));
  expect(linha(1).getByRole('button', { name: /detalhar/ })).toHaveTextContent('ATENDE');
});

test('excluir um quadro diz o que vai junto; o último não se exclui', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  expect(screen.getByRole('button', { name: 'Excluir quadro' })).toBeDisabled(); // levaria todos
  await usuario.click(screen.getByRole('button', { name: /^└ QD1/ }));
  await usuario.click(screen.getByRole('button', { name: 'Excluir quadro' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Vai junto 1 circuito.');
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
  expect(screen.queryByRole('button', { name: /QD1/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Excluir quadro' })).toBeDisabled();
});

test('o fator da demanda exige o motivo, e a tabela continua à vista enquanto ele falta', async () => {
  const { usuario } = await abrir();
  const primeiro = () => screen.getAllByLabelText(/^Alterar o fator/)[0];
  await usuario.type(primeiro(), '0,5');
  expect(primeiro()).toHaveValue('0,5');
  expect(screen.getByText('Informe o motivo.')).toBeInTheDocument();
  expect(situacao()).toHaveTextContent(/pendência/);
  await usuario.type(screen.getAllByLabelText(/^Motivo,/)[0], 'Medição');
  expect(screen.queryByText('Informe o motivo.')).not.toBeInTheDocument();
  expect(situacao()).toHaveTextContent('ATENDE');
  await usuario.click(screen.getByRole('button', { name: 'Voltar ao da tabela' }));
  expect(primeiro()).toHaveValue('');
});

test('verificações: as pendências levam ao trecho, e o aviso geral aparece uma vez', async () => {
  const e = pronto();
  e.projeto.circuitos[2].trecho.comprimento = null;
  const { usuario } = await abrir(e);
  await aba(usuario, 'Verificações');
  expect(screen.getAllByText(/Não verifica curto-circuito/)).toHaveLength(1);
  expect(screen.getByText(/monofásica a três fios/)).toBeInTheDocument();
  await usuario.click(screen.getAllByRole('button', { name: 'Ir para QD1, Circuito 1 “Três”' })[0]);
  expect(await screen.findByRole('region', { name: /^Detalhe: Circuito 1 “Três”/ })).toBeInTheDocument();
});

test('duplicar e excluir circuito', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: 'Duplicar circuito 1' }));
  expect(screen.getAllByDisplayValue('Um')).toHaveLength(2);
  await usuario.click(screen.getByRole('button', { name: 'Excluir circuito 3' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
  expect(screen.getAllByDisplayValue('Um')).toHaveLength(1);
});

test('no celular é só consulta', async () => {
  simularCelular();
  const { usuario } = await abrir();
  expect(screen.getByText('A edição é feita no notebook.')).toBeInTheDocument();
  await aba(usuario, 'Quadros');
  expect(screen.getByText('Circuito 1 “Um”').closest('li')).toHaveTextContent(/neutro [\d,]+ mm²/);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.getAllByRole('combobox')).toEqual([screen.getByRole('combobox', { name: 'Quadro' })]); // só a escolha do quadro
});

test('importar por cima de um estudo com edição guardada diz que ela vai junto', async () => {
  await banco.estudos.put(pronto({ nome: 'Daqui', alteradoEm: '2026-01-01T00:00:00.000Z' }));
  localStorage.setItem('ferramentas-eng:pendente:quadros-1', JSON.stringify({
    quando: '2026-05-01T00:00:00.000Z', estudo: { ...pronto({ nome: 'Guardado' }), novo: 1 },
  }));
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  const texto = JSON.stringify({ formato: 'ferramentas-eng', versao: 3, tipo: 'estudo', estudo: pronto({ nome: 'Do arquivo' }) });
  await usuario.upload(campo('Importar arquivo'), new File([texto], 'b.fengs.json'));
  expect(await screen.findByRole('dialog')).toHaveTextContent(/vai junto a edição guardada.*“Guardado”/);
});

const celulas = (tabela: HTMLElement, coluna: string) => {
  const i = within(tabela).getAllByRole('columnheader').findIndex((c) => c.textContent === coluna);
  return within(tabela).getAllByRole('row').slice(1).map((l) => l.children[i].textContent);
};
const tabela = (nome: string) => screen.getByRole('table', { name: nome });

test('com uma carga por terminar, nenhum kW antigo fica na demanda nem na relação', async () => {
  const { usuario } = await abrir(pronto({ rascunhos: { k1: { potencia: '1.250' } } }));
  expect(celulas(tabela('Parcelas da demanda'), 'Instalada (kW)')).toEqual(['–', '–', '–']);
  expect(celulas(tabela('Parcelas da demanda'), 'Demanda (kW)')).toEqual(['–', '–', '–']);
  expect(celulas(tabela('Relação de carga'), 'Instalada (kW)').every((t) => t === '–')).toBe(true);
  expect(screen.getAllByLabelText(/^Alterar o fator/)).toHaveLength(3);
  expect(screen.getAllByLabelText(/^Motivo,/)).toHaveLength(3);
  await aba(usuario, 'Quadros');
  expect(situacao()).toHaveTextContent(/pendência/);
});

test('no celular, o circuito com carga por terminar não mostra a potência antiga; e traz eletroduto e comprimento', async () => {
  simularCelular();
  const e = pronto({ rascunhos: { k1: { potencia: '1.250' } } });
  e.projeto.circuitos[1].trecho.eletroduto = 'E7';
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  const cartao = (nome: string) => screen.getByText(`Circuito ${nome}`).closest('li')!;
  expect(cartao('1 “Um”')).not.toHaveTextContent('1.000 W');
  expect(cartao('1 “Um”')).toHaveTextContent('potência –');
  expect(cartao('2 “Dois”')).toHaveTextContent(/comprimento 1 m · eletroduto E7/);
  // O outro, no mesmo quadro, espera por ela.
  expect(cartao('2 “Dois”')).not.toHaveTextContent('neutro');
});

test('uma carga nova, ainda sem potência, não esconde os fatores nem oferece apagá-los', async () => {
  const e = pronto();
  e.projeto.ajustes = {};
  e.projeto.circuitos[0].cargas[0].ajuste = { fator: 0.5, motivo: 'Medição', daTabela: 1 };
  const { usuario } = await abrir(e);
  await usuario.click(screen.getByRole('button', { name: 'Adicionar carga a distribuir' }));
  expect(screen.getAllByLabelText(/^Motivo,/)[0]).toHaveValue('Medição');
  expect(screen.getAllByLabelText(/^Alterar o fator/)[0]).toHaveValue('0,5');
  expect(celulas(tabela('Parcelas da demanda'), 'Demanda (kW)').every((t) => t === '–')).toBe(true);
  expect(screen.queryByRole('button', { name: /Voltar todos/ })).not.toBeInTheDocument();
});

test('fator gravado inválido: voltar todos pede confirmação e diz o que se perde', async () => {
  const e = pronto();
  e.projeto.circuitos[0].cargas[0].ajuste = { fator: 2, motivo: 'Medição', daTabela: 1 };
  const { usuario } = await abrir(e);
  await usuario.click(screen.getByRole('button', { name: 'Voltar todos os fatores ao da tabela' }));
  const dialogo = screen.getByRole('dialog');
  expect(dialogo).toHaveTextContent('Equipamento: 2,00, “Medição”');
  await usuario.click(within(dialogo).getByRole('button', { name: 'Voltar todos' }));
  expect(situacao()).toHaveTextContent('ATENDE');
});

test('janela estreita de notebook edita', async () => {
  simularTela({ ponteiroFino: true });
  const { usuario } = await abrir();
  expect(screen.queryByText('A edição é feita no notebook.')).not.toBeInTheDocument();
  await aba(usuario, 'Quadros');
  expect(screen.getByLabelText('Nome, circuito 1')).toBeInTheDocument();
});

test('a parte e o quadro escolhidos continuam depois de ir a Cabos e voltar', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: /^└ QD1/ }));
  await usuario.click(screen.getByRole('button', { name: 'Cabos' }));
  await usuario.click(screen.getByRole('button', { name: 'Projeto' }));
  expect(screen.getByRole('heading', { name: 'Circuitos de QD1' })).toBeInTheDocument();
});

test('a tabela explica o tipo de carga escolhido', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  await usuario.selectOptions(screen.getByLabelText('Tipo de carga, circuito 1'), 'iluminacao');
  expect(screen.getByLabelText('Tipo de carga, circuito 1').title).toMatch(/[Ll]etreiro/);
});

const detalhar = async (usuario: Usuario) => {
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: 'Detalhar circuito 1' }));
  return within(await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ }));
};

test('neutro reduzido: só com as três condições', async () => {
  const e = pronto();
  Object.assign(e.projeto.circuitos[0], { fases: ['A', 'B', 'C'] });
  Object.assign(e.projeto.circuitos[0].trecho, { secao: 35 });
  const { usuario } = await abrir(e);
  const detalhe = await detalhar(usuario);
  const caixas = within(detalhe.getByRole('group', { name: /Neutro reduzido/ })).getAllByRole('checkbox');
  const reduzido = async () => (await gravado()).projeto.circuitos[0].trecho.neutroReduzido;
  await usuario.click(caixas[0]);
  await usuario.click(caixas[1]);
  expect(await reduzido()).toBe(false);
  await usuario.click(caixas[2]);
  await waitFor(async () => expect(await reduzido()).toBe(true));
});

test('menos circuitos que condutores por fase pede "Conferi"', async () => {
  const e = pronto();
  Object.assign(e.projeto.circuitos[0].trecho, { condutoresPorFase: 2 });
  const { usuario } = await abrir(e);
  const detalhe = await detalhar(usuario);
  await usuario.click(detalhe.getByLabelText(/^Conferi:/));
  await waitFor(async () => expect((await gravado()).projeto.circuitos[0].trecho.paralelosConferidos).toBe(true));
});

test('trocar a família de cabo atualiza as cópias do projeto', async () => {
  const { usuario } = await abrir();
  const detalhe = await detalhar(usuario);
  await usuario.selectOptions(detalhe.getByLabelText('Origem'), HEPR);
  await waitFor(async () => {
    const { projeto: p } = await gravado();
    expect(p.circuitos[0].trecho.origemCabo).toBe(HEPR);
    expect(new Set(p.cabos.map((c) => c.origem))).toContain(HEPR);
  });
});

test('eletroduto com nome e outro agrupamento: o botão muda para feixe', async () => {
  const e = pronto();
  e.projeto.circuitos[0].trecho.eletroduto = 'E1';
  e.projeto.circuitos[0].trecho.instalacao.agrupamento = 'camada-parede';
  const { usuario } = await abrir(e);
  const detalhe = await detalhar(usuario);
  await usuario.click(detalhe.getByRole('button', { name: 'Mudar o agrupamento para feixe' }));
  await waitFor(async () => expect((await gravado()).projeto.circuitos[0].trecho.instalacao.agrupamento).toBe('feixe'));
});

test('excluir um quadro com mais de um circuito: a frase vai no plural', async () => {
  const e = pronto();
  e.projeto.circuitos.push(circuito('c4', 'QD1', 'A', [carga({ id: 'k4' })]));
  e.projeto.quadros.push(quadro('QD2', { paiId: 'QD1' }));
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: /^└ QD1/ }));
  await usuario.click(screen.getByRole('button', { name: 'Excluir quadro' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Vão junto 2 circuitos e 1 quadro abaixo dele.');
});

test('fator só por terminar, com uma carga incompleta: a tabela continua', async () => {
  const e = pronto({ rascunhos: { projeto: { 'fator:especifico-k1': '0,5' } } });
  e.projeto.circuitos[1].cargas[0].potencia = 0;
  await abrir(e);
  expect(screen.getAllByLabelText(/^Alterar o fator/)[0]).toHaveValue('0,5');
});

test('voltar todos lista também o que está por terminar', async () => {
  const e = pronto({ rascunhos: { projeto: { 'fator:especifico-k2': '0,7' } } });
  e.projeto.circuitos[0].cargas[0].ajuste = { fator: 2, motivo: 'Medição', daTabela: 1 };
  const { usuario } = await abrir(e);
  await usuario.click(screen.getByRole('button', { name: 'Voltar todos os fatores ao da tabela' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Equipamento: por terminar, fator “0,7”');
});

test('quantidade por terminar: sem a quantidade antiga, e sem os avisos da demanda antiga', async () => {
  const e = pronto({ rascunhos: { k1: { quantidade: '1,' } } });
  e.projeto.circuitos[0].cargas[0].tipo = 'solda-arco';
  const { usuario } = await abrir(e);
  expect(celulas(tabela('Parcelas da demanda'), 'Qtd').every((t) => t === '–')).toBe(true);
  expect(celulas(tabela('Relação de carga'), 'Qtd')).toContain('–');
  await aba(usuario, 'Verificações');
  expect(screen.queryByText(/V-V invertida/)).not.toBeInTheDocument();
  // As mesmas premissas do Word.
  for (const premissa of PREMISSAS_DO_CALCULO) expect(screen.getAllByText(premissa)).toHaveLength(1);
});

test('quantidade por terminar: o fator da parcela, que depende dela, também não aparece; o alterado sim', async () => {
  const e = pronto({ rascunhos: { k1: { quantidade: '1,' } } });
  e.projeto.circuitos[0].cargas[0].tipo = 'agua';
  e.projeto.circuitos[1].cargas[0].tipo = 'fogao';
  await abrir(e);
  const parcelas = tabela('Parcelas da demanda');
  expect(celulas(parcelas, 'Fator da tabela')).toEqual(['–', '1,00', '1,00']);
  expect(celulas(parcelas, 'Fator usado')).toEqual(['–', '1,00', '1,00']);
  expect(screen.getAllByLabelText(/^Alterar o fator/)[0]).toHaveAttribute('placeholder', '–');
});

test('com a potência por terminar, o fator alterado continua à vista', async () => {
  const e = pronto({ rascunhos: { k1: { potencia: '1,' } } });
  e.projeto.circuitos[0].cargas[0].ajuste = { fator: 0.5, motivo: 'Medição', daTabela: 1 };
  await abrir(e);
  const parcelas = tabela('Parcelas da demanda');
  expect(celulas(parcelas, 'Fator da tabela')).toEqual(['–', '1,00', '1,00']);
  expect(celulas(parcelas, 'Fator usado')).toEqual(['0,50', '1,00', '1,00']);
});

test('a dica do tipo de carga aparece para quem usa o teclado', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  const tipo = screen.getByLabelText('Tipo de carga, circuito 1');
  await usuario.selectOptions(tipo, 'iluminacao');
  tipo.focus();
  expect(tipo).toHaveAccessibleDescription(/[Ll]etreiro/);
  expect(screen.getByText(/[Ll]etreiro/)).toBeVisible();
});

const colar = async (usuario: Usuario, linhas: string[][]) => {
  await usuario.click(screen.getByRole('button', { name: 'Colar do Excel' }));
  const janela = within(await screen.findByRole('dialog')); // carregada ao abrir
  expect(janela.getByLabelText('Linhas coladas do Excel')).toHaveFocus();
  await usuario.paste(linhas.map((l) => l.join('\t')).join('\r\n'));
  return janela;
};
const DUAS_BOAS = [
  ['1', 'Copa', 'F', 'tug', '2', '600', '0,92', 'B', 'E1', '10'],
  ['9', 'Motor', 'F', 'Motor trifásico', '1', '1.250', '0,8', 'ABC'],
  ['10', 'Bomba', 'F', 'Motor trifásico', '1', '1500', '0,8', 'ABC'],
];

test('colar do Excel: prévia, só as boas entram, e Desfazer tira exatamente elas', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  const janela = await colar(usuario, DUAS_BOAS);
  expect(janela.getByText(/do circuito 2.*, o último do quadro/)).toBeInTheDocument();
  expect(janela.getByText(/Potência: “1\.250” é ambíguo/)).toBeInTheDocument();
  expect(janela.getByText(/Número repetido no quadro: 1\./)).toBeInTheDocument();
  expect(janela.getByText(/informe o cv ou o rendimento/)).toBeInTheDocument();
  await usuario.click(janela.getByRole('button', { name: 'Adicionar 2 circuitos' }));
  expect(screen.getAllByLabelText(/^Nome, circuito/).map((x) => (x as HTMLInputElement).value))
    .toEqual(['Um', 'Dois', 'Copa', 'Bomba']);
  await waitFor(async () => {
    const { circuitos } = (await gravado()).projeto;
    expect(circuitos).toHaveLength(5);
    expect(new Set(circuitos.map((c) => c.id)).size).toBe(5);
    expect(circuitos.at(-1)).toMatchObject({ quadroId: 'QDG', nome: 'Bomba' });
  });
  await usuario.click(screen.getByRole('button', { name: 'Desfazer' }));
  await waitFor(async () => expect((await gravado()).projeto.circuitos.map((c) => c.id)).toEqual(['c1', 'c2', 'c3']));
  expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
});

test('Desfazer some na edição seguinte, e sem linha boa nada se adiciona', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  const janela = await colar(usuario, [['x']]);
  expect(janela.getByRole('button', { name: 'Adicionar 0 circuitos' })).toBeDisabled();
  await usuario.clear(janela.getByLabelText('Linhas coladas do Excel'));
  await usuario.paste(DUAS_BOAS[0].join('\t'));
  await usuario.click(janela.getByRole('button', { name: 'Adicionar 1 circuito' }));
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeInTheDocument();
  await usuario.type(screen.getAllByLabelText('Nome, circuito 1')[0], 'x'); // o colado repete o número
  expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument();
});

test('copiar cabeçalho: sem área de transferência, o texto fica selecionado', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: 'Colar do Excel' }));
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('negado'));
  await usuario.click(await screen.findByRole('button', { name: 'Copiar cabeçalho' }));
  const cabecalho = screen.getByLabelText<HTMLInputElement>('Cabeçalho');
  await waitFor(() => expect(cabecalho).toHaveFocus());
  expect(cabecalho.selectionEnd).toBe(cabecalho.value.length);
});

test('sugerir fases: mostra antes e depois e só muda ao aplicar', async () => {
  const e = pronto();
  e.projeto.circuitos[1].fases = ['A'];
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: 'Sugerir fases' }));
  let janela = within(screen.getByRole('dialog'));
  expect(janela.getByRole('row', { name: /2 Dois A B/ })).toBeInTheDocument();
  expect(janela.getByText(/seções.*recalculad/i)).toBeInTheDocument();
  await usuario.click(janela.getByRole('button', { name: 'Cancelar' }));
  expect(screen.getByLabelText('Fases, circuito 2')).toHaveValue('A');
  await usuario.click(screen.getByRole('button', { name: 'Sugerir fases' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Aplicar' }));
  expect(screen.getByLabelText('Fases, circuito 2')).toHaveValue('B');
  await usuario.click(screen.getByRole('button', { name: 'Sugerir fases' }));
  janela = within(screen.getByRole('dialog'));
  expect(janela.getByText(/distribuição atual fica como está/)).toBeInTheDocument();
  expect(janela.queryByRole('button', { name: 'Aplicar' })).not.toBeInTheDocument();
});

test('sugerir fases fica desligado com campo por terminar em um circuito do quadro', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  await usuario.type(screen.getByLabelText('Comprimento, circuito 1'), ',');
  expect(screen.getByRole('button', { name: 'Sugerir fases' })).toBeDisabled();
  expect(screen.getByText(/termine os campos/i)).toBeInTheDocument();
});

test('sugerir fases diz que falta o dado do transformador, e de qual quadro', async () => {
  const e = pronto();
  e.projeto.quadros.push(quadro('QT', { paiId: 'QDG', transformador: transformador({ potencia: null }) }));
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  expect(screen.getByRole('button', { name: 'Sugerir fases' })).toBeDisabled();
  expect(screen.getByText('Complete ou corrija os dados do transformador do quadro QT antes de sugerir fases.')).toBeInTheDocument();
});

test('no celular não há colar nem sugerir fases', async () => {
  simularCelular();
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  expect(screen.queryByRole('button', { name: 'Colar do Excel' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sugerir fases' })).not.toBeInTheDocument();
});

test('colar: a prévia confere o cabeçalho e explica o que vem do modelo', async () => {
  const e = pronto();
  e.projeto.circuitos[1].trecho.eletroduto = 'E9';
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  const janela = await colar(usuario, [DUAS_BOAS[0]]);
  expect(janela.getByText(/a potência é lida em W e o comprimento em m/)).toBeInTheDocument();
  expect(janela.getByText(/Uso em branco vem do tipo/)).toHaveTextContent('neutro carregado');
  expect(janela.getByText(/eletroduto com nome: linha sem eletroduto.*precisa ser informado/)).toBeInTheDocument();
  const texto = janela.getByLabelText('Linhas coladas do Excel');
  await usuario.clear(texto);
  await usuario.paste(`Número\tAmbiente\tUso\n${DUAS_BOAS[0].join('\t')}`);
  expect(janela.getByText(/“Ambiente” não é conhecido/)).toBeInTheDocument();
  expect(janela.queryByText(/a potência é lida em W/)).not.toBeInTheDocument();
  await usuario.clear(texto);
  await usuario.paste(`Número\tDescrição\tUso\tTipo\tQtd\tPotência (kW)\n${DUAS_BOAS[0].join('\t')}`);
  expect(janela.getByText(/veio “Potência \(kW\)”/)).toBeInTheDocument();
  expect(janela.getByRole('button', { name: 'Adicionar 0 circuitos' })).toBeDisabled();
});

test('motor colado em W: pendente até o rendimento, que se informa no detalhe', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  const janela = await colar(usuario, [['10', 'Bomba', 'F', 'Motor trifásico', '1', '7360', '0,9', 'ABC', '', '10']]);
  expect(janela.getByText(/potência em W é a do eixo.*informe o cv ou o rendimento.*pendente/)).toBeInTheDocument();
  await usuario.click(janela.getByRole('button', { name: 'Adicionar 1 circuito' }));
  const botao = () => linha(10).getByRole('button', { name: /detalhar/ });
  expect(botao()).not.toHaveTextContent('ATENDE');
  await usuario.click(botao());
  const detalhe = () => within(screen.getByRole('region', { name: /^Detalhe: Circuito 10/ }));
  expect(detalhe().getAllByText(/informe o rendimento, ou 1 se a potência já for a elétrica absorvida/).length).toBeGreaterThan(0);
  const rendimento = detalhe().getByLabelText('Rendimento, carga 1');
  await usuario.type(rendimento, '0,');
  expect(botao()).not.toHaveTextContent(/^ATENDE$/);
  await usuario.type(rendimento, '9');
  expect(botao()).toHaveTextContent(/^ATENDE$/);
  expect(detalhe().getByText('Potência elétrica: Bomba')).toBeInTheDocument();
  await waitFor(async () => expect((await gravado()).projeto.circuitos.at(-1)!.cargas[0].rendimento).toBe(0.9));
  // Com o motor da tabela, o campo sai.
  await usuario.selectOptions(detalhe().getByLabelText('Potência do motor, carga 1'), '10');
  expect(detalhe().queryByLabelText('Rendimento, carga 1')).not.toBeInTheDocument();
  expect(botao()).toHaveTextContent(/^ATENDE$/);
});

test('no celular a relação de carga diz o rendimento', async () => {
  simularCelular();
  const e = pronto();
  Object.assign(e.projeto.circuitos[0].cargas[0], { tipo: 'motor-mono', rendimento: 0.85 });
  Object.assign(e.projeto.circuitos[1].cargas[0], { tipo: 'motor-mono' });
  await abrir(e);
  expect(tabela('Relação de carga')).toHaveTextContent('rendimento 0,85');
  expect(tabela('Relação de carga')).toHaveTextContent('rendimento por informar');
});

test('com cargas a distribuir, a árvore e o detalhe do alimentador dizem que não as incluem', async () => {
  const e = pronto();
  const { usuario, unmount } = await abrir(e);
  await aba(usuario, 'Quadros');
  expect(screen.queryByText(/a distribuir; os alimentadores ainda/)).not.toBeInTheDocument();
  unmount();
  e.projeto.aDistribuir = [carga(), carga()];
  const { usuario: outro } = await abrir(e);
  await aba(outro, 'Quadros');
  expect(screen.getAllByText(/há 2 cargas a distribuir; os alimentadores ainda não as incluem/)).toHaveLength(1);
  await outro.click(screen.getByRole('button', { name: /^Alimentador/ }));
  expect(screen.getAllByText(/há 2 cargas a distribuir; os alimentadores ainda não as incluem/)).toHaveLength(2);
  await outro.click(linha(1).getByRole('button', { name: 'Detalhar circuito 1' }));
  expect(screen.getAllByText(/há 2 cargas a distribuir; os alimentadores ainda não as incluem/)).toHaveLength(1);
});

test('queda acumulada acima do total: NÃO ATENDE na árvore, no detalhe e no cabeçalho', async () => {
  const e = pronto();
  e.projeto.quedaInicialPct = 6;
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  expect(situacao()).toHaveTextContent('NÃO ATENDE');
  expect(screen.getByRole('button', { name: /^QDG/ })).toHaveTextContent('NÃO ATENDE');
  await usuario.click(screen.getByRole('button', { name: /^Alimentador/ }));
  expect(within(await screen.findByRole('region', { name: /^Detalhe/ })).getAllByText('NÃO ATENDE')).toHaveLength(1);
});

test('o detalhe do alimentador avisa que passou da meta e que seção a cumpriria; o campo do eletroduto, que o nome vale no projeto todo', async () => {
  const e = pronto();
  e.projeto.quadros[0].alimentador.comprimento = 80;
  e.projeto.circuitos.push(circuito('c4', 'QDG', 'ABC', [carga({ potencia: 45000 })], { numero: '4', nome: 'Forno' }));
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: /^Alimentador/ }));
  const detalhe = within(await screen.findByRole('region', { name: /^Detalhe/ }));
  expect(detalhe.getByText(/acima da meta de 0,99%: a seção de [\d,]+ mm² a cumpriria/)).toBeInTheDocument();
  expect(detalhe.queryByText('Comprimento máximo')).not.toBeInTheDocument();
  expect(situacao()).toHaveTextContent('ATENDE');
  expect(detalhe.getByLabelText('Eletroduto')).toHaveAccessibleDescription(/projeto inteiro.*quadros diferentes/);
});

test('fator alterado com uma carga por terminar: não guarda o da tabela antigo', async () => {
  const e = pronto({ rascunhos: { k1: { quantidade: '1,' } } });
  e.projeto.circuitos[0].cargas[0].tipo = 'agua';
  const { usuario } = await abrir(e);
  await usuario.type(screen.getByLabelText('Alterar o fator, Aquecimento de água'), '0,5');
  await usuario.type(screen.getByLabelText('Motivo, Aquecimento de água'), 'Medição');
  await waitFor(async () => expect((await gravado()).projeto.ajustes.d2).toEqual({ fator: 0.5, motivo: 'Medição', daTabela: null }));
});

test('fator do alimentador com uma carga abaixo por terminar: sem o fator antigo das tabelas', async () => {
  const { usuario } = await abrir(pronto({ rascunhos: { k3: { potencia: '1,' } } }));
  await aba(usuario, 'Quadros');
  const fator = () => screen.getByLabelText('Fator de demanda do alimentador');
  expect(fator()).toHaveAttribute('placeholder', '– (tabelas)');
  await usuario.type(fator(), '0,5');
  await usuario.type(screen.getByLabelText('Motivo da alteração'), 'Medição');
  await waitFor(async () => expect((await gravado()).projeto.quadros[0].ajuste).toEqual({ fator: 0.5, motivo: 'Medição', daTabela: null }));
});

test('duas fases com neutro: a tela diz que a queda é entre fase e neutro', async () => {
  const e = pronto();
  Object.assign(e.projeto.circuitos[0], { fases: ['A', 'B'], comNeutro: true });
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  await usuario.click(linha(1).getByRole('button', { name: 'Detalhar circuito 1' }));
  expect(screen.getByText('Queda do trecho (fase-neutro)')).toBeInTheDocument();
  expect(screen.getByText('Queda de tensão (fase-neutro)')).toBeInTheDocument();
  await aba(usuario, 'Verificações');
  expect(screen.getByText(/carga equilibrada entre as três fases/)).toBeInTheDocument();
});

// ---- Fatores de cada quadro ----

const comChuveiro = () => {
  const e = pronto();
  Object.assign(e.projeto.circuitos[2].cargas[0], { tipo: 'agua', potencia: 3000 });
  return e;
};

test('fator de uma parcela do quadro: tabela, motivo e volta ao da tabela; a instalação não muda', async () => {
  const { usuario } = await abrir(comChuveiro());
  expect(screen.getByText(/valem só para a demanda total da instalação; cada quadro tem os seus, na aba Quadros/)).toBeInTheDocument();
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: /^└ QD1/ }));
  const fator = () => screen.getByLabelText('Alterar o fator, Aquecimento de água');
  await usuario.type(fator(), '0,5');
  expect(screen.getByText('Informe o motivo.')).toBeInTheDocument();
  expect(situacao()).toHaveTextContent(/pendência/);
  await usuario.type(screen.getByLabelText('Motivo, Aquecimento de água'), 'Medição');
  expect(situacao()).toHaveTextContent('ATENDE');
  const doQuadro = () => tabela('Parcelas da demanda do quadro QD1');
  expect([celulas(doQuadro(), 'Fator da tabela'), celulas(doQuadro(), 'Fator usado')]).toEqual([['1,00'], ['0,50']]);
  await waitFor(async () => expect((await gravado()).projeto.quadros[1].ajustes).toEqual({ d2: { fator: 0.5, motivo: 'Medição', daTabela: 1 } }));
  await usuario.click(screen.getByRole('button', { name: /^QDG/ }));
  expect(fator()).toHaveValue('');
  await aba(usuario, 'Cargas e demanda');
  expect(fator()).toHaveValue('');
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: /^└ QD1/ }));
  await usuario.click(screen.getByRole('button', { name: 'Voltar ao da tabela' }));
  await waitFor(async () => expect((await gravado()).projeto.quadros[1]).not.toHaveProperty('ajustes'));
});

test('com o fator único do quadro, os das parcelas não se editam, e a tela diz por quê', async () => {
  const e = comChuveiro();
  e.projeto.quadros[0].ajuste = { fator: 0.9, motivo: 'Medição', daTabela: null };
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  expect(screen.queryByLabelText('Alterar o fator, Aquecimento de água')).not.toBeInTheDocument();
  expect(screen.getByText(/substitui os das parcelas/)).toBeInTheDocument();
});

test('fator gravado inválido num quadro: a tabela dele continua à vista para corrigir', async () => {
  const e = comChuveiro();
  e.projeto.quadros[1].ajustes = { d2: { fator: 3, motivo: 'x', daTabela: null } };
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: /^└ QD1/ }));
  await usuario.click(screen.getByRole('button', { name: 'Voltar ao da tabela' }));
  expect(situacao()).toHaveTextContent('ATENDE');
});

test('a carga específica aparece na tabela do quadro, mas o fator dela não se altera ali', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  expect(celulas(tabela('Parcelas da demanda do quadro QDG'), 'Fator usado')).toEqual(['1,00', '1,00', '1,00']);
  expect(screen.queryByLabelText(/^Alterar o fator, /)).not.toBeInTheDocument();
});

const MUDOU = /os alimentadores voltaram aos fatores da tabela/i;
test('estudo da 0.3.0 com fator da instalação: avisa uma vez, sem mudar os dados, até ser dispensado', async () => {
  const e = comChuveiro();
  e.projeto.ajustes = { d2: { fator: 0.5, motivo: 'Medição', daTabela: null } };
  const { usuario, unmount } = await abrir(e);
  expect(screen.getByText(MUDOU)).toBeInTheDocument();
  expect(await gravado()).toEqual(e);
  await usuario.click(screen.getByRole('button', { name: 'Entendi' }));
  expect(screen.queryByText(MUDOU)).not.toBeInTheDocument();
  await waitFor(async () => expect((await gravado()).projeto).toEqual({ ...e.projeto, fatoresSoNoTotal: true, cabos: expect.any(Array) }));
  unmount();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  expect(screen.queryByText(MUDOU)).not.toBeInTheDocument();
});

test('fator da instalação escrito já nesta versão: sem o aviso da mudança', async () => {
  const { usuario } = await abrir(comChuveiro());
  await usuario.type(screen.getByLabelText('Alterar o fator, Aquecimento de água'), '0,5');
  await usuario.type(screen.getByLabelText('Motivo, Aquecimento de água'), 'Medição');
  expect(screen.queryByText(MUDOU)).not.toBeInTheDocument();
});

test('no celular, a tabela do quadro só se consulta', async () => {
  simularCelular();
  const e = comChuveiro();
  e.projeto.quadros[0].ajustes = { d2: { fator: 0.5, motivo: 'Medição', daTabela: 1 } };
  const { usuario } = await abrir(e);
  await aba(usuario, 'Quadros');
  expect(celulas(tabela('Parcelas da demanda do quadro QDG'), 'Motivo')).toContain('Medição');
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

// ---- Dados para o unifilar ----

test('dados para o unifilar: campos do quadro, DPS, reserva mínima e aviso do barramento, sem mexer na situação', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  const titulo = screen.getByText('Dados para o unifilar');
  expect(titulo.closest('details')).not.toHaveAttribute('open');
  await usuario.click(titulo);
  // QDG: dois circuitos e um quadro.
  const reservas = screen.getByLabelText('Espaços de reserva');
  expect(reservas).toHaveAttribute('placeholder', '2');
  await usuario.type(reservas, '1');
  expect(screen.getByText('A Tabela 59 da NBR 5410 pede ao menos 2.')).toBeInTheDocument();
  expect(screen.getByText(/campo “Reserva para crescimento”/)).toBeInTheDocument();

  const barramento = screen.getByLabelText('Corrente do barramento');
  await usuario.type(barramento, '5');
  const menor = /^Barramento de 5 A menor que o disjuntor geral de \d+ A\.$/;
  expect(barramento).toHaveAccessibleDescription(expect.stringMatching(/Barramento de 5 A menor/));
  await usuario.type(barramento, ',');
  expect(screen.queryByText(menor)).not.toBeInTheDocument();
  expect(barramento).toBeInvalid();
  expect(situacao()).toHaveTextContent('ATENDE');
  await usuario.type(barramento, '{Backspace}');
  expect(screen.getByText(menor)).toBeInTheDocument();

  expect(screen.queryByLabelText('Quantidade de DPS')).not.toBeInTheDocument();
  await usuario.click(screen.getByLabelText('Tem DPS'));
  await usuario.type(screen.getByLabelText('Quantidade de DPS'), '4');
  await usuario.type(screen.getByLabelText('Tensão do DPS'), '275');
  await usuario.selectOptions(screen.getByLabelText('Classe do DPS'), 'I+II');
  await usuario.type(screen.getByLabelText('Corrente nominal do DPS'), '12,5');
  await usuario.type(screen.getByLabelText('Observação na entrada'), 'aparente');
  await waitFor(async () => expect((await gravado()).projeto.quadros[0].unifilar).toEqual({
    barramento: 5, dps: { quantidade: 4, tensao: 275, classe: 'I+II', corrente: 12.5 }, reservas: 1, entrada: 'aparente',
  }));
  expect(situacao()).toHaveTextContent('ATENDE');
  await aba(usuario, 'Verificações');
  expect(within(screen.getByRole('list', { name: 'Avisos' })).getByText(menor)).toBeInTheDocument();
  expect(screen.getByText('Espaços de reserva: 1, abaixo do mínimo de 2 da NBR 5410, Tabela 59.')).toBeInTheDocument();
});

test('número negativo ou quebrado num campo do desenho: a mensagem diz o que o campo aceita', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  await usuario.type(screen.getByLabelText('Espaços de reserva'), '2,5');
  expect(screen.getByText('Informe um número inteiro, a partir de 0.')).toBeInTheDocument();
  await usuario.type(screen.getByLabelText('Corrente do barramento'), '0');
  expect(screen.getByText('Informe um número maior que zero.')).toBeInTheDocument();
});

test('observação no unifilar: no detalhe do circuito, até 60 caracteres', async () => {
  const { usuario } = await abrir();
  await aba(usuario, 'Quadros');
  await usuario.click(screen.getByRole('button', { name: 'Detalhar circuito 1' }));
  const observacao = screen.getByLabelText('Observação no unifilar');
  await usuario.type(observacao, 'x'.repeat(61));
  expect(observacao).toHaveValue('x'.repeat(60));
  await waitFor(async () => expect((await gravado()).projeto.circuitos[0].observacao).toBe('x'.repeat(60)));
});
