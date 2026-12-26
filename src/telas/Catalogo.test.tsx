import { screen, waitFor, within } from '@testing-library/react';
import { banco } from '../estudos/banco';
import { cabo } from '../testes/dados';
import { abrirApp, campo, escrever, limparBanco } from '../testes/tela';

beforeEach(async () => {
  await limparBanco();
});
afterEach(() => vi.restoreAllMocks());

async function abrirCatalogo() {
  const saida = await abrirApp();
  await saida.usuario.click(screen.getByRole('button', { name: 'Cabos' }));
  await screen.findByLabelText('Importar CSV'); // carregado sob demanda
  return saida;
}

const CABECALHO = 'nome;origem;material;isolacao;arranjo;secao_mm2;r_ohm_km;temp_ref_c;x_ohm_km;fonte';
const csv = (...linhas: string[]) => new File([[CABECALHO, ...linhas].join('\r\n')], 'c.csv', { type: 'text/csv' });
const linha = (secao: string, r: string) => `Cabo;Origem T;cobre;PVC;plano;${secao};${r};70;0,1;EXEMPLO FICTÍCIO`;

test('CSV com erro aponta a linha e não importa nada', async () => {
  const { usuario } = await abrirCatalogo();
  await usuario.upload(campo('Importar CSV'), csv(linha('10', '2,2'), linha('16', 'abc')));
  const alerta = await screen.findByRole('alert');
  expect(alerta).toHaveTextContent('Linha 3: coluna r_ohm_km: "abc" não é um número válido');
  expect(await banco.cabos.count()).toBe(0);
});

test('CSV em Windows-1252 importa e a lista só aparece depois do filtro', async () => {
  const { usuario } = await abrirCatalogo();
  const texto = [CABECALHO, 'Cabo;Origem T;alumínio;PVC;plano;10;3;70;0,1;EXEMPLO FICTÍCIO'].join('\n');
  const bytes = Uint8Array.from(texto, (c) => c.charCodeAt(0));
  await usuario.upload(campo('Importar CSV'), new File([bytes], 'c.csv'));
  expect(await screen.findByText('1 cabo importado.')).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  await usuario.selectOptions(campo('Filtrar por origem'), 'Origem T');
  await usuario.selectOptions(campo('Filtrar por arranjo'), 'plano');
  expect(screen.getByRole('table')).toHaveTextContent('alumínio');
});

test('cadastra cabo com vírgula decimal e exclui com confirmação', async () => {
  const { usuario } = await abrirCatalogo();
  await usuario.click(screen.getByRole('button', { name: 'Novo cabo' }));
  for (const [rotulo, texto] of [
    ['Nome', 'Meu cabo'], ['Origem', 'Origem T'], ['Isolação', 'PVC'], ['Arranjo', 'plano'], ['Seção', '2,5'],
    ['Resistência (R)', '8,87'], ['Temperatura de referência', '70'], ['Reatância (X)', '0'], ['Fonte', 'EXEMPLO FICTÍCIO'],
  ]) await escrever(usuario, rotulo, texto);
  await usuario.click(screen.getByRole('button', { name: 'Salvar cabo' }));
  await waitFor(async () => expect(await banco.cabos.toArray()).toMatchObject([{ secao: 2.5, r: 8.87 }]));
  const tabela = await screen.findByRole('table');
  await usuario.click(within(tabela).getByRole('button', { name: /^Excluir/ }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
  await waitFor(async () => expect(await banco.cabos.count()).toBe(0));
});

test('cabo incompleto não é salvo e diz o campo', async () => {
  const { usuario } = await abrirCatalogo();
  await usuario.click(screen.getByRole('button', { name: 'Novo cabo' }));
  await usuario.click(screen.getByRole('button', { name: 'Salvar cabo' }));
  expect(campo('Seção')).toBeInvalid();
  expect(await banco.cabos.count()).toBe(0);
});

test('duplicata mostra o erro do catálogo', async () => {
  await banco.cabos.put(cabo());
  const { usuario } = await abrirCatalogo();
  await usuario.click(screen.getByRole('button', { name: 'Novo cabo' }));
  for (const [rotulo, texto] of [
    ['Nome', 'Outro'], ['Origem', 'Fabricante X'], ['Isolação', 'PVC'], ['Arranjo', 'trifólio'], ['Seção', '25'],
    ['Resistência (R)', '1'], ['Temperatura de referência', '70'], ['Reatância (X)', '0'], ['Fonte', 'EXEMPLO FICTÍCIO'],
  ]) await escrever(usuario, rotulo, texto);
  await usuario.click(screen.getByRole('button', { name: 'Salvar cabo' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Já existe outro cabo');
});

test('falha ao exportar o CSV é mostrada', async () => {
  URL.createObjectURL = () => { throw new Error('Sem permissão.'); };
  const { usuario } = await abrirCatalogo();
  await usuario.click(screen.getByRole('button', { name: 'Exportar CSV' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Sem permissão.');
});

const dialogo = (nome: string) => screen.getByRole('dialog', { name: nome });

test('mudar de tela com um cabo começado pergunta antes de descartar', async () => {
  const { usuario } = await abrirCatalogo();
  await usuario.click(screen.getByRole('button', { name: 'Novo cabo' }));
  await escrever(usuario, 'Nome', 'Pela metade');
  await usuario.click(screen.getByRole('button', { name: 'Configurações' }));
  const pergunta = dialogo('Descartar o cabo em edição e mudar de tela?');
  await usuario.click(within(pergunta).getByRole('button', { name: 'Cancelar' }));
  expect(campo('Nome').value).toBe('Pela metade');
  await usuario.click(screen.getByRole('button', { name: 'Configurações' }));
  await usuario.click(within(dialogo('Descartar o cabo em edição e mudar de tela?')).getByRole('button', { name: 'Descartar' }));
  expect(await screen.findByLabelText('Escolher imagem')).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Cabos' }));
  expect(screen.queryByRole('button', { name: 'Salvar cabo' })).not.toBeInTheDocument();
});

test('"Editar" outro cabo, ou "Novo cabo", com um começado pergunta antes', async () => {
  await banco.cabos.bulkPut([cabo({ id: 'a', nome: 'Cabo um', secao: 10 }), cabo({ id: 'b', nome: 'Cabo dois', secao: 16 })]);
  const { usuario } = await abrirCatalogo();
  await usuario.selectOptions(campo('Filtrar por origem'), 'Fabricante X');
  await usuario.selectOptions(campo('Filtrar por arranjo'), 'trifólio');
  const editar = (nome: RegExp) => usuario.click(screen.getByRole('button', { name: nome }));
  await editar(/^Editar Cabo um/);
  await editar(/^Editar Cabo dois/); // sem alteração, troca direto
  expect(campo('Nome').value).toBe('Cabo dois');
  await escrever(usuario, 'Nome', 'Alterado');
  await editar(/^Editar Cabo dois/); // o mesmo cabo: não há o que perguntar
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await editar(/^Editar Cabo um/);
  await usuario.click(within(dialogo('Descartar o cabo em edição e editar outro?')).getByRole('button', { name: 'Cancelar' }));
  expect(campo('Nome').value).toBe('Alterado');
  await usuario.click(screen.getByRole('button', { name: 'Novo cabo' }));
  await usuario.click(within(dialogo('Descartar o cabo em edição e editar outro?')).getByRole('button', { name: 'Descartar' }));
  expect(campo('Nome').value).toBe('');
});
