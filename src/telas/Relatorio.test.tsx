import { screen, waitFor, within } from '@testing-library/react';
import * as catalogo from '../catalogo/catalogo';
import { banco } from '../estudos/banco';
import type { EstudoQueda } from '../estudos/tipos';
import * as estudos from '../estudos/estudos';
import * as grafico from '../relatorio/grafico';
import * as modelo from '../relatorio/modelo';
import { cabo, comInstalacao, comoQueda, entrada, estudo, familia } from '../testes/dados';
import { abrirApp, campo, limparBanco, simularCelular } from '../testes/tela';
import * as arquivos from './arquivos';

// jsdom não desenha: o PNG do gráfico é substituído.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGP4z8AARwzIHAAv2Af5/xqk1gAAAABJRU5ErkJggg==';

beforeEach(async () => {
  await limparBanco();
  vi.spyOn(grafico, 'svgParaPng').mockResolvedValue(Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0)));
  vi.spyOn(arquivos, 'baixar').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const guardar = (dados: Partial<EstudoQueda> = {}) => banco.estudos.put(estudo({
  cenarios: [{ id: 'c1', nome: 'Alimentador', entrada: entrada(), rascunho: null }],
  textos: { objetivo: '', conclusao: '' }, revisao: '00', emissoes: [], ...dados,
}));
const um = async () => comoQueda((await banco.estudos.toArray())[0]);
const gerarWord = () => screen.getByRole('button', { name: 'Gerar Word' });
const dialogo = () => screen.getByRole('dialog');

async function emitir(usuario: Awaited<ReturnType<typeof abrirApp>>['usuario'], descricao: string) {
  if (descricao) await usuario.type(within(dialogo()).getByLabelText('Descrição da revisão'), descricao);
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Gerar' }));
}

test('no celular não há relatório', async () => {
  simularCelular();
  await guardar();
  await abrirApp();
  expect(screen.queryByRole('button', { name: 'Gerar Word' })).not.toBeInTheDocument();
});

test('pede a descrição, grava a emissão e só então baixa o arquivo', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  const noBancoAoBaixar: number[] = [];
  const baixar = vi.mocked(arquivos.baixar).mockImplementation(() => {
    void um().then((e) => noBancoAoBaixar.push(e.emissoes.length));
  });
  await usuario.click(gerarWord());
  await emitir(usuario, 'Emissão inicial');
  await waitFor(() => expect(baixar).toHaveBeenCalledOnce());
  expect(baixar.mock.calls[0][0].name).toBe('Alimentador QGBT_R00.docx');
  await waitFor(() => expect(noBancoAoBaixar).toEqual([1]));
  const salvo = await um();
  expect(salvo.emissoes).toMatchObject([{ revisao: '00', descricao: 'Emissão inicial', versaoApp: '0.6.0' }]);
  expect(salvo.emissoes[0].resultados[0].quedaPct).toBeCloseTo(1.85, 2);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('cancelar a descrição não grava nem baixa', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
  expect((await um()).emissoes).toEqual([]);
  expect(arquivos.baixar).not.toHaveBeenCalled();
});

test('cenário incompleto bloqueia com aviso que o nomeia', async () => {
  await guardar({ cenarios: [
    { id: 'c1', nome: 'Alimentador', entrada: entrada(), rascunho: null },
    { id: 'c2', nome: 'Bomba 2', entrada: null, rascunho: { tensao: '380' } },
  ] });
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  expect(screen.getByRole('alert')).toHaveTextContent('Bomba 2');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test.each([
  ['a geração', () => vi.spyOn(modelo, 'gerarWord').mockRejectedValue(new Error('falhou de propósito'))],
  ['a gravação', () => vi.spyOn(estudos, 'salvarEstudo').mockRejectedValue(new Error('falhou de propósito'))],
])('se %s falha, nada é gravado nem baixado e o erro fica na tela', async (_, falhar) => {
  await guardar();
  const { usuario } = await abrirApp();
  const falha = falhar();
  await usuario.click(gerarWord());
  await emitir(usuario, 'Inicial');
  expect(await screen.findByRole('alert')).toHaveTextContent('falhou de propósito');
  expect((await um()).emissoes).toEqual([]);
  expect(arquivos.baixar).not.toHaveBeenCalled();
  // Uma alteração posterior não grava a emissão que não houve.
  falha.mockRestore();
  await usuario.type(campo('Comprimento'), '0');
  await new Promise((r) => setTimeout(r, 700));
  expect((await um()).emissoes).toEqual([]);
});

test('reemitir a mesma revisão pede confirmação e substitui o registro', async () => {
  await guardar({ emissoes: [{ revisao: '00', data: '2026-01-10', descricao: 'Antiga', versaoApp: '0', resultados: [] }] });
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  expect(dialogo()).toHaveTextContent('revisão 00 já foi emitida');
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
  expect((await um()).emissoes[0].descricao).toBe('Antiga');

  await usuario.click(gerarWord());
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Reemitir' }));
  const descricao = within(dialogo()).getByLabelText<HTMLInputElement>('Descrição da revisão');
  expect(descricao.value).toBe('Antiga');
  await usuario.clear(descricao);
  await emitir(usuario, 'Nova');
  await waitFor(async () => expect((await um()).emissoes.map((x) => x.descricao)).toEqual(['Nova']));
});

test('sugere a próxima revisão sem mudar sozinho', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  await emitir(usuario, 'Inicial');
  const sugestao = await screen.findByRole('button', { name: 'Passar para a revisão 01' });
  expect((await um()).revisao).toBe('00');
  await usuario.click(sugestao);
  await waitFor(async () => expect((await um()).revisao).toBe('01'));
  expect((await um()).emissoes).toHaveLength(1);
});

test('a alteração ainda não gravada entra no relatório, e o salvamento automático não apaga a emissão', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  const gerar = vi.spyOn(modelo, 'gerarWord');
  await usuario.clear(campo('Comprimento'));
  await usuario.type(campo('Comprimento'), '120');
  await usuario.click(gerarWord());
  await emitir(usuario, 'Inicial');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
  expect(gerar.mock.calls[0][0].dados[0].linhas).toContainEqual(['Comprimento', '120 m']);
  await usuario.type(campo('Comprimento'), '{backspace}');
  await new Promise((r) => setTimeout(r, 700));
  const salvo = await um();
  expect(salvo.cenarios[0].entrada?.comprimento).toBe(12);
  expect(salvo.emissoes).toHaveLength(1);
});

test('textos vazios mostram o rascunho; o que o usuário escreve é guardado e não é substituído', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  expect(campo('Objetivo').value).toBe('');
  expect(screen.getByText(/No cenário Alimentador, a queda de tensão calculada é de 1,85%/)).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Editar o rascunho da conclusão' }));
  expect(campo('Conclusões').value).toContain('é de 1,85%');
  await usuario.clear(campo('Conclusões'));
  await usuario.type(campo('Conclusões'), 'Minha conclusão');
  await usuario.clear(campo('Comprimento'));
  await usuario.type(campo('Comprimento'), '90');
  expect(campo('Conclusões').value).toBe('Minha conclusão');
  await waitFor(async () => expect((await um()).textos.conclusao).toBe('Minha conclusão'));
});

const confirmar = () => within(dialogo()).queryByRole('checkbox', { name: /vale para os resultados atuais/ });
const botaoGerar = () => within(dialogo()).getByRole('button', { name: 'Gerar' });

test('texto igual ao rascunho nunca é guardado como texto do usuário', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  await usuario.click(screen.getByRole('button', { name: 'Editar o rascunho da conclusão' }));
  const rascunho = campo('Conclusões').value;
  expect(rascunho).toContain('é de 1,85%');
  await usuario.type(campo('Conclusões'), 'x');
  await waitFor(async () => expect((await um()).textos.conclusao).toBe(`${rascunho}x`));
  await usuario.type(campo('Conclusões'), '{backspace}');
  await waitFor(async () => expect((await um()).textos.conclusao).toBe(''));
  expect(campo('Conclusões').value).toBe(rascunho);
});

test('texto guardado idêntico ao rascunho é descartado na emissão, sem perguntar nada', async () => {
  await guardar();
  const igual = 'No cenário Alimentador, a queda de tensão calculada é de 1,85%, inferior ou igual ao limite adotado de 4%.';
  await guardar({ textos: { objetivo: '', conclusao: igual } });
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  expect(dialogo()).not.toHaveTextContent('como está');
  await emitir(usuario, 'a');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
  await waitFor(async () => expect((await um()).textos.conclusao).toBe(''));
});

test('texto de outra sessão: mostra o rascunho atual ao lado e exige confirmação', async () => {
  await guardar({ textos: { objetivo: '', conclusao: 'A queda é de 9,99%.' } });
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  expect(dialogo()).toHaveTextContent('será usada como está');
  expect(dialogo()).toHaveTextContent('A queda é de 9,99%.');
  expect(dialogo()).toHaveTextContent('é de 1,85%');
  expect(botaoGerar()).toBeDisabled();
  await usuario.type(within(dialogo()).getByLabelText('Descrição da revisão'), 'a{enter}');
  expect(dialogo()).toBeInTheDocument();
  expect((await um()).emissoes).toEqual([]);
  await usuario.click(confirmar()!);
  await usuario.click(botaoGerar());
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
  expect((await um()).textos.conclusao).toBe('A queda é de 9,99%.');
});

test('texto escrito agora só pede confirmação se os resultados mudarem depois', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  await usuario.type(campo('Conclusões'), 'Minha conclusão');
  await usuario.click(gerarWord());
  expect(dialogo()).toHaveTextContent('será usada como está');
  expect(confirmar()).not.toBeInTheDocument();
  expect(botaoGerar()).toBeEnabled();
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));

  await usuario.clear(campo('Comprimento'));
  await usuario.type(campo('Comprimento'), '90');
  await usuario.type(campo('Conclusões'), '.'); // retocar o texto não vale como conferir os números
  await usuario.click(gerarWord());
  expect(confirmar()).toBeInTheDocument();
  expect(botaoGerar()).toBeDisabled();
  expect(campo('Conclusões').value).toBe('Minha conclusão.');
});

test('"R00" com a revisão 00 emitida pede confirmação e substitui o registro', async () => {
  await guardar({ revisao: 'R00 ', emissoes: [{ revisao: '00', data: '2026-01-10', descricao: 'Antiga', versaoApp: '0', resultados: [] }] });
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  expect(dialogo()).toHaveTextContent('revisão 00 já foi emitida');
  await usuario.click(within(dialogo()).getByRole('button', { name: 'Reemitir' }));
  await emitir(usuario, '');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
  expect((await um()).emissoes.map((x) => x.revisao)).toEqual(['00']);
  expect(vi.mocked(arquivos.baixar).mock.calls[0][0].name).toBe('Alimentador QGBT_R00.docx');
});

test('a menor seção do catálogo entra no relatório', async () => {
  await guardar();
  await banco.cabos.bulkPut([cabo({ id: 'm', secao: 16, r: 1.4 }), cabo({ id: 'g', secao: 35, r: 0.65 })]);
  const { usuario } = await abrirApp();
  const gerar = vi.spyOn(modelo, 'gerarWord');
  await usuario.click(gerarWord());
  await emitir(usuario, 'a');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
  expect(gerar.mock.calls[0][0].resultados[0].linhas).toContainEqual(['Menor seção (só queda de tensão)', '16 mm²']);
});

test('cenário sem nome é "Cenário N" na tela', async () => {
  await guardar({ cenarios: [
    { id: 'c1', nome: 'Alimentador', entrada: entrada(), rascunho: null },
    { id: 'c2', nome: '  ', entrada: entrada(), rascunho: null },
  ] });
  await abrirApp();
  expect(within(screen.getByRole('table', { name: 'Comparação de cenários' })).getByRole('button', { name: 'Cenário 2' }))
    .toBeInTheDocument();
});

// Segura a geração para que algo aconteça no meio dela.
function segurar() {
  let soltar!: () => void;
  const espera = new Promise<void>((resolver) => { soltar = resolver; });
  const original = modelo.gerarWord;
  const gerar = vi.spyOn(modelo, 'gerarWord').mockImplementation(async (...args) => {
    await espera;
    return original(...args);
  });
  return { gerar, soltar };
}

test('trocar de estudo durante a geração registra a emissão no estudo certo', async () => {
  await guardar({ id: 'outro', nome: 'Outro', alteradoEm: '2026-01-01T00:00:00.000Z' });
  await guardar();
  const { usuario } = await abrirApp();
  const { gerar, soltar } = segurar();
  await usuario.click(gerarWord());
  await emitir(usuario, 'a');
  await waitFor(() => expect(gerar).toHaveBeenCalled());
  await usuario.click(screen.getByRole('button', { name: /^Abrir Outro/ }));
  await waitFor(() => expect(campo('Nome do estudo').value).toBe('Outro'));
  soltar();
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
  expect((await banco.estudos.get('estudo-1'))!.emissoes).toHaveLength(1);
  expect((await banco.estudos.get('outro'))!.emissoes).toEqual([]);
  expect(campo('Nome do estudo').value).toBe('Outro');
});

test('excluir o estudo durante a geração não o recria nem baixa o arquivo', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  const { gerar, soltar } = segurar();
  await usuario.click(gerarWord());
  await emitir(usuario, 'a');
  await waitFor(() => expect(gerar).toHaveBeenCalled());
  await usuario.click(screen.getByRole('button', { name: 'Excluir Alimentador QGBT' }));
  await usuario.click(within(screen.getByRole('dialog', { name: 'Excluir estudo' })).getByRole('button', { name: 'Excluir' }));
  await waitFor(async () => expect(await banco.estudos.get('estudo-1')).toBeUndefined());
  soltar();
  expect(await screen.findByRole('alert')).toHaveTextContent('excluído');
  expect(arquivos.baixar).not.toHaveBeenCalled();
  expect(await banco.estudos.get('estudo-1')).toBeUndefined();
});

test('a legenda do gráfico separa dois cenários de mesmo nome', async () => {
  await guardar({ cenarios: [
    { id: 'c1', nome: 'Bomba', entrada: entrada(), rascunho: null },
    { id: 'c2', nome: 'Bomba', entrada: entrada({ comprimento: 90 }), rascunho: null },
  ] });
  const { usuario } = await abrirApp();
  await usuario.click(gerarWord());
  await emitir(usuario, 'Inicial');
  await waitFor(() => expect(arquivos.baixar).toHaveBeenCalledOnce());
  const [svg] = vi.mocked(grafico.svgParaPng).mock.calls[0];
  expect(svg).toContain('1 – Bomba');
  expect(svg).toContain('2 – Bomba');
});

describe('com instalação', () => {
  const cenarios = [{ id: 'c1', nome: 'A', entrada: comInstalacao({ comprimento: 20 }), rascunho: null }];

  test('o rascunho e o objetivo da tela são os do Word, com a seção mínima e a descrição importada', async () => {
    await guardar({ cenarios });
    await banco.cabos.bulkPut(familia);
    await estudos.salvarDescricoes({ 7: 'Descrição inventada' });
    const { usuario } = await abrirApp();
    const rascunho = (await screen.findByText(/definida pela ampacidade\.$/)).textContent!;
    expect(screen.getByText(/sai o texto sugerido: .*ampacidade/)).toBeInTheDocument();
    const gerar = vi.spyOn(modelo, 'gerarWord');
    await usuario.click(gerarWord());
    await emitir(usuario, 'a');
    await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
    const conteudo = gerar.mock.calls[0][0];
    expect(conteudo.conclusao.startsWith(`${rascunho}\n`)).toBe(true);
    expect(conteudo.dados[1].linhas).toContainEqual(['Descrição do método', 'Descrição inventada']);
    expect((await um()).emissoes[0].resultados[0].iz).toBeCloseTo(10.8, 10);
  });

  test('a sugestão antiga, guardada como texto, não é trocada: pede conferência', async () => {
    const antiga = 'No cenário A, a queda de tensão calculada é de 2,95%, inferior ou igual ao limite adotado de 4%.';
    await guardar({ cenarios, textos: { objetivo: 'Meu objetivo', conclusao: antiga } });
    await banco.cabos.bulkPut(familia);
    const { usuario } = await abrirApp();
    await usuario.click(gerarWord());
    expect(dialogo()).toHaveTextContent('A ampacidade agora é verificada. Não atende a ela: cenário “A”.');
    expect(botaoGerar()).toBeDisabled();
    await usuario.click(confirmar()!);
    await usuario.click(botaoGerar());
    await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
    expect((await um()).textos).toEqual({ objetivo: 'Meu objetivo', conclusao: antiga });
  });

  test.each([
    ['o catálogo', () => vi.spyOn(catalogo, 'listarCabos').mockRejectedValue(new Error('Banco fechado.'))],
    ['as descrições', () => vi.spyOn(estudos, 'lerDescricoes').mockRejectedValue(new Error('Banco fechado.'))],
  ])('sem conseguir ler %s, não há arquivo nem emissão', async (_, falhar) => {
    await guardar({ cenarios });
    const { usuario } = await abrirApp();
    await usuario.click(gerarWord());
    falhar();
    await emitir(usuario, 'a');
    expect(await screen.findByText(/Não foi possível gerar o relatório\..*Banco fechado/)).toBeInTheDocument();
    expect(arquivos.baixar).not.toHaveBeenCalled();
    expect((await um()).emissoes).toEqual([]);
  });

  test('sem descrições importadas não há erro: sai a descrição resumida', async () => {
    await guardar({ cenarios });
    const { usuario } = await abrirApp();
    const gerar = vi.spyOn(modelo, 'gerarWord');
    await usuario.click(gerarWord());
    await emitir(usuario, 'a');
    await waitFor(() => expect(arquivos.baixar).toHaveBeenCalled());
    expect(JSON.stringify(gerar.mock.calls[0][0].dados[1])).toContain('(descrição resumida)');
  });
});
