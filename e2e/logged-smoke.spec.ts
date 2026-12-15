import { test, expect } from '@playwright/test';

/**
 * Smoke LOGADO (staging): só roda com usuário de teste dedicado via ambiente:
 *   E2E_BASE_URL=https://<staging> E2E_TEST_EMAIL=... E2E_TEST_PASSWORD=... npm run test:e2e
 * Sem as variáveis, o teste é pulado (a trava anti-produção continua em
 * global-setup.ts). Nunca usar credencial real de produção aqui.
 */
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;

test.skip(
    !email || !password,
    'Defina E2E_TEST_EMAIL/E2E_TEST_PASSWORD (usuário de teste de staging) para rodar.',
);

test('login com usuário de teste sai da tela de login', async ({ page }) => {
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(email!);
    await page.locator('input[type="password"]').first().fill(password!);
    await page.locator('button[type="submit"]').first().click();
    await expect
        .poll(() => page.url(), { timeout: 20_000 })
        .not.toContain('/login');
});
