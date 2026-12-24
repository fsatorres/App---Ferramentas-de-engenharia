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

async function baixar(url: string): Promise<[string, Response]> {
  const resposta = await fetch(url, { cache: 'reload' });
  if (!resposta.ok) throw new Error(`${url}: ${resposta.status}`);
  if (!resposta.redirected) return [url, resposta];
  // Hospedagens de "endereços limpos" redirecionam /index.html, e o navegador recusa abrir uma página
  // com resposta redirecionada: guarda-se uma cópia sem essa marca.
  const { status, statusText, headers } = resposta;
  return [url, new Response(await resposta.blob(), { status, statusText, headers })];
}

// Publicação pela metade: um index.html que não é o desta compilação.
function conferirPagina(html: string): void {
  const pasta = new URL('assets/', escopo).href;
  const usados = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map(([, endereco]) => new URL(endereco, escopo).href).filter((url) => url.startsWith(pasta));
  if (usados.length === 0 || usados.some((url) => !arquivos.includes(url))) {
    throw new Error('index.html de outra compilação');
  }
}

// Tudo ou nada: falhando, o navegador tenta instalar de novo numa próxima abertura.
async function instalar(): Promise<void> {
  const baixados = await Promise.all(arquivos.map(baixar));
  conferirPagina(await baixados.find(([url]) => url === indice)![1].clone().text());
  const existia = await caches.has(NOME);
  try {
    const cache = await caches.open(NOME);
    await Promise.all(baixados.map(([url, resposta]) => cache.put(url, resposta)));
  } catch (erro) {
    if (!existia) await caches.delete(NOME);
    throw erro;
  }
}

self.addEventListener('install', (evento) => evento.waitUntil(instalar()));

// A versão nova só assume quando o usuário toca em "Atualizar" ou, pelo ciclo normal do navegador,
// quando todas as janelas foram fechadas (sem edição a perder nem mistura de arquivos).
// Quem pediu recarrega sozinho (useVersao): não é levado de novo.
const pediram = new Set<string>();
self.addEventListener('message', (evento) => {
  if (evento.data !== 'aplicar') return;
  if (evento.source instanceof Client) pediram.add(evento.source.id);
  void self.skipWaiting();
});

// Uma janela da versão antiga desfaria o que a nova gravasse no mesmo estudo: é levada para a nova. Ao sair, a
// página guarda o que estava por gravar (`pagehide` em useSalvamento). Sem a âncora, com que nada recarregaria.
function levarParaEstaVersao(janelas: readonly WindowClient[]): void {
  for (const janela of janelas) {
    if (!pediram.has(janela.id)) janela.navigate(janela.url.split('#')[0]).catch(() => {}); // fechada no meio do caminho
  }
}

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    // Com outra janela aberta, ela ainda roda a versão antiga: os arquivos dela ficam até a próxima troca.
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const anteriores = (await nossos()).filter((n) => n !== NOME);
    if (janelas.length < 2) await Promise.all(anteriores.map((n) => caches.delete(n)));
    await self.clients.claim();
    // Na primeira instalação não há versão antiga aberta. Sem esperar: a navegação só anda depois da ativação.
    if (anteriores.length > 0) levarParaEstaVersao(janelas);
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
