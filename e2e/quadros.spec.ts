import { expect, test, type Page } from '@playwright/test';
import { APARELHO_CELULAR, campo, NOTEBOOK, semRolagemHorizontal } from './apoio';

const linha = (page: Page, numero: number) => page.getByRole('row').filter({ has: campo(page, `Nome, circuito ${numero}`) });
const situacao = (page: Page, numero: number) => linha(page, numero).getByRole('button', { name: /detalhar circuito/ });

// Comprimento e circuitos agrupados de um alimentador, no detalhe dele.
async function preencherAlimentador(page: Page) {
  await page.getByRole('button', { name: /^Alimentador/ }).click();
  await campo(page, 'Comprimento').fill('10');
  await campo(page, 'Circuitos agrupados').fill('1');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();
}

async function lancar(page: Page, numero: number, nome: string, potencia: string) {
  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, `Nome, circuito ${numero}`).fill(nome);
  await campo(page, `Potência, circuito ${numero}`).fill(potencia);
  await campo(page, `Comprimento, circuito ${numero}`).fill('20');
}

test('quadros: cria, dimensiona, fixa a seção, aceita a sugestão e reabre igual', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await preencherAlimentador(page);

  // O caso dos 15 circuitos: 4.000 W, FP 0,92, 220 V entre duas fases, PVC em eletroduto na alvenaria.
  await lancar(page, 1, 'Forno', '4000');
  await campo(page, 'Fases, circuito 1').selectOption('AB');
  await situacao(page, 1).click();
  await page.getByLabel('Com neutro').uncheck();
  await campo(page, 'Circuitos agrupados').fill('15');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();
  await expect(situacao(page, 1)).toHaveText('ATENDE');

  await page.getByRole('button', { name: 'Adicionar quadro abaixo' }).click();
  await preencherAlimentador(page);
  await lancar(page, 1, 'Sala', '600');
  await campo(page, 'Eletroduto, circuito 1').fill('E1');
  await lancar(page, 2, 'Copa', '1200');
  await campo(page, 'Eletroduto, circuito 2').fill('E1');
  await expect(situacao(page, 2)).toHaveText('ATENDE');

  await page.getByRole('button', { name: /^QDG/ }).click();
  await campo(page, 'Seção, circuito 1').selectOption('2.5');
  await expect(situacao(page, 1)).toHaveText('NÃO ATENDE');
  await situacao(page, 1).click();
  await page.getByRole('button', { name: 'Usar 10 mm² e 20 A' }).click();
  await expect(situacao(page, 1)).toHaveText('ATENDE');
  await expect(page.getByRole('status', { name: 'Situação do projeto' })).toHaveText('ATENDE');

  await page.reload(); // antes dos 500 ms do salvamento automático
  await expect(campo(page, 'Nome do projeto')).toHaveValue('Edificação de teste');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await expect(campo(page, 'Seção, circuito 1')).toHaveValue('10');
  await expect(campo(page, 'Fases, circuito 1')).toHaveValue('AB');
  await expect(situacao(page, 1)).toHaveText('ATENDE');
  await page.getByRole('button', { name: /^└ QD1/ }).click();
  await expect(campo(page, 'Nome, circuito 2')).toHaveValue('Copa');
  await expect(campo(page, 'Potência, circuito 2')).toHaveValue('1200');
  await expect(campo(page, 'Eletroduto, circuito 2')).toHaveValue('E1');
});

// Janela estreita de notebook: edita, e a situação fica à vista junto do campo em que se digita.
for (const largura of [1366, 900, 846, 700]) {
  test(`quadros a ${largura} px: situação e campo digitado aparecem juntos`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 768 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Cabos' }).waitFor();
    if (largura < 900) await page.getByRole('button', { name: 'Estudos', exact: true }).click();
    await page.getByRole('button', { name: 'Novo estudo' }).click();
    await page.getByRole('button', { name: 'Quadros e demanda' }).click();
    await page.getByRole('button', { name: 'Quadros', exact: true }).click();
    await lancar(page, 1, 'Tomadas de um nome comprido', '1000');
    const situacaoDaLinha = situacao(page, 1);
    for (const coluna of ['Tipo de carga', 'Potência', 'Comprimento', 'Eletroduto', 'Seção', 'Disjuntor', 'Uso', 'Fases']) {
      const alvo = campo(page, `${coluna}, circuito 1`);
      await alvo.focus();
      const [digitado, parado, nome] = await Promise.all(
        [alvo, situacaoDaLinha, campo(page, 'Nome, circuito 1')].map(async (x) => (await x.boundingBox())!),
      );
      expect(digitado.x, coluna).toBeGreaterThanOrEqual(nome.x + nome.width);
      expect(digitado.x + digitado.width, coluna).toBeLessThanOrEqual(parado.x);
      await expect(situacaoDaLinha).toBeInViewport({ ratio: 1 });
    }
  });
}

const COLADAS = [
  ['Número', 'Descrição', 'Uso (I ou F)', 'Tipo de carga', 'Quantidade', 'Potência (W)', 'FP', 'Fases', 'Eletroduto', 'Comprimento (m)'],
  ['2', 'Luz da sala', 'I', 'Iluminação', '10', '40', '0,92', 'A', 'E1', '15'],
  ['3', 'Tomadas da copa', 'F', 'Tomadas de uso geral', '6', '200', '0,92', 'A', 'E1', '18,5'],
  ['4', 'Chuveiro', 'F', 'Aquecimento de água', '1', '1.250', '1', 'AB', '', '12'],
  ['5', 'Forno elétrico', 'F', 'Fogão ou forno elétrico', '1', '2000', '1', 'A', 'E2', '10'],
  ['6', 'Bebedouro', 'F', 'Específica ou outra', '1', '500', '0,9', 'A', 'E2', '8'],
].map((l) => l.join('\t')).join('\r\n');

async function colar(page: Page) {
  await page.getByRole('button', { name: 'Colar do Excel' }).click();
  await campo(page, 'Linhas coladas do Excel').fill(COLADAS);
  await expect(page.getByText('4 linhas prontas, 1 recusada.')).toBeVisible();
  await expect(page.getByText(/Potência: “1\.250” é ambíguo/)).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar 4 circuitos' }).click();
}

test('quadros: cola do Excel, desfaz, cola de novo, equilibra as fases e reabre igual', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await preencherAlimentador(page);
  await lancar(page, 1, 'Quadro de tomadas', '600');

  await colar(page);
  await expect(campo(page, 'Nome, circuito 6')).toHaveValue('Bebedouro');
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(campo(page, 'Nome, circuito 6')).toHaveCount(0);
  await expect(campo(page, 'Nome, circuito 1')).toHaveValue('Quadro de tomadas');
  await colar(page);

  await page.getByRole('button', { name: 'Sugerir fases' }).click();
  const janela = page.getByRole('dialog');
  await expect(janela.getByRole('table', { name: 'Correntes por fase' })).toContainText('Depois');
  await page.getByRole('button', { name: 'Aplicar' }).click();
  const fases = () => Promise.all([1, 2, 3, 5, 6].map((n) => campo(page, `Fases, circuito ${n}`).inputValue()));
  const aplicadas = await fases();
  expect(new Set(aplicadas).size).toBe(3);

  await page.reload();
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await expect(campo(page, 'Nome, circuito 6')).toHaveValue('Bebedouro');
  await expect(campo(page, 'Comprimento, circuito 3')).toHaveValue('18,5');
  expect(await fases()).toEqual(aplicadas);
});

// As páginas de um PDF do Chromium, em pontos.
const paginas = (pdf: Buffer) => [...pdf.toString('latin1').matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)]
  .map(([, largura, altura]) => [Number(largura), Number(altura)]);
const emPontos = (mm: number) => (mm * 72) / 25.4;

test('quadros: o unifilar segue a seção, leva ao circuito e sai em PDF, uma folha por página', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => {}; }); // o diálogo do navegador não abre no teste
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await preencherAlimentador(page);
  await lancar(page, 1, 'Tomadas', '600');
  await campo(page, 'Eletroduto, circuito 1').fill('E1');

  await page.getByRole('button', { name: 'Unifilar' }).click();
  const folhas = page.getByRole('img', { name: /^Unifilar do quadro QDG/ });
  await expect(folhas).toHaveCount(1);
  await expect(folhas).toContainText('1×2,5 (2,5) + T 2,5 mm²');
  await page.getByRole('button', { name: 'Abrir o circuito 1, Tomadas, em Quadros' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: /^Detalhe: Circuito 1/ })).toBeVisible();
  await campo(page, 'Seção, circuito 1').selectOption('6');
  await page.getByRole('button', { name: 'Unifilar' }).click();
  await expect(folhas).toContainText('1×6 (6) + T 6 mm²');

  // Uma folha em A3.
  const imprimir = page.getByRole('button', { name: 'Imprimir ou salvar em PDF' });
  await imprimir.click();
  const conferir = async (quantas: number, [largura, altura]: [number, number]) => {
    const tamanhos = paginas(await page.pdf({ preferCSSPageSize: true }));
    expect(tamanhos).toHaveLength(quantas);
    for (const [x, y] of tamanhos) {
      expect(Math.abs(x - emPontos(largura))).toBeLessThan(2);
      expect(Math.abs(y - emPontos(altura))).toBeLessThan(2);
    }
  };
  await conferir(1, [420, 297]);

  // Várias: vinte circuitos colados passam de uma folha, e há um quadro abaixo.
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await page.getByRole('button', { name: 'Colar do Excel' }).click();
  const linhas = Array.from({ length: 20 }, (_, i) => [i + 2, `Ponto ${i + 2}`, 'F', 'Tomadas de uso geral', 1, 100, '0,92', 'A', '', 10].join('\t'));
  await campo(page, 'Linhas coladas do Excel').fill([COLADAS.split('\r\n')[0], ...linhas].join('\r\n'));
  await page.getByRole('button', { name: 'Adicionar 20 circuitos' }).click();
  await page.getByRole('button', { name: 'Adicionar quadro abaixo' }).click();
  await page.getByRole('button', { name: 'Unifilar' }).click();
  await page.getByRole('button', { name: /^QDG/ }).click();
  await expect(folhas).toHaveCount(2);
  await campo(page, 'Tamanho do papel').selectOption('A1');
  await imprimir.click();
  await conferir(2, [841, 594]);
  await campo(page, 'O que imprimir').selectOption('todos');
  await conferir(3, [841, 594]);
  await campo(page, 'Tamanho do papel').selectOption('A3');
  await conferir(3, [420, 297]);

  // As outras abas imprimem como antes, sem as folhas nem o tamanho delas.
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await expect(page.locator('.impressao')).toHaveCount(0);
  const [outra] = paginas(await page.pdf({ preferCSSPageSize: true }));
  expect(outra[0]).toBeLessThan(emPontos(420) - 2);
});

test('no celular o unifilar é só consulta e não rola a página de lado', async ({ browser }) => {
  const contexto = await browser.newContext(APARELHO_CELULAR);
  const page = await contexto.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Estudos', exact: true }).click();
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await page.getByRole('button', { name: 'Unifilar' }).click();
  await expect(page.getByRole('img', { name: /^Unifilar do quadro QDG/ })).toBeVisible();
  await semRolagemHorizontal(page);
  await page.getByRole('button', { name: 'Tamanho real' }).click();
  await semRolagemHorizontal(page);
  const folhas = page.getByRole('region', { name: 'Folhas do unifilar' });
  expect(await folhas.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeGreaterThan(1000);
  await expect(page.getByRole('button', { name: /^Abrir o / })).toHaveCount(0);
  await contexto.close();
});

// Um quadro abaixo do QDG: os circuitos colados, a linha dele no quadro de cima e a demanda que muda.
test('quadros: o quadro de baixo entra nos circuitos e na demanda do de cima, e abre pela linha', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await preencherAlimentador(page);
  await lancar(page, 1, 'Tomadas', '600');
  const demanda = page.getByText('Demanda do quadro').locator('..').locator('dd');
  const antes = await demanda.textContent();

  await page.getByRole('button', { name: 'Adicionar quadro abaixo' }).click();
  await campo(page, 'Nome do quadro').fill('QD1');
  await colar(page);
  await campo(page, 'Quadro').selectOption({ label: 'QDG' });
  const circuitos = page.getByRole('region', { name: 'Circuitos do quadro' });
  const doQuadro = circuitos.getByRole('row').filter({ has: page.getByRole('button', { name: 'Quadro QD1' }) });
  await expect(doQuadro).toContainText('ABC');
  await expect(demanda).not.toHaveText(antes!);
  await circuitos.getByRole('button', { name: 'Quadro QD1' }).click();
  await expect(page.getByRole('group', { name: 'Quadro QD1' })).toBeInViewport();
  await expect(campo(page, 'Nome, circuito 2')).toBeVisible();

  // Da folha, o quadro abre em Quadros com as partes do projeto e o título dele à vista.
  await page.getByRole('button', { name: 'Unifilar' }).click();
  await campo(page, 'Quadro').selectOption({ label: 'QDG' });
  await page.getByRole('button', { name: 'Abrir o quadro QD1 em Quadros' }).first().click();
  await expect(page.getByRole('group', { name: 'Partes do projeto' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('group', { name: 'Quadro QD1' }).locator('legend')).toBeInViewport({ ratio: 1 });
});

// Depois de adicionar um quadro com a página rolada, o caminho de volta ao de cima tem de estar à vista.
for (const janela of [NOTEBOOK, { width: 846, height: 700 }]) {
  test(`quadros a ${janela.width} px: do quadro novo se volta ao QDG só com o que está à vista`, async ({ page }) => {
    await page.setViewportSize(janela);
    await page.goto('/');
    await page.getByRole('button', { name: 'Cabos' }).waitFor();
    if (janela.width < 900) await page.getByRole('button', { name: 'Estudos', exact: true }).click();
    await page.getByRole('button', { name: 'Novo estudo' }).click();
    await page.getByRole('button', { name: 'Quadros e demanda' }).click();
    await page.getByRole('button', { name: 'Quadros', exact: true }).click();
    await lancar(page, 1, 'Tomadas', '600');

    await page.getByRole('button', { name: 'Adicionar quadro abaixo' }).scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Adicionar quadro abaixo' }).click();
    await campo(page, 'Nome do quadro').fill('QD2');
    const escolha = campo(page, 'Quadro');
    const voltar = page.getByRole('button', { name: 'Voltar para QDG' });
    const titulo = page.getByRole('group', { name: 'Quadro QD2' }).locator('legend');
    await expect(escolha).toBeInViewport({ ratio: 1 });
    await expect(voltar).toBeInViewport({ ratio: 1 });
    // O título do quadro novo fica à vista, abaixo da barra.
    await expect(titulo).toBeInViewport({ ratio: 1 });
    const pe = async () => (await escolha.boundingBox())!.y + (await escolha.boundingBox())!.height;
    expect((await titulo.boundingBox())!.y).toBeGreaterThanOrEqual(await pe());
    // A árvore ficou acima: o que resta dela, se resta, está sob a barra.
    const arvore = (await page.getByRole('list', { name: 'Quadros' }).boundingBox())!;
    const barra = (await page.locator('.barra-do-quadro').boundingBox())!;
    expect(arvore.y + arvore.height).toBeLessThanOrEqual(barra.y + barra.height);
    await voltar.click();
    await expect(page.getByRole('group', { name: 'Quadro QDG' }).locator('legend')).toBeInViewport();

    // Um campo que recebe o foco, vindo de cima ou de baixo, não fica sob a barra; nem o cabeçalho da tabela.
    for (const alvo of [campo(page, 'Nome do quadro'), campo(page, 'Nome, circuito 1'), campo(page, 'Nome do quadro')]) {
      await alvo.focus();
      expect((await alvo.boundingBox())!.y).toBeGreaterThanOrEqual(await pe());
    }
    await page.getByRole('columnheader', { name: 'Nome', exact: true }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
    expect((await page.getByRole('columnheader', { name: 'Nome', exact: true }).boundingBox())!.y).toBeGreaterThanOrEqual(await pe() - 1);

    await escolha.selectOption({ label: '\u00a0\u00a0└ QD2' });
    await page.getByRole('button', { name: 'Unifilar' }).click();
    await page.getByRole('region', { name: 'Folhas do unifilar' }).evaluate((e) => e.scrollIntoView({ block: 'end' }));
    await page.mouse.wheel(0, 2000);
    await expect(escolha).toBeInViewport({ ratio: 1 });
    await expect(voltar).toBeInViewport({ ratio: 1 });
    await voltar.click();
    await expect(page.getByRole('img', { name: /^Unifilar do quadro QDG/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Unifilar do quadro QDG' })).toBeInViewport({ ratio: 1 });
  });
}

test('quadros: com 15 quadros a lista aparece inteira, sem rolagem própria', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  for (let i = 1; i < 15; i++) await page.getByRole('button', { name: 'Adicionar quadro abaixo' }).click();
  const lista = page.getByRole('list', { name: 'Quadros' });
  await expect(lista.getByRole('listitem')).toHaveCount(15);
  expect(await lista.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
});
