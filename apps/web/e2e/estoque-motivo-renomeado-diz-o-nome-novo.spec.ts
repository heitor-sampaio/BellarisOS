import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * O motivo de perda renomeado diz o nome NOVO (o Heitor, 17/12, fora da lista:
 * "Corrigir"). A perda registrada com "Quebrou" seguia "Quebrou" no Histórico
 * do produto e nas Movimentações do período depois de o motivo virar "Quebrou
 * no transporte". O movimento guarda o id do motivo: vale o nome de hoje.
 *
 * Numa rede [e2e] própria, com um membro que tem o Estoque em Gerenciar e a
 * aba Estoque dos Relatórios.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let slug = ''
let quem: MembroDeTeste | null = null
let produto = ''
const nomeDoProduto = `${PREFIXO} Ampola mr ${marca}`
const antes = `${PREFIXO} Quebrou ${marca}`
const depois = `${PREFIXO} Quebrou no transporte ${marca}`

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem!.estado, viewport: { width: 1440, height: 900 } })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  rede = await criarOutraRede(`emr${marca}`)
  const b = db()
  expect((await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await b.from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const { data, error } = await b.from('products')
    .insert({ tenant_id: rede.tenantId, name: nomeDoProduto, unit: 'un', cost_price: 30, uso: 'INSUMO', min_stock: 0 })
    .select('id').single<{ id: string }>()
  expect(error).toBeNull()
  produto = data!.id
  expect((await b.rpc('estoque_entrada', {
    p_produto: produto, p_unidade: rede.branchId, p_quantidade: 5, p_custo: 30, p_observacao: 'e2e',
    p_lote: null, p_validade: null, p_autor: 'e2e',
  })).error).toBeNull()
  quem = await criarMembro(`emrm${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Estoque',
    permissoes: [{ modulo: 'stock', nivel: 'MANAGE' }, { modulo: 'reports', nivel: 'VIEW' }],
  })
  expect((await b.from('role_report_tabs').insert({ tenant_id: rede.tenantId, role_id: quem.roleId, tab: 'estoque' })).error).toBeNull()

  // O motivo da rede, a perda com ele e, depois, o motivo renomeado.
  const { data: motivo, error: eMotivo } = await b.from('estoque_motivos_de_perda')
    .insert({ tenant_id: rede.tenantId, nome: antes, created_by: 'e2e' }).select('id').single<{ id: string }>()
  expect(eMotivo).toBeNull()
  expect((await b.rpc('estoque_perda_em', {
    p_produto: produto, p_unidade: rede.branchId, p_lote: null, p_quantidade: 1, p_em_consumo: false,
    p_motivo: antes, p_observacao: null, p_autor: quem.userId,
  })).error).toBeNull()
  const { data: mov } = await b.from('stock_movements').select('motivo_da_perda_id').eq('product_id', produto).eq('type', 'LOSS')
    .single<{ motivo_da_perda_id: string | null }>()
  expect(mov?.motivo_da_perda_id, 'a perda guarda o id do motivo').toBe(motivo!.id)
  expect((await b.from('estoque_motivos_de_perda').update({ nome: depois }).eq('id', motivo!.id)).error).toBeNull()
})

test.afterAll(async () => {
  if (produto) {
    for (const t of ['product_batches', 'stock_movements', 'branch_product_stock']) await db().from(t).delete().eq('product_id', produto)
    await db().from('domain_events').delete().eq('entidade_id', produto)
    await db().from('products').delete().eq('id', produto)
  }
  if (rede) await db().from('estoque_motivos_de_perda').delete().eq('tenant_id', rede.tenantId).like('nome', `${PREFIXO}%`)
  if (quem) await db().from('role_report_tabs').delete().eq('role_id', quem.roleId)
  await quem?.limpar(); await rede?.limpar()
})

test('o Histórico do produto e as Movimentações dizem o nome novo do motivo', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto(`/${slug}/estoque`)
    await p.getByRole('row').filter({ hasText: nomeDoProduto }).first().getByTitle('Gerenciar estoque').click()
    const modal = p.locator('dialog[open]').filter({ hasText: 'Gerenciar estoque' })
    await modal.getByRole('button', { name: 'Histórico' }).click()
    await expect(modal.getByText(depois)).toBeVisible()
    await expect(modal.getByText(antes, { exact: true }), 'o nome de antes não aparece').toHaveCount(0)

    await p.goto(`/${slug}/reports?tab=estoque&period=today`)
    const perda = p.locator('[data-movimentos-do-estoque] tr[data-movimento="PERDA"]').filter({ hasText: nomeDoProduto })
    await expect(perda).toContainText(`Perda: ${depois}`)
  })
})
