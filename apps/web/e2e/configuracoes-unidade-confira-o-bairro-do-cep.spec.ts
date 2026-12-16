import { test, expect, type Browser, type Locator, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Conferência 2, etapa 9 (16/12/2026), UN-07 ("O bairro que veio da busca do CEP e
 * entrou no logradouro gera o aviso … confira, até a pessoa mexer no campo"): só o
 * /setup avisava. O "Nova unidade" e a edição da unidade preenchem o logradouro da
 * mesma busca, e não diziam nada.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let dona: MembroDeTeste

test.beforeAll(async () => {
  rede = await criarOutraRede(`bcep${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  dona = await criarMembro(`bcepd${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
})
test.afterAll(async () => { await dona?.limpar(); await rede?.limpar() })

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: dona.estado })
  try {
    const p = await ctx.newPage()
    await p.route('https://viacep.com.br/**', r => r.fulfill({
      json: { logradouro: 'Rua Silva Jardim', bairro: 'Centro', localidade: 'Santos', uf: 'SP' },
    }))
    await fn(p)
  } finally { await ctx.close() }
}

async function avisaAteMexer(onde: Page | Locator, logradouro: Locator, cep: Locator) {
  const aviso = onde.locator('[data-confira-o-bairro]')
  await expect(aviso).toHaveCount(0)
  await cep.fill('')
  await cep.pressSequentially('11015020')
  await expect(logradouro).toHaveValue('Rua Silva Jardim — Centro')
  await expect(aviso).toHaveText('O bairro “Centro” veio da busca do CEP e entrou no logradouro: confira.')
  await logradouro.fill('Rua Silva Jardim — Macuco')
  await expect(aviso).toHaveCount(0)
}

test('o "Nova unidade" avisa do bairro que veio do CEP, até a pessoa mexer no logradouro', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto('/admin/settings?tab=unidades')
    await p.getByRole('button', { name: 'Nova unidade' }).click()
    const janela = p.getByRole('dialog', { name: 'Nova unidade' })
    await avisaAteMexer(janela, janela.locator('#br-address'), janela.getByLabel('CEP'))
  })
})

test('a edição da unidade também', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto(`/admin/branches/${rede.branchId}`)
    await avisaAteMexer(p, p.locator('#be-address'), p.getByLabel('CEP'))
  })
})
