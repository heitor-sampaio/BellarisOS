import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { adiarRede, apagarRedeDeTeste, limpezaAdiada } from './apoio/limpeza-adiada'

/**
 * O menu do Sistema em sete entradas (a Infra: o Heitor, 31/12/2026; as Conversas: 01/01/2027) com abas dentro, e as redes de simulação
 * escondidas das listas (o Heitor, 28/12/2026: "pode esconder as simulações e
 * seguir com o plano").
 */
test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
const SIS = () => urlDaPlataforma('sistema')
const marca = Date.now().toString(36)
let admin: AtendenteDeTeste

test.beforeAll(async () => {
  test.setTimeout(300_000)
  admin = await criarAtendente(`menu${marca}`, { papel: 'ADMIN' })
})
test.afterAll(async () => { await admin?.limpar() })

async function com(browser: Browser, tela: { width: number; height: number }, fn: (p: Page) => Promise<void>) {
  const c = await browser.newContext({ storageState: admin.estado, viewport: tela })
  try { await fn(await c.newPage()) } finally { await c.close() }
}
const menu = (p: Page) => p.getByRole('navigation', { name: 'Administração do sistema' })
const abas = (p: Page) => p.getByRole('navigation', { name: /^Abas de / })

test('sete entradas, e as abas da entrada aberta', async ({ browser }) => {
  await com(browser, { width: 1366, height: 800 }, async p => {
    await p.goto(`${SIS()}/`)
    await expect(p.getByRole('heading', { name: 'Início', exact: true, level: 1 })).toBeVisible()
    await expect(menu(p).getByRole('link')).toHaveText(['Início', 'Em teste', 'Redes', 'Conversas', 'Financeiro', 'Infra', 'Configurações'])
    await expect(abas(p)).toHaveCount(0)

    await menu(p).getByRole('link', { name: 'Financeiro' }).click()
    await expect(p.getByRole('heading', { name: 'Receita', exact: true, level: 1 })).toBeVisible()
    await expect(abas(p).getByRole('link')).toHaveText(['Receita', 'Custos', 'Copilot'])
    await abas(p).getByRole('link', { name: 'Custos' }).click()
    await expect(p.getByRole('heading', { name: 'Custos', exact: true, level: 1 })).toBeVisible()
    await expect(menu(p).locator('[aria-current]')).toHaveText('Financeiro')
    await expect(abas(p).locator('[aria-current="page"]')).toHaveText('Custos')

    await menu(p).getByRole('link', { name: 'Em teste' }).click()
    await abas(p).getByRole('link', { name: 'Funil' }).click()
    await expect(p.locator('[data-etapa-do-funil]')).toHaveCount(7)
    await expect(abas(p).locator('[aria-current="page"]')).toHaveText('Funil')
  })
})

test('no celular, o topo cabe em duas linhas e a aba aberta fica à vista', async ({ browser }) => {
  await com(browser, { width: 390, height: 844 }, async p => {
    await p.goto(`${SIS()}/auditoria`)
    await expect(p.getByRole('heading', { name: 'Auditoria da plataforma' })).toBeVisible()
    expect((await p.locator('.suporte-topo').boundingBox())!.height).toBeLessThan(120)
    for (const ativo of [menu(p).locator('[aria-current]'), abas(p).locator('[aria-current="page"]')]) {
      await expect(ativo).toBeInViewport({ ratio: 1 })
    }
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})

test('a rede de simulação só aparece em Redes e em Em teste com "Mostrar simulações"', async ({ browser }) => {
  const nome = `[sim] Menu ${marca}`
  const { data, error } = await banco().from('tenants').insert({
    name: nome, slug: `e2e-sim-menu-${marca}`, email: `e2e-sim-menu-${marca}@bellaris.invalid`,
    plan_status: 'trial', is_active: true, trial_ends_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const sim = data!.id
  try {
    await com(browser, { width: 1366, height: 800 }, async p => {
      for (const rota of [`/redes?q=${marca}`, '/em-teste']) {
        await p.goto(`${SIS()}${rota}`)
        const mostrar = p.getByRole('link', { name: 'Mostrar simulações' })
        await expect(mostrar).toHaveAttribute('aria-pressed', 'false')
        await expect(p.getByRole('link', { name: nome })).toHaveCount(0)
        await mostrar.click()
        await expect(p.getByRole('link', { name: nome })).toBeVisible()
        await expect(mostrar).toHaveAttribute('aria-pressed', 'true')
        // O que já estava filtrado continua.
        if (rota.includes('?q=')) expect(p.url()).toContain(`q=${marca}`)
        await mostrar.click()
        await expect(p.getByRole('link', { name: nome })).toHaveCount(0)
      }
    })
  } finally {
    // A limpeza do apoio nunca apaga [sim]: renomeia antes.
    await banco().from('tenants').update({ name: `[e2e] Menu ${marca}` }).eq('id', sim)
    if (limpezaAdiada()) adiarRede(sim)
    else for (const f of await apagarRedeDeTeste(sim)) console.warn(`[e2e] não apagou ${f.o_que}: ${f.erro}`)
  }
})
