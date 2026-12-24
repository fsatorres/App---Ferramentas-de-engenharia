import { screen, waitFor, within } from '@testing-library/react';
import { banco } from '../estudos/banco';
import type { Estudo } from '../estudos/tipos';
import { cabo, entrada, estudo } from '../testes/dados';
import { abrirApp, campo, escrever, limparBanco, simularCelular } from '../testes/tela';

beforeEach(async () => {
  await limparBanco();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Usuario = Awaited<ReturnType<typeof abrirApp>>['usuario'];

const resultado = () => within(screen.getByRole('region', { name: 'Resultado' }));
const gravados = () => banco.estudos.toArray();
const um = async (): Promise<Estudo> => (await gravados())[0];

const valido = (dados: Partial<Estudo> = {}) =>
  estudo({ cenarios: [{ id: 'c1', nome: 'Cenário 1', entrada: entrada(), rascunho: null }], emissoes: [], ...dados });

async function preencher(usuario: Usuario) {
  await escrever(usuario, 'Corrente', '80');
  await escrever(usuario, 'Fator de potência', '0,9');
  await escrever(usuario, 'Comprimento', '60');
  await escrever(usuario, 'Seção', '25');
  await escrever(usuario, 'Resistência (R)', '0,9');
  await escrever(usuario, 'Reatância (X)', '0,08');
  await escrever(usuario, 'Temperatura de referência', '70');
  await escrever(usuario, 'Limite de queda', '4');
}

test('padrões visíveis, limite vazio e sem resultado antes de preencher', async () => {
  await abrirApp();
  expect(campo('Sistema').value).toBe('tri');
  expect(campo('Tensão').value).toBe('380');
  expect(campo('Fator de potência').value).toBe('0,92');
  expect(campo('Natureza da carga').value).toBe('indutiva');
  expect(campo('Temperatura do condutor').value).toBe('70');
  expect(campo('Condutores por fase').value).toBe('1');
  expect(campo('Limite de queda').value).toBe('');
  expect(campo('Limite de queda').placeholder).toBe('');
  expect(screen.queryByText('ATENDE')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /word/i })).not.toBeInTheDocument();
});

test('caso trifásico mostra 1,85% e ATENDE, com a memória de cálculo', async () => {
  const { usuario } = await abrirApp();
  await preencher(usuario);
  expect(resultado().getByText('1,85%')).toBeInTheDocument();
  expect(resultado().getByText('7,02 V')).toBeInTheDocument();
  expect(resultado().getByText('ATENDE')).toBeInTheDocument();
  expect(screen.getByText('Resistência corrigida')).toBeInTheDocument();
});

test('limite menor mostra NÃO ATENDE', async () => {
  const { usuario } = await abrirApp();
  await preencher(usuario);
  await escrever(usuario, 'Limite de queda', '1');
  expect(resultado().getByText('NÃO ATENDE')).toBeInTheDocument();
});

test('apagar a distância remove o resultado e mostra o erro no campo', async () => {
  const { usuario } = await abrirApp();
  await preencher(usuario);
  await usuario.clear(campo('Comprimento'));
  expect(screen.queryByText('1,85%')).not.toBeInTheDocument();
  expect(screen.queryByText('ATENDE')).not.toBeInTheDocument();
  expect(campo('Comprimento')).toBeInvalid();
  expect(campo('Comprimento')).toHaveAccessibleDescription(/Informe o comprimento, maior que zero\./);
});

test('carga capacitiva mostra Elevação', async () => {
  const { usuario } = await abrirApp();
  await preencher(usuario);
  await escrever(usuario, 'Fator de potência', '0,2');
  await usuario.selectOptions(campo('Natureza da carga'), 'capacitiva');
  await escrever(usuario, 'Resistência (R)', '0,1');
  await escrever(usuario, 'Reatância (X)', '0,3');
  expect(resultado().getByText('Elevação')).toBeInTheDocument();
  expect(resultado().getByText('0,60%')).toBeInTheDocument();
  expect(screen.getByText(/Comprimento máximo não se aplica/)).toBeInTheDocument();
});

test('aviso fixo junto à seção mínima, só com a família do cabo', async () => {
  await banco.cabos.bulkPut([cabo({ id: 'p', secao: 10, r: 1.8 }), cabo()]);
  await banco.estudos.put(valido());
  await abrirApp();
  expect(await screen.findByText('Atende somente ao critério de queda de tensão. Verifique ampacidade e proteção.'))
    .toBeInTheDocument();
  expect(screen.getByText(/Menor seção pelo critério de queda/).parentElement).toHaveTextContent('10 mm²');
});

test('cabo informado à mão: diz que não há família para comparar', async () => {
  const { usuario } = await abrirApp();
  await preencher(usuario);
  expect(screen.getByText(/não há família de cabos no catálogo/i)).toBeInTheDocument();
});

test('divergência com a emissão mostra aviso', async () => {
  await banco.estudos.put(valido({
    emissoes: [{ revisao: '00', data: '2026-01-10', descricao: '', versaoApp: '0.0.9',
      resultados: [{ cenarioId: 'c1', quedaPct: 1.5 }] }],
  }));
  await abrirApp();
  expect(screen.getByText(/difere do emitido na revisão 00/)).toBeInTheDocument();
});

test('salva sozinho e mostra Salvo; o incompleto reabre como foi digitado', async () => {
  const { usuario, unmount } = await abrirApp();
  await escrever(usuario, 'Comprimento', '1.250');
  expect(campo('Comprimento')).toBeInvalid();
  await escrever(usuario, 'Tensão', '380,0');
  expect(await screen.findByText('Salvo')).toBeInTheDocument();
  expect((await um()).cenarios[0]).toMatchObject({ entrada: null, rascunho: { comprimento: '1.250', tensao: '380,0' } });
  unmount();
  await abrirApp();
  expect(campo('Comprimento').value).toBe('1.250');
  expect(campo('Tensão').value).toBe('380,0');
});

test('completo grava a entrada com números sem arredondar', async () => {
  const { usuario } = await abrirApp();
  await preencher(usuario);
  await escrever(usuario, 'Comprimento', '60,123456');
  await waitFor(async () => expect((await um()).cenarios[0]).toMatchObject({
    rascunho: null, entrada: { comprimento: 60.123456, limitePct: 4, cabo: { r: 0.9, x: 0.08 } },
  }));
});

test('trocar de estudo grava a última alteração sem esperar', async () => {
  await banco.estudos.put(valido({ id: 'velho', nome: 'Velho', alteradoEm: '2026-01-01T00:00:00.000Z' }));
  await banco.estudos.put(valido({ id: 'atual', nome: 'Atual' }));
  const { usuario } = await abrirApp();
  await escrever(usuario, 'Comprimento', '75');
  await usuario.click(await screen.findByRole('button', { name: /^Abrir Velho/ }));
  await waitFor(() => expect(campo('Comprimento').value).toBe('60'));
  expect((await banco.estudos.get('atual'))!.cenarios[0].entrada!.comprimento).toBe(75);
});

test('pagehide grava o que está pendente', async () => {
  const { usuario } = await abrirApp();
  await escrever(usuario, 'Comprimento', '12');
  const grava = vi.spyOn(banco.estudos, 'put');
  window.dispatchEvent(new Event('pagehide'));
  expect(grava).toHaveBeenCalledTimes(1);
});

test('a edição que o navegador não chegou a gravar é recuperada na abertura', async () => {
  await banco.estudos.put(valido({ nome: 'Atual' }));
  const primeira = await abrirApp();
  vi.spyOn(banco.estudos, 'put').mockReturnValue(new Promise(() => {}) as never); // nunca termina
  await escrever(primeira.usuario, 'Comprimento', '72,5');
  primeira.unmount(); // a página morre no meio da gravação
  vi.restoreAllMocks();
  await abrirApp();
  expect(campo('Comprimento').value).toBe('72,5');
  expect((await banco.estudos.get('estudo-1'))!.cenarios[0].entrada!.comprimento).toBe(72.5);
  expect(localStorage.length).toBe(0);
});

test('falha ao gravar mostra aviso persistente e não diz Salvo', async () => {
  vi.spyOn(banco.estudos, 'put').mockRejectedValue(new Error('Sem espaço no aparelho.'));
  const { usuario } = await abrirApp();
  await escrever(usuario, 'Comprimento', '12');
  expect(await screen.findByRole('alert')).toHaveTextContent('Sem espaço no aparelho.');
  expect(screen.queryByText('Salvo')).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Cabos' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Sem espaço no aparelho.');
});

test('estudo novo traz o perfil e o último limite informado', async () => {
  await banco.config.put({ chave: 'perfil', valor: { responsavel: 'Ana', registro: 'CREA 1', logotipo: null } });
  const { usuario } = await abrirApp();
  await escrever(usuario, 'Limite de queda', '3,5');
  await escrever(usuario, 'Norma e item do limite', 'Norma de exemplo, item 2');
  await usuario.click(screen.getByRole('button', { name: 'Novo estudo' }));
  await waitFor(() => expect(campo('Limite de queda').value).toBe('3,5'));
  expect(campo('Norma e item do limite').value).toBe('Norma de exemplo, item 2');
  expect(campo('Responsável').value).toBe('Ana');
  expect(campo('Registro profissional').value).toBe('CREA 1');
});

test('excluir o estudo aberto pede confirmação e ele não volta', async () => {
  await banco.estudos.put(valido({ nome: 'Atual' }));
  const { usuario } = await abrirApp();
  await escrever(usuario, 'Comprimento', '75');
  await usuario.click(await screen.findByRole('button', { name: /^Excluir Atual/ }));
  const dialogo = screen.getByRole('dialog');
  await usuario.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
  await waitFor(async () => expect(await gravados()).toEqual([]));
  await new Promise((fim) => setTimeout(fim, 700));
  expect(await gravados()).toEqual([]);
  expect(campo('Comprimento').value).toBe('');
});

describe('cabo do catálogo', () => {
  const catalogo = () => banco.cabos.bulkPut([
    cabo(),
    cabo({ id: 'b', secao: 35, r: 0.6 }),
    cabo({ id: 'y', origem: 'Fabricante Y', arranjo: 'plano', secao: 50, r: 0.4 }),
  ]);

  test('filtra por origem, arranjo e seção e copia os dados', async () => {
    await catalogo();
    const { usuario } = await abrirApp();
    await waitFor(() => expect(campo('Origem')).toBeInTheDocument());
    expect(screen.queryByLabelText('Seção')).toBeDisabled();
    await usuario.selectOptions(campo('Origem'), 'Fabricante X');
    await usuario.selectOptions(campo('Arranjo'), 'trifólio');
    expect(within(campo('Seção')).getAllByRole('option')).toHaveLength(3);
    await usuario.selectOptions(campo('Seção'), 'b');
    await escrever(usuario, 'Comprimento', '10');
    await waitFor(async () => expect((await um()).cenarios[0].rascunho).toMatchObject({
      caboId: 'b', secao: '35', r: '0,6', x: '0,08', tempRef: '70', fonte: 'EXEMPLO FICTÍCIO',
    }));
    await usuario.click(screen.getByRole('button', { name: 'Informar R e X à mão' }));
    expect(campo('Resistência (R)').value).toBe('0,6');
  });

  test('catálogo alterado não muda o estudo; o app oferece recalcular', async () => {
    await banco.cabos.put(cabo({ r: 1.8 }));
    await banco.estudos.put(valido());
    const { usuario } = await abrirApp();
    expect(resultado().getByText('1,85%')).toBeInTheDocument();
    await usuario.click(await screen.findByRole('button', { name: 'Atualizar e recalcular' }));
    expect(resultado().queryByText('1,85%')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Atualizar e recalcular' })).not.toBeInTheDocument();
  });
});

describe('cenários', () => {
  const dois = () => valido({
    cenarios: [
      { id: 'c1', nome: 'Base', entrada: entrada(), rascunho: null },
      { id: 'c2', nome: 'Longo', entrada: entrada({ comprimento: 200 }), rascunho: null },
    ],
  });

  test('notebook compara até 4', async () => {
    await banco.estudos.put(dois());
    const { usuario } = await abrirApp();
    const tabela = screen.getByRole('table', { name: 'Comparação de cenários' });
    expect(within(tabela).getAllByRole('row')).toHaveLength(3);
    const adicionar = screen.getByRole('button', { name: 'Adicionar cenário' });
    await usuario.click(adicionar);
    await usuario.click(adicionar);
    expect(adicionar).toBeDisabled();
    await waitFor(async () => expect((await um()).cenarios).toHaveLength(4));
  });

  test('celular mostra qual está aberto e não descarta os outros', async () => {
    simularCelular();
    await banco.estudos.put(dois());
    const { usuario } = await abrirApp();
    expect(screen.queryByRole('button', { name: 'Adicionar cenário' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await usuario.selectOptions(campo('Cenário aberto'), 'c2');
    await escrever(usuario, 'Comprimento', '150');
    await waitFor(async () => expect((await um()).cenarios[1].entrada!.comprimento).toBe(150));
    expect((await um()).cenarios[0].entrada!.comprimento).toBe(60);
  });
});

test('em CC, o X que ninguém digitou não vira zero ao reabrir e voltar para trifásico', async () => {
  const primeira = await abrirApp();
  const { usuario } = primeira;
  await usuario.selectOptions(campo('Sistema'), 'cc');
  await escrever(usuario, 'Tensão', '48');
  await escrever(usuario, 'Corrente', '10');
  await escrever(usuario, 'Comprimento', '10');
  await escrever(usuario, 'Seção', '25');
  await escrever(usuario, 'Resistência (R)', '4');
  await escrever(usuario, 'Temperatura de referência', '70');
  await escrever(usuario, 'Limite de queda', '4');
  expect(resultado().getByText('ATENDE')).toBeInTheDocument();
  expect(await screen.findByText('Salvo')).toBeInTheDocument();
  primeira.unmount();

  const segunda = await abrirApp();
  await segunda.usuario.selectOptions(campo('Sistema'), 'tri');
  expect(campo('Reatância (X)').value).toBe('');
  expect(screen.queryByText('ATENDE')).not.toBeInTheDocument();
});
