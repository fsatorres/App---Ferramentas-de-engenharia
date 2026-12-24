import { defineConfig } from '@playwright/test';

const url = 'http://127.0.0.1:4173';
// Para os testes verem também os pedidos feitos pelo service worker.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: url, channel: 'chrome' },
  webServer: {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url,
    reuseExistingServer: false,
  },
});
