import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * A5 da 68ª (atendimento ES-17: o mínimo vale em embalagens; princípio 7).
 * Digitar 50 (ml) e 4 (un) no "Estoque mínimo" do cadastro deixou o ácido
 * "Abaixo do mín.": o campo não dizia a unidade. O rótulo diz a embalagem
 * escolhida, e muda com ela.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let estoque: MembroDeTeste | null = null
test.describe.configure({ timeout: 120_000 })

async function como(browser: Browser, quem: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`em68${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  estoque = await criarMembro(`em68z${marca}`, { tenant: rede.tenantId, rotulo: 'Zenaide', permissoes: [{ modulo: 'stock', nivel: 'MANAGE' }] })
})

test.afterAll(async () => { await estoque?.limpar(); await rede?.limpar() })

test('o "Estoque mínimo" do Novo produto diz a embalagem em que o número vale', async ({ browser }) => {
  await como(browser, estoque!, async p => {
    await p.goto('/admin/estoque')
    await p.getByRole('button', { name: /Novo produto/ }).first().click()
    const janela = p.locator('dialog[open]')
    await janela.getByLabel('Embalagem *').selectOption('frasco')
    await expect(janela.getByLabel('Estoque mínimo (frascos)')).toBeVisible()
    await janela.getByLabel('Embalagem *').selectOption('cx')
    await expect(janela.getByLabel('Estoque mínimo (cx)')).toBeVisible()
  })
})
