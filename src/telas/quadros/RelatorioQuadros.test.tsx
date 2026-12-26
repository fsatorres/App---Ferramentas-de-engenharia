import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import { novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carga, circuito, corfio, estudoDeExemplo, estudoQuadros, projeto, projetoComCurto, quadro, trafoDaCarga } from '../../testes/quadros';
import { limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';
import * as arquivos from '../arquivos';
import * as grafico from '../../relatorio/grafico';
import { abrirDocx } from '../../testes/word';

// O jsdom não desenha SVG em PNG: entra um PNG de 4×2 pixels no lugar.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGP4z8AARwzIHAAv2Af5/xqk1gAAAABJRU5ErkJggg==';
const png = () => Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0));

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
  vi.spyOn(arquivos, 'baixar').mockImplementation(() => {});
  vi.spyOn(grafico, 'svgParaPng').mockImplementation(async () => png());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const gravado = async () => (await banco.estudos.get('exemplo')) as EstudoQuadros;
async function abrir(e = estudoDeExemplo()) {
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  return usuario;
}
const dialogo = () => screen.getByRole('dialog');
async function emitir(usuario: Awaited<ReturnType<typeof abrir>>, descricao: string) {
  await usuario.click(screen.getByRole('button', { name: 'Gerar Word' }));
  const reemitir = screen.queryByRole('button', { name: 'Reemitir' });
  if (reemitir) await usuario.click(reemitir);
  const campo = within(dialogo()).getByLabelText('Descrição da revisão');
  await usuario.clear(campo);
  await usuario.type(campo, descricao);
  const conferi = within(dialogo()).queryByRole('checkbox');
  if (conferi) await usuario.click(conferi);
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Gerar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), { timeout: 10_000 });
}

// O relatório é carregado só ao abrir a aba.
async function abrirAba(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: 'Relatório' }));
  await screen.findByRole('region', { name: 'Relatório' });
}

test('no celular o projeto não tem a aba Relatório', async () => {
  simularCelular();
  await abrir();
  expect(screen.queryByRole('button', { name: 'Relatório' })).not.toBeInTheDocument();
});

test('queda que mudou desde uma emissão anterior à 0.4.3: o aviso diz uma vez que a conta foi corrigida', async () => {
  const e = estudoDeExemplo();
  const emissao = { ...novaEmissaoQuadros(e, 'Inicial', new Date(2026, 0, 10)), versaoApp: '0.4.2' };
  for (const x of emissao.resultados) x.quedaAcumuladaPct *= 0.9;
  e.emissoes = [emissao];
  await abrirAba(await abrir(e));
  expect(screen.getByRole('list', { name: 'Mudou desde a última emissão' })).toHaveTextContent('queda acumulada');
  expect(screen.getAllByText('O cálculo da queda dos alimentadores foi corrigido na versão 0.4.3.')).toHaveLength(1);
});

const DOS_ALIMENTADORES = 'O cálculo da queda dos alimentadores foi corrigido na versão 0.4.3.';
const DAS_DUAS_FASES = 'A queda dos circuitos de duas fases com neutro e cargas de fatores de potência diferentes foi corrigida na versão 0.6.0.';

test.each([['0.4.2', 1, 1], ['0.5.0', 0, 1], ['0.6.0', 0, 0]])(
  'emitido na %s, com as quedas mudadas: cada nota de correção aparece só se couber', async (versaoApp, dosAlimentadores, dasDuasFases) => {
    const va = (id: string, potencia: number, fp: number) => carga({ id, potencia, unidade: 'VA', fp });
    const e = estudoQuadros({
      id: 'exemplo', rascunhos: {}, emissoes: [],
      projeto: projeto({
        quadros: [quadro('QDG', { alimentador: { comprimento: 15 } })],
        circuitos: [circuito('c1', 'QDG', 'AB', [va('k1', 5000, 1), va('k2', 600, 0.5)], { numero: '1', nome: 'Misto', comNeutro: true, trecho: { comprimento: 20 } })],
      }),
    });
    const emissao = { ...novaEmissaoQuadros(e, 'Inicial', new Date(2026, 0, 10)), versaoApp };
    for (const x of emissao.resultados) x.quedaAcumuladaPct *= 0.9;
    e.emissoes = [emissao];
    await abrirAba(await abrir(e));
    expect(screen.queryAllByText(DOS_ALIMENTADORES)).toHaveLength(dosAlimentadores);
    expect(screen.queryAllByText(DAS_DUAS_FASES)).toHaveLength(dasDuasFases);
  });

describe('transformador num circuito: o que mudou desde a emissão', () => {
  const emitido = (mudarAntes: (e: EstudoQuadros) => void = () => {}) => {
    const e = estudoQuadros({
      id: 'exemplo', rascunhos: {}, emissoes: [],
      projeto: projeto({
        tensaoLinha: 380, tensaoFase: 220,
        circuitos: [circuito('c1', 'QDG', 'ABC', [carga({ id: 'k1', potencia: 10000, fp: 0.92 })], { numero: '1', nome: 'Torno', comNeutro: false, transformador: trafoDaCarga() })],
      }),
    });
    mudarAntes(e);
    e.emissoes = [novaEmissaoQuadros(e, 'Inicial', new Date(2026, 0, 10))];
    return e;
  };
  const mudancas = async (e: EstudoQuadros) => {
    await abrirAba(await abrir(e));
    return within(screen.getByRole('list', { name: 'Mudou desde a última emissão' })).getAllByRole('listitem').map((x) => x.textContent!);
  };
  const reprovar = (e: EstudoQuadros) => Object.assign(e.projeto.circuitos[0].trecho, { comprimento: 900, secao: 10 });

  test('a placa, a carga e a seção do trecho 2, pelo nome', async () => {
    const e = emitido();
    const [c] = e.projeto.circuitos;
    Object.assign(c.transformador!, { potencia: 30, comNeutro: true });
    c.transformador!.secundario.secao = 50;
    c.cargas[0].potencia = 9000;
    const linhas = await mudancas(e);
    expect(linhas.find((x) => /transformador TR1/.test(x))).toMatch(/neutro depois do transformador, potência, .*potência das cargas/);
    expect(linhas.find((x) => /depois do transformador: /.test(x) || /depois do transformador TR1: /.test(x))).toMatch(/seção/);
    expect(linhas.join()).not.toMatch(/undefined|c1/);
  });

  test('com a queda reprovando, corrigir a sobrecarga não diz “Passou a atender”', async () => {
    const e = emitido((x) => { reprovar(x); x.projeto.circuitos[0].transformador!.potencia = 9; });
    e.projeto.circuitos[0].transformador!.potencia = 15;
    const linhas = (await mudancas(e)).join('\n');
    expect(linhas).toMatch(/potência/);
    expect(linhas).not.toContain('Passou a atender');
  });

  test('a queda que passa a reprovar diz “Deixou de atender”', async () => {
    const e = emitido();
    reprovar(e);
    expect((await mudancas(e)).filter((x) => x.includes('Deixou de atender'))).toHaveLength(4);
  });
});

test('gera o Word, grava a revisão e a lista; o que muda depois é apontado', async () => {
  const usuario = await abrir();
  await abrirAba(usuario);
  expect(screen.getByText(/Nenhuma revisão emitida/)).toBeInTheDocument();
  await emitir(usuario, 'Emissão inicial');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalledOnce());
  expect(vi.mocked(arquivos.baixar).mock.calls[0][0].name).toBe('Edificação de exemplo_R00.docx');
  expect((await gravado()).emissoes).toMatchObject([{ revisao: '00', descricao: 'Emissão inicial', atende: true, versaoApp: '0.7.0' }]);
  const lista = screen.getByRole('table', { name: 'Revisões emitidas' });
  expect(within(lista).getByRole('cell', { name: 'Emissão inicial' })).toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Mudou desde a última emissão' })).not.toBeInTheDocument();

  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.clear(screen.getByLabelText('Potência, circuito 1'));
  await usuario.type(screen.getByLabelText('Potência, circuito 1'), '60');
  await abrirAba(usuario);
  const mudou = screen.getByRole('list', { name: 'Mudou desde a última emissão' });
  expect(mudou).toHaveTextContent('QDG');
  expect((await gravado()).emissoes).toHaveLength(1);
});

test('a conclusão do usuário é guardada, pede conferência quando os números mudam e não é trocada', async () => {
  const e = estudoDeExemplo();
  e.textos.conclusao = 'Meu texto.';
  const usuario = await abrir(e);
  await abrirAba(usuario);
  expect(screen.getByLabelText('Conclusões')).toHaveValue('Meu texto.');
  await usuario.click(screen.getByRole('button', { name: 'Gerar Word' }));
  expect(within(dialogo()).getByRole('checkbox', { name: /Conferi/ })).not.toBeChecked();
  expect(within(dialogo()).getByRole('button', { name: 'Gerar' })).toBeDisabled();
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
  await usuario.type(screen.getByLabelText('Conclusões'), ' Mais.');
  await waitFor(async () => expect((await gravado()).textos.conclusao).toBe('Meu texto. Mais.'));
});

test('com campo por terminar, emite com pendências e diz isso antes', async () => {
  const e = estudoDeExemplo();
  e.rascunhos = { 'QDG-1': { comprimento: '12,' } };
  const usuario = await abrir(e);
  await abrirAba(usuario);
  expect(screen.getByText(/O documento sai como COM PENDÊNCIAS/)).toBeInTheDocument();
  await emitir(usuario, 'Parcial');
  const [emissao] = (await gravado()).emissoes;
  expect(emissao.atende).toBe(false);
  expect(emissao.resultados.find((r) => r.alvoId === 'QDG-1')).toMatchObject({ secao: 0, atende: false });
});

test('memória completa é uma opção, avisada como longa', async () => {
  const usuario = await abrir();
  await abrirAba(usuario);
  const marca = screen.getByRole('checkbox', { name: /Memória completa/ });
  expect(marca).not.toBeChecked();
  expect(screen.getByText(/o documento fica longo/i)).toBeInTheDocument();
});

test('“Carregando” só aparece na primeira vez que se abre a aba', async () => {
  const usuario = await abrir();
  await abrirAba(usuario);
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  fireEvent.click(screen.getByRole('button', { name: 'Relatório' })); // sem esperar nada
  expect(screen.queryByText('Carregando o relatório…')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Relatório' })).toBeInTheDocument();
});

const MARCA = 'Incluir o diagrama unifilar';
const documento = async () => abrirDocx(vi.mocked(arquivos.baixar).mock.calls.at(-1)![0] as File);

test('o diagrama entra por padrão, uma imagem por folha, e a emissão guarda os dados do desenho', async () => {
  const usuario = await abrir();
  await abrirAba(usuario);
  expect(screen.getByRole('checkbox', { name: MARCA })).toBeChecked();
  await emitir(usuario, 'Com diagrama');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalledOnce());
  const d = await documento();
  expect(d.paragrafos.filter((p) => p.estilo === 'Heading1').map((p) => p.texto)).toContain('7 Diagrama unifilar');
  const folhas = vi.mocked(grafico.svgParaPng).mock.calls;
  expect(folhas.length).toBeGreaterThanOrEqual(3);
  expect(d.paragrafos.filter((p) => p.texto.startsWith('Figura '))).toHaveLength(folhas.length);
  // Pelo menos 200 dpi nos 257 mm da largura.
  for (const [, largura] of folhas) expect(largura / (257 / 25.4)).toBeGreaterThanOrEqual(200);
  expect((await gravado()).emissoes[0]).toHaveProperty('unifilar');

  await usuario.click(screen.getByRole('button', { name: 'Unifilar' }));
  await usuario.click(await screen.findByRole('checkbox', { name: 'Mostrar o medidor na entrada' }));
  await abrirAba(usuario);
  expect(screen.getByRole('list', { name: 'Mudou desde a última emissão' })).toHaveTextContent('mudou medidor no unifilar.');

  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.type(screen.getByLabelText('Nome, circuito 1'), ' nova');
  await abrirAba(usuario);
  expect(within(screen.getByRole('list', { name: 'Mudou desde a última emissão' })).getByText(/QDG, Circuito 1/).closest('li'))
    .toHaveTextContent(/Iluminação 1 nova”: mudou nome\.$/);
});

test('sem o diagrama, o Word não tem a seção nem a emissão o registro', async () => {
  const usuario = await abrir();
  await abrirAba(usuario);
  await usuario.click(screen.getByRole('checkbox', { name: MARCA }));
  await emitir(usuario, 'Sem diagrama');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalledOnce());
  expect((await documento()).corrido).not.toContain('Diagrama unifilar');
  expect(grafico.svgParaPng).not.toHaveBeenCalled();
  expect((await gravado()).emissoes[0]).not.toHaveProperty('unifilar');
});

test('se o desenho falhar, a mensagem diz o que falhou, nada é baixado e a emissão não é registrada', async () => {
  vi.mocked(grafico.svgParaPng).mockRejectedValue(new Error('decode'));
  const usuario = await abrir();
  await abrirAba(usuario);
  await emitir(usuario, 'Falha');
  expect(await screen.findByText(/Falha ao desenhar o diagrama unifilar do quadro QDG/)).toHaveTextContent(`desmarque “${MARCA}”`);
  expect(arquivos.baixar).not.toHaveBeenCalled();
  expect((await gravado()).emissoes).toEqual([]);
});

test('o que mudou no curto-circuito desde a emissão é dito em português, no projeto e em cada disjuntor', async () => {
  const e = estudoQuadros({ id: 'exemplo', rascunhos: {}, emissoes: [], projeto: projetoComCurto() });
  e.emissoes = [novaEmissaoQuadros(e, 'Inicial', new Date(2026, 0, 10))];
  Object.assign(e.projeto.curto!.fonte, { potencia: 112.5 });
  delete e.projeto.curto!.particulares.c1.conferido;
  e.projeto.curto!.particulares['QD1:geral'].capacidade!.ka = 1;
  await abrirAba(await abrir(e));
  const lista = screen.getByRole('list', { name: 'Mudou desde a última emissão' });
  expect(lista).toHaveTextContent('mudou fonte do curto-circuito (potência), Ik máxima na origem. Deixou de atender: há pendência ou reprovação.');
  expect(lista).toHaveTextContent('QDG, Circuito 1 “Tomadas”: mudou conferência no catálogo (retirada), Ik máxima no disjuntor');
  expect(lista).toHaveTextContent('Quadro QD1, disjuntor geral: mudou capacidade de interrupção própria, Ik máxima no disjuntor');
  expect(lista.textContent).not.toMatch(/undefined|curto:|interrompe/);
});
