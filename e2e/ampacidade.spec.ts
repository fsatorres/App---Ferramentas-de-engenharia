import { expect, test } from '@playwright/test';
import {
  APARELHO_CELULAR, baixarWord, campo, NOTEBOOK, preencherQuinzeCircuitos, semRolagemHorizontal,
} from './apoio';

test('notebook com a janela em 846 px: o relatório aparece e o Word é baixado', async ({ page }) => {
  await page.setViewportSize({ width: 846, height: 700 });
  await page.goto('/');
  await preencherQuinzeCircuitos(page);
  await semRolagemHorizontal(page);
  await expect(page.getByText('O Word é gerado no notebook.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ir para o relatório' }).click();
  await expect(page.getByRole('button', { name: 'Gerar Word' })).toBeInViewport({ ratio: 1 });
  const arquivos = await baixarWord(page);
  const texto = new TextDecoder().decode(arquivos['word/document.xml']);
  for (const trecho of ['Queda de tensão e ampacidade em baixa tensão', 'NÃO ATENDE (ampacidade)', '10 mm², definida pela ampacidade']) {
    expect(texto).toContain(trecho);
  }
});

test('celular: calcula o caso de 15 circuitos, usa a seção mínima e não mostra o Word', async ({ browser }) => {
  const contexto = await browser.newContext(APARELHO_CELULAR);
  const page = await contexto.newPage();
  const carregados: string[] = [];
  page.on('request', (r) => carregados.push(r.url()));
  await page.goto('/');
  await expect(page.locator('.recolhivel summary')).toContainText('Ampacidade não verificada');
  await preencherQuinzeCircuitos(page);
  const resultado = page.getByRole('region', { name: 'Resultado' });
  await expect(resultado.getByText('Corrente 19,76 A / Capacidade 10,80 A')).toBeInViewport();
  await expect(resultado.locator('.geral')).toHaveText('Situação geral NÃO ATENDE');
  await expect(page.getByText('Seção mínima: 10 mm², definida pela ampacidade')).toBeVisible();
  await semRolagemHorizontal(page);
  const baixos = await page.locator('button:visible, select:visible, input[type="text"]:visible, summary:visible')
    .evaluateAll((itens) => itens.filter((i) => i.getBoundingClientRect().height < 43.5).map((i) => i.outerHTML));
  expect(baixos).toEqual([]);

  await page.getByRole('button', { name: 'Usar 10 mm²' }).click();
  await expect(resultado.getByText('Corrente 19,76 A / Capacidade 25,65 A')).toBeVisible();
  await expect(resultado.locator('.geral')).toHaveText('Situação geral ATENDE');
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible();

  // Reaberto, a parte vem recolhida, com o resumo, e o resultado é o mesmo.
  await page.reload();
  await expect(page.locator('.recolhivel summary'))
    .toContainText('7 – Eletroduto embutido em alvenaria · 15 circuitos · 30 °C');
  await expect(campo(page, 'Circuitos agrupados')).toBeHidden();
  await expect(resultado.getByText('Corrente 19,76 A / Capacidade 25,65 A')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gerar Word' })).toHaveCount(0);
  await expect(page.getByText('O Word é gerado no notebook.')).toBeVisible();
  expect(carregados.filter((u) => u.includes('gerarRelatorio'))).toEqual([]);
  await contexto.close();
});

test('teclado: abre "Instalação" no celular e escolhe o método', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.locator('.recolhivel summary').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(campo(page, 'Método (Tabela 33)')).toBeFocused();
  await page.keyboard.type('7');
  await expect(campo(page, 'Método (Tabela 33)')).toHaveValue('7');
  await page.setViewportSize(NOTEBOOK); // a mesma escolha nas duas colunas
  await expect(campo(page, 'Método (Tabela 33)')).toHaveValue('7');
});
