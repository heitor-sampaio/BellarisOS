import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * D1 da 72ª simulação (2026-12-08), a Auditoria (plataforma AD-23: "O filtro
 * de unidade é pela unidade da GRAVAÇÃO"; AD-02).
 *
 * Na rede Saputá, o plano da C02 foi vendido em Cassilândia e a sessão 1 ligada
 * a um agendamento em Chapadão do Céu, numa gravação só dela (depois do
 * "Agendou"). Sem filtro, a linha "Editou a sessão do plano de tratamento" saía
 * em Chapadão (a unidade do agendamento, D3 da 71ª); no filtro de Chapadão ela
 * sumia (o banco só trazia as linhas gravadas com Chapadão, e a sessão é gravada
 * com a unidade do plano), e no de Cassilândia também (lida, e descartada por
 * ser de Chapadão). Fica no filtro de Chapadão, e só nele.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let dona: MembroDeTeste
let chapadao = ''
let plano = ''
let agendamento = ''

test.beforeAll(async () => {
  rede = await criarOutraRede(`aud72${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  const { data: b, error } = await db().from('branches')
    .insert({ tenant_id: rede.tenantId, name: `[e2e] Chapadão ${marca}`, slug: `e2e-aud72-${marca}` }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  chapadao = b!.id
  dona = await criarMembro(`aud72d${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })

  const cliente = await rede.criarCliente('Plano entre unidades')
  const pl = await db().from('treatment_plans').insert({
    branch_id: rede.branchId, professional_id: rede.professionalId, client_id: cliente, status: 'ACCEPTED', name: `${PREFIXO} Plano ${marca}`,
  }).select('id').single<{ id: string }>()
  expect(pl.error).toBeNull()
  plano = pl.data!.id
  const s = await db().from('treatment_plan_sessions').insert({ plan_id: plano, sort_order: 0 }).select('id').single<{ id: string }>()
  expect(s.error).toBeNull()
  const ag = await db().from('appointments').insert({
    branch_id: chapadao, client_id: cliente, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    scheduled_at: new Date(Date.now() + 86_400_000).toISOString(), duration_min: 30, price: 0, status: 'SCHEDULED', source: 'INTERNAL',
  }).select('id').single<{ id: string }>()
  expect(ag.error).toBeNull()
  agendamento = ag.data!.id
  // A ligação numa gravação só dela, como na tela (depois do "Agendou").
  expect((await db().from('treatment_plan_sessions').update({ appointment_id: agendamento }).eq('id', s.data!.id)).error).toBeNull()
})

test.afterAll(async () => {
  if (plano) {
    const { data: ss } = await db().from('treatment_plan_sessions').select('id').eq('plan_id', plano)
    const sessoes = (ss ?? []).map(x => x.id as string)
    if (sessoes.length) await db().from('treatment_plan_session_procedures').delete().in('session_id', sessoes)
    await db().from('treatment_plan_sessions').delete().eq('plan_id', plano)
    await db().from('treatment_plans').delete().eq('id', plano)
  }
  if (agendamento) await db().from('appointments').delete().eq('id', agendamento)
  await dona?.limpar()
  if (chapadao) await db().from('branches').delete().eq('id', chapadao)
  await rede?.limpar()
})

test('D1: a sessão do plano ligada ao agendamento de Chapadão aparece no filtro de Chapadão, e só nele', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: dona.estado, viewport: { width: 1440, height: 900 } })
  try {
    const p = await ctx.newPage()
    const linha = () => p.locator('[data-linha-da-auditoria]', { hasText: /Editou a sessão do plano de tratamento/ })
    await p.goto(`/admin/auditoria?unidade=${chapadao}`)
    await expect(p.getByLabel('Unidade')).toHaveValue(chapadao)
    await expect(linha().first()).toBeVisible()
    await p.goto(`/admin/auditoria?unidade=${rede.branchId}`)
    await expect(p.getByLabel('Unidade')).toHaveValue(rede.branchId)
    await expect(p.locator('[data-linha-da-auditoria]').first()).toBeVisible()
    await expect(linha()).toHaveCount(0)
  } finally { await ctx.close() }
})
