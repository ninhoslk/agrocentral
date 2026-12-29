import { expect, test, type Page } from '@playwright/test'
import { jsPDF } from 'jspdf'
import qrcode from 'qrcode-generator'
import { accessKey, boletoLine, cancelXml, cnpj, nfeXml, pixCode } from '../src/lib/fiscal/fixtures'
import { formatLine } from '../src/lib/fiscal/codes'
import { A, login } from './helpers'

const T = String(Date.now()).slice(-8), SUP = cnpj(`${T}0001`), num = Number(T.slice(-6)) + 1
const file = (name: string, body: string | Buffer, mimeType = 'text/xml') => ({ name, mimeType, buffer: Buffer.from(body) })
const pick = async (page: Page, files: ReturnType<typeof file>[]) => { await page.goto('/fiscal?importar=1'); await page.getByLabel('Escolher arquivos de nota').setInputFiles(files) }
const dmy = (s: string) => s.split('-').reverse().join('/')

function danfe(n: number, withText = true) {
  const d = new jsPDF({ unit: 'pt' }), key = accessKey({ cnpj: SUP, number: n }), line = boletoLine(123456, '2027-01-20'), pix = pixCode('1234.56')
  d.setFontSize(8)
  const t = (s: string, x: number, y: number) => d.text(s, x, y)
  t('RECEBEMOS DE FERTIL TESTE LTDA OS PRODUTOS CONSTANTES DA NOTA FISCAL', 30, 40); t('CHAVE DE ACESSO', 300, 80); t(key.replace(/(\d{4})/g, '$1 ').trim(), 300, 92)
  t('DATA DA EMISSÃO', 480, 130); t(dmy('2026-12-15'), 480, 142); t('FATURA / DUPLICATA', 30, 170); t('001', 30, 182); t(dmy('2027-01-20'), 60, 182); t('1.234,56', 130, 182); t('CÁLCULO DO IMPOSTO', 30, 205)
  t('VALOR TOTAL DOS PRODUTOS', 460, 220); t('1.234,56', 500, 232); t('VALOR TOTAL DA NOTA', 460, 250); t('1.234,56', 500, 262)
  t(formatLine(line), 30, 420)
  const q = qrcode(0, 'M'); q.addData(pix); q.make()
  const s = 170 / q.getModuleCount()
  for (let r = 0; r < q.getModuleCount(); r++) for (let c = 0; c < q.getModuleCount(); c++) if (q.isDark(r, c)) d.rect(350 + c * s, 480 + r * s, s, s, 'F')
  return { key, line, pdf: Buffer.from(d.output('arraybuffer')), withText }
}

test('XML: confere, evita duplicar, cria contas a pagar e dá entrada no estoque', async ({ page }) => {
  await login(page, A)
  const xml = nfeXml({ number: num, issuer: SUP }).replace('UREIA GRANULADA 45-00-00', `UREIA ${T}`)
  await pick(page, [file('nota.xml', xml)])
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel(/^Número/)).toHaveValue(String(num))
  await expect(dlg.getByLabel(/^Valor total/)).toHaveValue('30.300,00')
  await expect(dlg.getByLabel('Vencimento 2')).toHaveValue('2027-02-10')
  await expect(dlg.getByText(`UREIA ${T}`)).toBeVisible()
  await expect(dlg.getByLabel('Categoria').locator('option:checked')).toHaveText(/Fertilizantes/)
  await page.screenshot({ path: 'test-results/fiscal-conferir.png' })
  await dlg.getByLabel('Fazenda').selectOption({ index: 1 })
  await dlg.getByRole('button', { name: 'Salvar nota' }).click()
  await expect(page).toHaveURL(/\/fiscal\/[0-9a-f-]{36}/)
  await expect(page.getByText('Autorizada, conforme o protocolo do XML')).toBeVisible()
  await expect(page.getByText('Vence 10/01/2027')).toBeVisible(); await expect(page.getByText('Vence 10/02/2027')).toBeVisible()

  await page.getByRole('button', { name: 'Informar boleto ou Pix' }).first().click()
  await dlg.getByLabel(/^Cole a linha/).fill(formatLine(boletoLine(1515000, '2027-01-10', T.padStart(25, '7'))))
  await expect(dlg.getByText('Boleto de R$ 15.150,00, vence 10/01/2027')).toBeVisible()
  await dlg.getByRole('button', { name: 'Salvar cobrança' }).click(); await expect(dlg).toBeHidden()

  await page.getByRole('button', { name: 'Dar entrada no estoque' }).click()
  await dlg.getByLabel('Unidade').first().selectOption('kg')
  await expect(dlg.getByLabel('Quantidade').first()).toHaveValue('10000')
  await dlg.getByRole('button', { name: 'Dar entrada em 2' }).click()
  await expect(page.getByText('no estoque', { exact: true })).toHaveCount(2)
  await page.screenshot({ path: 'test-results/fiscal-nota.png', fullPage: true })

  await pick(page, [file('copia.xml', xml)])
  await expect(page.getByText(/já foi importada/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Salvar nota' })).toBeDisabled()
})

test('vários arquivos: importa em lote, junta PDF ao XML e aplica cancelamento', async ({ page }) => {
  await login(page, A)
  const a = num + 1, b = num + 2, kb = accessKey({ cnpj: SUP, number: b })
  await pick(page, [file('a.xml', nfeXml({ number: a, issuer: SUP })), file('b.xml', nfeXml({ number: b, issuer: SUP })), file('b.pdf', danfe(b).pdf, 'application/pdf'), file('canc.xml', cancelXml(kb)), file('ruim.xml', '<pedido/>')])
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByText('com PDF')).toBeVisible()
  await dlg.getByRole('button', { name: 'Importar 3' }).click()
  await expect(dlg.getByText('Nota marcada como cancelada')).toBeVisible()
  await expect(dlg.getByText('Importada', { exact: true })).toHaveCount(2)
  await expect(dlg.getByText(/não é de uma nota fiscal conhecida/)).toBeVisible()
  await dlg.getByRole('button', { name: 'Concluir' }).click()
  await page.getByLabel('Situação').selectOption('cancelada')
  await expect(page.getByText(`NF-e ${b}`).first()).toBeVisible()
})

test('PDF: lê chave, valores, boleto e QR do Pix', async ({ page }) => {
  await login(page, A)
  const d = danfe(num + 3)
  await pick(page, [file('danfe.pdf', d.pdf, 'application/pdf')])
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('Chave de acesso')).toHaveValue(d.key)
  await expect(dlg.getByLabel(/^Valor total/)).toHaveValue('1.234,56'); await expect(dlg.getByLabel(/^Emissão/)).toHaveValue('2026-12-15'); await expect(dlg.getByLabel('Vencimento 1')).toHaveValue('2027-01-20')
  await expect(dlg.getByText('Boleto de R$ 1.234,56, vence 20/01/2027')).toBeVisible()
  await expect(dlg.getByText('Pix de R$ 1.234,56')).toBeVisible()
})

test('foto: leitura de imagem no aparelho', async ({ page }) => {
  await login(page, A)
  const key = accessKey({ cnpj: SUP, number: num + 4 }), p2 = await page.context().newPage()
  await p2.setViewportSize({ width: 1300, height: 700 })
  await p2.setContent(`<body style="font:26px Arial;padding:30px"><p>RECEBEMOS DE FERTIL TESTE LTDA OS PRODUTOS</p><p>CHAVE DE ACESSO</p><p>${key.replace(/(\d{4})/g, '$1 ')}</p><p>${formatLine(boletoLine(123456, '2027-01-20'))}</p></body>`)
  const png = await p2.screenshot(); await p2.close()
  await pick(page, [file('foto.png', png, 'image/png')])
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('Chave de acesso')).toHaveValue(key, { timeout: 45_000 })
  await expect(dlg.getByText('Boleto de R$ 1.234,56, vence 20/01/2027')).toBeVisible()
})

test('fiscal: livro caixa, tributos e emissão carregam', async ({ page }) => {
  await login(page, A)
  for (const [aba, txt] of [['livro', 'Receitas recebidas'], ['tributos', 'Destacados nas compras'], ['emissao', 'A emissão de notas está desligada']]) { await page.goto(`/fiscal?aba=${aba}`); await expect(page.getByText(txt)).toBeVisible(); await page.waitForLoadState('networkidle'); await page.screenshot({ path: `test-results/fiscal-${aba}.png` }) }
  await page.setViewportSize({ width: 390, height: 844 })
  for (const aba of ['', 'livro', 'tributos', 'emissao']) { await page.goto(`/fiscal?aba=${aba || 'notas'}`); await page.waitForLoadState('networkidle'); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), aba).toBe(true) }
  await page.screenshot({ path: 'test-results/fiscal-celular.png' })
})
