import { test, expect, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { apagarRedeCriada } from './apoio/rede-criada'
import { plataformaNoAr } from './apoio/plataforma'
import { subirAsaasFalso, type AsaasFalso } from './apoio/asaas-falso'
import { chamarAcao } from './apoio/acao-direta'

/**
 * O caminho inteiro de quem chega pelo site (o Heitor, 2026-12-23: "pode
 * deixar entrar direto, e coloca o whatsapp no cadastro, a gente pede para
 * confirmar o email quando for assinar um plano"): cadastro, dentro do
 * sistema na hora, e o e-mail só ao assinar, pelo link recebido de verdade
 * (a caixa de e-mail falsa do banco local), aberto em outro aparelho.
 */
test.skip(!process.env.ASAAS_BASE_URL_TESTE || !plataformaNoAr(), 'só contra o build: o sistema precisa subir com ASAAS_BASE_URL_TESTE')
test.use({ storageState: { cookies: [], origins: [] } })

const CAIXA = 'http://127.0.0.1:54324/api/v1'
const SENHA = 'Senha-de-teste-123'
const marca = Date.now().toString(36)
const db = () => banco()
const redes: string[] = []
let asaas: AsaasFalso
let planoId = ''
const NOME_DO_PLANO = `[e2e] Confirma ${marca}`

test.beforeAll(async () => {
  asaas = await subirAsaasFalso(3198)
  asaas.faturaAoAssinar = true
  const { data } = await db().from('platform_plans').insert({ nome: NOME_DO_PLANO, valor_centavos: 10000, ativo: true }).select('id').single<{ id: string }>()
  planoId = data!.id
})
test.afterAll(async () => {
  for (const r of redes) expect(await apagarRedeCriada(r)).toEqual([])
  await db().from('platform_plans').delete().eq('id', planoId)
  await asaas?.fechar()
})

async function cadastrar(p: Page, email: string) {
  await p.goto('/register')
  await p.getByLabel('Seu nome').fill('Helena Prado')
  await p.getByLabel('E-mail').fill(email)
  await p.getByLabel('WhatsApp').pressSequentially('41998765432')
  await expect(p.getByLabel('WhatsApp')).toHaveValue('(41) 99876-5432')
  await p.locator('input[name="password"]').fill(SENHA)
  await p.locator('input[name="confirmPassword"]').fill(SENHA)
  if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/cadastro.png` })
  await p.getByRole('button', { name: 'Criar conta' }).click()
  await expect(p).toHaveURL(/\/setup/, { timeout: 30_000 })
  const { data } = await db().from('users').select('tenant_id, auth_id, phone, tenants(phone)').eq('email', email)
    .single<{ tenant_id: string; auth_id: string; phone: string; tenants: { phone: string } }>()
  redes.push(data!.tenant_id)
  return data!
}

async function linkRecebido(email: string): Promise<string> {
  let link = ''
  await expect.poll(async () => {
    const r = await (await fetch(`${CAIXA}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json() as { messages: { ID: string }[] }
    if (!r.messages[0]) return false
    const m = await (await fetch(`${CAIXA}/message/${r.messages[0].ID}`)).json() as { HTML: string }
    link = (/href="([^"]+)"/.exec(m.HTML)?.[1] ?? '').replaceAll('&amp;', '&')
    return !!link
  }, { timeout: 15_000 }).toBe(true)
  return link
}

const naAba = (tenantId: string) => db().from('tenants')
  .update({ onboarding_completed_at: new Date().toISOString(), document: `7${String(Date.now()).slice(-10)}` }).eq('id', tenantId)

test('entra direto com o WhatsApp gravado e só confirma o e-mail ao assinar', async ({ page, browser }) => {
  test.setTimeout(180_000)
  const errado = `e2e-confirma-errado-${marca}@bellaris.invalid`
  const certo = `e2e-confirma-${marca}@bellaris.invalid`
  const conta = await cadastrar(page, errado)
  expect(conta.phone).toBe('(41) 99876-5432')
  expect(conta.tenants.phone).toBe('(41) 99876-5432')
  await naAba(conta.tenant_id)

  // A aba "Em teste" do sistema segue dizendo que o e-mail não foi confirmado.
  const confirmado = async () => {
    const { data } = await db().rpc('plataforma_redes_em_teste')
    return (data as { id: string; email_confirmado: boolean }[]).find(r => r.id === conta.tenant_id)?.email_confirmado
  }
  expect(await confirmado()).toBe(false)

  await page.goto('/admin/settings?tab=assinatura')
  await page.getByRole('button', { name: `Assinar: ${NOME_DO_PLANO}` }).click({ timeout: 30_000 })
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirmar' }).click({ timeout: 20_000 })
  const janela = page.getByRole('alertdialog', { name: 'Confirme seu e-mail' })
  await expect(janela.getByLabel('E-mail de acesso')).toHaveValue(errado, { timeout: 20_000 })
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/confirmar-1.png` })

  // Digitou errado no cadastro: corrige aqui.
  await janela.getByLabel('E-mail de acesso').fill(certo)
  await janela.getByRole('button', { name: 'Enviar link' }).click()
  await expect(janela.getByText(`Link enviado para ${certo}`)).toBeVisible({ timeout: 20_000 })
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/confirmar-2.png` })
  await janela.getByRole('button', { name: 'Já confirmei' }).click()
  await expect(janela.getByText('O link ainda não foi aberto.')).toBeVisible({ timeout: 20_000 })
  const { data: antes } = await db().from('tenant_subscriptions').select('cobranca').eq('tenant_id', conta.tenant_id).maybeSingle<{ cobranca: string }>()
  expect(antes?.cobranca ?? 'sem_cobranca').toBe('sem_cobranca')

  // O link abre no celular, sem sessão nenhuma.
  const celular = await browser.newContext()
  const p2 = await celular.newPage()
  await p2.goto(await linkRecebido(certo))
  await expect(p2.getByText('E-mail confirmado. Volte à assinatura para concluir.')).toBeVisible()
  await celular.close()
  expect(await confirmado()).toBe(true)

  await janela.getByRole('button', { name: 'Já confirmei' }).click()
  await expect(page.getByRole('link', { name: 'Pagar' })).toBeVisible({ timeout: 60_000 })
  const { data: membro } = await db().from('users').select('name, email, tenants(email)').eq('auth_id', conta.auth_id).single()
  // O cadastro pede o nome (o Heitor, 27/12: "pedir nome no cadastro tambem"): corrigir o e-mail não mexe nele.
  expect(membro).toEqual({ name: 'Helena Prado', email: certo, tenants: { email: certo } })
})

test('quem se cadastrou antes de o nome ser pedido tem o e-mail no lugar dele, e a correção troca os dois', async ({ page }) => {
  test.setTimeout(120_000)
  const errado = `e2e-confirma-antigo-errado-${marca}@bellaris.invalid`
  const certo = `e2e-confirma-antigo-${marca}@bellaris.invalid`
  const conta = await cadastrar(page, errado)
  await naAba(conta.tenant_id)
  expect((await db().from('users').update({ name: errado }).eq('auth_id', conta.auth_id)).error).toBeNull()
  await page.goto('/admin/settings?tab=assinatura')
  await page.getByRole('button', { name: `Assinar: ${NOME_DO_PLANO}` }).click({ timeout: 30_000 })
  await page.getByRole('alertdialog').getByRole('button', { name: 'Confirmar' }).click({ timeout: 20_000 })
  const janela = page.getByRole('alertdialog', { name: 'Confirme seu e-mail' })
  await janela.getByLabel('E-mail de acesso').fill(certo)
  await janela.getByRole('button', { name: 'Enviar link' }).click()
  await expect(janela.getByText(`Link enviado para ${certo}`)).toBeVisible({ timeout: 20_000 })
  const { data } = await db().from('users').select('name, email').eq('auth_id', conta.auth_id).single()
  expect(data).toEqual({ name: certo, email: certo })
})

test('a trava é da action: assinar direto, sem confirmar, não assina', async ({ page }) => {
  test.setTimeout(120_000)
  const email = `e2e-confirma-direto-${marca}@bellaris.invalid`
  const conta = await cadastrar(page, email)
  await naAba(conta.tenant_id)
  await page.goto('/admin/settings?tab=assinatura')
  const r = await chamarAcao(page, 'actions/assinatura.ts', 'assinarPlano', '/admin/settings', [planoId])
  expect(r.texto).toContain('Confirme o seu e-mail para assinar.')
})

test('o link mexido não confirma ninguém', async ({ page }) => {
  await page.goto('/auth/email?t=abc.def')
  await expect(page.getByText('Este link não vale mais. Peça outro na assinatura.')).toBeVisible()
})
