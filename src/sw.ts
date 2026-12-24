// Service worker: guarda os arquivos da compilação e nada mais. Estudos, catálogo e arquivos
// exportados nunca passam por aqui.
declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

const lista = self.__WB_MANIFEST; // preenchida na compilação
const escopo = self.registration.scope;
const indice = new URL('index.html', escopo).href;
const arquivos = [...new Set(lista.map((item) => new URL(item.url, escopo).href))];

// Um cache por compilação: a versão nova se instala sem tocar no que a antiga está usando.
const PREFIXO = `ferramentas ${escopo} `;
const NOME = PREFIXO + resumo(JSON.stringify(lista));

function resumo(texto: string): string {
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < texto.length; i += 1) h = Math.imul(h ^ texto.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

const nossos = async () => (await caches.keys()).filter((n) => n.startsWith(PREFIXO));

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(NOME)
    .then((cache) => cache.addAll(arquivos.map((url) => new Request(url, { cache: 'reload' })))));
});

// A versão nova só assume quando o usuário toca em "Atualizar".
self.addEventListener('message', (evento) => {
  if (evento.data === 'aplicar') void self.skipWaiting();
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    // Com outra janela aberta, ela ainda roda a versão antiga: os arquivos dela ficam.
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (janelas.length < 2) {
      await Promise.all((await nossos()).filter((n) => n !== NOME).map((n) => caches.delete(n)));
    }
    await self.clients.claim();
  })());
});

async function responder(url: string, pedido: Request): Promise<Response> {
  // O desta versão primeiro; os anteriores só têm o que uma janela antiga ainda pede.
  for (const cacheName of [NOME, ...await nossos()]) {
    const guardado = await caches.match(url, { cacheName, ignoreVary: true });
    if (guardado) return guardado;
  }
  return fetch(pedido);
}

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(escopo)) return;
  if (request.mode === 'navigate') {
    url.search = '';
    url.hash = '';
    if (url.href !== escopo && url.href !== indice) return;
    evento.respondWith(responder(indice, request));
  } else {
    evento.respondWith(responder(url.href, request));
  }
});

export {};
