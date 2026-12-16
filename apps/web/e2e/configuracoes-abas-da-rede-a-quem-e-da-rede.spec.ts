import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Conferência 2, etapa 9 (16/12/2026), CU-09 ("Quem tem “A rede inteira” e entra pelo
 * portal da unidade chega a tudo o que só a rede tem: … as Configurações da unidade
 * mostram as abas da rede toda numa linha “Nas Configurações da rede: …”"): a linha só
 * aparecia à Admin da rede. Quem tem “A rede inteira” com o módulo da aba lê a aba em
 * /admin (CU-01), e não tinha como chegar a ela pelo portal da unidade.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let daRede: MembroDeTeste
let daUnidade: MembroDeTeste
let slug = ''

test.beforeAll(async () => {
  rede = await criarOutraRede(`abr${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const permissoes = [{ modulo: 'settings' as const, nivel: 'MANAGE' as const }, { modulo: 'clients' as const, nivel: 'MANAGE' as const }]
  daRede = await criarMembro(`abrr${marca}`, { tenant: rede.tenantId, rotulo: 'Rede', permissoes })
  daUnidade = await criarMembro(`abru${marca}`, { tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Unidade', permissoes })
})
test.afterAll(async () => { await daRede?.limpar(); await daUnidade?.limpar(); await rede?.limpar() })

test('quem tem "A rede inteira" sem ser a Admin da rede vê a linha das Configurações da rede; quem tem uma unidade, não', async ({ browser }) => {
  const abrir = async (m: MembroDeTeste, fn: (p: import('@playwright/test').Page) => Promise<void>) => {
    const ctx = await browser.newContext({ storageState: m.estado })
    try { const p = await ctx.newPage(); await p.goto(`/${slug}/settings?tab=unidade`); await fn(p) } finally { await ctx.close() }
  }
  await abrir(daRede, async p => {
    const linha = p.locator('[data-abas-da-rede]')
    await expect(linha).toBeVisible()
    await linha.getByRole('link', { name: 'Fidelidade' }).click()
    await expect(p).toHaveURL(/\/admin\/settings\?tab=fidelidade/)
    await expect(p.locator('[data-config-da-rede]')).toBeVisible()
  })
  await abrir(daUnidade, async p => {
    await expect(p.getByRole('heading', { name: 'Configurações' }).first()).toBeVisible()
    await expect(p.locator('[data-abas-da-rede]')).toHaveCount(0)
  })
})
