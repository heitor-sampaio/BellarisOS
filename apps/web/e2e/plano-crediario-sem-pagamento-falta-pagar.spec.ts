import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * PL-20 (o Heitor, 17/12, fora da lista: "Corrigir"; a fala de 18/11: "Uma
 * coisa só foi vendida se foi paga."): o plano vendido no crediário, sem
 * nenhuma parcela paga, é "Falta pagar" em Tratamentos. Era "Em andamento":
 * contava o lançamento da parcela em aberto como recebido. Paga a primeira
 * parcela, vira "Em andamento". O passo 3 ("Contrato e pagamento") segue a mesma
 * régua: nada pago é "Falta receber"; a primeira paga, "Recebido em parte".
 *
 * Numa rede [e2e] própria, com um membro que tem o Atendimento em Gerenciar.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let slug = ''
let membro: MembroDeTeste | null = null

async function como(m: MembroDeTeste, browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`plcr${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  membro = await criarMembro(`plcm${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Atende', atendeEm: [rede.branchId],
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'atendimento', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }],
  })
})

test.afterAll(async () => {
  if (rede) {
    await db().from('financial_transactions').delete().eq('branch_id', rede.branchId)
    await db().from('treatment_plans').delete().eq('branch_id', rede.branchId)
  }
  await membro?.limpar()
  await rede?.limpar()
})

test('o plano no crediário sem parcela paga é "Falta pagar"; paga a primeira, "Em andamento"', async ({ browser }) => {
  const { planId, clientId } = await rede!.criarPlanoProposto('Cr', { semTermo: true })
  expect((await db().from('treatment_plans').update({ status: 'ACCEPTED', aceito_em: new Date().toISOString() }).eq('id', planId)).error).toBeNull()

  // O crediário: as parcelas lançadas, nenhuma paga.
  const daqui = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10)
  const { data: parcelas, error } = await db().from('financial_transactions').insert([1, 2].map(n => ({
    branch_id: rede!.branchId, client_id: clientId, treatment_plan_id: planId, type: 'INCOME', category: 'Serviços',
    description: `${PREFIXO} parcela ${n}/2 ${marca}`, amount: 100, is_paid: false, due_date: daqui(30 * n),
    parcela_numero: n, parcela_total: 2, created_by: 'e2e',
  }))).select('id, parcela_numero')
  expect(error).toBeNull()

  const doPlano = (p: Page) => p.locator(`[data-plano-da-lista][href$="/${planId}"]`)
  await como(membro!, browser, async p => {
    await p.goto(`/${slug}/planejamentos`)
    const filtro = p.getByLabel('Filtrar por situação do plano')
    await filtro.selectOption({ label: 'Falta pagar' })
    await expect(doPlano(p), 'sem parcela paga, o plano falta pagar').toHaveCount(1)
    await expect(doPlano(p)).toContainText('Falta pagar')
    await filtro.selectOption({ label: 'Em andamento' })
    await expect(doPlano(p), 'e não está em andamento').toHaveCount(0)

    // O passo 3 com a mesma régua: nada pago é "Falta receber", e a comanda já saiu do PDV.
    await p.goto(`/${slug}/planejamentos/${planId}`)
    const pagamento = p.locator('[data-passos-do-plano] [data-passo="pagamento"]')
    await expect(pagamento).toContainText('Falta receber')
    await expect(pagamento).not.toContainText('Recebido em parte')
    await expect(pagamento.locator('[data-plano-falta-receber]')).toHaveCount(0)
  })

  const primeira = (parcelas as { id: string; parcela_numero: number }[]).find(x => x.parcela_numero === 1)!
  expect((await db().from('financial_transactions').update({ is_paid: true, payment_method: 'PIX', paid_at: new Date().toISOString() }).eq('id', primeira.id)).error).toBeNull()

  await como(membro!, browser, async p => {
    await p.goto(`/${slug}/planejamentos`)
    await p.getByLabel('Filtrar por situação do plano').selectOption({ label: 'Em andamento' })
    await expect(doPlano(p), 'paga a primeira parcela, o plano está em andamento').toHaveCount(1)

    await p.goto(`/${slug}/planejamentos/${planId}`)
    await expect(p.locator('[data-passos-do-plano] [data-passo="pagamento"]')).toContainText('Recebido em parte')
  })
})
