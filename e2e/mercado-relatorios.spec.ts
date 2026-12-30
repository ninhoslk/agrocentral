import { expect, test } from '@playwright/test'
import { A, login } from './helpers'

test('mercado mundial mostra números com fonte, data e tipo do dado', async ({ page }) => {
  await login(page, A)
  await page.goto('/mercado?aba=mundo')
  await expect(page.getByText(/Fonte: USDA/)).toBeVisible()
  await expect(page.getByText('Estoque sobre consumo').first()).toBeVisible()
  await expect(page.getByText('Projetado').first()).toBeVisible()
  await page.waitForTimeout(400); await page.screenshot({ path: 'test-results/mercado-mundo.png', fullPage: true })
  for (const c of ['Milho', 'Trigo', 'Algodão', 'Café', 'Açúcar']) { await page.getByRole('button', { name: c, exact: true }).click(); await expect(page.getByText(/Fonte: USDA/)).toBeVisible(); await expect(page.getByText(/NaN|undefined|Infinity/)).toHaveCount(0) }
  await page.goto('/mercado?aba=exportacao&produto=soja')
  await expect(page.getByText(/Fonte: Comex Stat/)).toBeVisible()
  await expect(page.getByRole('cell', { name: 'China' })).toBeVisible()
  await page.waitForTimeout(400); await page.screenshot({ path: 'test-results/mercado-exportacao.png', fullPage: true })
  await page.goto('/mercado'); await expect(page.getByRole('button', { name: 'Atualizar câmbio' })).toBeVisible()
})
test('todos os relatórios abrem com dados reais e filtros funcionam', async ({ page }) => {
  await login(page, A)
  await page.goto('/relatorios')
  const sel = page.getByLabel('Relatório', { exact: true })
  await expect(sel).toBeVisible()
  const ids = await sel.locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))
  expect(ids.length).toBe(14)
  for (const id of ids) {
    await sel.selectOption(id)
    await expect(page.getByLabel('Carregando')).toHaveCount(0)
    await expect(page.getByRole('row').nth(1).or(page.getByText('Nada neste filtro')), id).toBeVisible()
    await expect(page.getByText(/NaN|undefined|Tentar novamente/), id).toHaveCount(0)
  }
  await sel.selectOption('despesas')
  const total = page.getByLabel('Totais').locator('strong').first()
  await expect(total).toHaveText(/R\$/)
  const all = await total.innerText()
  await page.getByLabel('Categoria').selectOption({ index: 1 })
  await expect(total).not.toHaveText(all)
  await page.getByLabel('Safra').selectOption({ index: 1 }); await expect(page).toHaveURL(/safra=/)
  await page.goto('/relatorios?r=safras'); await expect(page.getByLabel('Totais')).toBeVisible()
  await page.screenshot({ path: 'test-results/relatorios.png' })
})
test('celular: mercado e relatórios cabem na tela', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page, A)
  for (const u of ['/mercado', '/mercado?aba=mundo', '/mercado?aba=exportacao', '/mercado?aba=noticias', '/relatorios?r=safras', '/relatorios?r=despesas']) { await page.goto(u); await expect(page.getByLabel('Carregando')).toHaveCount(0); await page.waitForTimeout(500); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), u).toBeLessThanOrEqual(0) }
  await page.goto('/mercado?aba=mundo'); await expect(page.getByText(/Fonte: USDA/)).toBeVisible(); await page.waitForTimeout(400); await page.screenshot({ path: 'test-results/mercado-celular.png', fullPage: true })
})
