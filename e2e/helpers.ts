import { expect, type Page } from '@playwright/test'
export const A = { email: process.env.E2E_USER_A_EMAIL!, password: process.env.E2E_USER_A_PASSWORD! }
export const B = { email: process.env.E2E_USER_B_EMAIL!, password: process.env.E2E_USER_B_PASSWORD! }
export const RUN = Date.now().toString(36)
export async function login(page: Page, u: { email: string; password: string }) {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill(u.email)
  await page.getByLabel('Senha').fill(u.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).not.toHaveURL(/entrar/)
}
