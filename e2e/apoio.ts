import { expect, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';

export const CELULAR = { width: 375, height: 812 };
export const NOTEBOOK = { width: 1366, height: 768 };

export const campo = (page: Page, rotulo: string) => page.getByLabel(rotulo, { exact: true });

export async function preencher(page: Page) {
  const escrever = (rotulo: string, texto: string) => campo(page, rotulo).fill(texto);
  // O estudo novo abre no catálogo de fábrica; aqui o cabo é informado à mão.
  await page.getByRole('button', { name: 'Informar R e X à mão' }).click();
  await escrever('Nome do estudo', 'Alimentador de teste');
  await escrever('Corrente', '80');
  await escrever('Fator de potência', '0,9');
  await escrever('Comprimento', '60');
  await escrever('Seção', '25');
  await escrever('Resistência (R)', '0,9');
  await escrever('Reatância (X)', '0,08');
  await escrever('Temperatura de referência', '70');
  await escrever('Fonte dos dados do cabo', 'EXEMPLO FICTÍCIO');
  await escrever('Limite de queda', '4');
}

export async function conferirValores(page: Page) {
  const bloco = page.getByRole('region', { name: 'Resultado' });
  await expect(bloco.getByText('1,85%')).toBeInViewport();
  await expect(bloco.getByText('7,02 V')).toBeInViewport();
  await expect(bloco.getByText('ATENDE', { exact: true })).toBeInViewport();
}

// Gera o Word (só no notebook) e confere que é um .docx de verdade.
export async function baixarWord(page: Page) {
  await page.getByRole('button', { name: 'Gerar Word' }).click();
  const reemitir = page.getByRole('button', { name: 'Reemitir' });
  if (await reemitir.isVisible()) await reemitir.click();
  await page.getByLabel('Descrição da revisão').fill('Emissão de teste');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Gerar', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Alimentador de teste_R00.docx');
  const arquivos = unzipSync(readFileSync(await download.path()));
  expect(Object.keys(arquivos)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'word/document.xml']));
  return arquivos;
}
