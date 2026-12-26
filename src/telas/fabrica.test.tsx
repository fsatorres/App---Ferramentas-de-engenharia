import { screen, waitFor, within } from '@testing-library/react';
import { carregarCabosDeFabrica, ORIGEM_PADRAO } from '../catalogo/fabrica';
import { banco } from '../estudos/banco';
import { cabo, comoQueda, entrada, estudo } from '../testes/dados';
import { abrirApp, campo, escrever, limparBanco } from '../testes/tela';
import { textoDoBackup } from '../testes/backup';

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
  await waitFor(async () => expect(comoQueda((await banco.estudos.toArray())[0]).cenarios[0].entrada?.cabo).toMatchObject({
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
  const restaurar = await screen.findByRole('button', { name: 'Restaurar cabos de fábrica' });
  await usuario.click(restaurar);
  expect(await screen.findByText('2 cabos restaurados.', {}, DEMORA)).toBeInTheDocument();
  await usuario.click(restaurar);
  expect(await screen.findByText('Nenhum cabo de fábrica estava faltando.', {}, DEMORA)).toBeInTheDocument();
  expect(await banco.cabos.count()).toBe(2366);
});

describe('importar um backup com cabos', () => {
  const enviar = async (texto: string) => {
    const { usuario } = await abrirApp();
    await usuario.upload(campo('Importar arquivo'), new File([texto], 'b.json', { type: 'application/json' }));
    return usuario;
  };
  // O backup é o do aparelho com os cabos de fábrica; `mudar` altera o aparelho depois dele.
  const backupDeFabrica = async () => {
    await carregarCabosDeFabrica();
    return textoDoBackup();
  };
  const alterar = async (quantos: number) => {
    const cabos = await banco.cabos.limit(quantos).toArray();
    await banco.cabos.bulkPut(cabos.map((c) => ({ ...c, r: 123 })));
    return cabos;
  };

  test('cabos idênticos aos do aparelho não pedem decisão', async () => {
    await enviar(await backupDeFabrica());
    expect(await screen.findByText('Backup importado.', {}, DEMORA)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await banco.cabos.count()).toBe(2366);
  }, 20000);

  test('diz quantos cabos diferem, quais são e o que cada escolha faz', async () => {
    const texto = await backupDeFabrica();
    const mudados = await alterar(7);
    await banco.cabos.delete((await banco.cabos.toArray()).at(-1)!.id); // este só seria acrescentado
    await enviar(texto);
    const dialogo = await screen.findByRole('dialog', {}, DEMORA);
    expect(dialogo).toHaveTextContent('7 cabos do arquivo têm valores diferentes dos deste aparelho');
    const itens = within(dialogo).getAllByRole('listitem').map((li) => li.textContent);
    expect(itens).toHaveLength(6);
    expect(itens[0]).toContain(mudados.find((c) => itens[0]!.startsWith(c.nome))!.arranjo);
    expect(itens[5]).toBe('e mais 2');
    expect(dialogo).toHaveTextContent(
      '“Manter ambos” conserva os valores deste aparelho nesses cabos e não traz os do arquivo',
    );
    expect(dialogo).toHaveTextContent('“Substituir” usa os do arquivo');
  }, 20000);

  test('com estudo que coincide, os cabos diferentes também aparecem', async () => {
    await banco.estudos.put(estudo());
    const texto = await backupDeFabrica();
    await alterar(1);
    await enviar(texto);
    const dialogo = await screen.findByRole('dialog', {}, DEMORA);
    expect(dialogo).toHaveTextContent('1 estudo do arquivo já existe');
    expect(dialogo).toHaveTextContent('1 cabo do arquivo tem valores diferentes dos deste aparelho');
  }, 20000);

  test('cabo alterado em origem, arranjo ou seção não conta como valor diferente', async () => {
    const texto = await backupDeFabrica();
    const c = (await banco.cabos.limit(1).first())!;
    await banco.cabos.put({ ...c, secao: 999 });
    await enviar(texto);
    const dialogo = await screen.findByRole('dialog', {}, DEMORA);
    expect(dialogo).not.toHaveTextContent('valores diferentes');
    expect(dialogo).toHaveTextContent('1 cabo do arquivo e o correspondente deste aparelho diferem em origem, material, isolação, arranjo ou seção');
  }, 20000);

  // Segura o primeiro carregamento, com o backup já escolhido.
  async function comCargaPendente(terminar: () => Promise<unknown>) {
    const texto = await backupDeFabrica();
    const mudado = { ...JSON.parse(texto) };
    mudado.cabos[0].r = 123;
    await banco.cabos.clear();
    await banco.config.clear();
    let soltar!: () => void;
    const espera = new Promise<void>((pronto) => { soltar = pronto; });
    const ler = banco.config.get.bind(banco.config);
    vi.spyOn(banco.config, 'get').mockImplementation(((chave: string) =>
      chave === 'cabosDeFabrica' ? espera.then(terminar).then(() => ler(chave)) : ler(chave)) as never);
    await enviar(JSON.stringify(mudado));
    await new Promise((fim) => setTimeout(fim, 300));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Backup importado.')).not.toBeInTheDocument();
    expect(await banco.cabos.count()).toBe(0);
    expect(screen.getByText('Aguardando os cabos de fábrica…')).toBeInTheDocument();
    soltar();
    await waitFor(() => expect(screen.queryByText('Aguardando os cabos de fábrica…')).not.toBeInTheDocument(), DEMORA);
  }

  test('escolhido antes de os cabos chegarem, espera por eles e pergunta', async () => {
    await comCargaPendente(async () => {});
    expect(await screen.findByRole('dialog', {}, DEMORA)).toHaveTextContent('valores diferentes');
  }, 20000);

  test('se o carregamento falhar, a importação segue', async () => {
    await comCargaPendente(async () => { throw new Error('Sem rede.'); });
    expect(await screen.findByText('Backup importado.', {}, DEMORA)).toBeInTheDocument();
    expect(await banco.cabos.count()).toBe(2366);
  }, 20000);
});

test('o aviso de falha no carregamento some depois de restaurar os cabos', async () => {
  vi.spyOn(banco.cabos, 'bulkAdd').mockRejectedValueOnce(new Error('Sem espaço.'));
  const { usuario } = await abrirApp();
  await screen.findByRole('alert', {}, DEMORA);
  await usuario.click(screen.getByRole('button', { name: 'Cabos' }));
  await usuario.click(await screen.findByRole('button', { name: 'Restaurar cabos de fábrica' }));
  expect(await screen.findByText('2366 cabos restaurados.', {}, DEMORA)).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('voltar do cabo à mão para o catálogo traz a origem padrão e o arranjo do sistema', async () => {
  await carregarCabosDeFabrica();
  const { usuario } = await abrirApp();
  await comCabos();
  await usuario.click(screen.getByRole('button', { name: 'Informar R e X à mão' }));
  await usuario.selectOptions(campo('Sistema'), 'mono');
  await usuario.click(screen.getByRole('button', { name: 'Escolher no catálogo' }));
  expect(campo('Origem').value).toBe(ORIGEM_PADRAO);
  expect(campo('Arranjo').value).toBe(JUSTAPOSTOS);
});
