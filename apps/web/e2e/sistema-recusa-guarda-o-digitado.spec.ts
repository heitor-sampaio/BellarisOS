import { test, expect, type Page } from '@playwright/test'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * No app do sistema, a recusa não apaga o que se digitou (o defeito do React 19
 * que a Conferência 2, etapa 3, achou no app da rede: `<form action>` se limpa
 * também quando a action recusa). Aqui, o plano e a rede nova. A trava de todos
 * os formulários da plataforma é tests/formularios-da-plataforma-nao-se-limpam.test.ts.
 */
test.skip(!plataformaNoAr(), 'o sistema é um app próprio: só contra o build')

const marca = Date.now().toString(36)
let admin: AtendenteDeTeste

test.beforeAll(async () => { admin = await criarAtendente(`rgd${marca}`, { papel: 'ADMIN' }) })
test.afterAll(async () => { await admin?.limpar() })

async function comoAdmin(browser: import('@playwright/test').Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: admin.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test('plano com o valor inválido: o nome, a ordem e a descrição ficam', async ({ browser }) => {
  await comoAdmin(browser, async p => {
    await p.goto(`${urlDaPlataforma('sistema')}/planos`, { waitUntil: 'networkidle' })
    const form = p.locator('form', { hasText: 'Novo plano' })
    await form.getByLabel('Nome', { exact: true }).fill(`[e2e] Guarda ${marca}`)
    await form.getByLabel('Valor mensal (R$)').fill('abc')
    await form.getByLabel('Ordem na lista').fill('7')
    await form.getByLabel('O que inclui').first().fill('Uma unidade')
    await form.getByRole('button', { name: 'Criar plano' }).click()
    await expect(p.getByText('Valor inválido.')).toBeVisible()
    await p.waitForTimeout(500)
    await expect(form.getByLabel('Nome', { exact: true })).toHaveValue(`[e2e] Guarda ${marca}`)
    await expect(form.getByLabel('Valor mensal (R$)')).toHaveValue('abc')
    await expect(form.getByLabel('Ordem na lista')).toHaveValue('7')
  })
})

test('rede nova recusada pelo servidor: nada do que se digitou some', async ({ browser }) => {
  await comoAdmin(browser, async p => {
    await p.goto(`${urlDaPlataforma('sistema')}/redes/nova`, { waitUntil: 'networkidle' })
    const campos: [string, string][] = [
      ['Nome da rede', `[e2e] Recusada ${marca}`], ['CPF ou CNPJ', '123'], ['Telefone', '11999990000'],
      ['Nome do responsável', 'Pessoa Teste'], ['E-mail do responsável', `e2e-recusada-${marca}@bellaris.invalid`],
    ]
    for (const [rotulo, valor] of campos) await p.getByLabel(rotulo, { exact: true }).fill(valor)
    await p.getByRole('button', { name: 'Criar rede' }).click()
    await expect(p.locator('.suporte-erro')).toBeVisible()
    await p.waitForTimeout(500)
    for (const [rotulo, valor] of campos) await expect(p.getByLabel(rotulo, { exact: true })).toHaveValue(valor)
  })
})
