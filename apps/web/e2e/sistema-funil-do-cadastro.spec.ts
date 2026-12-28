import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { apagarRedeCriada } from './apoio/rede-criada'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * O funil do cadastro na aba "Em teste" (o Heitor, 2026-12-24: "faz o funil na
 * aba Em teste"): quem abriu o cadastro pelo anúncio e se cadastrou aparece com
 * a etapa em que parou e de onde veio; quem abriu e saiu conta no funil.
 */
test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
test.use({ storageState: { cookies: [], origins: [] } })
const SIS = () => urlDaPlataforma('sistema')

const abandonados = async () => {
  const { data, error } = await banco().rpc('plataforma_cadastros_abandonados', { p_desde: new Date(Date.now() - 86_400_000).toISOString() })
  expect(error).toBeNull()
  return data as number
}

let admin: AtendenteDeTeste
test.beforeAll(async () => { admin = await criarAtendente(`fun${Date.now().toString(36)}`, { papel: 'ADMIN' }) })
test.afterAll(async () => { if (admin) await admin.limpar() })

test('do anúncio ao funil: a origem, a etapa e quem abriu e saiu', async ({ page, browser }) => {
  test.setTimeout(120_000)
  const db = banco()
  const campanha = `Campanha ${Date.now().toString(36)}`
  const email = `e2e-funil-${Date.now()}@bellaris.invalid`
  const antes = await abandonados()
  let tenantId: string | null = null
  try {
    await page.goto(`/register?utm_source=google&utm_campaign=${encodeURIComponent(campanha)}&gclid=abc`)
    await expect.poll(abandonados).toBe(antes + 1)
    // Recarregar a mesma aba não conta outra pessoa.
    await page.reload()
    await expect(page.locator('input[name="visita"]')).toHaveValue(/^[0-9a-f-]{36}$/)

    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="nome"]').fill('Helena Prado')
    await page.locator('input[name="whatsapp"]').fill('41998765432')
    await page.locator('input[name="password"]').fill('Senha-de-teste-123')
    await page.locator('input[name="confirmPassword"]').fill('Outra-senha-123')
    await page.locator('button[type="submit"]').click()
    await expect(page.locator('form')).toContainText(/senha/i)
    // O erro limpa o formulário e não perde a visita.
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="nome"]').fill('Helena Prado')
    await page.locator('input[name="whatsapp"]').fill('41998765432')
    await page.locator('input[name="password"]').fill('Senha-de-teste-123')
    await page.locator('input[name="confirmPassword"]').fill('Senha-de-teste-123')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/setup/, { timeout: 30_000 })

    const { data: membro } = await db.from('users').select('tenant_id').eq('email', email).maybeSingle()
    tenantId = (membro as { tenant_id: string } | null)?.tenant_id ?? null
    expect(tenantId).not.toBeNull()
    expect(await abandonados(), 'quem se cadastrou não é desistência').toBe(antes)

    const sis = await browser.newContext({ storageState: admin.estado })
    try {
      const p = await sis.newPage()
      await p.goto(`${SIS()}/em-teste`)
      const linha = p.locator(`[data-rede-em-teste="${tenantId}"]`)
      await expect(linha.locator('[data-etapa]')).toContainText('Só se cadastrou')
      await expect(linha.locator('[data-origem]')).toHaveText(`Veio de: Google Ads · ${campanha}`)

      // Grava os dados da rede: a etapa anda.
      await page.locator('#net-name').fill('Clínica do funil')
      await page.getByRole('button', { name: /Continuar/ }).click()
      await expect(page.getByRole('heading', { name: /unidade/i }).first()).toBeVisible({ timeout: 15_000 })
      await p.reload()
      await expect(linha.locator('[data-etapa]')).toContainText('Preencheu os dados da rede')

      await p.goto(`${SIS()}/em-teste/funil`)
      const chegaram = (chave: string) => p.locator(`[data-etapa-do-funil="${chave}"] [data-chegaram]`).innerText().then(Number)
      expect(await chegaram('rede')).toBeGreaterThanOrEqual(1)
      expect(await chegaram('abriu')).toBeGreaterThanOrEqual(await chegaram('cadastro'))
      await expect(p.locator('[data-maior-perda]')).toHaveCount(1)
      if (process.env.FOTO) {
        await p.setViewportSize({ width: 1366, height: 900 }); await p.screenshot({ path: `${process.env.FOTO}/funil.png` })
        await p.setViewportSize({ width: 390, height: 844 }); await p.screenshot({ path: `${process.env.FOTO}/funil-cel.png` })
      }
    } finally { await sis.close() }
  } finally {
    if (tenantId) expect(await apagarRedeCriada(tenantId)).toEqual([])
  }
})

test('a visita e as contas do funil só o servidor chama', async ({ request }) => {
  for (const [fn, corpo] of [
    ['cadastro_visita', { p_id: crypto.randomUUID(), p_ip: '', p_origem: {} }],
    ['cadastro_visita_concluida', { p_id: crypto.randomUUID(), p_tenant: crypto.randomUUID() }],
    ['plataforma_cadastros_abandonados', { p_desde: new Date().toISOString() }],
    ['plataforma_redes_em_teste', {}],
  ] as const) {
    const r = await request.post(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! }, data: corpo,
    })
    expect([401, 403, 404], fn).toContain(r.status())
  }
})
