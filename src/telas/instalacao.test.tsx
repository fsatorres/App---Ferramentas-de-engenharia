import { screen, waitFor, within } from '@testing-library/react';
import { banco } from '../estudos/banco';
import { salvarDescricoes } from '../estudos/estudos';
import * as calculo from '../modulos/queda-tensao/calculo';
import type { Entrada } from '../modulos/queda-tensao/calculo';
import type { EstudoQueda } from '../estudos/tipos';
import { cabo, comInstalacao, comoQueda, entrada, estudo, familia, instalacao } from '../testes/dados';
import { abrirApp, campo, escrever, limparBanco, simularTela } from '../testes/tela';

beforeEach(async () => { await limparBanco(); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const BWF = 'Corfio BWF Flexível 750 V';
const cabos = familia.map((c) => ({ ...c, origem: BWF }));
const guardar = async (dados: Partial<Entrada> = {}, resto: Partial<EstudoQueda> = {}) => {
  await banco.cabos.bulkPut(cabos);
  await banco.estudos.put(estudo({
    emissoes: [], ...resto,
    cenarios: [{ id: 'c1', nome: 'Cenário 1', entrada: comInstalacao({ cabo: cabos[1], ...dados }), rascunho: null }],
  }));
};
const gravada = async () => comoQueda((await banco.estudos.toArray())[0]).cenarios[0];
const resultado = () => screen.getByRole('region', { name: 'Resultado' });
const linha = (rotulo: string) => within(resultado()).getByText(rotulo).parentElement!;
const opcoes = (rotulo: string) => within(campo(rotulo)).getAllByRole('option').map((o) => o.textContent);
const METODO = 'Método (Tabela 33)';

test('estudo sem instalação: não verificar, sem campo novo e com o resultado e o aviso de sempre', async () => {
  await banco.cabos.bulkPut(cabos);
  await banco.estudos.put(estudo({ emissoes: [], cenarios: [{ id: 'c', nome: 'C', entrada: entrada({ cabo: cabos[4] }), rascunho: null }] }));
  await abrirApp();
  expect(campo(METODO)).toHaveDisplayValue('Não verificar a ampacidade');
  expect(screen.queryByLabelText('Circuitos agrupados')).not.toBeInTheDocument();
  expect(resultado()).not.toHaveTextContent('Capacidade');
  expect(resultado()).not.toHaveTextContent('Situação geral');
  expect(await screen.findByText(/Menor seção pelo critério de queda/)).toBeInTheDocument();
  expect(screen.getByText('Atende somente ao critério de queda de tensão. Verifique ampacidade e proteção.')).toBeInTheDocument();
});

test('caso de 15 circuitos: escolhe o método, vê os dois critérios e usa a seção mínima', async () => {
  await guardar({ instalacao: undefined });
  const { usuario } = await abrirApp();
  await usuario.selectOptions(campo(METODO), '7');
  await escrever(usuario, 'Circuitos agrupados', '15');
  await usuario.click(screen.getByRole('button', { name: 'Conferi: Circuitos agrupados' }));
  expect(resultado()).toHaveTextContent('Corrente 19,76 A / Capacidade 10,80 A');
  expect(linha('Situação geral')).toHaveTextContent(/^Situação geral NÃO ATENDE$/);
  expect(linha('Queda')).toHaveTextContent(/^Queda [\d,]+% [\d,]+ V ATENDE$/);
  expect(linha('Ampacidade')).toHaveTextContent(/ A NÃO ATENDE$/);
  expect(resultado()).toHaveClass('nao-atende');
  const minima = await screen.findByText(/^Seção mínima:/);
  expect(minima).toHaveTextContent('Seção mínima: 10 mm², definida pela ampacidade');
  expect(minima.parentElement).toHaveTextContent('Pela queda de tensão: 1,5 mm². Pela ampacidade: 10 mm².');
  expect(screen.getByText('Não verifica proteção, curto-circuito nem seção mínima por tipo de circuito.')).toBeInTheDocument();
  expect(screen.queryByText(/Atende somente ao critério/)).not.toBeInTheDocument();

  await usuario.click(screen.getByRole('button', { name: 'Usar 10 mm²' }));
  expect(campo('Seção').value).toBe('f-10');
  expect(resultado()).toHaveClass('atende');
  expect(resultado()).toHaveTextContent('Capacidade 25,65 A');
  expect(screen.queryByRole('button', { name: 'Usar 10 mm²' })).not.toBeInTheDocument();
  await waitFor(async () => expect((await gravada()).entrada).toMatchObject({
    cabo: cabos[4], instalacao: instalacao(), comprimento: 10, limitePct: 4,
  }));
});

test('corrente e capacidade quase iguais nunca se imprimem iguais ao lado de NÃO ATENDE', async () => {
  await guardar({ carga: { tipo: 'corrente', a: 10.8005 } });
  await abrirApp();
  expect(resultado()).toHaveTextContent('Corrente 10,801 A / Capacidade 10,800 A');
  expect(resultado()).toHaveClass('nao-atende');
});

test('ampacidade atende e queda não: a situação geral é NÃO ATENDE', async () => {
  await guardar({ comprimento: 500, instalacao: instalacao({ circuitos: 1 }) });
  await abrirApp();
  expect(linha('Situação geral')).toHaveTextContent('NÃO ATENDE');
  expect(linha('Queda')).toHaveTextContent(/ V NÃO ATENDE$/);
  expect(linha('Ampacidade')).toHaveTextContent(/ A ATENDE$/);
});

test('sem seção que sirva, diz a qual critério', async () => {
  await guardar({ carga: { tipo: 'corrente', a: 500 }, comprimento: 1 });
  await abrirApp();
  expect(await screen.findByText('Nenhuma seção desta família atende ao critério de ampacidade.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Usar/ })).not.toBeInTheDocument();
});

test('dois critérios definidos e nenhuma seção comum', async () => {
  await guardar({ carga: { tipo: 'corrente', a: 20 }, comprimento: 20, instalacao: instalacao({ circuitos: 1 }) });
  // A seção maior tem resistência pior: só a pequena atende à queda, só a grande à ampacidade.
  await banco.cabos.clear();
  await banco.cabos.bulkPut([{ ...cabos[0], r: 5 }, { ...cabos[1], r: 90 }]);
  await abrirApp();
  expect(await screen.findByText('Nenhuma seção desta família atende aos dois critérios.')).toBeInTheDocument();
});

describe('campos', () => {
  test('só os métodos do tipo de cabo, com número, rótulo e condição; a referência aparece sempre', async () => {
    await guardar();
    const { usuario } = await abrirApp();
    expect(opcoes(METODO)).toContain('7 – Eletroduto embutido em alvenaria');
    expect(opcoes(METODO)).toContain('22 – Eletroduto em vão de construção, condutor isolado (1,5 De ≤ V < 20 De)');
    expect(opcoes(METODO).some((o) => o!.startsWith('8 –'))).toBe(false);
    expect(campo(METODO)).toHaveAccessibleDescription(/Eletroduto embutido em alvenaria.*Referência: B1/);
    await usuario.selectOptions(campo('Tipo de cabo'), 'multipolar');
    expect(opcoes(METODO)).toContain('8 – Eletroduto embutido em alvenaria, cabo multipolar');
    // O escolhido não some nem é trocado em silêncio.
    expect(campo(METODO).value).toBe('7');
    expect(campo('Tipo de cabo')).toHaveAccessibleDescription(/O método 7 não prevê cabo multipolar/);
    expect(resultado()).toHaveTextContent('Sem resultado');
  });

  test('a descrição importada aparece no lugar do rótulo', async () => {
    await salvarDescricoes({ 7: 'Descrição inventada para o teste' });
    await guardar();
    await abrirApp();
    await waitFor(() => expect(campo(METODO)).toHaveAccessibleDescription(/Descrição inventada para o teste.*Referência: B1/));
  });

  test('solo e distância só no método D; a disposição em F com 3 condutores e em G', async () => {
    await guardar();
    const { usuario } = await abrirApp();
    await usuario.selectOptions(campo('Tipo de cabo'), 'unipolar');
    for (const nome of ['Temperatura do solo', 'Resistividade térmica do solo', 'Distância', 'Disposição dos cabos']) {
      expect(screen.queryByLabelText(nome)).not.toBeInTheDocument();
    }
    await usuario.selectOptions(campo(METODO), '61A');
    expect(campo('Temperatura do solo').value).toBe('20');
    expect(campo('Resistividade térmica do solo').value).toBe('2,5');
    expect(screen.queryByLabelText('Temperatura ambiente')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Distância entre eletrodutos')).not.toBeInTheDocument();
    await usuario.selectOptions(campo('Agrupamento'), 'eletrodutos-enterrados');
    expect(campo('Agrupamento')).toHaveAccessibleDescription(/um cabo multipolar, ou um condutor, por eletroduto.*“Mesmo eletroduto ou feixe”/);
    expect(opcoes('Distância entre eletrodutos')).toEqual(['Escolha…', 'Nula (encostados)', '0,25 m', '0,5 m', '1,0 m']);
    await usuario.selectOptions(campo(METODO), '13');
    expect(screen.queryByLabelText('Disposição dos cabos')).not.toBeInTheDocument();
    await usuario.selectOptions(campo('Condutores carregados'), '3');
    expect(opcoes('Disposição dos cabos')).toEqual(['Escolha…', 'Trifólio', 'Plano']);
    await usuario.selectOptions(campo(METODO), '18');
    expect(opcoes('Disposição dos cabos')).toEqual(['Escolha…', 'Horizontal', 'Vertical']);
  });

  test('a classe só é perguntada quando a isolação não a diz', async () => {
    await guardar();
    const { usuario } = await abrirApp();
    expect(screen.queryByLabelText('Classe da isolação')).not.toBeInTheDocument();
    expect(screen.getByText('Classe da isolação: 70 °C (PVC).')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Informar R e X à mão' }));
    expect(opcoes('Classe da isolação')).toEqual(['Escolha…', '70 °C', '90 °C']);
    expect(campo('Classe da isolação')).toBeInvalid();
  });

  test('ajuda dos circuitos e erro junto ao campo', async () => {
    await guardar();
    const { usuario } = await abrirApp();
    expect(campo('Circuitos agrupados')).toHaveAccessibleDescription(/Conte este circuito e cada conjunto em paralelo.*30%.*6\.2\.5\.5\.2/);
    await escrever(usuario, 'Circuitos agrupados', '');
    expect(campo('Circuitos agrupados')).toBeInvalid();
    expect(campo('Circuitos agrupados')).toHaveAccessibleDescription(/um inteiro a partir de 1/);
  });

  test('a troca feita pelo app aparece no campo e no resultado, e sai ao ser dispensada', async () => {
    await guardar({ instalacao: instalacao({ condutoresCarregados: 2 }) });
    const { usuario } = await abrirApp();
    await usuario.selectOptions(campo('Condutores carregados'), '4');
    await usuario.selectOptions(campo('Condutores carregados'), '2');
    await usuario.selectOptions(campo('Sistema'), 'tri');
    expect(campo('Condutores carregados').value).toBe('3');
    expect(screen.getAllByText(/o app trocou 2 por 3/)).toHaveLength(2);
    await usuario.click(screen.getByRole('button', { name: 'Conferi: Condutores carregados' }));
    expect(screen.queryByText(/o app trocou/)).not.toBeInTheDocument();
    expect(campo('Condutores carregados')).toHaveFocus();
  });

  test('estudo antigo: ao escolher o método, falta conferir o que o arquivo não tem', async () => {
    await guardar({ instalacao: undefined });
    const { usuario } = await abrirApp();
    expect(resultado()).toHaveTextContent('ATENDE');
    expect(screen.queryByRole('button', { name: /^Conferi/ })).not.toBeInTheDocument();
    await usuario.selectOptions(campo('Método (Tabela 33)'), '7');
    expect(resultado()).toHaveTextContent('Sem resultado');
    await escrever(usuario, 'Circuitos agrupados', '2');
    expect(resultado()).toHaveTextContent('Sem resultado');
    await usuario.click(screen.getByRole('button', { name: 'Conferi: Circuitos agrupados' }));
    expect(linha('Situação geral')).toBeInTheDocument();
    expect(campo('Circuitos agrupados')).toHaveFocus();
  });

  test('o aviso faz parte da descrição do campo', async () => {
    await guardar();
    const { usuario } = await abrirApp();
    await usuario.selectOptions(campo('Tipo de cabo'), 'unipolar');
    expect(campo('Tipo de cabo')).toHaveAccessibleDescription(/está em Cabo unipolar.*Condutor isolado/);
  });

  test('aviso da classe, que não tem campo: o foco vai para a linha que a diz', async () => {
    const xpto = { ...cabos[1], id: 'x', arranjo: 'outro', isolacao: 'XPTO' };
    await guardar({ cabo: xpto, instalacao: instalacao({ classe: 90 }) });
    const { usuario } = await abrirApp();
    await usuario.selectOptions(campo('Arranjo'), 'trifólio');
    await usuario.selectOptions(campo('Seção'), 'f-2.5');
    await usuario.click(screen.getByRole('button', { name: 'Conferi: Classe da isolação' }));
    expect(screen.getByText('Classe da isolação: 70 °C (PVC).')).toHaveFocus();
  });

  test('falha ao ler as descrições é dita', async () => {
    await guardar();
    const ler = banco.config.get.bind(banco.config);
    vi.spyOn(banco.config, 'get').mockImplementation(((chave: string) => (chave === 'descricoesMetodos'
      ? Promise.reject(new Error('Banco fechado.')) : ler(chave))) as never);
    await abrirApp();
    expect(await screen.findByText(/descrições da Tabela 33 não puderam ser lidas.*Banco fechado/)).toBeInTheDocument();
  });
});

test('a seção mínima não é recalculada quando nada do cálculo muda, e a tela e o rascunho dividem a busca', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  await screen.findByText(/^Seção mínima:/);
  const conta = vi.spyOn(calculo, 'secaoMinima');
  await usuario.type(campo('Cliente'), 'abc');
  // O rascunho consulta a cada tecla, sem refazer a busca: a resposta é a mesma.
  const respostas = () => new Set(conta.mock.results.map((r) => r.value));
  await usuario.type(campo('Comprimento'), '0');
  expect(respostas().size).toBeLessThanOrEqual(2);
  expect(screen.getByText(/^Seção mínima:/)).toHaveTextContent('10 mm²');
});

describe('avisos do resultado', () => {
  test('mais condutores por fase que circuitos', async () => {
    await guardar({ condutoresPorFase: 2, instalacao: instalacao({ circuitos: 1 }) });
    const { usuario } = await abrirApp();
    expect(resultado()).toHaveTextContent('Sem resultado');
    expect(campo('Circuitos agrupados').value).toBe('1');
    expect(campo('Circuitos agrupados')).toHaveAccessibleDescription(/2 condutores por fase e 1 circuito/);
    await usuario.click(screen.getByRole('button', { name: 'Conferi: Circuitos agrupados' }));
    expect(linha('Ampacidade')).toBeInTheDocument();
    expect(campo('Circuitos agrupados')).toHaveAccessibleDescription(/2 condutores por fase e 1 circuito/);
    expect(screen.getAllByText(/cada conjunto em paralelo conta como um circuito/)).toHaveLength(2); // no campo e no resultado
    await waitFor(async () => expect((await gravada()).entrada?.instalacao).toMatchObject({ circuitos: 1, paralelosConferidos: true }));
  });

  test('classe 90 com o condutor a 70 °C', async () => {
    const hepr = cabo({ isolacao: 'HEPR' });
    await guardar({ cabo: hepr, instalacao: instalacao({ tipoCabo: 'unipolar', classe: 90 }) });
    const { usuario } = await abrirApp();
    expect(screen.getByText(/a queda de tensão pode ficar subestimada/)).toBeInTheDocument();
    expect(campo('Temperatura do condutor').value).toBe('70');
    await escrever(usuario, 'Temperatura do condutor', '90');
    expect(screen.queryByText(/pode ficar subestimada/)).not.toBeInTheDocument();
  });
});

test('a comparação de cenários diz qual critério não atende', async () => {
  await banco.estudos.put(estudo({ emissoes: [], cenarios: [
    { id: 'c1', nome: 'A', entrada: comInstalacao(), rascunho: null },
    { id: 'c2', nome: 'B', entrada: entrada(), rascunho: null },
  ] }));
  await abrirApp();
  const linhas = within(screen.getByRole('table', { name: 'Comparação de cenários' })).getAllByRole('row');
  expect(linhas[0]).toHaveTextContent('Situação geral');
  expect(linhas[1]).toHaveTextContent('NÃO ATENDE (ampacidade)');
  expect(linhas[2]).toHaveTextContent(/%ATENDE$/);
});

describe('celular', () => {
  const parte = () => screen.getByText('Instalação', { selector: 'summary *' }).closest('details')!;

  test('a parte vem recolhida, com o resumo; abre e mostra os campos', async () => {
    simularTela({});
    await guardar();
    const { usuario } = await abrirApp();
    expect(parte().open).toBe(false);
    expect(parte().querySelector('summary')).toHaveTextContent('7 – Eletroduto embutido em alvenaria · 15 circuitos · 30 °C');
    await usuario.click(parte().querySelector('summary')!);
    expect(parte().open).toBe(true);
    expect(campo('Circuitos agrupados')).toBeVisible();
  });

  test('sem método, o resumo diz que a ampacidade não é verificada', async () => {
    simularTela({});
    await abrirApp();
    expect(parte().querySelector('summary')).toHaveTextContent('Ampacidade não verificada');
  });

  test('erro e aviso continuam à vista com a parte recolhida', async () => {
    simularTela({});
    await guardar({ instalacao: instalacao({ circuitos: 0 }) });
    await abrirApp();
    const fora = screen.getByRole('list', { name: 'Pendências da instalação' });
    expect(parte()).not.toContainElement(fora);
    expect(fora).toHaveTextContent('Informe o número de circuitos agrupados');
  });
});

describe('onde o Word aparece', () => {
  const botao = () => screen.queryByRole('button', { name: 'Gerar Word' });
  const AVISO = 'O Word é gerado no notebook.';
  test.each([
    ['notebook, janela larga', { largo: true, ponteiroFino: true }, true],
    ['notebook, janela estreita', { largo: false, ponteiroFino: true }, true],
    ['aparelho de toque largo, como hoje', { largo: true, ponteiroFino: false }, true],
    ['celular', { largo: false, ponteiroFino: false }, false],
  ])('%s', async (_, tela, tem) => {
    simularTela(tela);
    await guardar();
    await abrirApp();
    expect(botao() !== null).toBe(tem);
    expect(screen.queryByText(AVISO) !== null).toBe(!tem);
  });

  test('na janela estreita, um botão junto ao resultado leva ao relatório', async () => {
    simularTela({ ponteiroFino: true });
    const rolar = vi.fn();
    Element.prototype.scrollIntoView = rolar;
    await guardar();
    const { usuario } = await abrirApp();
    await usuario.click(within(resultado()).getByRole('button', { name: 'Ir para o relatório' }));
    expect(rolar).toHaveBeenCalled();
    expect(botao()).toHaveFocus();
  });
});

test('com condutores em paralelo, a seção mínima diz quantos são, e o passo de Iz mostra a comparação', async () => {
  await guardar({
    sistema: 'tri', tensao: 380, carga: { tipo: 'corrente', a: 100 }, condutoresPorFase: 2,
    instalacao: instalacao({ condutoresCarregados: 3, circuitos: 2 }),
  });
  await abrirApp();
  expect(await screen.findByText(/^Seção mínima:/))
    .toHaveTextContent('Seção mínima: 16 mm², com 2 condutores por fase, definida pela ampacidade');
  expect(screen.getByText(/^Pela queda de tensão:/)).toHaveTextContent('Pela ampacidade: 16 mm², com 2 condutores por fase.');
  expect(screen.getByText(/maior que a capacidade Iz: não atende\.$/)).toBeInTheDocument();
  expect(screen.getByText(/^Referência: ABNT NBR 5410:2004: Tabela 33/)).toBeInTheDocument();
});

test('com mais de um circuito, o resultado diz o que se supõe do grupo', async () => {
  await guardar();
  const { usuario } = await abrirApp();
  expect(screen.getByText(/mesma temperatura máxima de serviço.*três tamanhos padronizados consecutivos/)).toBeInTheDocument();
  await escrever(usuario, 'Circuitos agrupados', '1');
  expect(screen.queryByText(/mesma temperatura máxima de serviço/)).not.toBeInTheDocument();
});

test('cabo de 90 °C: a classe pode ser baixada para a do grupo', async () => {
  await guardar({ cabo: cabo({ isolacao: 'HEPR', secao: 35, r: 0.6 }), instalacao: instalacao({ tipoCabo: 'unipolar', classe: 90, circuitos: 3 }) });
  const { usuario } = await abrirApp();
  expect(campo('Classe da isolação').value).toBe('90');
  expect(campo('Classe da isolação')).toHaveAccessibleDescription(/70 °C.*mesmo grupo/);
  await usuario.selectOptions(campo('Classe da isolação'), '70');
  expect(linha('Ampacidade')).toHaveTextContent('87,50 A'); // 125 × 0,70
});

test('a ajuda do método define De conforme o tipo de cabo', async () => {
  await guardar({ instalacao: instalacao({ metodo: '21-1', tipoCabo: 'multipolar', circuitos: 1 }) });
  const { usuario } = await abrirApp();
  expect(campo(METODO)).toHaveAccessibleDescription(/De, o diâmetro externo do cabo\. Referência/);
  await usuario.selectOptions(campo('Tipo de cabo'), 'unipolar');
  expect(campo(METODO)).toHaveAccessibleDescription(/2,2 vezes.*3 vezes/);
});

test('sem instalação, a menor seção para condutores em paralelo diz quantos são', async () => {
  await guardar({ instalacao: undefined, condutoresPorFase: 2 });
  await abrirApp();
  expect((await screen.findByText(/Menor seção pelo critério de queda/)).parentElement).toHaveTextContent('mm², com 2 condutores por fase');
});

test('com elevação de tensão, a seção mínima cita o limite de queda ou elevação', async () => {
  await guardar({
    natureza: 'capacitiva', fp: 0.2, carga: { tipo: 'corrente', a: 10 }, comprimento: 100, limitePct: 1,
    cabo: { ...cabos[0], r: 0.1, x: 4 }, instalacao: instalacao({ circuitos: 1 }),
  });
  await banco.cabos.bulkPut(cabos.map((c) => ({ ...c, r: 0.1, x: 4 / c.secao })));
  await abrirApp();
  expect(await screen.findByText(/^Seção mínima:/)).toHaveTextContent('definida pelo limite de queda ou elevação de tensão');
  expect(screen.getByText(/^Pela queda ou elevação de tensão:/)).toBeInTheDocument();
});
