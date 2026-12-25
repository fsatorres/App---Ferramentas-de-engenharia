import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { campo, NOTEBOOK } from './apoio';

test('quadros: gera o Word pela aba Relatório e lista a revisão emitida', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, 'Nome, circuito 1').fill('Sala');
  await campo(page, 'Potência, circuito 1').fill('600');
  await campo(page, 'Comprimento, circuito 1').fill('20');

  await page.getByRole('button', { name: 'Relatório', exact: true }).click();
  await expect(page.getByText('Nenhuma revisão emitida.')).toBeVisible();
  await page.getByRole('button', { name: 'Gerar Word' }).click();
  await page.getByLabel('Descrição da revisão').fill('Emissão de teste');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Gerar', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Edificação de teste_R00.docx');
  const arquivos = unzipSync(readFileSync(await download.path()));
  expect(Object.keys(arquivos)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'word/document.xml']));
  await expect(page.getByRole('table', { name: 'Revisões emitidas' })).toContainText('Emissão de teste');
});
