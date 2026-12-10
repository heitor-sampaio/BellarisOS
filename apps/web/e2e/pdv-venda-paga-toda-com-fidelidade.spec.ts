import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { abrirVendaNoPdv, euVendi } from './apoio/vender'

/**
 * As vendas da 84ª simulação (2026-12-10), pela regra fidelidade:PD-03: "o preço
 * vendido não muda… o que foi pago com pontos ou voucher aparece à parte" e "Pago
 * todo com pontos, o lançamento é de R$ 0,00, sem forma de pagamento".
 *
 * - D2: a Nova venda paga toda com os pontos não deixava vender sem escolher a
 *   forma; escolhido o Pix, o lançamento ficava "Pix R$ 0,00".
 * - D1: a comanda da venda de produto paga com os pontos dizia o item em dobro
 *   ("R$ 240,00 / pontos −R$ 120,00 / Total R$ 120,00").
 */

test.describe.configure({ mode: 'serial', timeout: 120_000 })

const marca = Date.now().toString(36)
const db = () => banco()
const n = (v: unknown) => Number(v)
let rede: OutraRede | null = null
let balcao: MembroDeTeste | null = null
let slug = ''
let serum = ''

async function como<T>(m: MembroDeTeste, browser: Browser, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(120_000)
  rede = await criarOutraRede(`pvf${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const p = await db().from('products')
    .insert({ tenant_id: rede.tenantId, name: `${PREFIXO} Sérum F ${marca}`, unit: 'un', uso: 'REVENDA', sale_price: 120 })
    .select('id').single<{ id: string }>()
  expect(p.error).toBeNull()
  serum = p.data!.id
  expect((await db().rpc('estoque_entrada', {
    p_produto: serum, p_unidade: rede.branchId, p_quantidade: 5, p_custo: 40, p_observacao: 'e2e', p_lote: null, p_validade: null, p_autor: 'e2e',
  })).error).toBeNull()
  // O ponto vale R$ 1,00 e paga até 100% da venda.
  expect((await db().from('loyalty_configs').upsert({
    tenant_id: rede.tenantId, enabled: true, earn_mode: 'POR_REAL', points_per_real: 1,
    redeem_points_value: 1, redeem_min_points: 0, redeem_max_pct: 100, pontua_venda_de_produto: true,
  }, { onConflict: 'tenant_id' })).error).toBeNull()
  balcao = await criarMembro(`pvfb${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Balcão',
    permissoes: [{ modulo: 'clients', nivel: 'VIEW' }, { modulo: 'cashier', nivel: 'MANAGE' }],
  })
})
test.afterAll(async () => {
  await balcao?.limpar()
  await rede?.limpar()
})

test('D2 e D1 da 84ª: o produto pago todo com pontos se vende sem forma, e a comanda diz R$ 120,00, os pontos e R$ 0,00', async ({ browser }) => {
  const cliente = await rede!.criarCliente('Toda Pontos')
  expect((await db().rpc('ajustar_pontos', {
    p_tenant: rede!.tenantId, p_cliente: cliente, p_unidade: rede!.branchId, p_pontos: 120, p_motivo: 'saldo do teste', p_ator: 'e2e',
  })).error).toBeNull()
  await como(balcao!, browser, async p => {
    const venda = await abrirVendaNoPdv(p, `/${slug}`, cliente)
    const aba = venda.getByRole('button', { name: 'Produto' })
    if (await aba.count()) await aba.click()
    await venda.getByLabel('Produto', { exact: true }).selectOption(serum)
    const fid = venda.locator('[data-pontos-da-venda]')
    await fid.getByLabel('Pontos a usar').fill('120')
    await expect(fid).toContainText('120,00')
    await euVendi(venda)
    // Nada a cobrar: a venda sai sem escolher a forma.
    const vender = venda.getByRole('button', { name: /^Vender por R\$\s0,00$/ })
    await expect(vender).toBeEnabled()
    await vender.click()
    await expect(venda).toBeHidden()
  })
  const vendaId = (await db().from('product_sales').select('id').eq('client_id', cliente).single<{ id: string }>()).data!.id
  const { data: tx } = await db().from('financial_transactions').select('amount, loyalty_discount, is_paid, payment_method').eq('product_sale_id', vendaId)
  expect((tx ?? []).map(t => ({ amount: n(t.amount), fidelidade: n(t.loyalty_discount), pago: t.is_paid, forma: t.payment_method })))
    .toEqual([{ amount: 0, fidelidade: 120, pago: true, forma: null }])

  const comanda = (await db().from('comandas').select('id').eq('product_sale_id', vendaId).single<{ id: string }>()).data!.id
  await como(balcao!, browser, async p => {
    await p.goto(`/${slug}/pdv?ver=PAGAS&comanda=${comanda}`)
    const detalhe = p.locator('[data-comanda-aberta]')
    await expect(detalhe.locator('.pdv-linha-da-comanda')).toContainText('120,00')
    await expect(detalhe.locator('.pdv-linha-da-comanda')).not.toContainText('240,00')
    await expect(detalhe.locator('[data-desconto-da-comanda="pontos"]')).toContainText('120,00')
    await expect(detalhe.locator('[data-total-da-comanda]')).toContainText('0,00')
    await expect(detalhe.locator('[data-total-da-comanda]')).not.toContainText('120,00')
  })
})
