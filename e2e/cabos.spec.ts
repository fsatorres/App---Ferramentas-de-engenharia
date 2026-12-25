import { expect, test, type Page } from '@playwright/test';
import { campo, NOTEBOOK } from './apoio';

const ORIGEM = 'Corfio Corfitox Flexível 750 V';

// Estudo novo: escolhida a seção, faltam só a corrente, o comprimento e o limite.
async function calcular(page: Page) {
  await expect(campo(page, 'Origem')).toHaveValue(ORIGEM);
  await expect(campo(page, 'Arranjo')).toHaveValue('3 condutores em trifólio');
  const opcao = campo(page, 'Seção').locator('option', { hasText: /^25 mm²/ });
  await campo(page, 'Seção').selectOption((await opcao.getAttribute('value'))!);
  await campo(page, 'Corrente').fill('40');
  await campo(page, 'Comprimento').fill('30');
  await campo(page, 'Limite de queda').fill('4');
  await expect(page.getByRole('region', { name: 'Resultado' }).getByText('ATENDE', { exact: true })).toBeVisible();
}

// Volta o aparelho ao estado de antes do primeiro carregamento.
const esvaziar = (page: Page) => page.evaluate(() => new Promise<void>((pronto, falhou) => {
  const abrir = indexedDB.open('ferramentas-eng');
  abrir.onerror = () => falhou(abrir.error);
  abrir.onsuccess = () => {
    const transacao = abrir.result.transaction(['cabos', 'config', 'estudos'], 'readwrite');
    for (const tabela of ['cabos', 'config', 'estudos']) transacao.objectStore(tabela).clear();
    transacao.onerror = () => falhou(transacao.error);
    transacao.oncomplete = () => {
      abrir.result.close();
      localStorage.clear();
      pronto();
    };
  };
}));

test('a primeira abertura já tem os cabos, e sem rede eles continuam chegando', async ({ page, context }) => {
  await page.setViewportSize(NOTEBOOK);
  const inicio = Date.now();
  await page.goto('/');
  await expect(campo(page, 'Corrente')).toBeVisible();
  const formulario = Date.now() - inicio;
  await expect(campo(page, 'Origem')).toHaveValue(ORIGEM);
  console.log(`primeira abertura: formulário em ${formulario} ms, cabos em ${Date.now() - inicio} ms`);
  await calcular(page);
  await expect(page.getByRole('status').filter({ hasText: 'Pronto para usar sem internet.' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await esvaziar(page);
  await page.reload();
  await calcular(page);
  await page.getByRole('button', { name: 'Cabos', exact: true }).click();
  await expect(page.getByText('2366 cabos neste aparelho.')).toBeVisible();
});
