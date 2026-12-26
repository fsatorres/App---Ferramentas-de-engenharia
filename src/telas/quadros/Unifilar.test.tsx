import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import { comEmissao } from '../../estudos/emissao';
import { novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carga, circuito, corfio, estudoQuadros, projeto, projetoComTrafo, quadro, trafoDaCarga } from '../../testes/quadros';
import { limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';
import * as arquivos from '../arquivos';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const circuitos = (quadroId: string, quantos: number) => Array.from({ length: quantos }, (_, i) =>
  circuito(`${quadroId}-${i + 1}`, quadroId, 'A', [carga({ id: `k-${quadroId}-${i + 1}` })], { numero: String(i + 1), nome: `Saída ${i + 1}` }));
const pronto = (dados: Partial<EstudoQuadros> = {}, quantos = 2) => estudoQuadros({
  rascunhos: {}, emissoes: [],
  projeto: projeto({
    quadros: [quadro('QDG'), quadro('QD/1', { paiId: 'QDG' })],
    circuitos: [...circuitos('QDG', quantos), ...circuitos('QD/1', 1)],
    cabos: corfio,
  }),
  ...dados,
});
const gravado = async () => (await banco.estudos.get('quadros-1')) as EstudoQuadros;

async function abrir(e = pronto()) {
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  return usuario;
}
type Usuario = Awaited<ReturnType<typeof abrir>>;
// O unifilar só é carregado quando se abre a aba.
async function aba(usuario: Usuario, nome: string) {
  await usuario.click(screen.getByRole('button', { name: nome }));
  if (nome === 'Unifilar') await screen.findByRole('region', { name: 'Folhas do unifilar' });
}
const folhas = () => screen.queryAllByRole('img', { name: /^Unifilar do quadro/ });
const escolher = (usuario: Usuario, nome: RegExp) =>
  usuario.click(within(screen.getByRole('list', { name: 'Quadros' })).getByRole('button', { name: nome }));
const impressas = () => [...document.querySelectorAll<HTMLElement>('body > .impressao > div')];

test('a aba fica entre Quadros e Verificações, desenha o quadro escolhido e a escolha vale para as duas', async () => {
  const usuario = await abrir();
  const nomes = within(screen.getByRole('group', { name: 'Partes do projeto' })).getAllByRole('button').map((b) => b.textContent);
  expect(nomes).toEqual(['Cargas e demanda', 'Quadros', 'Curto-circuito', 'Unifilar', 'Verificações', 'Relatório']);

  await aba(usuario, 'Unifilar');
  expect(folhas()).toHaveLength(1);
  expect(folhas()[0]).toHaveAccessibleName(/quadro QDG, folha 1 de 2/);
  expect(folhas()[0].querySelector('svg')).toHaveTextContent('Saída 2');

  await escolher(usuario, /QD\/1/);
  expect(folhas()[0]).toHaveAccessibleName(/quadro QD\/1, folha 2 de 2/);
  await aba(usuario, 'Quadros');
  expect(screen.getByRole('group', { name: 'Quadro QD/1' })).toBeInTheDocument();
});

test('o desenho tem uma alternativa em texto, com as saídas e a tabela', async () => {
  const usuario = await abrir();
  await aba(usuario, 'Unifilar');
  await usuario.click(screen.getByText('Descrição em texto das folhas'));
  const saidas = within(screen.getByRole('list', { name: 'Saídas da folha 1' }));
  expect(saidas.getByText(/^1, Saída 1/)).toHaveTextContent('1P');
  expect(screen.getByRole('table', { name: 'Tabela da folha 1' })).toHaveTextContent('Saída 2');
});

test('zoom: ajusta à largura por padrão e mostra em tamanho real', async () => {
  const usuario = await abrir();
  await aba(usuario, 'Unifilar');
  const ajustar = screen.getByRole('button', { name: 'Ajustar à largura' });
  const real = screen.getByRole('button', { name: 'Tamanho real' });
  const regiao = screen.getByRole('region', { name: 'Folhas do unifilar' });
  expect(ajustar).toHaveAttribute('aria-pressed', 'true');
  expect(regiao).not.toHaveClass('real');
  await usuario.click(real);
  expect(real).toHaveAttribute('aria-pressed', 'true');
  expect(regiao).toHaveClass('real');
});

test('Enter numa saída leva ao circuito, com o detalhe aberto', async () => {
  const usuario = await abrir();
  await aba(usuario, 'Unifilar');
  screen.getByRole('button', { name: 'Abrir o circuito 2, Saída 2, em Quadros' }).focus();
  await usuario.keyboard('{Enter}');
  expect(await screen.findByRole('region', { name: 'Detalhe: Circuito 2 “Saída 2”' })).toBeInTheDocument();
});

test('clique na saída de um quadro abre o quadro', async () => {
  const usuario = await abrir();
  await aba(usuario, 'Unifilar');
  await usuario.click(screen.getByRole('button', { name: 'Abrir o quadro QD/1 em Quadros' }));
  expect(screen.getByRole('heading', { name: 'Circuitos de QD/1' })).toBeInTheDocument();
});

test('a marca do medidor grava no projeto e muda o desenho', async () => {
  const usuario = await abrir(pronto({ projeto: { ...pronto().projeto, semMedidor: undefined } }));
  await aba(usuario, 'Unifilar');
  const marca = screen.getByRole('checkbox', { name: 'Mostrar o medidor na entrada' });
  expect(marca).toBeChecked();
  expect(folhas()[0]).toHaveTextContent('Wh');
  await usuario.click(marca);
  expect(folhas()[0]).not.toHaveTextContent('Wh');
  await waitFor(async () => expect((await gravado()).projeto.semMedidor).toBe(true));
});

test('com pendência, um aviso acima do desenho leva às Verificações', async () => {
  const usuario = await abrir(pronto({ rascunhos: { 'QDG-1': { comprimento: '1,,' } } }));
  await aba(usuario, 'Unifilar');
  expect(screen.getByText(/o desenho marca o que não está certo/)).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Ver em Verificações' }));
  expect(screen.getByRole('list', { name: 'Pendências' })).toBeInTheDocument();
});

test('campo do desenho por terminar é listado acima dele e marcado nos dados do quadro, sem o valor antigo', async () => {
  const base = pronto();
  base.projeto.quadros[0].unifilar = { barramento: 125, dps: null, reservas: null, entrada: '' };
  const usuario = await abrir({ ...base, rascunhos: { QDG: { 'unifilar:barramento': '12,' } } });
  await aba(usuario, 'Unifilar');
  expect(screen.getByRole('list', { name: 'Campos do desenho por terminar' })).toHaveTextContent('Quadro QDG: Corrente do barramento');
  expect(folhas()[0]).toHaveTextContent('Barramento – A');
  expect(folhas()[0]).not.toHaveTextContent('125');
  await aba(usuario, 'Quadros');
  expect(screen.getByText(/Dados para o unifilar/)).toHaveTextContent('campo por terminar');
});

test.each([['A3', '420mm 297mm'], ['A1', '841mm 594mm']])('imprime em %s uma página por folha, só as do quadro ou todas', async (papel, tamanho) => {
  const imprimir = vi.fn();
  vi.stubGlobal('print', imprimir);
  const usuario = await abrir(pronto({}, 20));
  await aba(usuario, 'Unifilar');
  expect(document.querySelector('.impressao')).toBeNull();
  await usuario.selectOptions(screen.getByLabelText('Tamanho do papel'), papel);
  await usuario.click(screen.getByRole('button', { name: 'Imprimir ou salvar em PDF' }));
  expect(imprimir).toHaveBeenCalledOnce();
  expect(impressas()).toHaveLength(2);
  expect(document.querySelector('.impressao style')).toHaveTextContent(`size: ${tamanho}`);

  await usuario.selectOptions(screen.getByLabelText('O que imprimir'), 'todos');
  expect(impressas()).toHaveLength(3);
  await aba(usuario, 'Quadros');
  expect(document.querySelector('.impressao')).toBeNull();
});

test('o Ctrl+P do navegador também prepara só as folhas', async () => {
  const usuario = await abrir();
  await aba(usuario, 'Unifilar');
  window.dispatchEvent(new Event('beforeprint'));
  expect(impressas()).toHaveLength(1);
});

test('baixa um SVG por folha do quadro, com nome seguro, que abre sozinho', async () => {
  const baixar = vi.spyOn(arquivos, 'baixar').mockImplementation(() => {});
  const usuario = await abrir(pronto({}, 20));
  await aba(usuario, 'Unifilar');
  await usuario.click(screen.getByRole('button', { name: 'Baixar SVG' }));
  expect(baixar.mock.calls.map(([f]) => f.name)).toEqual(['unifilar-QDG-1.svg', 'unifilar-QDG-2.svg']);
  const arquivo = baixar.mock.calls[0][0];
  expect(arquivo.type).toBe('image/svg+xml');
  const xml = new DOMParser().parseFromString(await arquivo.text(), 'image/svg+xml');
  expect(xml.querySelector('parsererror')).toBeNull();
  expect(xml.documentElement.getAttribute('width')).toBe('420mm');

  baixar.mockClear();
  await escolher(usuario, /QD\/1/);
  await usuario.click(screen.getByRole('button', { name: 'Baixar SVG' }));
  expect(baixar.mock.calls.map(([f]) => f.name)).toEqual(['unifilar-QD-1-1.svg']);
});

test('no celular é só consulta: sem marca do medidor e sem abrir circuito', async () => {
  simularCelular();
  const usuario = await abrir();
  await aba(usuario, 'Unifilar');
  expect(folhas()).toHaveLength(1);
  expect(screen.queryByRole('checkbox', { name: 'Mostrar o medidor na entrada' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Abrir o / })).toBeNull();
  expect(screen.getByRole('button', { name: 'Tamanho real' })).toBeInTheDocument();
});

test('a data do carimbo é a da impressão ou do download, não a de quando se abriu a aba', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 5, 12));
  try {
    vi.stubGlobal('print', vi.fn());
    const baixar = vi.spyOn(arquivos, 'baixar').mockImplementation(() => {});
    const usuario = await abrir();
    await aba(usuario, 'Unifilar');
    vi.setSystemTime(new Date(2026, 0, 6, 12));
    await usuario.click(screen.getByRole('button', { name: 'Baixar SVG' }));
    expect(await baixar.mock.calls[0][0].text()).toContain('Data: 06/01/2026');
    await usuario.click(screen.getByRole('button', { name: 'Imprimir ou salvar em PDF' }));
    expect(impressas()[0]).toHaveTextContent('Data: 06/01/2026');
    vi.setSystemTime(new Date(2026, 0, 7, 12));
    window.dispatchEvent(new Event('beforeprint'));
    expect(impressas()[0]).toHaveTextContent('Data: 07/01/2026');
  } finally {
    vi.useRealTimers();
  }
});

// Quatro quadros: dois com o mesmo nome e um que só fica igual depois de virar nome de arquivo.
const repetidos = () => pronto({
  projeto: projeto({
    quadros: [quadro('QDG'), ...['QD/1', 'QD-1', 'QD-1'].map((nome, i) => quadro(`q${i}`, { nome, paiId: 'QDG' }))],
    circuitos: [], cabos: corfio,
  }),
});

test('quadros de nomes iguais: arquivos SVG distintos e botões com nomes distintos', async () => {
  const baixar = vi.spyOn(arquivos, 'baixar').mockImplementation(() => {});
  const usuario = await abrir(repetidos());
  await aba(usuario, 'Unifilar');
  const botoes = screen.getAllByRole('button', { name: /^Abrir o quadro/ }).map((b) => b.getAttribute('aria-label'));
  expect(botoes).toEqual(['Abrir o quadro QD/1 em Quadros', 'Abrir o quadro QD-1 em Quadros', 'Abrir o quadro QD-1 (2) em Quadros']);
  const lista = within(screen.getByRole('list', { name: 'Quadros' })).getAllByRole('button');
  for (const botao of lista.slice(1)) {
    await usuario.click(botao);
    await usuario.click(screen.getByRole('button', { name: 'Baixar SVG' }));
  }
  expect(baixar.mock.calls.map(([f]) => f.name)).toEqual(['unifilar-QD-1-1.svg', 'unifilar-QD-1 (2)-1.svg', 'unifilar-QD-1 (3)-1.svg']);
});

describe('revisão já emitida', () => {
  const AVISO = /As folhas saem com a revisão 00, já emitida, mas o projeto mudou depois dela/;
  const emitido = (dados: Partial<EstudoQuadros> = {}) => {
    const e = pronto();
    return { ...comEmissao(e, novaEmissaoQuadros(e, 'x', new Date(2026, 0, 5), true)), ...dados };
  };

  test('o projeto mudou e a revisão não: avisa acima do desenho e leva ao Relatório', async () => {
    const usuario = await abrir(emitido());
    await aba(usuario, 'Unifilar');
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('checkbox', { name: 'Mostrar o medidor na entrada' }));
    const aviso = screen.getByText(AVISO);
    expect(aviso.compareDocumentPosition(folhas()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await usuario.click(within(aviso).getByRole('button', { name: 'Ver em Relatório' }));
    expect(await screen.findByRole('list', { name: 'Mudou desde a última emissão' })).toHaveTextContent('medidor no unifilar');
  });

  test('com outra revisão, sem aviso', async () => {
    const e = emitido({ revisao: '01' });
    e.projeto.semMedidor = true;
    const usuario = await abrir(e);
    await aba(usuario, 'Unifilar');
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
  });

  test('no celular, que não tem a aba Relatório, avisa sem o botão', async () => {
    simularCelular();
    const e = emitido();
    e.projeto.semMedidor = true;
    const usuario = await abrir(e);
    await aba(usuario, 'Unifilar');
    expect(screen.getByText(AVISO)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver em Relatório' })).not.toBeInTheDocument();
  });
});

test('a descrição em texto diz o transformador, o trecho depois dele e o “via” na saída de cima', async () => {
  const usuario = await abrir(pronto({ projeto: projetoComTrafo({ cabos: corfio }) }));
  await aba(usuario, 'Unifilar');
  expect(document.body).toHaveTextContent('· via TR1, 75 kVA, 380 V para 220 V');
  await usuario.click(screen.getByRole('button', { name: /└ QD2/ }));
  expect(document.body).toHaveTextContent('TR1 · Isolador · 75 kVA · Z 4% · Primário 380/220 V · Secundário 220/127 V · Triângulo-estrela');
  expect(document.body).toHaveTextContent('disjuntor geral 3P 160 A C');
});

test('o texto de uma saída com transformador diz o transformador dela', async () => {
  const usuario = await abrir(pronto({
    projeto: projeto({
      tensaoLinha: 380, tensaoFase: 220, cabos: corfio,
      circuitos: [circuito('t', 'QDG', 'ABC', [carga({ id: 'k', potencia: 10000, fp: 0.92 })], {
        numero: '1', nome: 'Torno', comNeutro: false, observacao: 'Junto à bancada', trecho: { comprimento: 20 },
        transformador: trafoDaCarga({ secundario: { comprimento: 3 } }),
      })],
    }),
  }));
  await aba(usuario, 'Unifilar');
  await usuario.click(screen.getByText('Descrição em texto das folhas'));
  const saida = within(screen.getByRole('list', { name: 'Saídas da folha 1' })).getByText(/^1, Torno/);
  for (const texto of ['TR1 · Isolador · 15 kVA · Z 4%', '380 V para 220/127 V · Triângulo-estrela', 'queda interna 2,48%']) {
    expect(saida).toHaveTextContent(texto);
  }
  expect(saida.textContent!.match(/Junto à bancada/g)).toHaveLength(1);
});
