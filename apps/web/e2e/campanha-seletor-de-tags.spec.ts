import { test, expect, type Page, type Browser } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * J-21 (2026-10-30): no público da campanha, o Esc não fechava o seletor de
 * tags, e o fundo invisível que fecha o painel engolia o clique no "Próximo"
 * (o primeiro clique só fechava o painel). O seletor é o `PickerCompacto`,
 * o mesmo de toda barra de filtros.
 *
 * Desde 18/12 as tags do público se escolhem em Públicos (o Heitor: "criar esses
 * publicos personalizados para os disparos"): a mesma prova, na tela nova.
 *
 * Rede `[e2e]` própria, membro com Marketing em Gerenciar.
 */

const marca = Date.now().toString(36)
let f: { outra: OutraRede; membro: MembroDeTeste } | null = null

test.beforeAll(async () => {
  const outra = await criarOutraRede(`cst${marca}`)
  expect((await banco().from('tags').insert({ tenant_id: outra.tenantId, nome: `VIP ${marca}` })).error).toBeNull()
  f = {
    outra,
    // A campanha é configuração da rede toda: só a Admin da rede a monta (o
    // Heitor, 18/11: "Configuração da rede toda só pela conta admin").
    membro: await criarMembro(`cst${marca}`, { tenant: outra.tenantId, rotulo: 'Marketing', donoDaRede: true, permissoes: [] }),
  }
})
test.afterAll(async () => {
  if (!f) return
  await f.membro.limpar()
  await f.outra.limpar()
})

async function comoMembro(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: f!.membro.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test('o Esc fecha o seletor de tags, e com ele aberto o "Salvar" vale no primeiro clique', async ({ browser }) => {
  const nome = `[e2e] público ${marca}`
  await comoMembro(browser, async page => {
    await page.goto('/admin/notificacoes/publicos/novo')
    await page.getByLabel('Nome do público').fill(nome)
    await page.getByRole('button', { name: 'Regra', exact: true }).click()
    await page.getByLabel('Dado').selectOption({ label: 'Tags' })
    await expect(page.getByTestId('alcance-da-campanha')).toBeVisible()

    const painel = page.locator('[data-painel-picker]')
    const escolher = page.getByRole('button', { name: 'Escolher', exact: true })
    await escolher.click()
    await expect(painel).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(painel, 'o Esc fecha o painel').toHaveCount(0)
    await expect(page.getByLabel('Nome do público'), 'e só ele: a tela continua').toHaveValue(nome)

    await escolher.click()
    await painel.getByRole('button', { name: `VIP ${marca}` }).click()
    await expect(painel).toBeVisible()
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.locator('[data-publico]'), 'o primeiro clique já salva').toContainText(`Tags: tem todas: VIP ${marca}`)
  })
})
