import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * O plano com menos unidades do que a rede usa (R111-7, R120 e R122, o
 * Heitor, 17/12):
 * - R122-1: "A equipe inteira fica parada até a escolha": a Admin da rede cai
 *   na tela da escolha; o resto da equipe, no aviso.
 * - R111-7 e R120-1: "precisa escolher qual manter, as outras são deletadas,
 *   com cuidado de não apagar nada alem dos acessos", e deletar é DESATIVAR.
 *
 * Numa rede [e2e] própria: a segunda unidade ativa e um retrato de 1 unidade
 * (o plano que o sistema trocou, ou o fim do teste com plano menor).
 */
const marca = Date.now().toString(36)
const db = () => banco()

let outra: OutraRede
let dono: MembroDeTeste
let colega: MembroDeTeste
let segunda = ''
let plano = ''

test.beforeAll(async () => {
  test.setTimeout(240_000)
  outra = await criarOutraRede(`pme${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', outra.tenantId)).error).toBeNull()
  dono = await criarMembro(`pmed${marca}`, { tenant: outra.tenantId, donoDaRede: true, permissoes: [] })
  colega = await criarMembro(`pmec${marca}`, { tenant: outra.tenantId, branchId: outra.branchId, rotulo: 'Agenda', permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }] })
  const b = await db().from('branches').insert({ tenant_id: outra.tenantId, name: `[e2e] Segunda ${marca}`, slug: `e2e-pme2-${marca}`, is_active: true })
    .select('id').single<{ id: string }>()
  expect(b.error).toBeNull()
  segunda = b.data!.id
  const p = await db().from('platform_plans').insert({ nome: `[e2e] Uma unidade ${marca}`, valor_centavos: 0 }).select('id').single<{ id: string }>()
  expect(p.error).toBeNull()
  plano = p.data!.id
  // O retrato com 1 unidade, gravado antes da primeira tela (o cache da rede nasce com ele).
  const recursos = { funcionalidades: ['agenda'], limites: { unidades: 1, membros: null, whatsapp: null } }
  expect((await db().from('tenant_subscriptions').upsert({ tenant_id: outra.tenantId, plan_id: plano, valor_centavos: 0, recursos }, { onConflict: 'tenant_id' })).error).toBeNull()
})

test.afterAll(async () => {
  const falhas: string[] = []
  if (outra) {
    for (const t of ['platform_audit_log', 'tenant_subscriptions'] as const) {
      const { error } = await db().from(t).delete().eq('tenant_id', outra.tenantId)
      if (error) falhas.push(`${t}: ${error.message}`)
    }
  }
  if (segunda) await db().from('branches').delete().eq('id', segunda)
  for (const m of [colega, dono]) if (m) await m.limpar()
  if (outra) await outra.limpar()
  if (plano) await db().from('platform_plans').delete().eq('id', plano)
  expect(falhas).toEqual([])
})

async function comSessao(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.describe.serial('o plano com menos unidades do que a rede usa', () => {
  test('o resto da equipe fica atrás do aviso, sem PDV, agenda nem inbox', async ({ browser }) => {
    await comSessao(browser, colega.estado, async p => {
      await p.goto(colega.destino)
      await expect(p).toHaveURL(/\/escolha-do-plano$/)
      await expect(p.getByText('A Admin da rede precisa escolher o que fica no plano.')).toBeVisible()
      await expect(p.locator('[data-escolha-do-plano]')).toHaveCount(0)
    })
  })

  test('a Admin da rede escolhe o que fica; o resto é desativado, nada se apaga, e a equipe volta', async ({ browser }) => {
    await comSessao(browser, dono.estado, async p => {
      await p.goto('/admin/dashboard')
      await expect(p).toHaveURL(/\/escolha-do-plano$/)
      await expect(p.getByRole('heading', { name: 'Escolha o que fica no plano' })).toBeVisible()
      // As duas ficam marcadas: o "Confirmar" espera a escolha que faz caber.
      await expect(p.getByRole('button', { name: 'Confirmar' })).toBeDisabled()
      await p.locator(`[data-fica="${segunda}"]`).uncheck()
      await p.getByRole('button', { name: 'Confirmar' }).click()
      await expect(p).not.toHaveURL(/\/escolha-do-plano/, { timeout: 30_000 })
    })
    const unidade = await db().from('branches').select('is_active').eq('id', segunda).single<{ is_active: boolean }>()
    expect(unidade.data?.is_active).toBe(false)
    const { data: registro } = await db().from('platform_audit_log').select('kind, dados').eq('tenant_id', outra.tenantId).eq('kind', 'assinatura.escolha_do_plano')
    expect(registro).toHaveLength(1)
    expect((registro![0]!.dados as { saiu: { unidades: string[] } }).saiu.unidades).toEqual([`[e2e] Segunda ${marca}`])

    await comSessao(browser, colega.estado, async p => {
      await p.goto(colega.destino)
      await expect(p).not.toHaveURL(/\/escolha-do-plano/)
    })
  })
})
