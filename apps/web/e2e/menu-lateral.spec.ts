import { test, expect, type Page } from '@playwright/test'

/**
 * As categorias do menu lateral se recolhem pelo título
 * (components/shared/secao-do-menu.tsx).
 *
 * O menu tinha crescido a ponto de rolar; cada categoria agora recolhe e
 * expande. O que o teste prende:
 * - fechar esconde os itens, e o fechado sobrevive à recarga;
 * - na categoria fechada, a página em que se está continua à mostra;
 * - no celular, abrir ou fechar uma categoria NÃO fecha a barra (o <nav>
 *   fecha a barra a cada clique, que é o jeito de o item navegar).
 */

const menu = (page: Page) => page.locator('aside.main-sidebar nav')
const titulo = (page: Page, nome: string) => menu(page).getByRole('button', { name: nome, exact: true })
// Os itens são LINKS (A2 da 5ª simulação): dá para abrir em nova aba.
const item = (page: Page, nome: string) => menu(page).getByRole('link', { name: nome, exact: true })

test('fechar a categoria esconde os itens, sobrevive à recarga e deixa a página aberta à mostra', async ({ page }) => {
  await page.goto('/admin/dashboard')
  await expect(titulo(page, 'Comercial')).toHaveAttribute('aria-expanded', 'true')
  await expect(item(page, 'Inbox')).toBeVisible()
  await expect(item(page, 'Oportunidades')).toBeVisible()

  await titulo(page, 'Comercial').click()
  await expect(titulo(page, 'Comercial')).toHaveAttribute('aria-expanded', 'false')
  await expect(item(page, 'Inbox')).toHaveCount(0)
  await expect(item(page, 'Oportunidades')).toHaveCount(0)
  // As outras categorias não mudam.
  await expect(item(page, 'Agenda')).toBeVisible()

  await page.reload()
  await expect(titulo(page, 'Comercial')).toHaveAttribute('aria-expanded', 'false')
  await expect(item(page, 'Inbox')).toHaveCount(0)

  // Com a categoria fechada, a página aberta continua no menu — e só ela.
  await page.goto('/admin/oportunidades')
  await expect(item(page, 'Oportunidades')).toBeVisible()
  await expect(item(page, 'Inbox')).toHaveCount(0)

  await titulo(page, 'Comercial').click()
  await expect(titulo(page, 'Comercial')).toHaveAttribute('aria-expanded', 'true')
  await expect(item(page, 'Inbox')).toBeVisible()
})

test('os itens do menu são links de verdade: abrem em nova aba e navegam no clique (A2)', async ({ page }) => {
  await page.goto('/admin/dashboard')
  await expect(item(page, 'Agenda')).toHaveAttribute('href', '/admin/agenda')
  await expect(item(page, 'Dashboard')).toHaveAttribute('aria-current', 'page')
  await item(page, 'Agenda').click()
  await expect(page).toHaveURL(/\/admin\/agenda/)
})

// A2 da 46ª (princípio 3): o clique no item da tela aberta era engolido — a troca feita em outra aba não
// aparecia. Agora relê a tela pelo servidor, sem recarregar a página.
test('o item da tela aberta relê a tela pelo servidor, sem recarregar a página', async ({ page }) => {
  await page.goto('/admin/dashboard')
  await expect(item(page, 'Dashboard')).toHaveAttribute('aria-current', 'page')
  await page.evaluate(() => { (window as unknown as { __semRecarga?: boolean }).__semRecarga = true })
  const releu = page.waitForRequest(r => r.headers()['rsc'] === '1' && new URL(r.url()).pathname === '/admin/dashboard')
  await item(page, 'Dashboard').click()
  await releu
  expect(await page.evaluate(() => (window as unknown as { __semRecarga?: boolean }).__semRecarga), 'a página não recarregou').toBe(true)
  await expect(page).toHaveURL(/\/admin\/dashboard$/)
})

test.describe('no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('abrir ou fechar uma categoria não fecha a barra', async ({ page }) => {
    await page.goto('/admin/dashboard')
    await page.getByRole('button', { name: 'Abrir menu' }).click()
    await expect(page.locator('aside.main-sidebar.sidebar-open')).toBeVisible()

    await titulo(page, 'Comercial').click()
    await expect(titulo(page, 'Comercial')).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('aside.main-sidebar.sidebar-open'), 'a barra continua aberta').toBeVisible()

    await titulo(page, 'Comercial').click()
    await expect(item(page, 'Inbox')).toBeVisible()
  })
})
