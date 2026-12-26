import { expect, test } from '@playwright/test';
import { APARELHO_CELULAR, campo, montarExemploComTrafo, NOTEBOOK, semRolagemHorizontal } from './apoio';
import { hospedar } from './servidor';

test('transformador: o exemplo do projeto pela tela, o recomeço com motivo e a consulta no celular', async ({ page, browser }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await montarExemploComTrafo(page);

  const antes = page.getByRole('region', { name: 'Antes do transformador (380 V)' });
  const depois = page.getByRole('region', { name: 'Depois do transformador (220 V)' });
  await expect(antes.getByText('78,11 A', { exact: true })).toBeVisible();
  await expect(depois.getByText('131,22 A', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: /^Transformador antes do quadro/ }).getByText('2,07%', { exact: true })).toBeVisible();
  await expect(depois.getByText('3,20%', { exact: true })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Situação do projeto' })).toHaveText('ATENDE');
  await semRolagemHorizontal(page);

  await page.getByRole('button', { name: 'Cargas e demanda' }).click();
  await campo(page, 'Queda de tensão depois do transformador').selectOption({ label: 'Recomeçar no secundário' });
  await campo(page, 'Motivo').fill('Tap do transformador ajustado');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await expect(page.getByRole('button', { name: /^└ QD2 · 220\/127 V/ })).toContainText('queda 0,17%');
  await page.getByRole('button', { name: 'Salvar' }).click();

  const contexto = await browser.newContext({ ...APARELHO_CELULAR, storageState: await page.context().storageState({ indexedDB: true }) });
  const celular = await contexto.newPage();
  await celular.goto('/');
  await celular.getByRole('button', { name: 'Quadros', exact: true }).click();
  await celular.getByRole('button', { name: /^└ QD2/ }).click();
  const dados = celular.getByRole('group', { name: 'Transformador antes do quadro: TR1' });
  await expect(dados.getByText('2,07%', { exact: true })).toBeVisible();
  await expect(dados.getByRole('textbox')).toHaveCount(0);
  await semRolagemHorizontal(celular);
  await celular.getByRole('button', { name: 'Cargas e demanda' }).click();
  await expect(celular.getByText('Recomeçar no secundário. Motivo: Tap do transformador ajustado')).toBeVisible();
  await semRolagemHorizontal(celular);
  await contexto.close();
});

test('transformador: os dados dele abrem sem internet', async ({ page }) => {
  const site = await hospedar('dist');
  await page.goto(site.url);
  await expect(page.getByRole('status').filter({ hasText: 'Pronto para usar sem internet.' })).toBeVisible();
  await site.fechar();
  await page.reload();
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await page.getByRole('button', { name: /^Alimentador: cabo/ }).click();
  await page.getByLabel('Transformador antes deste quadro').check();
  await expect(campo(page, 'Perdas em vazio')).toBeVisible();
});
