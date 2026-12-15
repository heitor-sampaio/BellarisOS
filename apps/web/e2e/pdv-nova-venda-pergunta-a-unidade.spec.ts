import { test, expect, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * O BOTÃO "Nova venda" do PDV da rede pergunta a unidade (Conferência 2, etapa
 * 4, 2026-12-15; comissoes:CV-14, vendas-financeiro:VD-03: "o PDV da rede sem
 * unidade escolhida pergunta antes de tudo 'Em qual unidade é a venda?', sem
 * nenhuma já escolhida"). Só a venda que chegava da busca e do inbox
 * perguntava; o botão levava a unidade em que a tela abriu sozinha, e a venda
 * ia calada para a primeira da lista.
 */

const marca = Date.now().toString(36)
let rede: OutraRede | null = null
let balcao: MembroDeTeste | null = null
let outra = ''

test.beforeAll(async () => {
  rede = await criarOutraRede(`pnvu${marca}`)
  const { data, error } = await banco().from('branches')
    .insert({ tenant_id: rede.tenantId, name: `Segunda ${marca}`, slug: `e2e-pnvu2-${marca}` }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  outra = data!.id
  balcao = await criarMembro(`pnvub${marca}`, {
    tenant: rede.tenantId, branchId: null, rotulo: 'Balcão da rede',
    permissoes: [{ modulo: 'clients', nivel: 'VIEW' }, { modulo: 'cashier', nivel: 'MANAGE' }],
  })
})
test.afterAll(async () => { await balcao?.limpar(); await rede?.limpar() })

const pergunta = (p: Page) => p.getByRole('region', { name: 'Vender' }).locator('[data-unidade-da-venda]')

test('sem unidade escolhida, o botão pergunta em qual; mudar de aba ou cancelar não escolhe por ela', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: balcao!.estado })
  try {
    const p = await ctx.newPage()
    await p.goto('/admin/pdv')
    await p.getByRole('link', { name: 'Nova venda' }).click()
    await expect(pergunta(p)).toContainText('Em qual unidade é a venda?')
    await expect(pergunta(p).locator('.pdv-linha'), 'as duas unidades, nenhuma escolhida').toHaveCount(2)
    await expect(p.getByLabel('Cliente da venda')).toHaveCount(0)

    await p.getByRole('link', { name: 'Cancelar a venda' }).click()
    await expect(p.getByRole('region', { name: 'Vender' })).toHaveCount(0)
    await p.getByRole('link', { name: 'Fechadas hoje' }).click()
    await expect(p).toHaveURL(/ver=PAGAS/)
    await p.getByRole('link', { name: 'Nova venda' }).click()
    await expect(pergunta(p)).toContainText('Em qual unidade é a venda?')

    await pergunta(p).getByRole('button', { name: `Segunda ${marca}` }).click()
    await expect(p).toHaveURL(new RegExp(`unidade=${outra}`))
    await expect(p.getByLabel('Cliente da venda')).toBeVisible()
  } finally { await ctx.close() }
})

test('com a unidade escolhida no seletor, o botão não pergunta de novo', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: balcao!.estado })
  try {
    const p = await ctx.newPage()
    await p.goto('/admin/pdv')
    await p.locator('.seg-desktop').getByRole('button', { name: `Segunda ${marca}` }).click()
    await expect(p).toHaveURL(new RegExp(`unidade=${outra}`))
    await p.getByRole('link', { name: 'Nova venda' }).click()
    await expect(p.getByLabel('Cliente da venda')).toBeVisible()
    await expect(pergunta(p)).toHaveCount(0)
    await expect(p).toHaveURL(new RegExp(`unidade=${outra}`))
  } finally { await ctx.close() }
})
