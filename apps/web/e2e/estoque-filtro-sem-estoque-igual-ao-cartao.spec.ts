import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * ES-20 (princípio 3): "'Sem estoque' é o produto sem saldo positivo no
 * recorte (...), uma conta de produtos igual no Estoque, nos Relatórios e no
 * dashboard".
 *
 * A Conferência 2 (11/12, AT10) achou, no Estoque da rede em "Todas as
 * unidades", o cartão "SEM ESTOQUE 0 produtos sem saldo em nenhuma unidade" e
 * o filtro "Sem estoque" listando o Creme — 0 un na Paulista e 2 un na outra
 * unidade, saldo positivo no recorte. O cartão contava o produto sem saldo em
 * NENHUMA unidade (`contarSituacoes`); o filtro listava o sem saldo em
 * QUALQUER uma.
 *
 * Numa rede [e2e] própria, com duas unidades: o Hidratante zerado na principal
 * e com 4 no Batel; a Luva sem saldo em lugar nenhum.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null

async function comoDona(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: dona!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`efs${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  const b = await db().from('branches').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} Batel ${marca}`, slug: `e2e-efs-batel-${marca}` })
    .select('id').single<{ id: string }>()
  expect(b.error).toBeNull()
  const ps = await db().from('products').insert([
    { tenant_id: rede.tenantId, name: `${PREFIXO} Hidratante ${marca}`, unit: 'un' },
    { tenant_id: rede.tenantId, name: `${PREFIXO} Luva ${marca}`, unit: 'un' },
  ]).select('id, name')
  expect(ps.error).toBeNull()
  const hidratante = ps.data!.find(p => (p.name as string).includes('Hidratante'))!.id as string
  expect((await db().from('branch_product_stock').insert([
    { product_id: hidratante, branch_id: rede.branchId, current_stock: 0, min_stock: 0 },
    { product_id: hidratante, branch_id: b.data!.id, current_stock: 4, min_stock: 0 },
  ])).error).toBeNull()
  dona = await criarMembro(`efsd${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
})

test.afterAll(async () => {
  await dona?.limpar(); await rede?.limpar()
})

test('em "Todas as unidades", o filtro "Sem estoque" lista os produtos que o cartão conta — não o que tem saldo em outra unidade', async ({ browser }) => {
  await comoDona(browser, async p => {
    await p.goto('/admin/estoque')
    const sem = p.locator('.card', { hasText: 'SEM ESTOQUE' }).first()
    await expect(sem).toContainText('produtos sem saldo em nenhuma unidade', { timeout: 20_000 })
    await expect(sem).toContainText('1')

    await p.locator('select.filtro-select').filter({ has: p.locator('option[value="zero"]') }).selectOption('zero')
    await expect(p.getByRole('row').filter({ hasText: `${PREFIXO} Luva ${marca}` }).first()).toBeVisible()
    await expect(p.getByRole('row').filter({ hasText: `${PREFIXO} Hidratante ${marca}` }),
      'o Hidratante tem 4 no Batel: tem saldo no recorte').toHaveCount(0)
  })
})
