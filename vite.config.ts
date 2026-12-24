import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import pacote from './package.json' with { type: 'json' };

export default defineConfig({
  plugins: [react()],
  define: { __VERSAO_APP__: JSON.stringify(pacote.version) },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/testes/preparar.ts'],
  },
});
