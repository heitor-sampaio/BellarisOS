import { test, expect, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { subirResendFalso, type ResendFalso } from './apoio/resend-falso'
import { apagarRedeCriada } from './apoio/rede-criada'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * Os e-mails do teste grátis (o Heitor, 27/12: "uma sequencia de emails para
 * ser enviada, um por dia, para quem tiver no periodo de teste"), do cadastro à
 * caixa de quem se cadastrou: o primeiro sai na hora, o que falhou sai pelo
 * cron, o botão passa pelo login e a saída da lista só vale com o clique.
 */
test.skip(!plataformaNoAr(), 'o Resend falso só responde ao build (playwright.build.config.ts)')
test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ mode: 'serial' })
test.setTimeout(150_000)

const SENHA = 'Senha-de-teste-123'
const marca = Date.now().toString(36)
const db = () => banco()
const EMAIL = `e2e-emails-${marca}@bellaris.invalid`
let resend: ResendFalso
let admin: AtendenteDeTeste, gerente: AtendenteDeTeste
let tenantId = '', authId = ''

const recebidos = (email = EMAIL) => resend.emails.filter(e => e.para === email)
const linhas = async () => (await db().from('platform_emails_do_teste').select('numero, situacao, tentativas').eq('tenant_id', tenantId).order('numero')).data
const href = (html: string, trecho: string) => html.match(new RegExp(`href="([^"]*${trecho}[^"]*)"`))![1]!.replace(/&amp;/g, '&')
const naLista = async () => (await db().from('platform_emails_saidas').select('auth_id').eq('auth_id', authId)).data!.length === 0
const cron = (p: Page) => p.request.get('/api/cron/emails-do-teste', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, timeout: 90_000 })

test.beforeAll(async () => {
  test.setTimeout(300_000) // abrir a sessão pode esperar o limite do Auth
  resend = await subirResendFalso()
  admin = await criarAtendente(`emt${marca}`, { papel: 'ADMIN' })
  gerente = await criarAtendente(`emg${marca}`, { papel: 'GERENTE' })
  // A sequência nasce desligada (27/12); a chave é da tela do Sistema.
  expect((await db().from('platform_settings').update({ emails_do_teste_ligados: true }).eq('id', 1)).error).toBeNull()
})
test.afterAll(async () => {
  if (authId) await db().from('platform_emails_saidas').delete().eq('auth_id', authId)
  if (tenantId) expect(await apagarRedeCriada(tenantId)).toEqual([])
  await db().from('platform_settings').update({ emails_do_teste_ligados: false }).eq('id', 1)
  await db().from('platform_emails_textos').delete().eq('numero', 3)
  await gerente?.limpar(); await admin?.limpar(); await resend?.fechar()
})

test('o cadastro segue com o Resend fora do ar, e o cron manda o que faltou, uma vez só', async ({ page }) => {
  resend.falhas.add(EMAIL)
  await page.goto('/register')
  await page.getByLabel('Seu nome').fill('Helena Prado')
  await page.getByLabel('E-mail').fill(EMAIL)
  await page.getByLabel('WhatsApp').pressSequentially('41998765432')
  await page.locator('input[name="password"]').fill(SENHA)
  await page.locator('input[name="confirmPassword"]').fill(SENHA)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page).toHaveURL(/\/setup/, { timeout: 30_000 })
  const { data } = await db().from('users').select('tenant_id, auth_id').eq('email', EMAIL).single<{ tenant_id: string; auth_id: string }>()
  tenantId = data!.tenant_id; authId = data!.auth_id
  await expect.poll(linhas, { timeout: 20_000 }).toEqual([{ numero: 1, situacao: 'falhou', tentativas: 1 }])

  resend.falhas.clear()
  // O cron espera dez minutos por quem acabou de se cadastrar.
  await db().from('tenants').update({ created_at: new Date(Date.now() - 11 * 60_000).toISOString() }).eq('id', tenantId)
  expect((await cron(page)).status()).toBe(200)
  expect(await linhas()).toEqual([{ numero: 1, situacao: 'enviado', tentativas: 2 }])
  expect((await cron(page)).status()).toBe(200)
  expect(recebidos()).toHaveLength(1)
  const [e] = recebidos()
  expect(e!.assunto).toBe('O dia da clínica numa tela só')
  expect(e!.html).toContain('Oi, Helena.')
  // Ainda sem unidade: o botão é o de criá-la.
  expect(href(e!.html, '/login')).toContain('para=%2Fsetup')
})

test('as telas do e-mail abrem sem sessão', async ({ page }) => {
  for (const [, src] of recebidos()[0]!.html.matchAll(/<img src="([^"]+)"/g)) {
    const r = await page.request.get(src!, { maxRedirects: 0 })
    expect(r.status(), src).toBe(200)
    expect(r.headers()['content-type']).toContain('image/jpeg')
  }
})

test('o botão passa pelo login e chega à tela; endereço de fora cai no painel', async ({ page }) => {
  await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', tenantId)
  const entrar = async () => {
    await page.getByLabel('E-mail').fill(EMAIL)
    await page.locator('input[name="password"]').fill(SENHA)
    await page.getByRole('button', { name: 'Entrar' }).click()
  }
  await page.goto('/login?para=%2Fadmin%2Fnotificacoes%2Fpublicos')
  await entrar()
  await expect(page).toHaveURL(/\/admin\/notificacoes\/publicos$/, { timeout: 30_000 })
  // Já com a sessão, vai direto.
  await page.goto('/login?para=%2Fadmin%2Fsettings%3Ftab%3Dassinatura')
  await expect(page).toHaveURL(/\/admin\/settings\?tab=assinatura$/, { timeout: 30_000 })
  await page.context().clearCookies()
  await page.goto('/login?para=https%3A%2F%2Fexemplo.invalid%2Fadmin%2Fx')
  await entrar()
  await expect(page).toHaveURL(/\/admin\/dashboard/, { timeout: 30_000 })
})

test('o Sistema mostra quantos foram; quem sai da lista aparece', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: admin.estado })
  try {
    const p = await ctx.newPage()
    const linhaDosEmails = async () => {
      await p.goto(`${urlDaPlataforma('sistema')}/em-teste`)
      await p.locator(`[data-rede-em-teste="${tenantId}"]`).getByRole('button').last().click()
      return p.locator('[data-emails-do-teste]')
    }
    await expect(await linhaDosEmails()).toHaveText(/^1 de 7, o último hoje às \d{1,2}h(\d{2})?$/)
    if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/janela.png` })

    // Abrir o link não tira; o clique no botão, sim.
    const fora = await browser.newContext()
    const f = await fora.newPage()
    const sair = href(recebidos()[0]!.html, '/emails/sair')
    await f.goto(sair)
    await expect(f.getByRole('button', { name: 'Parar de receber' })).toBeVisible()
    if (process.env.FOTOS) await f.screenshot({ path: `${process.env.FOTOS}/sair.png` })
    expect(await naLista()).toBe(true)
    await f.getByRole('button', { name: 'Parar de receber' }).click()
    await expect(f.getByRole('heading', { name: 'Pronto, você saiu da lista' })).toBeVisible()
    expect(await naLista()).toBe(false)
    await f.goto(sair.slice(0, -3))
    await expect(f.getByRole('heading', { name: 'Este link não vale' })).toBeVisible()
    await fora.close()
    await expect(await linhaDosEmails()).toHaveText(/saiu da lista$/)
  } finally { await ctx.close() }
})

test('o cancelar do programa de e-mail tira com um pedido só', async ({ request }) => {
  await db().from('platform_emails_saidas').delete().eq('auth_id', authId)
  const url = recebidos()[0]!.cabecalhos['List-Unsubscribe']!.slice(1, -1)
  expect((await request.get(url)).status()).toBe(200)
  expect(await naLista()).toBe(true)
  expect((await request.post(url, { form: { 'List-Unsubscribe': 'One-Click' }, maxRedirects: 0 })).status()).toBe(200)
  expect(await naLista()).toBe(false)
})

/** O editor de código só desenha as linhas à vista: o conteúdo se escreve pelo teclado. */
async function escreverHtml(p: Page, html: string) {
  await p.getByLabel('HTML do e-mail').click()
  await p.keyboard.press('ControlOrMeta+a')
  await p.keyboard.insertText(html)
}

// Mudou em 28/12: o Heitor pediu "quero que ele seja um editor html" no lugar dos campos.
test('no Sistema, o ADMIN edita o HTML, vê a prévia, põe imagem e se manda um teste', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: admin.estado, viewport: { width: 1440, height: 1000 } })
  const p = await ctx.newPage()
  await p.goto(`${urlDaPlataforma('sistema')}/emails`)
  await expect(p.getByRole('button', { name: 'Envio ligado' })).toBeVisible({ timeout: 20_000 })
  const linha = p.getByRole('table', { name: 'E-mails do teste grátis' }).getByRole('row').nth(3)
  await expect(linha).toContainText('Original')
  await linha.getByRole('link').click()
  const previa = p.frameLocator('iframe[title="Prévia do e-mail"]')
  const codigo = p.getByLabel('HTML do e-mail')
  await expect(codigo).toContainText('<!doctype html>', { timeout: 20_000 })
  await expect(p.getByRole('button', { name: 'Salvar', exact: true }), 'as ações à vista sem rolar').toBeInViewport()
  await expect(previa.getByText('Oi, Helena.')).toBeVisible()
  if (process.env.FOTOS) { await p.waitForTimeout(1000); await p.screenshot({ path: `${process.env.FOTOS}/emails-editar.png` }) }

  // Sem o link de sair, a prévia mostra e o Salvar recusa.
  await escreverHtml(p, '<h1>Título do teste</h1>')
  await expect(previa.getByRole('heading', { name: 'Título do teste' })).toBeVisible()
  await expect(p.getByText('Falta salvar')).toBeVisible()
  await p.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(p.locator('.suporte-erro')).toContainText('Falta o link de sair da lista')
  expect((await db().from('platform_emails_textos').select('numero').eq('numero', 3)).data).toEqual([])

  await escreverHtml(p, '<a href="{{link_sair}}">Sair</a><p style="color:rgb(1, 2, 3)">Texto do teste</p>')
  await expect(previa.getByText('Texto do teste')).toHaveCSS('color', 'rgb(1, 2, 3)')
  // A marcação entra onde está o cursor (o fim) e a prévia já a mostra preenchida.
  await p.getByRole('button', { name: 'Inserir marcação' }).click()
  await p.getByRole('menuitem', { name: /Saudação com o nome/ }).click()
  await expect(previa.getByText('Oi, Helena.')).toBeVisible()
  // O trecho envolve o que está selecionado.
  await p.keyboard.insertText('<b>SEM</b>')
  for (let i = 0; i < 10; i++) await p.keyboard.press('Shift+ArrowLeft')
  await p.getByRole('button', { name: 'Inserir marcação' }).click()
  await p.getByRole('menuitem', { name: 'Trecho só para quem não tem unidade' }).click()
  await expect(previa.getByText('SEM')).toHaveCount(0)
  await p.getByRole('button', { name: 'Sem unidade' }).click()
  await expect(previa.getByText('SEM')).toBeVisible()

  await p.getByLabel('Arquivo da imagem').setInputFiles({ name: 'x.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') })
  await expect(previa.locator('img[src*="/storage/v1/object/public/emails-do-teste/"]')).toHaveCount(1, { timeout: 20_000 })
  // A imagem da prévia carrega (a CSP do Sistema a deixa passar).
  await expect.poll(() => previa.locator('img').evaluateAll(is => is.every(i => (i as HTMLImageElement).naturalWidth > 0)), { timeout: 20_000 }).toBe(true)
  await p.getByLabel('Assunto').fill('Oi, {{nome}}')
  if (process.env.FOTOS) await p.screenshot({ path: `${process.env.FOTOS}/emails-escrito.png` })

  await p.getByRole('button', { name: 'Enviar um teste para mim' }).click()
  await expect.poll(() => resend.emails.filter(e => e.assunto.startsWith('[Teste]')).length, { timeout: 20_000 }).toBe(1)
  const prova = resend.emails.find(e => e.assunto.startsWith('[Teste]'))!
  expect(prova.assunto).not.toContain('{{')
  expect(prova.html).toContain('Texto do teste')
  expect(prova.html).toContain('<b>SEM</b>')
  expect(prova.html).toMatch(/href="[^"]+\/emails\/sair\?t=/)
  expect(prova.html).not.toContain('{{')

  await p.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(p.getByText('E-mail salvo.')).toBeVisible({ timeout: 20_000 })
  await expect(p.getByText('Falta salvar')).toHaveCount(0)
  const { conteudo } = (await db().from('platform_emails_textos').select('conteudo').eq('numero', 3).single()).data!
  expect(Object.keys(conteudo).sort()).toEqual(['assunto', 'html'])
  expect(conteudo.assunto).toBe('Oi, {{nome}}')
  // A imagem entrou onde o cursor ficou: no fim do trecho.
  expect(conteudo.html).toMatch(/\{\{#sem_unidade\}\}<b>SEM<\/b><img [^>]+>\{\{\/sem_unidade\}\}$/)
  // Outra visita abre o que foi salvo.
  await p.reload()
  await expect(codigo).toContainText('Texto do teste', { timeout: 20_000 })

  await p.getByRole('button', { name: 'Voltar ao original' }).click()
  await p.getByRole('button', { name: 'Apagar edição' }).click()
  await expect(codigo).toContainText('<!doctype html>', { timeout: 20_000 })
  await expect(p.getByLabel('Assunto')).toHaveValue('Do atendimento ao prontuário, sem papel')
  await expect(p.getByText('Falta salvar')).toHaveCount(0)
  expect((await db().from('platform_emails_textos').select('numero').eq('numero', 3)).data).toEqual([])
  const { data } = await db().from('platform_audit_log').select('kind').eq('staff_id', admin.staffId).like('kind', 'emails.%').order('at')
  expect(data!.map(l => l.kind)).toEqual(['emails.prova', 'emails.editado', 'emails.original'])
  await ctx.close()
})

test('quem só vê o Sistema não edita, e a chave desliga e liga', async ({ browser }) => {
  const g = await browser.newContext({ storageState: gerente.estado })
  const pg = await g.newPage()
  await pg.goto(`${urlDaPlataforma('sistema')}/emails/3`)
  await expect(pg.getByLabel('Assunto')).toBeDisabled({ timeout: 20_000 })
  await expect(pg.getByLabel('HTML do e-mail')).toHaveAttribute('contenteditable', 'false')
  await expect(pg.getByRole('button', { name: 'Enviar um teste para mim' })).toBeDisabled()
  await g.close()
  const a = await browser.newContext({ storageState: admin.estado })
  const p = await a.newPage()
  const ligada = async () => (await db().from('platform_settings').select('emails_do_teste_ligados').eq('id', 1).single()).data!.emails_do_teste_ligados
  await p.goto(`${urlDaPlataforma('sistema')}/emails`)
  await p.getByRole('button', { name: 'Envio ligado' }).click({ timeout: 20_000 })
  await expect.poll(ligada, { timeout: 20_000 }).toBe(false)
  await p.getByRole('button', { name: 'Envio desligado' }).click()
  await p.getByRole('button', { name: 'Ligar envio' }).click()
  await expect.poll(ligada, { timeout: 20_000 }).toBe(true)
  await a.close()
})
