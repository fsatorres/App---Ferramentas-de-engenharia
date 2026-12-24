import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { build, createServer } from 'vite';
import { baixarWord, campo, CELULAR, conferirValores, NOTEBOOK, preencher } from './apoio';
import { hospedar } from './servidor';

const PRONTO = 'Pronto para usar sem internet.';
const NOVA = 'Nova versão disponível.';
const aviso = (page: Page, texto: string) => page.getByRole('status').filter({ hasText: texto });

// Duas compilações realmente diferentes, publicadas uma depois da outra.
let pasta: string;
let versaoA: string;
let versaoB: string;

test.beforeAll(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'ferramentas-e2e-'));
  versaoA = join(pasta, 'a');
  versaoB = join(pasta, 'b');
  cpSync('dist', versaoA, { recursive: true });
  await build({
    define: { __VERSAO_APP__: JSON.stringify('9.9.9') },
    build: { outDir: versaoB, emptyOutDir: true },
    logLevel: 'error',
  });
});

test.afterAll(() => rmSync(pasta, { recursive: true, force: true }));

const arquivosDe = (raiz: string) => readdirSync(raiz, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile())
  .map((d) => relative(resolve(raiz), resolve(d.parentPath, d.name)).replaceAll('\\', '/'))
  .sort();

const scriptDe = (dir: string) => /src="\.\/(assets\/index-[^"]+\.js)"/.exec(readFileSync(join(dir, 'index.html'), 'utf8'))![1];
const relatorioDe = (dir: string) => arquivosDe(dir).find((a) => /gerarRelatorio-.*\.js$/.test(a))!;
const scriptCarregado = (page: Page) => page.evaluate(() => document.querySelector<HTMLScriptElement>('script[src]')!.src);

const instalado = (page: Page) => expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

// Endereços pedidos pela página e pelo service worker.
function vigiar(contexto: BrowserContext) {
  const pedidos: { url: string; doServico: boolean }[] = [];
  contexto.on('request', (p) => pedidos.push({ url: p.url(), doServico: !!p.serviceWorker() }));
  return (origem: string) => {
    expect(pedidos.some((p) => p.doServico), 'os pedidos do service worker são vistos').toBe(true);
    const fora = pedidos.filter((p) => /^https?:/.test(p.url) && new URL(p.url).origin !== origem
      // O antivírus deste computador enxerta um script dele nas páginas; não é do app, e o
      // service worker (que só busca a lista da compilação) continua sem nenhuma exceção.
      && (p.doServico || !new URL(p.url).hostname.endsWith('.kaspersky-labs.com')));
    expect(fora).toEqual([]);
  };
}

const noCache = (page: Page) => page.evaluate(async () => {
  const nomes = await caches.keys();
  const listas = await Promise.all(nomes.map(async (n) => (await (await caches.open(n)).keys()).map((p) => p.url)));
  return listas.flat();
});

test('abre uma vez e, sem rede, recarrega, calcula e gera o Word', async ({ page, context, baseURL }) => {
  const conferirPedidos = vigiar(context);
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await expect(aviso(page, PRONTO)).toBeVisible();
  await instalado(page);

  await context.setOffline(true);
  await page.reload();
  await preencher(page);
  await conferirValores(page);
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible();
  await baixarWord(page);
  // Já instalado: o aviso de "pronto" não se repete.
  await expect(aviso(page, PRONTO)).toHaveCount(0);

  // Todo arquivo da compilação está guardado, e nada além deles (nem estudos, nem exportações).
  const guardados = (await noCache(page)).map((u) => u.replace(`${baseURL}/`, '')).sort();
  expect(guardados).toEqual(arquivosDe('dist').filter((a) => a !== 'sw.js'));
  expect(guardados).toContain(relatorioDe('dist'));
  conferirPedidos(new URL(baseURL!).origin);
});

test('numa subpasta funciona igual, com o servidor desligado', async ({ page, context }) => {
  const sitio = await hospedar(versaoA, '/ferramentas/');
  const conferirPedidos = vigiar(context);
  try {
    await page.setViewportSize(NOTEBOOK);
    await page.goto(sitio.url);
    await expect(aviso(page, PRONTO)).toBeVisible();
    await instalado(page);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(sitio.url);

    const endereco = await page.locator('link[rel="manifest"]').evaluate((l: HTMLLinkElement) => l.href);
    const manifesto = await page.evaluate((u) => fetch(u).then((r) => r.json()), endereco);
    expect(manifesto).toMatchObject({
      name: 'Ferramentas de Engenharia', short_name: 'Ferramentas', lang: 'pt-BR', display: 'standalone',
    });
    expect(new URL(manifesto.start_url, endereco).href).toBe(sitio.url);
    expect(new URL(manifesto.scope, endereco).href).toBe(sitio.url);
    expect(manifesto.icons.map((i: { sizes: string; purpose?: string }) => `${i.sizes} ${i.purpose ?? 'any'}`))
      .toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
    const imagens = [
      ...manifesto.icons.map((i: { src: string }) => new URL(i.src, endereco).href),
      ...await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]')
        .evaluateAll((ls) => ls.map((l) => (l as HTMLLinkElement).href)),
    ];
    expect(imagens).toHaveLength(5);
    for (const imagem of imagens) {
      expect(await page.evaluate((u) => fetch(u).then((r) => r.status), imagem), imagem).toBe(200);
    }

    await sitio.fechar();
    await page.reload();
    await preencher(page);
    await conferirValores(page);
    await baixarWord(page);
    conferirPedidos(new URL(sitio.url).origin);
  } finally {
    await sitio.fechar();
  }
});

// Abre a versão A instalada; "publicarB" troca a publicação e faz a página perceber.
async function comDuasVersoes(page: Page) {
  const sitio = await hospedar(versaoA);
  await page.setViewportSize(NOTEBOOK);
  await page.goto(sitio.url);
  await instalado(page);
  await preencher(page);
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible();
  const publicarB = async () => {
    sitio.publicar(versaoB);
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await expect(aviso(page, NOVA)).toBeVisible();
  };
  return { sitio, publicarB };
}

const marcar = (page: Page) => page.evaluate(() => { (window as { marca?: boolean }).marca = true; });
const marcada = (page: Page) => page.evaluate(() => (window as { marca?: boolean }).marca === true);
const atualizar = (page: Page) => aviso(page, NOVA).getByRole('button', { name: 'Atualizar' });

test('a versão nova espera; a aba antiga ainda gera o Word; "Atualizar" não perde o que se digitou', async ({ page }) => {
  expect(scriptDe(versaoA)).not.toBe(scriptDe(versaoB));
  expect(relatorioDe(versaoA)).not.toBe(relatorioDe(versaoB));
  const { sitio, publicarB } = await comDuasVersoes(page);
  try {
    await marcar(page);
    await publicarB();
    expect(await marcada(page), 'nada recarrega sozinho').toBe(true);

    // Primeira geração do relatório nesta aba, com a versão antiga já fora do ar.
    await baixarWord(page);

    await aviso(page, NOVA).getByRole('button', { name: 'Fechar aviso' }).click();
    await expect(aviso(page, NOVA)).toHaveCount(0);
    await page.reload(); // na abertura seguinte o aviso volta, e a versão continua a antiga
    await expect(aviso(page, NOVA)).toBeVisible();
    expect(await scriptCarregado(page)).toContain(scriptDe(versaoA));

    await marcar(page);
    await campo(page, 'Comprimento').fill('72,5'); // antes dos 500 ms do salvamento automático
    await atualizar(page).click();
    await expect.poll(() => scriptCarregado(page)).toContain(scriptDe(versaoB));
    await expect(campo(page, 'Comprimento')).toHaveValue('72,5');
    expect(await marcada(page)).toBe(false);
    await expect(aviso(page, NOVA)).toHaveCount(0);
  } finally {
    await sitio.fechar();
  }
});

test('se não conseguir salvar, "Atualizar" não recarrega e mostra o erro', async ({ page }) => {
  const { sitio, publicarB } = await comDuasVersoes(page);
  try {
    await publicarB();
    await marcar(page);
    await page.evaluate(() => {
      const gravar = IDBObjectStore.prototype.put;
      const anotar = Storage.prototype.setItem;
      IDBObjectStore.prototype.put = () => { throw new Error('disco cheio de teste'); };
      Storage.prototype.setItem = () => { throw new Error('bloqueado'); };
      (window as { consertar?: () => void }).consertar = () => {
        IDBObjectStore.prototype.put = gravar;
        Storage.prototype.setItem = anotar;
      };
    });
    await campo(page, 'Comprimento').fill('72,5');
    await atualizar(page).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Não salvo' })).toContainText('disco cheio de teste');
    await page.waitForTimeout(1000);
    expect(await marcada(page)).toBe(true);
    await expect(campo(page, 'Comprimento')).toHaveValue('72,5');
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).waiting !== null)).toBe(true);

    await page.evaluate(() => (window as unknown as { consertar: () => void }).consertar());
    await atualizar(page).click(); // grava o que ficou para trás e só então recarrega
    await expect.poll(() => scriptCarregado(page)).toContain(scriptDe(versaoB));
    await expect(campo(page, 'Comprimento')).toHaveValue('72,5');
  } finally {
    await sitio.fechar();
  }
});

test('atualizar numa aba não recarrega a outra, que segue funcionando', async ({ page, context }) => {
  const { sitio, publicarB } = await comDuasVersoes(page);
  try {
    const outra = await context.newPage();
    await outra.setViewportSize(NOTEBOOK);
    await outra.goto(sitio.url);
    await expect(campo(outra, 'Comprimento')).toHaveValue('60');
    await publicarB();
    await expect(aviso(outra, NOVA)).toBeVisible();
    await marcar(outra);
    await campo(outra, 'Comprimento').fill('72,5');

    await page.bringToFront();
    await atualizar(page).click();
    await expect.poll(() => scriptCarregado(page)).toContain(scriptDe(versaoB));
    await instalado(page);

    expect(await marcada(outra)).toBe(true);
    await expect(campo(outra, 'Comprimento')).toHaveValue('72,5');
    await expect(aviso(outra, NOVA)).toBeVisible();
    await sitio.fechar(); // o que a aba antiga precisa está guardado
    await outra.bringToFront();
    await baixarWord(outra);
    expect(await marcada(outra)).toBe(true);

    await atualizar(outra).click();
    await expect.poll(() => scriptCarregado(outra)).toContain(scriptDe(versaoB));
    await expect(campo(outra, 'Comprimento')).toHaveValue('72,5');
  } finally {
    await sitio.fechar();
  }
});

test('no celular o aviso não cobre o resultado nem os botões', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto('/');
  const nota = aviso(page, PRONTO);
  await expect(nota).toBeVisible();
  await preencher(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  const a = (await nota.boundingBox())!;
  const b = (await page.getByRole('region', { name: 'Resultado' }).boundingBox())!;
  expect(a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('o modo de desenvolvimento não registra o service worker', async ({ page }) => {
  const servidor = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  try {
    await servidor.listen();
    const { port } = servidor.httpServer!.address() as { port: number };
    await page.goto(`http://127.0.0.1:${port}/`);
    await expect(campo(page, 'Comprimento')).toBeVisible();
    await page.waitForLoadState('load');
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
    await expect(aviso(page, PRONTO)).toHaveCount(0);
  } finally {
    await servidor.close();
  }
});
