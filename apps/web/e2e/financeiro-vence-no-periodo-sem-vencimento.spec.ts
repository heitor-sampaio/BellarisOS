import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * R105 (o Heitor, 10/12, na página de perguntas): "A nota separa o sem
 * vencimento (a proposta)". O "Vence no período" somava o a receber sem
 * vencimento (contado pelo dia em que foi criado, FN-09), e a nota dizia
 * "Vence no período: R$ 250,00" com a única linha do mês "Sem vencimento".
 *
 * Numa rede `[e2e]` própria: R$ 100 vencendo hoje e R$ 250 sem vencimento,
 * criado agora. A nota, nos dois Financeiros: "Vence no período: R$ 100,00 ·
 * sem vencimento: R$ 250,00"; o em aberto segue R$ 350.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null
let slug = ''

async function como(browser: Browser, quem: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`vs${marca}`)
  const b = db()
  expect((await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await b.from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  dona = await criarMembro(`vsd${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  const cliente = await rede.criarCliente('Sem vencimento')
  for (const [valor, vence] of [[100, `${hoje()}T15:00:00Z`], [250, null]] as const) {
    const { error } = await b.from('financial_transactions').insert({
      branch_id: rede.branchId, client_id: cliente, type: 'INCOME', category: 'Atendimento',
      description: `[e2e] a receber ${valor} ${marca}`, amount: valor, payment_method: 'PIX',
      is_paid: false, due_date: vence, created_by: 'e2e',
    })
    expect(error, `a receber ${valor}`).toBeNull()
  }
})

test.afterAll(async () => {
  if (rede) await db().from('financial_transactions').delete().eq('branch_id', rede.branchId)
  await dona?.limpar(); await rede?.limpar()
})

test('R105: a nota do A receber separa o sem vencimento, na unidade e na rede', async ({ browser }) => {
  await como(browser, dona!, async p => {
    for (const tela of [`/${slug}/financeiro?period=month`, '/admin/financeiro?period=month']) {
      await p.goto(tela)
      const cartao = p.locator('[data-kpi="a-receber"]')
      await expect(cartao, tela).toContainText(/Vence no período:\s*R\$\s*100,00\s*·\s*sem vencimento:\s*R\$\s*250,00/)
      await expect(cartao, tela).toContainText(/R\$\s*350,00/)
    }
  })
})
