import { defineConfig } from '@playwright/test';

const PORT = 8081;

/**
 * Prove nel browser sull'app vera: il pacchetto web di produzione, servito in
 * locale, contro il server Convex scritto in `.env.local`. Cosa serve prima di
 * lanciarle è nel README, «Prove nel browser».
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  outputDir: 'e2e/.results',
  // Un solo account e un solo negozio: le prove vanno in fila, mai insieme.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Le misure di un telefono: è lì che Milo usa l'app.
    viewport: { width: 390, height: 844 },
    locale: 'it-IT',
    timezoneId: 'Europe/Rome',
    actionTimeout: 10_000,
    trace: 'off',
  },
  webServer: {
    command: `npx expo export --platform web && npx expo serve --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 300_000,
  },
});
