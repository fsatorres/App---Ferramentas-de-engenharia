import { render, screen, waitFor, within } from '@testing-library/react';
import { banco } from '../estudos/banco';
import { calcular } from '../modulos/queda-tensao/calculo';
import type { EstudoQueda } from '../estudos/tipos';
import { cabo, comoQueda, entrada, estudo } from '../testes/dados';
import { estudoQuadros } from '../testes/quadros';
import { abrirApp, campo, escrever, limparBanco, simularCelular } from '../testes/tela';
import { App } from './App';
import * as pendentes from './pendentes';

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
const um = async (): Promise<EstudoQueda> => comoQueda((await gravados())[0]);

const valido = (dados: Partial<EstudoQueda> = {}) =>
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
  expect(comoQueda(await banco.estudos.get('atual')).cenarios[0].entrada!.comprimento).toBe(75);
});

test('pagehide grava o que está pendente', async () => {
  const { usuario } = await abrirApp();
  await escrever(usuario, 'Comprimento', '12');
  const grava = vi.spyOn(banco.estudos, 'put');
  window.dispatchEvent(new Event('pagehide'));
  await Promise.resolve(); // na mesma tarefa: a página ainda não saiu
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
  expect(comoQueda(await banco.estudos.get('estudo-1')).cenarios[0].entrada!.comprimento).toBe(72.5);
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
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queda de tensão' }));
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

const adiado = () => {
  let resolver!: (v?: unknown) => void;
  let rejeitar!: (e: Error) => void;
  const promessa = new Promise((ok, falhou) => { resolver = ok; rejeitar = falhou; });
  return { promessa, resolver, rejeitar };
};
const pausa = (ms: number) => new Promise((fim) => setTimeout(fim, ms));
const pendencias = () => within(screen.getByRole('heading', { name: 'O que falta corrigir' }).parentElement!);

describe('a seleção do cabo é a da cópia do estudo', () => {
  test.each([
    ['seção', { secao: 95 }],
    ['origem', { origem: 'Outra origem' }],
    ['arranjo', { arranjo: 'plano' }],
    ['fonte', { fonte: 'EXEMPLO FICTÍCIO, revisado' }],
    ['nome', { nome: 'Cabo renomeado' }],
    ['isolação', { isolacao: 'XLPE' }],
  ])('cabo editado no catálogo (%s): mostra a cópia e oferece atualizar', async (_, mudanca) => {
    await banco.cabos.put(cabo(mudanca));
    await banco.estudos.put(valido());
    const { usuario } = await abrirApp();
    expect(campo('Origem').value).toBe('Fabricante X');
    expect(campo('Arranjo').value).toBe('trifólio');
    expect(campo('Seção')).toHaveDisplayValue(/^25 mm² · cobre, PVC · Cabo A$/);
    expect(resultado().getByText('1,85%')).toBeInTheDocument();
    expect(screen.getByText(/O estudo mantém a própria cópia/)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Atualizar e recalcular' }));
    expect(screen.queryByRole('button', { name: 'Atualizar e recalcular' })).not.toBeInTheDocument();
  });

  test('cabo excluído do catálogo continua valendo', async () => {
    await banco.cabos.put(cabo({ id: 'z', origem: 'Outra origem' }));
    await banco.estudos.put(valido());
    await abrirApp();
    expect(campo('Origem').value).toBe('Fabricante X');
    expect(campo('Seção')).toHaveDisplayValue(/^25 mm²/);
    expect(resultado().getByText('1,85%')).toBeInTheDocument();
  });
});

test('escolher no catálogo não apaga o cabo digitado antes de outro ser escolhido', async () => {
  await banco.cabos.put(cabo({ id: 'b', secao: 35 }));
  const primeira = await abrirApp();
  const { usuario } = primeira;
  await usuario.click(screen.getByRole('button', { name: 'Informar R e X à mão' }));
  await preencher(usuario);
  await usuario.click(screen.getByRole('button', { name: 'Escolher no catálogo' }));
  expect(screen.queryByText('1,85%')).not.toBeInTheDocument();
  await usuario.selectOptions(campo('Origem'), 'Fabricante X');
  await usuario.selectOptions(campo('Arranjo'), 'trifólio');
  expect(screen.queryByText('ATENDE')).not.toBeInTheDocument();
  expect(await screen.findByText('Salvo')).toBeInTheDocument();
  primeira.unmount();

  const segunda = await abrirApp();
  await segunda.usuario.click(screen.getByRole('button', { name: 'Informar R e X à mão' }));
  expect(campo('Seção').value).toBe('25');
  expect(campo('Resistência (R)').value).toBe('0,9');
  expect(resultado().getByText('1,85%')).toBeInTheDocument();
});

test('passar para cabo à mão não leva a origem escondida do filtro', async () => {
  await banco.cabos.put(cabo());
  const { usuario } = await abrirApp();
  await usuario.selectOptions(campo('Origem'), 'Fabricante X');
  await usuario.click(screen.getByRole('button', { name: 'Informar R e X à mão' }));
  await preencher(usuario);
  await waitFor(async () => expect((await um()).cenarios[0].entrada?.cabo)
    .toMatchObject({ id: 'manual', origem: '', arranjo: '', isolacao: '' }));
});

test('no modo catálogo, o que falta é escolher o cabo', async () => {
  await banco.cabos.put(cabo());
  await abrirApp();
  expect(pendencias().getByText(/Escolha o cabo no catálogo/)).toBeInTheDocument();
  expect(pendencias().queryByText(/resistência|reatância|temperatura de referência|seção do cabo/i))
    .not.toBeInTheDocument();
});

test('sem seção que atenda, não diz “Atende somente”', async () => {
  await banco.cabos.put(cabo());
  await banco.estudos.put(valido({
    cenarios: [{ id: 'c1', nome: 'C', entrada: entrada({ limitePct: 0.1 }), rascunho: null }],
  }));
  await abrirApp();
  expect(await screen.findByText(/Nenhuma seção desta família atende/)).toBeInTheDocument();
  expect(screen.queryByText(/Atende somente/)).not.toBeInTheDocument();
});

test('a comparação identifica a elevação', async () => {
  const capacitiva = entrada({ fp: 0.2, natureza: 'capacitiva', cabo: cabo({ r: 0.1, x: 0.3 }) });
  await banco.estudos.put(valido({ cenarios: [
    { id: 'c1', nome: 'Base', entrada: entrada(), rascunho: null },
    { id: 'c2', nome: 'Capacitivo', entrada: capacitiva, rascunho: null },
  ] }));
  await abrirApp();
  const tabela = screen.getByRole('table', { name: 'Comparação de cenários' });
  expect(within(tabela).getByText('Elevação 0,60%')).toBeInTheDocument();
});

test('no celular o gráfico desenha só o cenário aberto', async () => {
  simularCelular();
  await banco.estudos.put(valido({ cenarios: [
    { id: 'c1', nome: 'Base', entrada: entrada(), rascunho: null },
    { id: 'c2', nome: 'Longo', entrada: entrada({ comprimento: 200 }), rascunho: null },
  ] }));
  const { container } = await abrirApp();
  expect(container.querySelectorAll('path.serie')).toHaveLength(1);
});

test('estudo novo ainda intocado recebe o perfil preenchido depois', async () => {
  const { usuario } = await abrirApp();
  await usuario.click(screen.getByRole('button', { name: 'Configurações' }));
  await usuario.type(await screen.findByLabelText('Responsável técnico'), 'Ana');
  await usuario.click(screen.getByRole('button', { name: 'Queda de tensão' }));
  await waitFor(() => expect(campo('Responsável').value).toBe('Ana'));
  expect(await gravados()).toEqual([]);
});

describe('excluir', () => {
  test('se falhar, mostra o erro e não perde a edição', async () => {
    await banco.estudos.put(valido({ nome: 'Atual' }));
    const { usuario } = await abrirApp();
    vi.spyOn(banco.estudos, 'delete').mockRejectedValue(new Error('Disco cheio.'));
    await escrever(usuario, 'Comprimento', '75');
    await usuario.click(await screen.findByRole('button', { name: /^Excluir Atual/ }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi possível excluir “Atual”.*Disco cheio/);
    await waitFor(async () => expect((await um()).cenarios[0].entrada!.comprimento).toBe(75));
    await pausa(600);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(campo('Comprimento').value).toBe('75');
  });

  test('exclusão lenta: a gravação pendente não ressuscita o estudo', async () => {
    await banco.estudos.put(valido({ nome: 'Atual' }));
    const { usuario } = await abrirApp();
    const apagar = banco.estudos.delete.bind(banco.estudos);
    vi.spyOn(banco.estudos, 'delete').mockImplementation(((id: string) => pausa(800).then(() => apagar(id))) as never);
    await escrever(usuario, 'Comprimento', '75');
    await usuario.click(await screen.findByRole('button', { name: /^Excluir Atual/ }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
    await escrever(usuario, 'Comprimento', '76'); // ainda na tela enquanto exclui
    await waitFor(async () => expect(await gravados()).toEqual([]));
    await pausa(700);
    expect(await gravados()).toEqual([]);
    expect(localStorage.length).toBe(0);
  });
});

describe('leituras fora de ordem', () => {
  async function doisEstudos() {
    await banco.estudos.put(valido({ id: 'velho', nome: 'Velho', alteradoEm: '2026-01-01T00:00:00.000Z' }));
    await banco.estudos.put(valido({ id: 'atual', nome: 'Atual' }));
    const saida = await abrirApp();
    await screen.findByRole('button', { name: /^Abrir Velho/ });
    const lenta = adiado();
    const ler = banco.estudos.get.bind(banco.estudos);
    vi.spyOn(banco.estudos, 'get').mockImplementation(((id: string) =>
      id === 'velho' ? lenta.promessa : ler(id)) as never);
    await saida.usuario.click(screen.getByRole('button', { name: /^Abrir Velho/ }));
    return { lenta, usuario: saida.usuario };
  }
  const voltar = async (usuario: Usuario) => usuario.click(screen.getByRole('button', { name: /^Abrir Atual/ }));

  test('enquanto o outro estudo abre, os campos ficam desativados e a tela diz “Abrindo…”', async () => {
    const { lenta } = await doisEstudos();
    expect(await screen.findByText('Abrindo…')).toBeInTheDocument();
    expect(campo('Comprimento')).toBeDisabled();
    lenta.resolver(await banco.estudos.where('id').equals('velho').first());
    await waitFor(() => expect(campo('Nome do estudo').value).toBe('Velho'));
    expect(campo('Comprimento')).toBeEnabled();
    expect(screen.queryByText('Abrindo…')).not.toBeInTheDocument();
  });

  test('voltar ao estudo atual com o outro a caminho: os campos voltam, e o que se digita é gravado nele', async () => {
    const { usuario } = await doisEstudos();
    await voltar(usuario);
    expect(campo('Comprimento')).toBeEnabled();
    await escrever(usuario, 'Comprimento', '75');
    await waitFor(async () => expect(comoQueda((await gravados()).find((e) => e.id === 'atual')!).cenarios[0].entrada?.comprimento).toBe(75));
  });

  test('a abertura falha: voltando ao estudo atual, o que se digita é gravado', async () => {
    const { lenta, usuario } = await doisEstudos();
    lenta.rejeitar(new Error('falhou'));
    expect(await screen.findByRole('alert')).toHaveTextContent('falhou');
    expect(screen.queryByText('Abrindo…')).not.toBeInTheDocument();
    await voltar(usuario);
    await waitFor(() => expect(campo('Comprimento')).toBeEnabled());
    await escrever(usuario, 'Comprimento', '75');
    await waitFor(async () => expect(comoQueda((await gravados()).find((e) => e.id === 'atual')!).cenarios[0].entrada?.comprimento).toBe(75));
  });

  test('voltar ao estudo atual cancela a abertura em curso', async () => {
    const { lenta, usuario } = await doisEstudos();
    await voltar(usuario);
    lenta.resolver(await banco.estudos.where('id').equals('velho').first());
    await pausa(100);
    expect(campo('Nome do estudo').value).toBe('Atual');
  });

  test('o erro de uma abertura já abandonada não aparece', async () => {
    const { lenta, usuario } = await doisEstudos();
    await voltar(usuario);
    lenta.rejeitar(new Error('falhou'));
    await pausa(100);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(campo('Nome do estudo').value).toBe('Atual');
  });
});

describe('cópia de segurança das edições', () => {
  const PREFIXO = 'ferramentas-eng:pendente:';

  test('entradas malformadas são ignoradas e apagadas', async () => {
    await banco.estudos.put(valido({ nome: 'Atual' }));
    localStorage.setItem(`${PREFIXO}a`, 'null');
    localStorage.setItem(`${PREFIXO}b`, '{quebrado');
    localStorage.setItem(`${PREFIXO}c`, JSON.stringify({ quando: '2026-12-01T00:00:00.000Z', estudo: { id: 'c' } }));
    await abrirApp();
    expect(campo('Nome do estudo').value).toBe('Atual');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });

  const CHAVE = `${PREFIXO}quadros-1`;
  const guardar = (e: unknown, quando = '2026-05-01T00:00:00.000Z') =>
    localStorage.setItem(CHAVE, JSON.stringify({ quando, estudo: e }));
  const deAppNovo = {
    'com um tipo de carga que este app não conhece': () => {
      const e = estudoQuadros({ nome: 'Editado' });
      Object.assign(e.projeto.circuitos[0].cargas[0], { tipo: 'carregador-veicular' });
      return e;
    },
    'com um campo que este app não conhece': () => ({ ...estudoQuadros({ nome: 'Editado' }), curto: { icc: 5 } }),
  };
  const aviso = () => screen.findByRole('alert');

  test.each(Object.entries(deAppNovo))('edição pendente %s: avisa, não grava e não apaga', async (_, edicao) => {
    await banco.estudos.bulkPut([estudoQuadros(), valido({ nome: 'Atual' })]);
    guardar(edicao());
    const antes = localStorage.getItem(CHAVE);
    const { usuario } = await abrirApp();
    expect(await aviso()).toHaveTextContent(/“Editado”.*esta versão do app não consegue ler/);
    expect(localStorage.getItem(CHAVE)).toBe(antes);
    expect(await banco.estudos.get('quadros-1')).toEqual(estudoQuadros());
    // Os outros estudos continuam sendo gravados.
    await escrever(usuario, 'Comprimento', '75');
    await waitFor(async () => expect(comoQueda(await banco.estudos.get('estudo-1')).cenarios[0].entrada!.comprimento).toBe(75));
    expect(localStorage.getItem(CHAVE)).toBe(antes);
  });

  test('a edição ilegível mais antiga que o estudo gravado é esquecida, sem aviso', async () => {
    await banco.estudos.bulkPut([estudoQuadros({ alteradoEm: '2026-05-02T00:00:00.000Z' }), valido({ alteradoEm: '2026-06-01T00:00:00.000Z' })]);
    guardar(deAppNovo['com um campo que este app não conhece']());
    await abrirApp();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });

  test('a edição guardada só se descarta com confirmação', async () => {
    guardar(deAppNovo['com um campo que este app não conhece']());
    const { usuario } = await abrirApp();
    const descartar = async (resposta: string) => {
      await usuario.click(within(await aviso()).getByRole('button', { name: 'Descartar a edição' }));
      await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: resposta }));
    };
    await descartar('Cancelar');
    expect(localStorage.length).toBe(1);
    await descartar('Descartar');
    expect(localStorage.length).toBe(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('edição boa sobre um estudo danificado: avisa e guarda; quando ele volta a ser lido, entra como cópia', async () => {
    const danificado = { ...estudoQuadros(), projeto: null };
    await banco.estudos.bulkPut([danificado as never, valido({ nome: 'Atual', alteradoEm: '2026-04-01T00:00:00.000Z' })]);
    guardar(estudoQuadros({ nome: 'Editado' }));
    const primeira = await abrirApp();
    expect(await aviso()).toHaveTextContent(/“Editado”.*danificado.*continua guardada neste aparelho/);
    expect(localStorage.length).toBe(1);
    expect(await banco.estudos.get('quadros-1')).toEqual(danificado);
    primeira.unmount();

    // Como depois de atualizar o app: o que está no banco era de uma versão mais nova, e não se passa por cima.
    await banco.estudos.put(estudoQuadros({ nome: 'Gravado' }));
    render(<App />);
    await waitFor(async () => expect((await gravados()).map((e) => e.nome).sort())
      .toEqual(['Atual', 'Editado (edição recuperada)', 'Gravado']));
    await waitFor(() => expect(localStorage.length).toBe(0));
  });

  describe('edição boa retida por um estudo danificado', () => {
    const danificado = () => ({ ...estudoQuadros(), projeto: null }) as never;
    const RECUPERADA = 'Editado (edição recuperada)';
    async function abrirComRetida() {
      await banco.estudos.bulkPut([danificado(), valido({ nome: 'Atual', alteradoEm: '2026-04-01T00:00:00.000Z' })]);
      guardar(estudoQuadros({ nome: 'Editado' }));
      const saida = await abrirApp();
      await aviso();
      return saida;
    }
    const nomes = async () => (await gravados()).map((e) => e.nome).sort();
    const pedirExclusao = async (usuario: Usuario) => {
      await usuario.click(await screen.findByRole('button', { name: 'Excluir Galpão de exemplo' }));
      return screen.getByRole('dialog');
    };

    test('Gravar como cópia guarda a edição ao lado e tira o aviso', async () => {
      const { usuario } = await abrirComRetida();
      await usuario.click(within(await aviso()).getByRole('button', { name: 'Gravar como cópia' }));
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
      expect(await nomes()).toEqual(['Atual', RECUPERADA, 'Galpão de exemplo']);
      expect(await banco.estudos.get('quadros-1')).toEqual(danificado());
      expect(localStorage.length).toBe(0);
    });

    test('se a cópia falhar, a edição continua guardada e o aviso diz por quê', async () => {
      const { usuario } = await abrirComRetida();
      vi.spyOn(banco.estudos, 'put').mockRejectedValue(new Error('Disco cheio.'));
      await usuario.click(within(await aviso()).getByRole('button', { name: 'Gravar como cópia' }));
      await waitFor(async () => expect(await aviso()).toHaveTextContent('Disco cheio.'));
      expect(localStorage.length).toBe(1);
    });

    test('excluir o estudo danificado guarda antes a edição, e o diálogo diz isso', async () => {
      const { usuario } = await abrirComRetida();
      const dialogo = await pedirExclusao(usuario);
      expect(dialogo).toHaveTextContent(`gravada antes como um estudo novo, “${RECUPERADA}”`);
      await usuario.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
      await waitFor(async () => expect(await nomes()).toEqual(['Atual', RECUPERADA]));
      await waitFor(() => expect(localStorage.length).toBe(0));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    test('se a cópia falhar, nada é excluído', async () => {
      const { usuario } = await abrirComRetida();
      const dialogo = await pedirExclusao(usuario);
      vi.spyOn(banco.estudos, 'put').mockRejectedValue(new Error('Disco cheio.'));
      await usuario.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
      expect(await screen.findByText(/Não foi possível excluir “Galpão de exemplo”.*Disco cheio/)).toBeInTheDocument();
      expect(await nomes()).toEqual(['Atual', 'Galpão de exemplo']);
      expect(localStorage.length).toBe(1);
    });
  });

  test('excluir um estudo com edição que não se consegue ler: o diálogo diz que ela vai junto', async () => {
    await banco.estudos.bulkPut([estudoQuadros(), valido({ nome: 'Atual' })]);
    guardar(deAppNovo['com um campo que este app não conhece']());
    const { usuario } = await abrirApp();
    expect(within(await aviso()).queryByRole('button', { name: 'Gravar como cópia' })).not.toBeInTheDocument();
    await usuario.click(await screen.findByRole('button', { name: 'Excluir Galpão de exemplo' }));
    const dialogo = screen.getByRole('dialog');
    expect(dialogo).toHaveTextContent('esta versão do app não consegue ler, é excluída junto');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(localStorage.length).toBe(0));
    expect((await gravados()).map((e) => e.nome)).toEqual(['Atual']);
  });

  test('Salvar sem ter mudado nada não troca a edição guardada nem tira o aviso; editar troca', async () => {
    await banco.estudos.put(valido({ nome: 'Atual' }));
    const chave = `${PREFIXO}estudo-1`;
    localStorage.setItem(chave, JSON.stringify({ quando: '2026-05-01T00:00:00.000Z', estudo: { ...valido({ nome: 'Editado' }), novo: 1 } }));
    const antes = localStorage.getItem(chave);
    const { usuario } = await abrirApp();
    await aviso();
    await usuario.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    await pausa(700);
    expect(localStorage.getItem(chave)).toBe(antes);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(await gravados()).toEqual([valido({ nome: 'Atual' })]);
    await escrever(usuario, 'Comprimento', '75');
    await waitFor(() => expect(localStorage.length).toBe(0));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('número que não é finito: manda digitar de novo, dizendo o cenário e o campo, sem prometer atualização', async () => {
    const e = valido({ nome: 'Editado' });
    e.cenarios[0].entrada!.comprimento = NaN;
    pendentes.anotarPendente(e);
    await banco.estudos.put(valido({ nome: 'Atual' }));
    await abrirApp();
    const alerta = await aviso();
    expect(alerta).toHaveTextContent('“Cenário 1”: comprimento');
    expect(alerta).toHaveTextContent(/digite de novo esse campo/);
    expect(alerta).not.toHaveTextContent(/atualizado|cenarios|NaN/);
  });

  test('não passa por cima de uma versão gravada depois dela', async () => {
    await banco.estudos.put(valido({ nome: 'Gravado depois', alteradoEm: '2026-05-02T00:00:00.000Z' }));
    localStorage.setItem(`${PREFIXO}estudo-1`,
      JSON.stringify({ quando: '2026-05-01T00:00:00.000Z', estudo: valido({ nome: 'Antigo' }) }));
    await abrirApp();
    expect(campo('Nome do estudo').value).toBe('Gravado depois');
    expect(localStorage.length).toBe(0);
  });

  test('com o localStorage bloqueado, abre e salva normalmente', async () => {
    await banco.estudos.put(valido({ nome: 'Atual' }));
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('bloqueado', 'SecurityError'); },
    });
    try {
      const { usuario, unmount } = await abrirApp();
      await escrever(usuario, 'Comprimento', '75');
      expect(await screen.findByText('Salvo')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      unmount();
    } finally {
      Object.defineProperty(globalThis, 'localStorage', original);
    }
  });
});

test('falha ao ler o catálogo é mostrada', async () => {
  vi.spyOn(banco.cabos, 'toArray').mockRejectedValue(new Error('Banco fechado.'));
  await abrirApp();
  expect(await screen.findByRole('alert')).toHaveTextContent('Banco fechado.');
});

describe('limite mudado depois da emissão', () => {
  const emitido = (limitePct: number) => valido({
    cenarios: [{ id: 'c1', nome: 'Cenário 1', entrada: entrada({ limitePct }), rascunho: null }],
    emissoes: [{ revisao: '00', data: '2026-01-10', descricao: '', versaoApp: '0.1.0',
      resultados: [{ cenarioId: 'c1', quedaPct: quedaAtual, limitePct: 4, atende: true }] }],
  });
  const saida = calcular(entrada());
  const quedaAtual = saida.ok ? saida.resultado.quedaPct : NaN;

  test('avisa que o limite difere e que a situação virou', async () => {
    await banco.estudos.put(emitido(1));
    await abrirApp();
    expect(screen.getByText(/revisão 00/)).toHaveTextContent(
      'O limite do “Cenário 1” difere do emitido na revisão 00: era 4%, agora é 1%. A situação passou de ATENDE para NÃO ATENDE.',
    );
  });

  test('avisa do limite mesmo sem mudar a situação', async () => {
    await banco.estudos.put(emitido(5));
    await abrirApp();
    expect(screen.getByText(/revisão 00/).textContent)
      .toBe('O limite do “Cenário 1” difere do emitido na revisão 00: era 4%, agora é 5%.');
  });
});
