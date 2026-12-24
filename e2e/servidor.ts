import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};

// Uma hospedagem de arquivos parados, na raiz ou numa subpasta. Publicar de novo troca a pasta
// inteira, como numa hospedagem de verdade; fechar é ficar sem internet.
export async function hospedar(pasta: string, prefixo = '/', opcoes: {
  semIndice?: boolean; // "endereços limpos": /index.html responde 308 para a pasta
  aoPedir?: (arquivo: string) => string | undefined; // pode publicar outra pasta antes de responder
} = {}) {
  let atual = pasta;
  const servidor = createServer(async (pedido, resposta) => {
    const caminho = new URL(pedido.url!, 'http://x').pathname;
    const arquivo = caminho.startsWith(prefixo) ? caminho.slice(prefixo.length) || 'index.html' : null;
    try {
      if (arquivo === null) throw new Error('fora da pasta publicada');
      if (opcoes.semIndice && caminho.endsWith('/index.html')) {
        resposta.writeHead(308, { Location: './' }).end();
        return;
      }
      atual = opcoes.aoPedir?.(arquivo) ?? atual;
      const conteudo = await readFile(join(atual, normalize(`/${arquivo}`)));
      resposta.writeHead(200, {
        'Content-Type': TIPOS[extname(arquivo)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache',
      });
      resposta.end(conteudo);
    } catch {
      resposta.writeHead(404).end();
    }
  });
  await new Promise<void>((pronto) => servidor.listen(0, '127.0.0.1', pronto));
  const { port } = servidor.address() as { port: number };
  return {
    url: `http://127.0.0.1:${port}${prefixo}`,
    publicar: (nova: string) => { atual = nova; },
    fechar: () => new Promise<void>((pronto) => {
      if (!servidor.listening) return pronto();
      servidor.closeAllConnections();
      servidor.close(() => pronto());
    }),
  };
}
