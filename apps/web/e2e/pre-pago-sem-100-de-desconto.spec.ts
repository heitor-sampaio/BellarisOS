import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { oQueVender } from './apoio/vender'

/**
 * R127 (o Heitor, 18/12): "Dar presente é só pelo \"Conceder crédito\": o
 * pré-pago recusa 100% de desconto". Até aqui o pré-pago com 100% de desconto
 * passava e gravava um pagamento de R$ 0,00 (o achado da R118-2).
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let balcao: MembroDeTeste | null = null
let slug = ''

async function como(m: MembroDeTeste, browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

const vendasDa = async (cliente: string) =>
  (await db().from('procedure_sales').select('id, desconto').eq('tenant_id', rede!.tenantId).eq('client_id', cliente)).data ?? []

test.beforeAll(async () => {
  rede = await criarOutraRede(`ppcem${marca}`)
  expect((await db().from('procedures').update({ price: 200 }).eq('id', rede.procedureId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  balcao = await criarMembro(`ppcemb${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Balcão',
    permissoes: [{ modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'cashier', nivel: 'MANAGE' }],
  })
})
test.afterAll(async () => {
  if (!rede) return
  const b = db()
  const { data: vendas } = await b.from('procedure_sales').select('id').eq('tenant_id', rede.tenantId)
  const ids = (vendas ?? []).map(v => v.id as string)
  if (ids.length) {
    await b.from('financial_transactions').update({ procedure_sale_id: null }).in('procedure_sale_id', ids)
    await b.from('commission_lines').update({ procedure_sale_id: null }).in('procedure_sale_id', ids)
    await b.from('procedure_sales').delete().in('id', ids)
  }
  await balcao?.limpar()
  await rede.limpar()
})

test('a tela recusa o pré-pago com 100% de desconto e desliga o Vender; 99% segue valendo', async ({ browser }) => {
  const cliente = await rede!.criarCliente(`Presente ${marca}`)
  await como(balcao!, browser, async p => {
    await p.goto(`/${slug}/pdv?nova=1&cliente=${cliente}`)
    const venda = p.getByRole('region', { name: 'Vender' })
    await oQueVender(venda, 'Procedimento pré-pago')
    await venda.getByLabel('Procedimento', { exact: true }).selectOption(rede!.procedureId)
    const campo = venda.locator('[data-campo-desconto]')
    await campo.locator('.seg-desktop').getByRole('button', { name: '%', exact: true }).click()
    await campo.getByLabel('Desconto', { exact: true }).fill('100')
    await expect(campo.getByRole('alert')).toContainText('Conceder crédito')
    await expect(venda.getByRole('button', { name: /^Vender por/ })).toBeDisabled()

    await campo.getByLabel('Desconto', { exact: true }).fill('99')
    await expect(campo.getByRole('alert')).toHaveCount(0)
    // O desconto menor que a venda vale: a conta dele aparece, e o "Vender" passa a cobrar o resto.
    await expect(campo.getByTestId('conta-do-desconto')).toContainText(/fica\s*R\$\s2,00/)
    await expect(venda.getByRole('button', { name: /^Vender por R\$\s2,00/ })).toBeVisible()
  })
})

test('a action recusa o pré-pago que sairia de graça pelo desconto, em % e em R$, sem gravar nada', async ({ browser }) => {
  const cliente = await rede!.criarCliente(`Cortesia ${marca}`)
  await como(balcao!, browser, async p => {
    const vender = (desconto: unknown) => chamarAcao(p, 'actions/pre-pago.ts', 'venderProcedimento', `/${slug}/pdv`, [
      cliente, rede!.procedureId, rede!.branchId, 1, null, { forma: 'AVISTA', metodo: 'PIX' }, desconto, null, null,
    ])
    const cem = await vender({ tipo: 'PERCENTUAL', valor: 100 })
    expect(cem.texto).toContain('Conceder crédito')
    const inteiro = await vender({ tipo: 'VALOR', valor: 200 })
    expect(inteiro.texto).toContain('Conceder crédito')
    expect(await vendasDa(cliente), 'nada gravado').toHaveLength(0)

    // Controle: o desconto menor que a venda passa, pela mesma chamada.
    const quase = await vender({ tipo: 'VALOR', valor: 150 })
    expect(quase.texto).toContain('saleId')
    const vendas = await vendasDa(cliente)
    expect(vendas).toHaveLength(1)
    expect(Number(vendas[0]!.desconto)).toBe(150)
  })
})
