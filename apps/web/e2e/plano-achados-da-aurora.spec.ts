import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { chamarAcao } from './apoio/acao-direta'

/**
 * Os achados do plano na montagem da Clínica Aurora (01/12):
 * - Item 8: o "Salvar plano" dizia "Plano salvo." com a action recusando (a
 *   sessão sem procedimento do "Nova sessão"): nada gravado, e o verde embaixo
 *   do botão. Desde a R78 (o Heitor, 02/12: "O ideal é que sempre salve
 *   automaticamente a qualquer mudança, em ambos os casos, assim evita que a
 *   profisisonal perca um plano só pq nao clicou em salvar.") o plano grava
 *   sozinho, sem o botão: a sessão sem procedimento espera, a tela diz o que
 *   falta, e "Salvo" só com o que gravou.
 * - Item 2: o recebimento do plano agendava a sessão num horário que já passou.
 *   A regra (o Heitor, 25/11: "recusa, não dá pra agendar no passado"; todo
 *   caminho que agenda, no servidor) recusa, antes do dinheiro.
 *
 * Numa rede [e2e] própria.
 */

test.describe.configure({ mode: 'serial' })

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null

async function como<T>(browser: Browser, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: dona!.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(150_000)
  rede = await criarOutraRede(`aur${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  dona = await criarMembro(`aurd${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
})

test.afterAll(async () => {
  if (rede) {
    const { data: pls } = await db().from('treatment_plans').select('id').eq('branch_id', rede.branchId)
    const ids = (pls ?? []).map(p => p.id as string)
    if (ids.length) {
      const { data: s } = await db().from('treatment_plan_sessions').select('id').in('plan_id', ids)
      const sess = (s ?? []).map(x => x.id as string)
      if (sess.length) await db().from('treatment_plan_session_procedures').delete().in('session_id', sess)
      await db().from('treatment_plan_sessions').delete().in('plan_id', ids)
      await db().from('domain_events').delete().in('entidade_id', ids)
      await db().from('treatment_plans').delete().in('id', ids)
    }
  }
  await dona?.limpar()
  await rede?.limpar()
})

test('item 8: a sessão sem procedimento não se grava, a tela diz o que falta e não diz "Salvo"', async ({ browser }) => {
  const cliente = await rede!.criarCliente('Plano recusado')
  await como(browser, async p => {
    await p.goto(`/admin/clients/${cliente}?aba=planejamento`)
    await p.getByRole('button', { name: 'Novo plano' }).click()
    await p.getByRole('button', { name: 'Nova sessão' }).click()
    await expect(p.getByText('está sem procedimento')).toBeVisible()
    await expect(p.locator('[data-gravacao-do-plano="salvo"]')).toHaveCount(0)
  })
  const { data } = await db().from('treatment_plans').select('id').eq('client_id', cliente)
  expect(data ?? [], 'nada gravado').toHaveLength(0)
})

test('item 2: o recebimento do plano recusa a sessão no horário que já passou, sem dinheiro nem agendamento', async ({ browser }) => {
  test.setTimeout(150_000)
  const cliente = await rede!.criarCliente('Plano no passado')
  const { data: pl, error } = await db().from('treatment_plans').insert({
    branch_id: rede!.branchId, professional_id: rede!.professionalId, client_id: cliente,
    status: 'PROPOSED', name: `${PREFIXO} Plano no passado ${marca}`,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const { data: sessao } = await db().from('treatment_plan_sessions').insert({ plan_id: pl!.id, sort_order: 0 }).select('id').single<{ id: string }>()
  expect((await db().from('treatment_plan_session_procedures').insert({ session_id: sessao!.id, procedure_id: rede!.procedureId, price: 300 })).error).toBeNull()

  const ontem = new Date(Date.now() - 86_400_000)
  ontem.setUTCMinutes(0, 0, 0)
  const resposta = await como(browser, async p => {
    await p.goto('/admin/pdv')
    await chamarAcao(p, 'actions/treatment-plans.ts', 'aceitarPlano', `/admin/planejamentos/${pl!.id}`, [pl!.id])
    return chamarAcao(p, 'actions/treatment-plans.ts', 'checkoutTreatmentPlan', '/admin/pdv', [
      pl!.id, { forma: 'AVISTA', metodo: 'PIX' },
      [{ planSessionId: sessao!.id, scheduledAt: ontem.toISOString(), professionalId: rede!.professionalId, branchId: rede!.branchId }],
      '', null, null,
    ])
  })
  expect(resposta!.texto).toMatch(/já passou\. Escolha a partir de/)
  const { data: dinheiro } = await db().from('financial_transactions').select('id').eq('treatment_plan_id', pl!.id)
  expect(dinheiro ?? [], 'sem dinheiro').toHaveLength(0)
  const { data: ags } = await db().from('appointments').select('id').eq('treatment_plan_id', pl!.id)
  expect(ags ?? [], 'sem agendamento').toHaveLength(0)
})
