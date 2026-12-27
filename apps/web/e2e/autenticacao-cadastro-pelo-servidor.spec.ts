import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { apagarRedeCriada } from './apoio/rede-criada'

/**
 * O login nasce só pelo SERVIDOR (o Heitor, 2026-12-14: "tudo que envolve
 * registro no banco tem que ser feito pelo servidor"). A chave pública do
 * Supabase está no navegador; com o cadastro aberto do Auth ligado, qualquer um
 * criava login chamando o Supabase direto, sem passar pelo sistema. O cadastro
 * do site cria o login pela administração (`registerAction`), e o cadastro
 * aberto fica desligado no Auth — no banco de teste, `enable_signup = false`
 * no config.toml; na produção, "Allow new users to sign up" desligado.
 */

test.use({ storageState: { cookies: [], origins: [] } })

const URL_DO_SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL!
const CHAVE_PUBLICA = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

test('criar login direto no Supabase com a chave pública é recusado', async ({ request }) => {
  const email = `e2e-cadastro-direto-${Date.now()}@bellaris.invalid`
  const r = await request.post(`${URL_DO_SUPABASE}/auth/v1/signup`, {
    headers: { apikey: CHAVE_PUBLICA, 'content-type': 'application/json' },
    data: { email, password: 'Senha-de-teste-123' },
  })
  const corpo = await r.json().catch(() => ({})) as { error_code?: string; code?: string }
  // Se passou, o login existe: apaga antes de falhar.
  if (r.ok()) {
    const db = banco()
    const { data } = await db.auth.admin.listUsers({ page: 1, perPage: 200 })
    const criado = data?.users.find(u => u.email === email)
    if (criado) await db.auth.admin.deleteUser(criado.id)
  }
  expect(r.status(), 'o Auth tem de recusar o cadastro aberto').toBe(422)
  expect(corpo.error_code ?? corpo.code).toBe('signup_disabled')
})

test('o cadastro do site cria a conta e a rede, e segue ao setup', async ({ page }) => {
  const email = `e2e-cadastro-${Date.now()}@bellaris.invalid`
  const db = banco()
  let tenantId: string | null = null
  try {
    await page.goto('/register')
    await page.locator('input[name="nome"]').fill('Helena Prado')
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="whatsapp"]').fill('41998765432')
    await page.locator('input[name="password"]').fill('Senha-de-teste-123')
    await page.locator('input[name="confirmPassword"]').fill('Senha-de-teste-123')
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/setup/, { timeout: 30_000 })

    const { data: membro } = await db.from('users').select('tenant_id, name').eq('email', email).maybeSingle()
    tenantId = (membro as { tenant_id: string } | null)?.tenant_id ?? null
    expect(tenantId, 'a rede nasceu com a dona como membro').not.toBeNull()
    expect((membro as { name: string } | null)?.name).toBe('Helena Prado')
  } finally {
    if (tenantId) expect(await apagarRedeCriada(tenantId)).toEqual([])
  }
})
