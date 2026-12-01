import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { responderAnamnese } from './apoio/anamnese'

/**
 * Item 5 da montagem da Clínica Aurora (01/12): no atendimento, "Adicionar
 * insumo" → "Máscara" dizia "Nenhum insumo com “Máscara”. O que falta se
 * cadastra em Estoque." com a máscara já na lista do procedimento. A lista tem
 * uma linha por produto, e a busca não a oferece de novo; a mensagem diz que
 * ela já está na lista (princípio 3).
 *
 * Numa rede [e2e] própria.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null
let slug = ''
let mascara = ''

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: dona!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(150_000)
  rede = await criarOutraRede(`ijl${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  dona = await criarMembro(`ijld${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  mascara = await rede.criarProduto('Máscara calmante', 10)
  expect((await db().from('procedure_products').insert({ procedure_id: rede.procedureId, product_id: mascara, quantity: 1, unit_cost: 0 })).error).toBeNull()
})

test.afterAll(async () => {
  await dona?.limpar(); await rede?.limpar()
})

test('buscar o insumo que já está na lista diz que ele está lá, não manda cadastrar', async ({ browser }) => {
  const cliente = await rede!.criarCliente('Hidratacao')
  await responderAnamnese(cliente, rede!.tenantId)
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede!.branchId, client_id: cliente, procedure_id: rede!.procedureId, professional_id: rede!.professionalId,
    status: 'IN_PROGRESS', source: 'INTERNAL', duration_min: 30, price: 0,
    scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 20 * 60_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  await como(browser, async p => {
    await p.goto(`/${slug}/agenda/${data!.id}`)
    await expect(p.locator(`[data-insumo="${mascara}"]`).first()).toBeVisible()
    await p.getByRole('button', { name: 'Adicionar insumo' }).first().click()
    await p.getByPlaceholder('Buscar produto…').fill('Máscara')
    const vazio = p.locator('[data-busca-de-insumo-vazia]')
    await expect(vazio).toContainText(`“${PREFIXO} Máscara calmante ${'ijl' + marca}” já está na lista.`)
    await expect(vazio).not.toContainText('Nenhum insumo com')
  })
})
