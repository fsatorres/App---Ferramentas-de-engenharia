import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';

const CELULAR = { width: 375, height: 812 };
const NOTEBOOK = { width: 1366, height: 768 };

async function preencher(page: Page) {
  const campo = (rotulo: string) => page.getByLabel(rotulo, { exact: true });
  await campo('Nome do estudo').fill('Alimentador de teste');
  await campo('Corrente').fill('80');
  await campo('Fator de potência').fill('0,9');
  await campo('Comprimento').fill('60');
  await campo('Seção').fill('25');
  await campo('Resistência (R)').fill('0,9');
  await campo('Reatância (X)').fill('0,08');
  await campo('Temperatura de referência').fill('70');
  await campo('Fonte dos dados do cabo').fill('EXEMPLO FICTÍCIO');
  await campo('Limite de queda').fill('4');
}

const resultado = (page: Page) => page.getByRole('region', { name: 'Resultado' });

const semRolagemHorizontal = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

async function conferirValores(page: Page) {
  const bloco = resultado(page);
  await expect(bloco.getByText('1,85%')).toBeInViewport();
  await expect(bloco.getByText('7,02 V')).toBeInViewport();
  await expect(bloco.getByText('ATENDE', { exact: true })).toBeInViewport();
}

for (const [nome, tamanho, outro] of [['celular', CELULAR, NOTEBOOK], ['notebook', NOTEBOOK, CELULAR]] as const) {
  test(`${nome}: preenche, recarrega e encontra o estudo salvo, igual no outro tamanho`, async ({ page }) => {
    await page.setViewportSize(tamanho);
    await page.goto('/');
    await preencher(page);
    await conferirValores(page);
    await expect(page.getByText('Salvo', { exact: true })).toBeVisible();
    await semRolagemHorizontal(page);

    await page.reload();
    await expect(page.getByLabel('Nome do estudo')).toHaveValue('Alimentador de teste');
    await expect(page.getByLabel('Comprimento', { exact: true })).toHaveValue('60');
    await conferirValores(page);

    await page.setViewportSize(outro);
    await page.reload();
    await conferirValores(page);
    await semRolagemHorizontal(page);
  });
}

test('celular: nenhuma tela rola na horizontal e os controles têm 44 px', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto('/');
  await preencher(page);
  for (const tela of ['Estudos', 'Cabos', 'Configurações', 'Queda de tensão']) {
    await page.getByRole('button', { name: tela, exact: true }).click();
    await semRolagemHorizontal(page);
    const baixos = await page.locator('button:visible, select:visible, input[type="text"]:visible, summary:visible')
      .evaluateAll((itens) => itens.filter((i) => i.getBoundingClientRect().height < 43.5).map((i) => i.outerHTML));
    expect(baixos).toEqual([]);
  }
});

test('recarregar logo após digitar não perde a última alteração', async ({ page }) => {
  await page.goto('/');
  await preencher(page);
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible();
  await page.getByLabel('Comprimento', { exact: true }).fill('72,5');
  await page.reload(); // antes dos 500 ms do salvamento automático
  await expect(page.getByLabel('Comprimento', { exact: true })).toHaveValue('72,5');
});

test('o arquivo enviado importa em outro aparelho com os mesmos valores', async ({ page, browser }) => {
  await page.goto('/');
  await preencher(page);
  // Sem compartilhamento do sistema, o app baixa o arquivo.
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Enviar' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Alimentador de teste.fengs.json');
  const conteudo = readFileSync(await download.path());

  const contexto = await browser.newContext({ viewport: CELULAR });
  const celular = await contexto.newPage();
  await celular.goto('/');
  await celular.getByRole('button', { name: 'Estudos', exact: true }).click();
  await celular.getByLabel('Importar arquivo').setInputFiles({
    name: download.suggestedFilename(), mimeType: 'application/json', buffer: conteudo,
  });
  await expect(celular.getByLabel('Nome do estudo')).toHaveValue('Alimentador de teste');
  await conferirValores(celular);
  await contexto.close();
});

test('notebook: gera o Word com o gráfico desenhado pelo navegador; o celular nem carrega o gerador', async ({ page }) => {
  const carregados: string[] = [];
  page.on('request', (r) => carregados.push(r.url()));
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await preencher(page);
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible();
  expect(carregados.filter((u) => u.includes('gerarRelatorio'))).toEqual([]);

  await page.getByRole('button', { name: 'Gerar Word' }).click();
  await page.getByLabel('Descrição da revisão').fill('Emissão de teste');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Gerar', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Alimentador de teste_R00.docx');
  const arquivos = unzipSync(readFileSync(await download.path()));
  const png = Object.entries(arquivos).find(([nome]) => /^word\/media\/.+\.png$/.test(nome))![1];
  expect(new DataView(png.buffer, png.byteOffset).getUint32(16)).toBe(2000);
  await expect(page.getByRole('button', { name: 'Passar para a revisão 01' })).toBeVisible();

  await page.setViewportSize(CELULAR);
  await expect(page.getByRole('button', { name: 'Gerar Word' })).toHaveCount(0);
});
