import { expect, test } from '@playwright/test'
import { A, login, RUN } from './helpers'
const csv = (s: string) => ({ name: `aegro-${RUN}.csv`, mimeType: 'text/csv', buffer: Buffer.from(s) })

test('arquivo: prévia aponta erros, grava só o válido e não duplica na segunda vez', async ({ page }) => {
  await login(page, A)
  const file = csv(`Produto;Categoria;Unidade;Quantidade;Custo unitário\nMAP ${RUN};Fertilizantes;kg;1.500,5;3,20\nÓleo ${RUN};Lubrificante;L;40;25\nQuebrado ${RUN};Peças;un;muitos;1\n`)
  for (const round of [1, 2]) {
    await page.goto('/importar')
    await page.getByRole('button', { name: /Importar de um arquivo/ }).click()
    await page.getByLabel('O que tem no arquivo').selectOption('estoque')
    await page.getByLabel('Escolher arquivo').setInputFiles(file)
    await expect(page.getByLabel(/^Quantidade/)).toHaveValue('3')
    await page.getByRole('button', { name: 'Conferir' }).click()
    await expect(page.getByText('"muitos" não foi entendido')).toBeVisible()
    await expect(page.getByText('Já existe', { exact: true })).toHaveCount(round === 1 ? 0 : 2)
    if (round === 1) await page.screenshot({ path: 'test-results/importar-previa.png' })
    await page.getByRole('button', { name: 'Gravar 2 linha(s)' }).click()
    await expect(page.getByText(round === 1 ? '2 novo(s)' : '2 já existia(m)')).toBeVisible()
  }
  await page.goto('/estoque'); await expect(page.getByRole('row', { name: new RegExp(`MAP ${RUN}`) })).toContainText('1.500,5 kg')
})
test('chave inválida do Aegro recebe a resposta real do Aegro', async ({ page }) => {
  await login(page, A)
  await page.goto('/importar')
  await page.getByRole('button', { name: /pela chave/ }).click()
  await page.getByLabel(/^Chave de API/).fill('chave-errada-de-teste-000')
  await page.getByRole('button', { name: 'Conectar' }).click()
  await expect(page.getByText(/O Aegro (recusou a chave|respondeu)/)).toBeVisible()
})
test('fluxo pela chave: lê, mostra a prévia e grava (respostas do Aegro simuladas neste teste)', async ({ page }) => {
  const seen: string[] = []
  await page.route('**/functions/v1/aegro-import', async (r) => {
    const b = r.request().postDataJSON() as { action: string; entity: string }; seen.push(b.entity ?? b.action)
    const rows: Record<string, unknown[]> = { contatos: [{ external_id: `company::${RUN}`, label: 'x', data: { name: `Aegro Fornecedor ${RUN}`, kind: 'fornecedor' } }], talhoes: [{ external_id: `glebe::${RUN}`, label: 'x', data: { name: `Gleba ${RUN}`, area_ha: 12.5 } }], safras: [{ external_id: `crop::${RUN}`, label: 'x', data: { name: `Safra ${RUN}`, crop: 'milho', start_date: '2025-02-01', end_date: '2025-07-01', fields: [{ external_id: `glebe::${RUN}`, name: `Gleba ${RUN}`, area_ha: 12 }] } }], colheitas: [{ external_id: `harvest::${RUN}`, label: 'Colheita', data: { season_external_id: `crop::${RUN}`, field_external_id: `glebe::${RUN}`, date: '2025-06-20', quantity: 72000, unit: 'kg' } }] }
    await r.fulfill({ json: b.action === 'test' ? { farm: { key: 'f', name: 'Fazenda no Aegro', area_ha: 100 } } : { rows: rows[b.entity] ?? [], page: 1, pages: 1, total: 1 }, headers: { 'access-control-allow-origin': '*' } })
  })
  await login(page, A)
  await page.goto('/importar')
  await page.getByRole('button', { name: /pela chave/ }).click()
  await page.getByLabel(/^Chave de API/).fill('chave-simulada-000000')
  await page.getByRole('button', { name: 'Conectar' }).click()
  await expect(page.getByText('Fazenda no Aegro')).toBeVisible()
  await page.getByLabel(/^Fazenda de destino/).selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Ler e conferir' }).click()
  await page.getByRole('button', { name: 'Gravar 4 linha(s)' }).click({ timeout: 20000 })
  await expect(page.getByText('Importação terminada')).toBeVisible()
  await expect(page.getByText('1 novo(s)')).toHaveCount(4)
  expect(seen.indexOf('talhoes')).toBeLessThan(seen.indexOf('colheitas'))
  await page.goto('/safras'); await page.getByRole('tab', { name: 'Todas' }).click()
  await expect(page.getByText(`Safra ${RUN}`)).toBeVisible()
})
