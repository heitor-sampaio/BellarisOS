import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * D1 da 77ª simulação (2026-12-09), a Auditoria (plataforma AD-21: "Criou a aba de
 * relatório (aba) do cargo X").
 *
 * Na rede Castanheira, a dona pôs a aba Agenda no cargo "Relatórios", salvou, tirou e
 * salvou. A Auditoria disse "Criou a aba de relatório Agenda" e "Apagou a aba de
 * relatório Agenda", sem o cargo: o gatilho de `role_report_tabs` guardava só a aba, e
 * a leitura procurava o cargo pela linha da aba, que já não existe. Com o `role_id`
 * guardado, as duas dizem o cargo.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let dona: MembroDeTeste
let cargo = ''
const rotulo = `${PREFIXO} Relatórios ${marca}`

test.beforeAll(async () => {
  rede = await criarOutraRede(`aud77${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  dona = await criarMembro(`aud77d${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  const c = await db().from('tenant_roles').insert({ tenant_id: rede.tenantId, key: `E2E_AUD77_${marca}`.toUpperCase(), label: rotulo })
    .select('id').single<{ id: string }>()
  expect(c.error).toBeNull()
  cargo = c.data!.id
  // Duas gravações, como na tela: pôr a aba e salvar; tirar e salvar.
  expect((await db().from('role_report_tabs').insert({ tenant_id: rede.tenantId, role_id: cargo, tab: 'agenda' })).error).toBeNull()
  expect((await db().from('role_report_tabs').delete().eq('role_id', cargo).eq('tab', 'agenda')).error).toBeNull()
})

test.afterAll(async () => {
  if (cargo) await db().from('tenant_roles').delete().eq('id', cargo)
  await dona?.limpar()
  await rede?.limpar()
})

test('D1: pôr e tirar a aba de relatório de um cargo diz o cargo na Auditoria, mesmo com a aba já apagada', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: dona.estado, viewport: { width: 1440, height: 900 } })
  try {
    const p = await ctx.newPage()
    await p.goto('/admin/auditoria')
    await expect(p.locator('[data-linha-da-auditoria]', { hasText: `Criou a aba de relatório Agenda do cargo ${rotulo}` }).first()).toBeVisible()
    await expect(p.locator('[data-linha-da-auditoria]', { hasText: `Apagou a aba de relatório Agenda do cargo ${rotulo}` }).first()).toBeVisible()
  } finally { await ctx.close() }
})
