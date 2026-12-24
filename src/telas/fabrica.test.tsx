import { screen, waitFor, within } from '@testing-library/react';
import { carregarCabosDeFabrica, ORIGEM_PADRAO } from '../catalogo/fabrica';
import { exportarBackup } from '../estudos/arquivo';
import { banco } from '../estudos/banco';
import { cabo, entrada, estudo } from '../testes/dados';
import { abrirApp, campo, escrever, limparBanco } from '../testes/tela';

const TRIFOLIO = '3 condutores em trifólio';
const JUSTAPOSTOS = '2 condutores justapostos';

// Aqui, ao contrário dos outros testes, o aparelho é novo: os cabos de fábrica ainda não foram carregados.
beforeEach(async () => {
  await limparBanco();
  await banco.config.clear();
});
afterEach(() => vi.restoreAllMocks());

const DEMORA = { timeout: 10000 };
const comCabos = () => waitFor(() => expect(campo('Origem').value).toBe(ORIGEM_PADRAO), DEMORA);
const secao = (mm2: string) => within(campo('Seção')).getByRole<HTMLOptionElement>('option', {
  name: new RegExp(`^${mm2} mm²`),
}).value;
const select = (rotulo: string) => screen.getByLabelText<HTMLSelectElement>(rotulo);
const escolhido = () => select('Seção').selectedOptions[0].textContent;

test('estudo novo: falta só a seção, a corrente, o comprimento e o limite', async () => {
  const { usuario } = await abrirApp();
  await comCabos();
  expect(campo('Arranjo').value).toBe(TRIFOLIO);
  await usuario.selectOptions(campo('Seção'), secao('25'));
  await escrever(usuario, 'Corrente', '40');
  await escrever(usuario, 'Comprimento', '30');
  await escrever(usuario, 'Limite de queda', '4');
  expect(within(screen.getByRole('region', { name: 'Resultado' })).getByText('ATENDE')).toBeInTheDocument();
  await waitFor(async () => expect((await banco.estudos.toArray())[0].cenarios[0].entrada?.cabo).toMatchObject({
    origem: ORIGEM_PADRAO, arranjo: TRIFOLIO, secao: 25, tempRef: 70,
  }));
});

test('trocar o sistema troca o arranjo da mesma origem e mantém a seção', async () => {
  await carregarCabosDeFabrica();
  const { usuario } = await abrirApp();
  await comCabos();
  await usuario.selectOptions(campo('Sistema'), 'mono');
  expect(campo('Arranjo').value).toBe(JUSTAPOSTOS);
  await usuario.selectOptions(campo('Seção'), secao('25'));
  await usuario.selectOptions(campo('Sistema'), 'tri');
  expect(campo('Arranjo').value).toBe(TRIFOLIO);
  expect(escolhido()).toMatch(/^25 mm²/);
  await usuario.selectOptions(campo('Sistema'), 'bi');
  expect(campo('Arranjo').value).toBe(JUSTAPOSTOS);
  expect(escolhido()).toMatch(/^25 mm²/);
  await usuario.selectOptions(campo('Sistema'), 'cc');
  expect(campo('Arranjo').value).toBe(JUSTAPOSTOS);
});

test('outro arranjo não é trocado pelo sistema', async () => {
  await carregarCabosDeFabrica();
  const { usuario } = await abrirApp();
  await comCabos();
  const plano = '3 condutores em plano, justapostos';
  await usuario.selectOptions(campo('Arranjo'), plano);
  await usuario.selectOptions(campo('Seção'), secao('10'));
  await usuario.selectOptions(campo('Sistema'), 'mono');
  expect(campo('Arranjo').value).toBe(plano);
  expect(escolhido()).toMatch(/^10 mm²/);
});

test('sem o cabo equivalente, a troca de sistema não muda o cabo', async () => {
  await banco.config.put({ chave: 'cabosDeFabrica', valor: 1 });
  await banco.cabos.bulkPut([
    cabo({ id: 't', arranjo: TRIFOLIO }), cabo({ id: 'j', arranjo: JUSTAPOSTOS, secao: 35 }),
  ]);
  const { usuario } = await abrirApp();
  await usuario.selectOptions(await screen.findByLabelText('Origem'), 'Fabricante X');
  await usuario.selectOptions(campo('Arranjo'), TRIFOLIO);
  await usuario.selectOptions(campo('Seção'), 't');
  await usuario.selectOptions(campo('Sistema'), 'mono');
  expect(campo('Arranjo').value).toBe(TRIFOLIO);
  expect(campo('Seção').value).toBe('t');
});

test('o estudo criado antes de os cabos chegarem recebe a origem padrão, sem perder o que se digitou', async () => {
  await banco.config.put({ chave: 'cabosDeFabrica', valor: 1 }); // nada é carregado sozinho
  const { usuario } = await abrirApp();
  await escrever(usuario, 'Corrente', '40');
  await usuario.selectOptions(campo('Sistema'), 'mono');
  await banco.config.clear();
  await carregarCabosDeFabrica(); // os cabos chegam com o formulário aberto
  await comCabos();
  expect(campo('Arranjo').value).toBe(JUSTAPOSTOS);
  expect(campo('Corrente').value).toBe('40');
});

test('quem começou a digitar o cabo à mão continua à mão quando os cabos chegam', async () => {
  await banco.config.put({ chave: 'cabosDeFabrica', valor: 1 });
  const { usuario } = await abrirApp();
  await escrever(usuario, 'Seção', '25');
  await banco.config.clear();
  await carregarCabosDeFabrica();
  await screen.findByRole('button', { name: 'Escolher no catálogo' }, DEMORA);
  expect(campo('Seção').value).toBe('25');
});

test('o formulário é usável enquanto os cabos carregam', async () => {
  let gravar!: () => void;
  const espera = new Promise<void>((pronto) => { gravar = pronto; });
  const ler = banco.config.get.bind(banco.config);
  vi.spyOn(banco.config, 'get').mockImplementation(((chave: string) =>
    chave === 'cabosDeFabrica' ? espera.then(() => ler(chave)) : ler(chave)) as never);
  const { usuario } = await abrirApp();
  expect(screen.getByText(/Carregando os cabos de fábrica/)).toBeInTheDocument();
  await escrever(usuario, 'Corrente', '40');
  gravar();
  await comCabos();
  expect(campo('Corrente').value).toBe('40');
});

test('estudo existente não muda', async () => {
  await banco.estudos.put(estudo({
    cenarios: [
      { id: 'c1', nome: 'Pronto', entrada: entrada(), rascunho: null },
      { id: 'c2', nome: 'Começado', entrada: null, rascunho: { corrente: '10' } },
    ],
    emissoes: [],
  }));
  const antes = await banco.estudos.toArray();
  const { usuario } = await abrirApp();
  await waitFor(() => expect(within(select('Origem')).getByRole('option', { name: ORIGEM_PADRAO }))
    .toBeInTheDocument(), DEMORA);
  expect(campo('Origem').value).toBe('Fabricante X');
  await usuario.click(screen.getByRole('button', { name: /^Começado/ }));
  expect(campo('Origem').value).toBe('');
  expect(await banco.estudos.toArray()).toEqual(antes);
});

test('falhando o carregamento, avisa e o app continua utilizável', async () => {
  vi.spyOn(banco.cabos, 'bulkAdd').mockRejectedValue(new Error('Sem espaço.'));
  const { usuario } = await abrirApp();
  expect(await screen.findByRole('alert', {}, DEMORA)).toHaveTextContent(
    /Não foi possível carregar os cabos de fábrica.*próxima abertura.*Sem espaço/,
  );
  await escrever(usuario, 'Seção', '25');
  expect(campo('Seção').value).toBe('25');
});

test('"Restaurar cabos de fábrica" devolve os que faltam e diz quantos', async () => {
  await carregarCabosDeFabrica();
  const [a, b] = await banco.cabos.limit(2).toArray();
  await banco.cabos.bulkDelete([a.id, b.id]);
  const { usuario } = await abrirApp();
  await usuario.click(screen.getByRole('button', { name: 'Cabos' }));
  const restaurar = screen.getByRole('button', { name: 'Restaurar cabos de fábrica' });
  await usuario.click(restaurar);
  expect(await screen.findByText('2 cabos restaurados.', {}, DEMORA)).toBeInTheDocument();
  await usuario.click(restaurar);
  expect(await screen.findByText('Nenhum cabo de fábrica estava faltando.', {}, DEMORA)).toBeInTheDocument();
  expect(await banco.cabos.count()).toBe(2366);
});

describe('importar um backup com cabos', () => {
  const importarBackup = async (mudar: () => Promise<unknown>) => {
    await carregarCabosDeFabrica();
    const texto = await exportarBackup();
    await mudar();
    const { usuario } = await abrirApp();
    await usuario.upload(campo('Importar arquivo'), new File([texto], 'b.json', { type: 'application/json' }));
  };

  test('cabos idênticos aos do aparelho não pedem decisão', async () => {
    await importarBackup(async () => {});
    expect(await screen.findByText('Backup importado.', {}, DEMORA)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await banco.cabos.count()).toBe(2366);
  }, 20000);

  test('cabo com valor diferente continua pedindo', async () => {
    await importarBackup(async () => {
      const c = (await banco.cabos.limit(1).first())!;
      await banco.cabos.put({ ...c, r: 123 });
    });
    expect(await screen.findByRole('dialog', {}, DEMORA)).toHaveTextContent('O backup coincide');
  }, 20000);
});
