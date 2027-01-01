import { createClient } from '@supabase/supabase-js'
import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { subirUazapiFalsa, PORTA_DA_UAZAPI_FALSA, type UazapiFalsa } from './apoio/uazapi-falsa'
import { decifrarSegredos, temSegredoEmTextoPuro } from '../lib/integracoes/cofre'

/**
 * As Conversas do Sistema (o Heitor, 01/01/2027: "eu quero ter um chat whatsapp
 * web no admin do sistema também, vou conectar um numero só pra isso"). Desenho
 * em docs/superpowers/specs/2027-01-01-conversas-no-sistema-design.md.
 *
 * O número é um para a plataforma inteira: só no banco desta máquina, com a
 * uazapi falsa. Os testes andam em ordem, sobre o mesmo número.
 */
test.skip(!plataformaNoAr(), 'a tela mora no app do sistema: só contra o build')
test.skip(!/127\.0\.0\.1|localhost/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''), 'mexe no número da plataforma: só no banco local')
test.describe.configure({ mode: 'serial' })

const db = () => banco()
const SIS = () => urlDaPlataforma('sistema')
const marca = Date.now().toString(36)
// Um DDD que não existe no cadastro local; o final muda a cada rodada.
const sufixo = String(Date.now()).slice(-7)
const COM_9 = (n: number) => `55199${n}${sufixo}`     // 13 dígitos
const SEM_9 = (n: number) => `5519${n}${sufixo}`         // 12 dígitos, como o WhatsApp entrega

let falsa: UazapiFalsa
let admin: AtendenteDeTeste, gerente: AtendenteDeTeste, suporte: AtendenteDeTeste
let rede: OutraRede, gemea: OutraRede
let token = ''

async function com(browser: Browser, quem: AtendenteDeTeste, fn: (p: Page) => Promise<void>, tela = { width: 1366, height: 800 }) {
  const c = await browser.newContext({ storageState: quem.estado, viewport: tela })
  try { await fn(await c.newPage()) } finally { await c.close() }
}
const postar = (p: Page, corpo: unknown) => p.request.post(`${SIS()}/api/webhooks/uazapi`, { data: corpo as object })
let n = 0
const mensagem = (fone: string, x: Record<string, unknown> = {}, chat: Record<string, unknown> = {}) => ({
  token, owner: '5519900000000', chat: { phone: fone, ...chat },
  message: { messageid: `E2E${marca}${++n}`, chatid: `${fone}@s.whatsapp.net`, sender_pn: `${fone}@s.whatsapp.net`, fromMe: false, messageTimestamp: Date.now(), ...x },
})
const conversaDe = async (alias: string) => (await db().from('platform_chat_conversas').select('*').contains('aliases', [alias])).data ?? []
const mensagensDe = async (id: string) => (await db().from('platform_chat_mensagens').select('*').eq('conversa_id', id).order('em')).data ?? []
const bolha = (p: Page, texto: string) => p.locator('.conversas-bolha', { hasText: texto })
const menu = (p: Page) => p.getByRole('navigation', { name: 'Administração do sistema' }).getByRole('link', { name: /Conversas/ })

async function limpar() {
  for (const [tabela, coluna] of [['platform_chat_mensagens', 'id'], ['platform_chat_conversas', 'id'], ['platform_chat_numero', 'id']] as const) {
    const { error } = await db().from(tabela).delete().not(coluna, 'is', null)
    expect(error).toBeNull()
  }
}

test.beforeAll(async () => {
  test.setTimeout(300_000)
  falsa = await subirUazapiFalsa(PORTA_DA_UAZAPI_FALSA)
  await limpar()
  admin = await criarAtendente(`cva${marca}`, { papel: 'ADMIN' })
  gerente = await criarAtendente(`cvg${marca}`, { papel: 'GERENTE' })
  suporte = await criarAtendente(`cvs${marca}`, { papel: 'SUPORTE' })
  rede = await criarOutraRede(`cv${marca}`)
  gemea = await criarOutraRede(`cg${marca}`)
})
test.afterAll(async () => {
  await limpar()
  // Volta ao nome de teste: é por ele que a limpeza reconhece a rede.
  for (const r of [rede, gemea]) if (r) await db().from('tenants').update({ name: `[e2e] Conversas ${marca}` }).eq('id', r.tenantId)
  await rede?.limpar(); await gemea?.limpar()
  await admin?.limpar(); await gerente?.limpar(); await suporte?.limpar()
  await falsa?.fechar()
})

test('sem número, a tela só oferece conectar; em Configurações, o QR conecta e o token vai cifrado', async ({ browser }) => {
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/conversas`)
    await expect(p.getByLabel('Buscar conversa')).toHaveCount(0)
    await p.getByRole('link', { name: 'Conectar o WhatsApp' }).click()
    const bloco = p.locator('[data-numero-das-conversas]')
    await bloco.getByRole('button', { name: 'Conectar WhatsApp' }).click()
    await expect(bloco.getByAltText('QR code para conectar o WhatsApp')).toBeVisible()

    const { data } = await db().from('platform_chat_numero').select('config').single<{ config: Record<string, unknown> }>()
    expect(temSegredoEmTextoPuro(data!.config)).toBe(false)
    token = decifrarSegredos(data!.config).token as string
    expect(falsa.para('/webhook').at(-1)!.corpo.url).toBe(`${SIS()}/api/webhooks/uazapi`)

    falsa.conectadas.set(token, { jid: '5519988887777:3@s.whatsapp.net', nome: 'BellarisOS' })
    await expect(bloco).toContainText('Conectado · (19) 98888-7777 (BellarisOS)', { timeout: 15_000 })
    // O histórico vem sozinho ao conectar.
    await expect(bloco).toContainText('Histórico: 0 conversas.', { timeout: 15_000 })
  })
})

test('a mensagem que chega aparece sozinha, conta no menu, e abrir zera; a repetida não entra de novo', async ({ browser }) => {
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/conversas`)
    await expect(p.locator('[data-tempo-real]').first()).toHaveAttribute('data-estado', 'ligado', { timeout: 20_000 })
    const entrega = mensagem(SEM_9(7), { text: 'Quero saber do plano' }, { name: 'Ana Prado' })
    expect((await postar(p, entrega)).status()).toBe(200)
    expect((await postar(p, entrega)).status()).toBe(200)
    const item = p.locator('[data-conversa]', { hasText: 'Ana Prado' })
    await expect(item).toContainText('Quero saber do plano')
    await expect(item).toContainText('Sem rede')
    await expect(item.getByLabel('1 não lidas')).toBeVisible()
    await expect(menu(p).getByLabel('1 não lidas')).toBeVisible()

    await item.click()
    await expect(bolha(p, 'Quero saber do plano')).toHaveCount(1)
    await expect(menu(p).getByLabel(/não lidas/)).toHaveCount(0)
    await expect.poll(async () => (await conversaDe(SEM_9(7)))[0]?.nao_lidas).toBe(0)
  })
})

test('responder daqui: sai uma vez, com quem respondeu, e o eco e os recibos não duplicam', async ({ browser }) => {
  const c = (await conversaDe(SEM_9(7)))[0]!
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/conversas?c=${c.id}`)
    const campo = p.getByLabel('Mensagem', { exact: true })
    falsa.proximoId = `SAI${marca}`
    await campo.fill('Claro!')
    await campo.press('Shift+Enter')
    await campo.pressSequentially('Já te explico')
    await campo.press('Enter')
    await expect(bolha(p, 'Já te explico').getByLabel('Enviada')).toBeVisible()
    await expect(campo).toHaveValue('')
    expect(falsa.para('/send/text').at(-1)!.corpo).toMatchObject({ number: SEM_9(7), text: 'Claro!\nJá te explico' })

    await postar(p, mensagem(SEM_9(7), { fromMe: true, messageid: `SAI${marca}`, text: 'Claro!\nJá te explico', status: 'DELIVERED' }))
    await expect(bolha(p, 'Já te explico').getByLabel('Entregue')).toBeVisible()
    await postar(p, { token, message: { messageid: `SAI${marca}`, status: 'READ' } })
    await postar(p, { token, message: { messageid: `SAI${marca}`, status: 'DELIVERED' } })
    await expect(bolha(p, 'Já te explico').getByLabel('Lida')).toBeVisible()
    await expect(bolha(p, 'Já te explico')).toHaveCount(1)
  })
  const ms = await mensagensDe(c.id)
  expect(ms).toHaveLength(2)
  expect(ms[1]).toMatchObject({ saiu: true, situacao: 'lida', staff_id: admin.staffId })
})

test('o eco que chega antes de o envio terminar vira a mesma mensagem', async () => {
  const c = (await conversaDe(SEM_9(7)))[0]!
  const { data: id } = await db().rpc('chat_escrever', { p_conversa: c.id, p_staff: admin.staffId, p_nome: 'X', p_texto: 'corrida', p_tipo: 'texto', p_path: null, p_arquivo: null, p_mime: null })
  const contato = { telefone: SEM_9(7), nome: null, aliases: [SEM_9(7)] }
  await db().rpc('chat_gravar', { p_contato: contato, p_mensagens: [{ externo_id: `ECO${marca}`, saiu: true, texto: 'corrida', em: new Date().toISOString() }] })
  await db().rpc('chat_situacao', { p_externo: `ECO${marca}`, p_situacao: 'entregue' })
  await db().rpc('chat_enviada', { p_id: id, p_externo: `ECO${marca}` })
  const iguais = (await mensagensDe(c.id)).filter(m => m.texto === 'corrida')
  expect(iguais).toHaveLength(1)
  expect(iguais[0]).toMatchObject({ id, situacao: 'entregue', staff_id: admin.staffId })
})

test('a resposta pelo celular entra e zera as não lidas; grupo e token errado não entram', async ({ page }) => {
  await postar(page, mensagem(SEM_9(7), { text: 'Oi?' }))
  const c = (await conversaDe(SEM_9(7)))[0]!
  expect(c.nao_lidas).toBe(1)
  await postar(page, mensagem(SEM_9(7), { text: 'Respondi do celular', fromMe: true, sender_pn: '5519900000000@s.whatsapp.net', status: 'SERVER_ACK' }))
  const depois = (await conversaDe(SEM_9(7)))[0]!
  expect(depois).toMatchObject({ id: c.id, nao_lidas: 0, ultima_texto: 'Respondi do celular', ultima_saiu: true })

  const antes = (await mensagensDe(c.id)).length
  await postar(page, { ...mensagem(SEM_9(7), { text: 'intruso' }), token: 'errado' })
  await postar(page, mensagem('120363000000000000', { chatid: '120363000000000000@g.us', isGroup: true, text: 'grupo' }))
  await page.request.post(`${SIS()}/api/webhooks/uazapi`, { data: 'não é json', headers: { 'content-type': 'text/plain' } })
  expect((await mensagensDe(c.id)).length).toBe(antes)
  expect((await db().from('platform_chat_conversas').select('id')).data).toHaveLength(1)
  // A edição corrige a mensagem, sem outra bolha.
  const oi = (await mensagensDe(c.id)).find(m => m.texto === 'Oi?')!
  await postar(page, mensagem(SEM_9(7), { text: 'Oi, tudo bem?', edited: oi.externo_id }))
  expect((await mensagensDe(c.id)).find(m => m.id === oi.id)!.texto).toBe('Oi, tudo bem?')
  expect((await mensagensDe(c.id)).length).toBe(antes)
})

test('o envio recusado fica com o motivo, e "Tentar de novo" manda a mesma mensagem', async ({ browser }) => {
  const c = (await conversaDe(SEM_9(7)))[0]!
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/conversas?c=${c.id}`)
    falsa.recusa = { status: 500, error: 'the number is not on WhatsApp' }
    await p.getByLabel('Mensagem', { exact: true }).fill('Vai falhar')
    await p.getByRole('button', { name: 'Enviar' }).click()
    await expect(bolha(p, 'Vai falhar')).toContainText('Este número não tem WhatsApp.')
    falsa.recusa = null
    await bolha(p, 'Vai falhar').getByRole('button', { name: 'Tentar de novo' }).click()
    await expect(bolha(p, 'Vai falhar').getByLabel('Enviada')).toBeVisible()
    await expect(bolha(p, 'Vai falhar')).toHaveCount(1)
  })
})

test('a foto sai com a legenda e a que chega abre daqui; o arquivo maior que 10 MB passa inteiro', async ({ browser }) => {
  const c = (await conversaDe(SEM_9(7)))[0]!
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/conversas?c=${c.id}`)
    const anexar = async (name: string, mimeType: string, buffer: Buffer) => {
      await p.locator('.conversas-escrever input[type=file]').setInputFiles({ name, mimeType, buffer })
    }
    await anexar('tela.png', 'image/png', PNG)
    await p.getByPlaceholder('Legenda (opcional)').fill('A tela nova')
    // A conexão cai no envio: o arquivo e a legenda voltam para o campo.
    await p.route('**/conversas**', r => r.request().method() === 'POST' ? r.abort() : r.continue())
    await p.getByPlaceholder('Legenda (opcional)').press('Enter')
    await expect(p.getByText('Não consegui enviar. Tente de novo.')).toBeVisible()
    await expect(p.getByPlaceholder('Legenda (opcional)')).toHaveValue('A tela nova')
    await p.unroute('**/conversas**')
    await p.getByPlaceholder('Legenda (opcional)').press('Enter')
    await expect(bolha(p, 'A tela nova').getByLabel('Enviada')).toBeVisible()
    const enviada = falsa.para('/send/media').at(-1)!.corpo
    expect(enviada).toMatchObject({ number: SEM_9(7), type: 'image', text: 'A tela nova' })
    expect((await p.request.get(String(enviada.file))).status()).toBe(200)
    await expect.poll(() => bolha(p, 'A tela nova').getByRole('img', { name: 'Foto' }).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1)

    await anexar('grande.pdf', 'application/pdf', Buffer.alloc(15 * 1024 * 1024, 7))
    await p.locator('.conversas-escrever').getByRole('button', { name: 'Enviar' }).first().click()
    await expect(bolha(p, 'grande.pdf').getByLabel('Enviada')).toBeVisible({ timeout: 30_000 })
    const pdf = await p.request.get(String(falsa.para('/send/media').at(-1)!.corpo.file))
    expect((await pdf.body()).length).toBe(15 * 1024 * 1024)

    await postar(p, mensagem(SEM_9(7), { mediaType: 'image', fileURL: `${falsa.url}/arquivo`, text: '' }))
    await expect.poll(async () => (await mensagensDe(c.id)).at(-1)!.midia_path).not.toBeNull()
    await expect(p.locator('.conversas-item-resumo').first()).toHaveText('Foto')
  })
})

test('a rede é reconhecida pelo telefone, com ou sem o 9; duas com o mesmo ficam sem rede; a escolhida à mão não muda', async ({ browser }) => {
  // O nome sem a marca: a rede de teste não se liga sozinha.
  await db().from('tenants').update({ name: `Estética Conversa ${marca}`, phone: `(19) 9${8}${sufixo.slice(0, 3)}-${sufixo.slice(3)}`, plan_status: 'trial', trial_ends_at: new Date(Date.now() + 5.5 * 86_400_000).toISOString() }).eq('id', rede.tenantId)
  await db().from('tenants').update({ name: `Estética Gêmea ${marca}` }).eq('id', gemea.tenantId)
  await com(browser, admin, async p => {
    await postar(p, mensagem(SEM_9(8), { text: 'sou da rede' }, { name: 'Bia' }))
    const c = (await conversaDe(SEM_9(8)))[0]!
    expect(c.tenant_id).toBe(rede.tenantId)

    // O mesmo telefone em duas redes: não escolhe.
    await db().from('users').update({ phone: COM_9(6) }).in('tenant_id', [rede.tenantId, gemea.tenantId])
    await postar(p, mensagem(SEM_9(6), { text: 'sou das duas' }, { name: 'Caio' }))
    const dois = (await conversaDe(SEM_9(6)))[0]!
    expect(dois.tenant_id).toBeNull()

    await p.goto(`${SIS()}/conversas?c=${c.id}`)
    const lado = p.getByRole('complementary', { name: 'A rede da conversa' })
    await expect(lado).toContainText(`Estética Conversa ${marca}`)
    await expect(lado).toContainText('faltam 6 dias')
    await expect(lado.getByRole('link', { name: 'Abrir a rede' })).toHaveAttribute('href', `/redes/${rede.tenantId}`)
    await lado.getByRole('button', { name: 'Trocar rede' }).click()
    await lado.getByLabel('Nome da rede').fill(`estetica gemea ${marca}`)
    await lado.getByRole('button', { name: `Estética Gêmea ${marca}` }).click()
    await expect(lado.locator('.conversas-rede-nome')).toHaveText(`Estética Gêmea ${marca}`)
    await postar(p, mensagem(SEM_9(8), { text: 'de novo' }))
    expect((await conversaDe(SEM_9(8)))[0]!.tenant_id).toBe(gemea.tenantId)
    await lado.getByRole('button', { name: 'Trocar rede' }).click()
    await lado.getByRole('button', { name: 'Deixar sem rede' }).click()
    await expect(lado.locator('.conversas-rede-nome')).toHaveText('Sem rede')
    await postar(p, mensagem(SEM_9(8), { text: 'outra vez' }))
    expect((await conversaDe(SEM_9(8)))[0]!.tenant_id).toBeNull()
  })
  const { data: log } = await db().from('platform_audit_log').select('dados').eq('kind', 'conversas.rede').eq('staff_id', admin.staffId)
  expect(log).toHaveLength(2)
  expect(JSON.stringify(log)).not.toContain('sou da rede')
})

test('"Conversar" abre a conversa da rede, vazia se não houver, e nada sai', async ({ browser }) => {
  await db().from('tenants').update({ phone: COM_9(9).slice(2) }).eq('id', gemea.tenantId)
  const antes = falsa.chamadas.filter(x => x.caminho.startsWith('/send/')).length
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/redes/${gemea.tenantId}`)
    await p.getByRole('button', { name: 'Conversar' }).click()
    await p.waitForURL(/\/conversas\?c=/)
    await expect(p.locator('.conversas-rede .conversas-rede-nome')).toHaveText(`Estética Gêmea ${marca}`)
    await expect(p.locator('.conversas-bolha')).toHaveCount(0)
    await p.getByLabel('Mensagem', { exact: true }).fill('Olá!')
    await p.getByLabel('Mensagem', { exact: true }).press('Enter')
    await expect(bolha(p, 'Olá!').getByLabel('Enviada')).toBeVisible()
    expect(falsa.para('/send/text').at(-1)!.corpo.number).toBe(COM_9(9))
    // A resposta vem sem o 9 e cai na mesma conversa.
    await postar(p, mensagem(SEM_9(9), { text: 'Olá, aqui é a gêmea' }))
    await expect(bolha(p, 'aqui é a gêmea')).toBeVisible()
    expect(await conversaDe(SEM_9(9))).toHaveLength(1)

    // Em teste, na linha da rede.
    await p.goto(`${SIS()}/em-teste`)
    await p.locator(`[data-rede-em-teste="${rede.tenantId}"]`).getByRole('button', { name: 'Conversar' }).click()
    await p.waitForURL(/\/conversas\?c=/)
  })
  expect(falsa.chamadas.filter(x => x.caminho.startsWith('/send/')).length).toBe(antes + 1)
  await db().from('tenants').update({ phone: null }).eq('id', gemea.tenantId)
})

test('o contato que aparece primeiro sem telefone vira a mesma conversa quando o telefone chega', async ({ page }) => {
  const lid = `9${sufixo}1234567@lid`
  await postar(page, mensagem(SEM_9(4), { text: 'um', chatid: lid, sender_pn: undefined, sender: lid }, { phone: '', name: 'Duda' }))
  await postar(page, mensagem(SEM_9(4), { text: 'dois' }))
  await postar(page, mensagem(SEM_9(4), { text: 'três', chatid: lid }))
  const cs = await conversaDe(lid)
  expect(cs).toHaveLength(1)
  expect(cs[0]).toMatchObject({ telefone: SEM_9(4), nome: 'Duda', nao_lidas: 3 })
  expect((await mensagensDe(cs[0]!.id)).map(m => m.texto).sort()).toEqual(['dois', 'três', 'um'])
})

test('a conversa aberta que se une a outra segue aberta, com o que estava escrito', async ({ browser }) => {
  const lid = `3${sufixo}1234567@lid`, fone = SEM_9(0)
  await com(browser, admin, async p => {
    await postar(p, mensagem(fone, { text: 'pelo privado', chatid: lid, sender_pn: undefined, sender: lid }, { phone: '', name: 'Iara' }))
    const antiga = (await conversaDe(lid))[0]!.id
    await p.goto(`${SIS()}/conversas?c=${antiga}`)
    const campo = p.getByLabel('Mensagem', { exact: true })
    await campo.fill('rascunho')
    await postar(p, mensagem(fone, { text: 'pelo telefone' }))
    await postar(p, mensagem(fone, { text: 'pelos dois', chatid: lid }))
    await expect(bolha(p, 'pelos dois')).toBeVisible()
    await expect(bolha(p, 'pelo privado')).toBeVisible()
    await expect(bolha(p, 'pelo telefone')).toBeVisible()
    expect((await conversaDe(lid))[0]!.id).not.toBe(antiga)
    await expect(campo).toHaveValue('rascunho')
    await campo.press('Enter')
    await expect(bolha(p, 'rascunho').getByLabel('Enviada')).toBeVisible()
    await p.reload()
    await expect(bolha(p, 'rascunho')).toBeVisible()
  })
})

test('o documento que chega mostra o nome e baixa com ele', async ({ browser }) => {
  await com(browser, admin, async p => {
    await postar(p, mensagem(SEM_9(7), { mediaType: 'document', mimetype: 'application/pdf', fileURL: `${falsa.url}/arquivo`, content: { fileName: 'Contrato março.pdf' } }))
    const c = (await conversaDe(SEM_9(7)))[0]!
    await expect.poll(async () => (await mensagensDe(c.id)).at(-1)!.midia_path).not.toBeNull()
    await p.goto(`${SIS()}/conversas?c=${c.id}`)
    const link = p.getByRole('link', { name: 'Contrato março.pdf' })
    await expect(link).toBeVisible()
    const r = await p.request.get(`${SIS()}${await link.getAttribute('href')}`)
    expect(r.status()).toBe(200)
    expect(r.headers()['content-disposition']).toMatch(/mar(ç|%C3%A7)o\.pdf/i)
  })
})

test('o nome que vem vazio na entrega sai do perfil ou é perguntado ao WhatsApp', async ({ page }) => {
  await postar(page, mensagem(SEM_9(2), { text: 'oi', senderName: 'Fê do perfil' }, { name: '' }))
  await expect.poll(async () => (await conversaDe(SEM_9(2)))[0]?.nome).toBe('Fê do perfil')
  falsa.nomes.set(SEM_9(1), 'Gil perguntado')
  await postar(page, mensagem(SEM_9(1), { text: 'oi' }, { name: '' }))
  await expect.poll(async () => (await conversaDe(SEM_9(1)))[0]?.nome).toBe('Gil perguntado')
})

test('a busca acha pelo nome sem acento, pelo telefone e pela rede', async ({ browser }) => {
  await com(browser, admin, async p => {
    for (const [q, quem] of [['ANA PRADO', 'Ana Prado'], [`4${sufixo.slice(0, 4)}`, 'Duda'], ['estetica gemea', 'Estética Gêmea']] as const) {
      await p.goto(`${SIS()}/conversas?q=${encodeURIComponent(q)}`)
      await expect(p.locator('[data-conversa]'), q).toHaveCount(1)
      await expect(p.locator('[data-conversa]')).toContainText(quem)
    }
    await p.goto(`${SIS()}/conversas?q=ninguem`)
    await expect(p.getByText('Nenhuma conversa encontrada.')).toBeVisible()
  })
})

test('o histórico entra lido, sem as mídias e sem repetir', async ({ browser }) => {
  const fone = SEM_9(3), chatid = `${fone}@s.whatsapp.net`
  const ha = (d: number) => Date.now() - d * 86_400_000
  falsa.historico = {
    chats: [{ wa_chatid: chatid, phone: fone, wa_name: 'Edu', wa_lastMsgTimestamp: ha(1) }, { wa_chatid: '5519300000000@s.whatsapp.net', wa_lastMsgTimestamp: ha(200) }],
    mensagens: { [chatid]: [
      { chatid, messageid: `H2${marca}`, fromMe: true, text: 'respondi antes', messageTimestamp: ha(1) },
      { chatid, messageid: `H1${marca}`, fromMe: false, mediaType: 'image', text: '', messageTimestamp: ha(2) },
      { chatid, messageid: `H0${marca}`, fromMe: false, text: 'velha demais', messageTimestamp: ha(190) },
    ] },
  }
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/configuracoes`)
    const bloco = p.locator('[data-numero-das-conversas]')
    for (let i = 0; i < 2; i++) {
      await bloco.getByRole('button', { name: 'Trazer histórico' }).click()
      await expect.poll(async () => (await db().from('platform_chat_numero').select('historico_situacao').single()).data?.historico_situacao, { timeout: 20_000 }).toBe('concluido')
      await p.reload()
      await expect(bloco).toContainText('Histórico: 1 conversa.')
    }
  })
  const c = (await conversaDe(fone))[0]!
  expect(c).toMatchObject({ nome: 'Edu', nao_lidas: 0 })
  expect((await mensagensDe(c.id)).map(m => [m.tipo, m.texto, m.saiu, m.midia_path])).toEqual([['image', '', false, null], ['texto', 'respondi antes', true, null]])
})

test('o GERENTE lê sem zerar nem escrever; o SUPORTE não entra; a sessão não lê as tabelas', async ({ browser, page }) => {
  await postar(page, mensagem(SEM_9(7), { text: 'para o gerente' }))
  const c = (await conversaDe(SEM_9(7)))[0]!
  await com(browser, gerente, async p => {
    await p.goto(`${SIS()}/conversas?c=${c.id}`)
    await expect(bolha(p, 'para o gerente')).toBeVisible()
    await expect(p.getByLabel('Mensagem', { exact: true })).toHaveCount(0)
    await expect(p.getByRole('button', { name: /Trocar rede|Ligar a uma rede/ })).toHaveCount(0)
    await p.goto(`${SIS()}/configuracoes`)
    await expect(p.locator('[data-numero-das-conversas]')).toContainText('Conectado')
    await expect(p.locator('[data-numero-das-conversas]').getByRole('button')).toHaveCount(0)
    await p.goto(`${SIS()}/redes/${rede.tenantId}`)
    await expect(p.getByRole('button', { name: 'Conversar' })).toHaveCount(0)
  })
  expect((await conversaDe(SEM_9(7)))[0]!.nao_lidas).toBe(1)

  const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  expect((await anon.request.get(`${SIS()}/api/conversas/nao-lidas`, { maxRedirects: 0 })).status()).toBeGreaterThanOrEqual(300)
  expect((await anon.request.get(`${SIS()}/api/conversas/midia/${c.id}`, { maxRedirects: 0 })).status()).toBeGreaterThanOrEqual(300)
  await anon.close()

  const sessao = (t: string) => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${t}` } } })
  for (const t of ['platform_chat_numero', 'platform_chat_conversas', 'platform_chat_mensagens']) {
    expect((await sessao(admin.accessToken).from(t).select('*')).error, t).not.toBeNull()
  }
  expect((await sessao(admin.accessToken).from('platform_chat_sinais').select('id')).data).toHaveLength(1)
  expect((await sessao(suporte.accessToken).from('platform_chat_sinais').select('id')).data).toHaveLength(0)
  expect((await sessao(admin.accessToken).from('platform_chat_sinais').update({ updated_at: new Date().toISOString() }).eq('id', 1)).error).not.toBeNull()
  expect((await sessao(admin.accessToken).rpc('chat_rede', { p_tenant: rede.tenantId })).error).not.toBeNull()
})

test('no celular, uma coluna por vez, e a rede num botão', async ({ browser }) => {
  const c = (await conversaDe(SEM_9(7)))[0]!
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/conversas`)
    expect((await p.getByLabel('Buscar conversa').locator('..').boundingBox())!.height).toBeLessThan(60)
    await p.locator(`[data-conversa="${c.id}"]`).click()
    await expect(p.getByLabel('Mensagem', { exact: true })).toBeInViewport({ ratio: 1 })
    await expect(p.getByLabel('Lista de conversas')).toBeHidden()
    await expect(bolha(p, 'para o gerente')).toBeInViewport()
    expect(await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([390, 844])
    await p.getByRole('button', { name: 'Sem rede' }).click()
    await expect(p.getByRole('dialog').getByRole('button', { name: 'Ligar a uma rede' })).toBeVisible()
    await p.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click()
    await p.getByRole('link', { name: 'Voltar às conversas' }).click()
    await expect(p.getByLabel('Lista de conversas')).toBeVisible()
  }, { width: 390, height: 844 })
})

test('número caído avisa e trava o envio; remover apaga a conexão e mantém as conversas', async ({ browser }) => {
  const c = (await conversaDe(SEM_9(7)))[0]!
  await com(browser, admin, async p => {
    await p.goto(`${SIS()}/conversas?c=${c.id}`)
    await expect(p.getByLabel('Mensagem', { exact: true })).toBeVisible()
    falsa.conectadas.delete(token)
    await postar(p, { token, instance: { status: 'disconnected' } })
    await expect(p.getByText('O WhatsApp está desconectado.')).toBeVisible()
    await expect(p.getByLabel('Mensagem', { exact: true })).toHaveCount(0)
    await expect(bolha(p, 'Já te explico')).toBeVisible()

    await p.getByRole('link', { name: 'Conectar o WhatsApp' }).click()
    const bloco = p.locator('[data-numero-das-conversas]')
    await bloco.getByRole('button', { name: 'Conectar de novo' }).click()
    await expect(bloco.getByAltText('QR code para conectar o WhatsApp')).toBeVisible()
    await bloco.getByRole('button', { name: 'Remover' }).click()
    const confirmar = p.getByRole('alertdialog').getByRole('button', { name: 'Remover' })
    // O servidor fora: o número fica. A conexão que não existe mais lá: sai daqui também.
    falsa.recusaAoRemover = 500
    await confirmar.click()
    await expect(bloco.getByRole('alert')).toBeAttached()
    expect((await db().from('platform_chat_numero').select('id')).data).toHaveLength(1)
    falsa.recusaAoRemover = 401
    await confirmar.click()
    await expect(bloco).toContainText('Nenhum número conectado.')
    expect(falsa.para('/instance').at(-1)!.token).toBe(token)
    await p.goto(`${SIS()}/conversas?c=${c.id}`)
    await expect(bolha(p, 'Já te explico')).toBeVisible()
  })
})
