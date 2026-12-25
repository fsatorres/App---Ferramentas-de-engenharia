import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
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
  // O unifilar, desenhado pelo navegador: um PNG nítido nos 257 mm da página deitada, sem distorção.
  const xml = strFromU8(arquivos['word/document.xml']);
  const [png, ...outros] = Object.entries(arquivos).filter(([n]) => n.startsWith('word/media/')).map(([, bytes]) => bytes);
  expect(outros).toEqual([]);
  const lido = new DataView(png.buffer, png.byteOffset);
  const [largura, altura] = [lido.getUint32(16), lido.getUint32(20)];
  expect(largura / (257 / 25.4)).toBeGreaterThanOrEqual(200);
  const [, cx, cy] = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(xml)!.map(Number);
  expect(cx).toBe(971 * 9525);
  expect(cy / cx).toBeCloseTo(altura / largura, 2);
  // Em pé, deitada (o unifilar e as tabelas largas) e em pé de novo, cada seção com o rodapé.
  const secoes = xml.match(/<w:sectPr.*?<\/w:sectPr>/gs)!;
  expect(secoes.map((s) => s.includes('w:orient="landscape"'))).toEqual([false, true, false]);
  for (const secao of secoes) expect(secao).toContain('<w:footerReference');
  await expect(page.getByRole('table', { name: 'Revisões emitidas' })).toContainText('Emissão de teste');
});
