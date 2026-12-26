import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import pacote from './package.json' with { type: 'json' };

export default defineConfig({
  // Caminhos relativos: o app pode ser publicado na raiz ou numa subpasta.
  base: './',
  build: { chunkSizeWarningLimit: 650 }, // kB; o app inteiro fica guardado no aparelho na primeira visita
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false, // quem registra é src/telas/useVersao.ts
      manifest: {
        name: 'Ferramentas de Engenharia',
        short_name: 'Ferramentas',
        description: 'Queda de tensão em baixa tensão, com estudos guardados no próprio aparelho.',
        lang: 'pt-BR',
        display: 'standalone',
        start_url: './',
        scope: './',
        theme_color: '#ffffff',
        background_color: '#f4f5f6',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icone-mascaravel-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Tudo o que a compilação gera fica guardado, inclusive o gerador do Word. O limite por
      // arquivo é folgado; e2e/offline.spec.ts falha se algum arquivo ficar de fora.
      injectManifest: {
        globPatterns: ['**/*'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        rollupFormat: 'iife',
      },
    }),
  ],
  define: { __VERSAO_APP__: JSON.stringify(pacote.version) },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/testes/preparar.ts'],
    testTimeout: 60_000, // folga para a máquina ocupada; ver src/testes/preparar.ts
  },
});
