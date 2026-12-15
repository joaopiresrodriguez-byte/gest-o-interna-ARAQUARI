import { test, expect } from '@playwright/test';

/**
 * Smoke mínimo (staging/local): a tela de login abre com e-mail/senha.
 * Fluxos logados (cautela, conferência, BC público) entram quando houver
 * um projeto de staging com usuário de teste dedicado.
 */
test('login renderiza campos de e-mail e senha', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
});
