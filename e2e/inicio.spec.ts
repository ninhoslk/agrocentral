import { expect, test } from '@playwright/test'
import { A, login } from './helpers'

test('menu simples e início sem saudação, com avisos que levam à tela certa', async ({ page }) => {
  await login(page, A)
  const nav = page.getByRole('navigation', { name: 'Menu principal' })
  await expect(nav.locator('ul').first().getByRole('link')).toHaveText(['Início', 'Financeiro', 'Compras', 'Estoque', 'Safras', 'Fiscal', 'Máquinas', 'Relatórios', 'Mercado'])
  await expect(page.getByRole('heading', { level: 1, name: 'Início' })).toBeVisible()
  await expect(page.getByText(/Bo[am] (dia|tarde|noite)/)).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Orçamento' })).toHaveCount(0)
  await nav.getByRole('button', { name: 'Mais' }).click()
  await expect(nav.getByRole('link', { name: 'Orçamento' })).toBeVisible()
  await expect(page.getByText('Para resolver')).toBeVisible({ timeout: 20000 })
  await page.waitForLoadState('networkidle'); await page.screenshot({ path: 'test-results/inicio.png' })
  await page.getByRole('link', { name: /Contas a pagar vencidas/ }).click()
  await expect(page).toHaveURL(/financeiro\?aba=pagar/)
  await page.goto('/estoque'); await page.waitForLoadState('networkidle'); await page.screenshot({ path: 'test-results/estoque.png' })
  await page.goto('/integracoes'); await expect(page.getByText('Open Finance (Pluggy)')).toBeVisible(); await expect(page.getByText('não ligado').first()).toBeVisible()
  await page.waitForLoadState('networkidle'); await page.screenshot({ path: 'test-results/integracoes.png' })
})
