import { defineConfig } from '@playwright/test';

/**
 * E2E smoke — Onda 5. Roda SÓ fora de produção:
 * - E2E_BASE_URL define o alvo (staging/local); sem ela, sobe `vite preview`.
 * - e2e/global-setup.ts recusa o host de produção e o Supabase real.
 * Uso: npm run build && npx playwright install chromium && npm run test:e2e
 */
const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173';

export default defineConfig({
    testDir: './e2e',
    globalSetup: './e2e/global-setup.ts',
    timeout: 60_000,
    retries: 0,
    reporter: 'list',
    use: {
        baseURL,
        trace: 'retain-on-failure',
    },
    // Sem E2E_BASE_URL: serve o build local. Com ela (staging), não sobe nada.
    ...(process.env.E2E_BASE_URL
        ? {}
        : {
              webServer: {
                  command: 'npm run preview -- --port 4173 --host 127.0.0.1',
                  url: baseURL,
                  reuseExistingServer: !process.env.CI,
                  timeout: 120_000,
              },
          }),
});
