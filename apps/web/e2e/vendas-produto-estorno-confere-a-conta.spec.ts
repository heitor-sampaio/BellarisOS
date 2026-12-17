import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * EX-05 (catálogo de Vendas e Financeiro, princípio 4; conferência das regras
 * sem teste, 17/12): "Confirmar vale por aquela conta: se os valores mudaram no
 * meio, é recusado." O cancelamento do pacote, o do pré-pago, a devolução de
 * parte e o crédito interno já mandavam ao banco o valor que a janela mostrou;
 * o estorno da venda de produto, não. A janela dizia "A venda inteira:
 * R$ 200,00", uma devolução de parte acontecia noutra aba, e confirmar
 * estornava o que tinha sobrado, sem avisar.
 *
 * Numa rede [e2e] própria.
 */

test.describe.configure({ mode: 'serial' })

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let caixa: MembroDeTeste | null = null
let slug = ''
let cliente = ''
let serum = ''
const nomeSerum = `${PREFIXO} Sérum conta ${marca}`

async function como<T>(browser: Browser, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: caixa!.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(120_000)
  rede = await criarOutraRede(`vec${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  cliente = await rede.criarCliente('Conta')
  const p = await db().from('products').insert({ tenant_id: rede.tenantId, name: nomeSerum, unit: 'un', uso: 'REVENDA', sale_price: 100 })
    .select('id').single<{ id: string }>()
  expect(p.error).toBeNull()
  serum = p.data!.id
  expect((await db().rpc('estoque_entrada', {
    p_produto: serum, p_unidade: rede.branchId, p_quantidade: 5, p_custo: 40, p_observacao: 'e2e', p_lote: null, p_validade: null, p_autor: 'e2e',
  })).error).toBeNull()
  caixa = await criarMembro(`vec${marca}`, {
    tenant: rede.tenantId, rotulo: 'Caixa',
    permissoes: [{ modulo: 'cashier', nivel: 'MANAGE' }, { modulo: 'financial', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }],
  })
})

test.afterAll(async () => {
  await caixa?.limpar()
  await rede?.limpar()
})

test('EX-05: a venda mudou com a janela do estorno aberta, e confirmar é recusado sem estornar nada', async ({ browser }) => {
  test.setTimeout(150_000)
  await como(browser, async p => {
    await p.goto(`/${slug}/clients/${cliente}`)
    const vendeu = await chamarAcao(p, 'actions/produtos.ts', 'venderProduto', `/${slug}/pdv`,
      [cliente, [{ produtoId: serum, quantidade: 2 }], rede!.branchId, null, { forma: 'AVISTA', metodo: 'PIX' }, null, null, { vendedorId: caixa!.userId }])
    expect(vendeu.texto, 'vender').toContain('"vendaId"')
    const { data: venda } = await db().from('product_sales').select('id').eq('tenant_id', rede!.tenantId)
      .order('created_at', { ascending: false }).limit(1).single<{ id: string }>()
    const { data: item } = await db().from('product_sale_items').select('id').eq('sale_id', venda!.id).single<{ id: string }>()

    await p.goto(`/${slug}/financeiro?aba=movimentacoes`)
    await p.locator('tr', { hasText: nomeSerum }).filter({ has: p.getByTitle('Estornar') }).first().getByTitle('Estornar').click()
    const janela = p.getByRole('dialog', { name: 'Estornar esta venda de produto?' })
    await expect(janela.locator('[data-venda-do-estorno]')).toContainText(/A venda inteira: R\$\s200,00/)

    // Com a janela aberta, um sérum volta por estorno parcial (outra aba).
    const outra = await p.context().newPage()
    await outra.goto(`/${slug}/financeiro`)
    const dev = await chamarAcao(outra, 'actions/devolucao-de-produto.ts', 'devolverParteDaVenda', `/${slug}/financeiro`, [venda!.id, {
      itens: [{ item: item!.id, quantidade: 1 }], voltou: true, motivo: 'EX-05', destino: 'ESTORNO', esperado: 100, estorno: 'PARCIAL',
    }])
    expect(dev.texto, 'a devolução de parte').toContain('"devolver":100')
    await outra.close()

    await janela.getByRole('radio', { name: /Sim, voltou ao estoque/ }).check()
    await janela.getByLabel('Motivo do estorno *').fill('Desistiu')
    await janela.getByRole('button', { name: 'Confirmar estorno' }).click()
    await expect(p.getByText(/mud(ou|aram) desde que a janela abriu/)).toBeVisible()

    const { data: depois } = await db().from('product_sales').select('estornada_em').eq('id', venda!.id).single()
    expect(depois!.estornada_em, 'a venda não foi estornada').toBeNull()
    const { data: estornos } = await db().from('financial_transactions').select('amount')
      .eq('branch_id', rede!.branchId).eq('category', 'Estorno')
    expect((estornos ?? []).reduce((s, t) => s + Number(t.amount), 0), 'só o estorno parcial da devolução').toBe(100)
  })
})

test('EX-05: com a conta que a janela mostrou, o estorno da venda passa', async ({ browser }) => {
  test.setTimeout(120_000)
  await como(browser, async p => {
    await p.goto(`/${slug}/financeiro?aba=movimentacoes`)
    await p.locator('tr', { hasText: nomeSerum }).filter({ has: p.getByTitle('Estornar') }).first().getByTitle('Estornar').click()
    const janela = p.getByRole('dialog', { name: 'Estornar esta venda de produto?' })
    await expect(janela.locator('[data-venda-do-estorno]')).toContainText(/A venda inteira: R\$\s100,00/)
    await janela.getByRole('radio', { name: /Sim, voltou ao estoque/ }).check()
    await janela.getByLabel('Motivo do estorno *').fill('Desistiu do resto')
    await janela.getByRole('button', { name: 'Confirmar estorno' }).click()
    await expect(janela).toBeHidden()
    const { data: venda } = await db().from('product_sales').select('estornada_em').eq('tenant_id', rede!.tenantId).single()
    expect(venda!.estornada_em, 'a venda foi estornada').not.toBeNull()
  })
})
