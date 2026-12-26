import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { build, createServer } from 'vite';
import { baixarWord, campo, CELULAR, conferirValores, NOTEBOOK, preencher, preencherQuinzeCircuitos } from './apoio';
import { hospedar } from './servidor';

// Num computador com o antivírus Kaspersky, que enxerta um script dele nas páginas abertas, rodar com
// E2E_ANTIVIRUS_KASPERSKY=1. A exceção vale só para esse domínio e só para pedidos da página; sem a
// variável, qualquer pedido a outro domínio reprova.
const comAntivirus = Boolean(process.env.E2E_ANTIVIRUS_KASPERSKY);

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
      && !(comAntivirus && !p.doServico && new URL(p.url).hostname.endsWith('.kaspersky-labs.com')));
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

// O endereço do GitHub Pages: o nome do repositório vira a subpasta.
test('na subpasta do GitHub Pages: cabos, sem internet e Word, sem pedido fora dela nem 404', async ({ page, context }) => {
  const prefixo = '/App---Ferramentas-de-engenharia/';
  const sitio = await hospedar(versaoA, prefixo);
  const origem = new URL(sitio.url).origin;
  const conferirPedidos = vigiar(context);
  const publicados = arquivosDe(versaoA);
  const errados: string[] = [];
  context.on('request', (p) => {
    const { protocol, origin, pathname } = new URL(p.url());
    if (!protocol.startsWith('http') || origin !== origem) return; // os de outra origem, conferirPedidos vê
    const arquivo = decodeURIComponent(pathname.slice(prefixo.length)) || 'index.html';
    // A comparação é exata: no Pages, maiúscula trocada dá 404, e no Windows não.
    if (!pathname.startsWith(prefixo) || !publicados.includes(arquivo)) errados.push(p.url());
  });
  context.on('response', (r) => { if (r.status() >= 400) errados.push(`${r.status()} ${r.url()}`); });
  try {
    await page.setViewportSize(NOTEBOOK);
    await page.goto(sitio.url);
    await expect(aviso(page, PRONTO)).toBeVisible();
    await instalado(page);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(sitio.url);

    await sitio.fechar();
    await context.setOffline(true);
    await page.reload();
    await preencherQuinzeCircuitos(page); // confere o cabo padrão, vindo do catálogo guardado
    await expect(page.getByRole('region', { name: 'Resultado' }).getByText('ATENDE', { exact: true })).toBeVisible();
    await baixarWord(page);
    expect(errados).toEqual([]);
    conferirPedidos(origem);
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

// A versão antiga não pode seguir aberta: ela desfaria o que a nova gravasse no mesmo estudo.
test('atualizar numa aba leva a outra para a versão nova, sem perder o digitado e sem recarregar duas vezes', async ({ page, context }) => {
  const { sitio, publicarB } = await comDuasVersoes(page);
  try {
    const outra = await context.newPage();
    await outra.setViewportSize(NOTEBOOK);
    await outra.goto(`${sitio.url}#x`); // com âncora, navegar para o mesmo endereço não recarregaria
    await expect(campo(outra, 'Comprimento')).toHaveValue('60');
    await publicarB();
    await expect(aviso(outra, NOVA)).toBeVisible();
    const cargas = { page: 0, outra: 0 };
    page.on('load', () => { cargas.page += 1; });
    outra.on('load', () => { cargas.outra += 1; });

    await campo(outra, 'Comprimento').fill('72,5');
    // Logo em seguida, antes dos 500 ms do salvamento automático.
    await atualizar(page).evaluate((botao: HTMLButtonElement) => botao.click());
    await expect.poll(() => scriptCarregado(page)).toContain(scriptDe(versaoB));
    await expect.poll(() => scriptCarregado(outra)).toContain(scriptDe(versaoB));
    await expect(campo(outra, 'Comprimento')).toHaveValue('72,5');
    await page.waitForTimeout(1500);
    expect(cargas).toEqual({ page: 1, outra: 1 });
    await expect(aviso(outra, NOVA)).toHaveCount(0);

    await sitio.fechar();
    await outra.bringToFront();
    await baixarWord(outra);
  } finally {
    await sitio.fechar();
  }
});

test('a primeira instalação não recarrega nenhuma janela', async ({ page, context }) => {
  const sitio = await hospedar(versaoA);
  try {
    const outra = await context.newPage();
    const cargas = { page: 0, outra: 0 };
    page.on('load', () => { cargas.page += 1; });
    outra.on('load', () => { cargas.outra += 1; });
    await Promise.all([page.goto(sitio.url), outra.goto(sitio.url)]);
    await Promise.all([instalado(page), instalado(outra)]);
    await page.waitForTimeout(1000);
    expect(cargas).toEqual({ page: 1, outra: 1 });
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
  // O `build` do começo deixa NODE_ENV em produção neste processo, e com ela o servidor de desenvolvimento se diz de produção.
  process.env.NODE_ENV = 'development';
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

for (const prefixo of ['/', '/ferramentas/']) {
  test(`hospedagem que redireciona index.html: abre, recarrega e abre outra aba (${prefixo})`, async ({ page, context }) => {
    const sitio = await hospedar(versaoA, prefixo, { semIndice: true });
    try {
      await page.goto(sitio.url);
      await instalado(page);
      await page.reload();
      await expect(campo(page, 'Comprimento')).toBeVisible();
      const outra = await context.newPage();
      await outra.goto(`${sitio.url}index.html`);
      await expect(campo(outra, 'Comprimento')).toBeVisible();
      await sitio.fechar();
      await page.reload();
      await expect(campo(page, 'Comprimento')).toBeVisible();
      await outra.goto(sitio.url);
      await expect(campo(outra, 'Comprimento')).toBeVisible();
    } finally {
      await sitio.fechar();
    }
  });
}

test('publicação pela metade: a instalação falha e é tentada de novo depois', async ({ page }) => {
  // O index.html ainda é o antigo, o sw.js já é o novo.
  const misto = join(pasta, 'misto');
  cpSync(versaoA, misto, { recursive: true });
  cpSync(versaoB, misto, { recursive: true });
  cpSync(join(versaoA, 'index.html'), join(misto, 'index.html'));
  const sitio = await hospedar(versaoA);
  try {
    await page.goto(sitio.url);
    await instalado(page);
    const atualizarRegistro = () => page.evaluate(async () => {
      const registro = await navigator.serviceWorker.ready;
      const fim = new Promise<string>((pronto) => registro.addEventListener('updatefound', () => {
        const novo = registro.installing!;
        novo.addEventListener('statechange', () => {
          if (novo.state === 'installed' || novo.state === 'redundant') pronto(novo.state);
        });
      }, { once: true }));
      await registro.update();
      return fim;
    });
    sitio.publicar(misto);
    expect(await atualizarRegistro()).toBe('redundant');
    await expect(aviso(page, NOVA)).toHaveCount(0);
    await page.reload(); // continua a versão antiga, inteira
    expect(await scriptCarregado(page)).toContain(scriptDe(versaoA));
    sitio.publicar(versaoB);
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await expect(aviso(page, NOVA)).toBeVisible();
  } finally {
    await sitio.fechar();
  }
});

test('página de uma compilação e cache de outra: não diz "pronto", oferece "Atualizar"', async ({ page }) => {
  const sitio = await hospedar(versaoA, '/', { aoPedir: (arquivo) => (arquivo === 'sw.js' ? versaoB : undefined) });
  try {
    await page.goto(sitio.url);
    await expect(aviso(page, NOVA)).toBeVisible();
    await expect(aviso(page, PRONTO)).toHaveCount(0);
    await atualizar(page).click();
    await expect.poll(() => scriptCarregado(page)).toContain(scriptDe(versaoB));
  } finally {
    await sitio.fechar();
  }
});

test('sem conseguir instalar, o app funciona e avisa que não haverá uso sem internet', async ({ page }) => {
  const semServico = join(pasta, 'sem-sw');
  cpSync(versaoA, semServico, { recursive: true });
  rmSync(join(semServico, 'sw.js'));
  const sitio = await hospedar(semServico);
  try {
    await page.goto(sitio.url);
    const falha = aviso(page, 'Não foi possível preparar o uso sem internet');
    await expect(falha).toBeVisible();
    await preencher(page);
    await conferirValores(page);
    await falha.getByRole('button', { name: 'Fechar aviso' }).click();
    await expect(falha).toHaveCount(0);
  } finally {
    await sitio.fechar();
  }
});

// Comportamento normal do navegador, aceito: sem nenhuma janela aberta, a versão que esperava assume.
// Nada se perde (não há edição em curso) e os arquivos das versões não se misturam.
test('fechadas todas as janelas, a versão que esperava vale na abertura seguinte, com o estudo intacto', async ({ page, context }) => {
  const { sitio, publicarB } = await comDuasVersoes(page);
  try {
    await publicarB();
    await aviso(page, NOVA).getByRole('button', { name: 'Fechar aviso' }).click();
    await page.close();
    await new Promise((pronto) => setTimeout(pronto, 2000)); // o navegador ativa a versão nova
    const depois = await context.newPage();
    await depois.setViewportSize(NOTEBOOK);
    await depois.goto(sitio.url);
    await expect.poll(() => scriptCarregado(depois)).toContain(scriptDe(versaoB));
    await expect(campo(depois, 'Nome do estudo')).toHaveValue('Alimentador de teste');
    await conferirValores(depois);
    await expect(aviso(depois, NOVA)).toHaveCount(0);
  } finally {
    await sitio.fechar();
  }
});
