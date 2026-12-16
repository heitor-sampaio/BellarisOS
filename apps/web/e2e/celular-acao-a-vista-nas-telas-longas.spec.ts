import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Conferência 2, etapa 9 (16/12/2026), o desenho:
 * - XT-05 ("a ação que fecha o trabalho de uma tela longa fica à vista (a barra presa
 *   no rodapé)"): no celular, o botão final do Novo cliente, do Novo lançamento, da
 *   Nova unidade e dos Cargos só aparecia rolando até o fim.
 * - XT-01 ("todo seletor tem uma altura só … e o campo de busca de uma barra de
 *   filtros"): a busca da Equipe tinha 38 px e a do Estoque 36, ao lado de filtros de 34.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let dona: MembroDeTeste

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`cal${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  dona = await criarMembro(`cald${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  expect((await db().from('tenant_roles').insert({ tenant_id: rede.tenantId, key: `E2E_CAL_${marca}`.toUpperCase(), label: `[e2e] Apoio ${marca}` })).error).toBeNull()
})
test.afterAll(async () => {
  await db().from('tenant_roles').delete().eq('tenant_id', rede.tenantId).eq('label', `[e2e] Apoio ${marca}`)
  await dona?.limpar(); await rede?.limpar()
})

async function como(browser: Browser, celular: boolean, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: dona.estado, ...(celular ? { viewport: { width: 412, height: 839 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }) })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test('no celular, o botão que fecha a tela longa está à vista sem rolar', async ({ browser }) => {
  await como(browser, true, async p => {
    const aVista = async (nome: string) => {
      const botao = p.getByRole('button', { name: nome, exact: true })
      await expect(botao, nome).toBeInViewport({ ratio: 1 })
    }
    await p.goto('/admin/clients/new')
    await aVista('Cadastrar cliente')
    await p.goto('/admin/settings?tab=permissions')
    await p.locator('[data-painel-do-cargo], form').first().waitFor()
    await aVista('Salvar acessos')
    await p.goto('/admin/settings?tab=unidades')
    await p.getByRole('button', { name: 'Nova unidade' }).click()
    await aVista('Criar unidade')
    await p.goto('/admin/financeiro')
    await p.getByRole('button', { name: 'Novo lançamento' }).first().click()
    await aVista('Lançar')
  })
})

test('no computador, a busca tem a altura dos filtros na Equipe e no Estoque', async ({ browser }) => {
  await como(browser, false, async p => {
    for (const [tela, exemplo] of [['/admin/team', 'Buscar por nome ou e-mail…'], ['/admin/estoque', 'Buscar produto ou SKU…']] as const) {
      await p.goto(tela)
      const campo = p.getByPlaceholder(exemplo)
      await expect(campo).toBeVisible()
      // A altura do que se vê: o próprio campo, ou a caixa com a borda em volta dele.
      const altura = await campo.evaluate(el => {
        let x: HTMLElement | null = el as HTMLElement
        while (x && parseFloat(getComputedStyle(x).borderTopWidth) === 0) x = x.parentElement
        return Math.round(x!.getBoundingClientRect().height)
      })
      expect(altura, tela).toBe(34)
    }
  })
})
