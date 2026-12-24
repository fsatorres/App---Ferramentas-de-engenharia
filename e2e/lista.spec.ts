import { expect, test, type Page } from '@playwright/test';
import { campo, CELULAR, NOTEBOOK } from './apoio';

// Um backup com 200 estudos, para encher a lista pelo caminho que o usuário usaria.
const backup = () => {
  const data = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();
  const estudos = Array.from({ length: 200 }, (_, i) => ({
    id: `e${i}`, modulo: 'queda-tensao', nome: `Alimentador ${i + 1}`,
    cliente: i === 7 ? 'São João (exemplo)' : 'Cliente de exemplo', local: '', responsavel: '', registro: '', art: '',
    revisao: '00', criadoEm: data(i), alteradoEm: data(i), versaoApp: '0.1.0',
    cenarios: [{ id: 'c1', nome: 'Cenário 1', entrada: null, rascunho: {} }],
    textos: { objetivo: '', conclusao: '' }, emissoes: [],
  }));
  return Buffer.from(JSON.stringify({
    formato: 'ferramentas-eng', versao: 1, tipo: 'backup', criadoEm: data(300), estudos, cabos: [],
    perfil: { responsavel: '', registro: '', logotipo: null },
  }));
};

const importar = (page: Page) => campo(page, 'Importar arquivo').setInputFiles(
  { name: 'backup.fengs.json', mimeType: 'application/json', buffer: backup() });

const acoes = (page: Page) => [
  page.getByRole('button', { name: 'Novo estudo' }), page.locator('label.arquivo'),
  page.getByRole('button', { name: 'Fazer backup', exact: true }), campo(page, 'Filtrar por nome ou cliente'),
];

const aVista = async (page: Page) => {
  for (const acao of acoes(page)) await expect(acao).toBeInViewport({ ratio: 1 });
};

async function filtrar(page: Page) {
  await campo(page, 'Filtrar por nome ou cliente').fill('sao joao');
  await expect(page.getByRole('button', { name: /^Abrir / })).toHaveCount(1);
  await campo(page, 'Filtrar por nome ou cliente').fill('nada disso');
  await expect(page.getByText('Nenhum estudo com “nada disso” no nome ou no cliente.')).toBeInViewport();
  await campo(page, 'Filtrar por nome ou cliente').fill('');
}

test('celular: com 200 estudos, as ações continuam à mão até o fim da lista', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto('/');
  await page.getByRole('button', { name: 'Estudos', exact: true }).click();
  await importar(page);
  await expect(page.getByText('Backup importado.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Abrir / })).toHaveCount(200);
  await aVista(page);

  await page.getByRole('button', { name: /^Abrir Alimentador 1,/ }).scrollIntoViewIfNeeded(); // o último
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(5000);
  await aVista(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // O diálogo de importação cobre a tela inteira, inclusive com a lista rolada.
  await importar(page);
  const dialogo = page.getByRole('dialog');
  await expect(dialogo.getByRole('button', { name: 'Substituir' })).toBeInViewport();
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await filtrar(page);
});

test('notebook: com 200 estudos, a página não cresce e só a lista rola', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await importar(page);
  await expect(page.getByRole('button', { name: /^Abrir / })).toHaveCount(200);
  const sobra = () => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(await sobra()).toBeLessThanOrEqual(0);
  await aVista(page);

  await page.getByRole('button', { name: /^Abrir Alimentador 1,/ }).scrollIntoViewIfNeeded();
  await aVista(page);
  expect(await sobra()).toBeLessThanOrEqual(0);
  expect((await page.locator('.estudos ul').boundingBox())!.height).toBeGreaterThan(200);
  await filtrar(page);
});
