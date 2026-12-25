import { expect, test, type Page } from '@playwright/test';
import { campo, NOTEBOOK } from './apoio';

const salvo = (page: Page) => expect(page.getByText('Salvo', { exact: true })).toBeVisible();
const alerta = (page: Page) => page.getByRole('alert').filter({ hasText: 'outra janela' });

test('o mesmo projeto em duas janelas: nada é apagado, e as duas versões ficam', async ({ page, context }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await salvo(page);

  const outra = await context.newPage();
  await outra.setViewportSize(NOTEBOOK);
  await outra.goto('/');
  await expect(campo(outra, 'Nome do projeto')).toHaveValue('Edificação de teste');

  // A primeira janela lança um circuito; a segunda, que não o tem, muda o nome.
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, 'Nome, circuito 1').fill('Forno');
  await salvo(page);
  await campo(outra, 'Nome do projeto').fill('Edificação revisada');
  await expect(alerta(outra)).toContainText('Edificação revisada');

  // Cai a segunda janela antes de escolher: o que se gravou e o que não se gravou continuam.
  await outra.reload();
  await expect(campo(outra, 'Nome do projeto')).toHaveValue('Edificação revisada');
  await alerta(outra).getByRole('button', { name: 'Abrir a versão salva' }).click();
  await expect(outra.getByRole('dialog')).toContainText('nome');
  await expect(outra.getByRole('dialog')).toContainText('circuitos: 1 que só existe na versão salva');
  await outra.getByRole('button', { name: 'Cancelar' }).click();
  await alerta(outra).getByRole('button', { name: 'Guardar a minha como cópia' }).click();
  await expect(campo(outra, 'Nome do projeto')).toHaveValue('Edificação revisada (cópia)');
  await expect(alerta(outra)).toHaveCount(0);

  // A primeira segue gravando, sem aviso.
  await campo(page, 'Nome, circuito 1').fill('Forno elétrico');
  await salvo(page);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await outra.reload();
  await expect(outra.getByRole('button', { name: /^Abrir Edificação/ })).toHaveCount(2);
  await outra.getByRole('button', { name: 'Abrir Edificação de teste' }).click();
  await outra.getByRole('button', { name: 'Quadros', exact: true }).click();
  await expect(campo(outra, 'Nome, circuito 1')).toHaveValue('Forno elétrico');
  await expect(outra.getByRole('alert')).toHaveCount(0);
});
