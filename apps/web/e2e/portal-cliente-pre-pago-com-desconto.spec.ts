import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { clienteComSessao, type ClienteDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * AG-56 (o Heitor, 17/12, fora da lista: "Corrigir"): o Financeiro e o
 * Histórico do app mostravam o valor cobrado do pré-pago (R$ 180,00), mas não
 * o desconto (R$ 20,00). A venda guarda o desconto nela, e o texto só saía no
 * lançamento que levava o motivo: sem motivo, nada. Agora sai no primeiro
 * lançamento da venda, como no atendimento recebido no PDV.
 */

const marca = `ppd${Date.now().toString(36)}`
const db = () => banco()
let rede: OutraRede | null = null
let slug = ''
let cliente: ClienteDeTeste | null = null

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: cliente!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  rede = await criarOutraRede(marca)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  cliente = await clienteComSessao(`c${marca}`, { id: rede.branchId, slug }, { tenant: rede.tenantId })

  // O pré-pago de 2 sessões: R$ 200 de tabela, R$ 20 de desconto, R$ 180 cobrados — sem motivo.
  const { data: venda, error } = await db().from('procedure_sales').insert({
    tenant_id: rede.tenantId, branch_id: rede.branchId, client_id: cliente.clientId, procedure_id: rede.procedureId,
    quantity: 2, preco_unitario_tabela: 100, preco_tabela: 200, desconto: 20, price: 180,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  expect((await db().from('procedure_sale_units').insert([1, 2].map(n => ({ sale_id: venda!.id, numero: n, preco: 90 })))).error).toBeNull()
  expect((await db().from('financial_transactions').insert({
    branch_id: rede.branchId, client_id: cliente.clientId, procedure_sale_id: venda!.id, type: 'INCOME', category: 'Serviços',
    description: `${PREFIXO} Pré-pago ${marca}`, amount: 180, is_paid: true, paid_at: new Date().toISOString(),
    payment_method: 'PIX', created_by: 'e2e',
  })).error).toBeNull()
})

test.afterAll(async () => {
  if (rede) {
    await db().from('financial_transactions').delete().eq('branch_id', rede.branchId)
    await db().from('procedure_sales').delete().eq('branch_id', rede.branchId)
  }
  await cliente?.limpar(); await rede?.limpar()
})

test('o Financeiro e o Histórico do app dizem o desconto do pré-pago sem motivo', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto(`/${slug}/cliente/financeiro`)
    await expect(p.locator('[data-desconto-do-lancamento]')).toHaveText(/Desconto R\$\s20,00/)

    await p.goto(`/${slug}/cliente/historico`)
    await p.getByRole('button', { name: /Pagamentos/ }).click()
    const pagamento = p.locator('[data-pagamento]', { hasText: /R\$\s180,00/ })
    await expect(pagamento.locator('[data-desconto-do-lancamento]')).toHaveText(/Desconto R\$\s20,00/)
  })
})
