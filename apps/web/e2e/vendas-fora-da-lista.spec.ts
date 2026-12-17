import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { abrirVendaNoPdv, oQueVender } from './apoio/vender'

/**
 * Vendas e Financeiro, o que o Heitor mandou corrigir fora da lista da
 * Conferência 2, etapa 4 (17/12, "Corrigir"):
 * - a "Nova venda" abre SEM o tipo escolhido, para a pessoa escolher — abria
 *   sempre em "Procedimento pré-pago", mesmo para vender produto;
 * - o Resumo do Financeiro tem os mesmos nomes na unidade e na rede ("Receita
 *   bruta" e "Lucro líquido"); a unidade dizia "Receita Bruta" e "Lucro
 *   Líquido", a rede "Receita total" e "Resultado líquido".
 */

const marca = Date.now().toString(36)
let rede: OutraRede | null = null
let quem: MembroDeTeste | null = null
let slug = ''

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`vfl${marca}`)
  expect((await banco().from('procedures').update({ price: 200 }).eq('id', rede.procedureId)).error).toBeNull()
  slug = (await banco().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  quem = await criarMembro(`vflq${marca}`, {
    tenant: rede.tenantId, branchId: null, rotulo: 'PDV e Financeiro',
    permissoes: [{ modulo: 'clients', nivel: 'VIEW' }, { modulo: 'cashier', nivel: 'MANAGE' }, { modulo: 'financial', nivel: 'VIEW' }],
  })
})
test.afterAll(async () => { await quem?.limpar(); await rede?.limpar() })

test('a Nova venda abre sem o tipo escolhido; escolhido, o formulário dele aparece', async ({ browser }) => {
  const cliente = await rede!.criarCliente(`Sem tipo ${marca}`)
  await como(browser, async p => {
    const venda = await abrirVendaNoPdv(p, `/${slug}`, cliente)
    await expect(venda.locator('[data-o-que-vender-sem-escolha]')).toHaveText('O que vender?')
    await expect(venda.locator('.seg-desktop [aria-pressed="true"]'), 'nenhum tipo escolhido').toHaveCount(0)
    await expect(venda.getByLabel('Procedimento', { exact: true }), 'sem o formulário do pré-pago').toHaveCount(0)
    await expect(venda.getByRole('button', { name: /^Vender por/ })).toHaveCount(0)

    await oQueVender(venda, 'Procedimento pré-pago')
    await expect(venda.getByLabel('Procedimento', { exact: true })).toBeVisible()
    await expect(venda.locator('[data-o-que-vender-sem-escolha]')).toHaveCount(0)
  })
})

test('o Resumo do Financeiro diz "Receita bruta" e "Lucro líquido" na unidade e na rede', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto(`/${slug}/financeiro`)
    await expect(p.locator('[data-kpi="receita"]')).toContainText('Receita bruta', { timeout: 20_000 })
    await expect(p.locator('[data-kpi="lucro"]')).toContainText('Lucro líquido')

    await p.goto('/admin/financeiro')
    await expect(p.locator('[data-kpi="receita"]')).toContainText('Receita bruta', { timeout: 20_000 })
    await expect(p.locator('[data-kpi="resultado"]')).toContainText('Lucro líquido')
    await expect(p.getByText('Resultado líquido')).toHaveCount(0)
    await expect(p.getByText('Receita total')).toHaveCount(0)
  })
})
