import { test, expect, type Browser, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { subirGraphFalsa, type GraphFalsa } from './apoio/graph-falsa'

/** O cabeçalho com imagem: criar, mandar pelo inbox e tentar de novo (o Heitor, 23/12). */
test.describe.configure({ timeout: 90_000 })
const marca = Date.now().toString(36)
const db = () => banco()
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
let rede: OutraRede, admin: MembroDeTeste, graph: GraphFalsa
let numero: { id: string; fone: string; waba: string }
test.beforeAll(async () => {
  test.setTimeout(120_000)
  ;[rede, graph] = await Promise.all([criarOutraRede(`tci${marca}`), subirGraphFalsa()])
  admin = await criarMembro(`tca${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  const fone = `6${Date.now()}`, waba = `WI${marca}`
  const { data, error } = await db().from('whatsapp_numbers').insert({ tenant_id: rede.tenantId, provider: 'official', label: `${PREFIXO} imagem`, is_active: true, is_default: true, phone_number_id: fone, waba_id: waba,
    config: { accessToken: 'tok-img', phoneNumberId: fone, wabaId: waba, graphBase: graph.url } }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  numero = { id: data!.id, fone, waba }
  graph.responder('/message_templates', { data: [] })
  graph.responder('/app', { id: 'app-1' })
  graph.responderPost('/uploads', { id: 'upload:sessao-1' })
  graph.responderPost('/upload:sessao-1', { h: 'handle-1' })
  graph.responderPost('/media', { id: 'midia-1' })
})
test.afterAll(async () => { await admin?.limpar(); await rede?.limpar(); await graph?.fechar() })

async function como<T>(browser: Browser, fn: (p: Page) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ storageState: admin.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}
async function template(comImagem: boolean) {
  const path = comImagem ? `${rede.tenantId}/templates/${randomUUID()}.png` : null
  if (path) expect((await db().storage.from('inbox-media').upload(path, PNG, { contentType: 'image/png' })).error).toBeNull()
  const nome = `img_${randomUUID().slice(0, 8)}`
  const { data, error } = await db().from('message_templates').insert({ tenant_id: rede.tenantId, waba_id: numero.waba, name: nome, language: 'pt_BR', category: 'MARKETING', body_text: 'Promoção da semana', status: 'APPROVED',
    meta_template_id: randomUUID(), header_formato: 'IMAGE', header_imagem_path: path }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return { id: data!.id, nome, path }
}
async function conversa() {
  const fone = `5548994${String(Date.now()).slice(-6)}`
  const { data, error } = await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', whatsapp_number_id: numero.id, contact_phone: fone, contact_external_id: fone, contact_aliases: [fone],
    contact_name: `Cliente ${fone.slice(-4)}`, status: 'open', provider: 'official' }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
const enviados = () => graph.terminadasEm('/messages')
const comImagem = [{ type: 'header', parameters: [{ type: 'image', image: { id: 'midia-1' } }] }]
async function abrir(p: Page, id: string, nome: string) {
  await p.goto(`/admin/inbox?c=${id}`)
  await p.getByRole('button', { name: /template/i }).first().click()
  const janela = p.getByRole('dialog', { name: 'Enviar template' })
  const lista = janela.getByRole('combobox')
  await expect(lista).toBeVisible({ timeout: 20_000 })
  await lista.selectOption({ label: nome })
  return janela
}

test('criar com imagem manda o exemplo à Meta', async ({ browser }) => {
  const nome = `novo_${marca}`
  await como(browser, async p => {
    await p.goto('/admin/templates')
    await p.locator('[data-tour="templates-novo"]').click()
    await p.getByPlaceholder('lembrete_consulta').fill(nome)
    await p.getByRole('button', { name: 'Imagem', exact: true }).click()
    await p.locator('input[type=file][name=imagem-do-cabecalho]').setInputFiles({ name: 'promo.png', mimeType: 'image/png', buffer: PNG })
    await expect(p.getByRole('img', { name: 'Imagem do cabeçalho' }).first()).toBeVisible({ timeout: 20_000 })
    await p.getByPlaceholder(/Passando para lembrar/).fill('Promoção da semana')
    await p.getByRole('button', { name: 'Enviar para aprovação' }).click()
    await expect.poll(() => graph.chamadas.filter(c => c.metodo === 'POST' && c.caminho.endsWith('/message_templates') && c.corpo.name === nome).length, { timeout: 30_000 }).toBe(1)
  })
  const criado = graph.chamadas.find(c => c.metodo === 'POST' && c.caminho.endsWith('/message_templates') && c.corpo.name === nome)!
  expect((criado.corpo.components as unknown[])[0]).toEqual({ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['handle-1'] } })
  const sessao = graph.terminadasEm('/uploads')[0]!
  expect(sessao.caminho).toContain('app-1')
  expect(sessao.busca).toMatchObject({ file_length: String(PNG.length), file_type: 'image/png' })
})

test('pelo inbox a imagem do template vai junto, fica no histórico e "Tentar de novo" a repete', async ({ browser }) => {
  const t = await template(true), c = await conversa()
  await como(browser, async p => {
    const janela = await abrir(p, c, t.nome)
    await expect(janela.getByRole('img')).toBeVisible()
    const antes = enviados().length
    await janela.getByRole('button', { name: 'Enviar', exact: true }).click()
    await expect.poll(() => enviados().length, { timeout: 20_000 }).toBe(antes + 1)
    expect((enviados().at(-1)!.corpo.template as { components: unknown }).components).toEqual(comImagem)
    const ler = async () => (await db().from('messages').select('id, media_type, media_path, status').eq('conversation_id', c).single()).data!
    await expect.poll(async () => (await ler()).status).toBe('sent')
    const m = await ler()
    expect(m).toMatchObject({ media_type: 'image', media_path: t.path })
    await db().from('messages').update({ status: 'failed', erro_texto: 'x' }).eq('id', m.id)
    await p.reload()
    await p.getByRole('button', { name: 'Tentar de novo' }).click()
    await expect.poll(() => enviados().length, { timeout: 20_000 }).toBe(antes + 2)
    expect((enviados().at(-1)!.corpo.template as { components: unknown }).components).toEqual(comImagem)
  })
})

test('o importado sem imagem pede uma no envio', async ({ browser }) => {
  const t = await template(false), c = await conversa()
  await como(browser, async p => {
    const janela = await abrir(p, c, t.nome)
    const enviar = janela.getByRole('button', { name: 'Enviar', exact: true })
    await expect(enviar).toBeDisabled()
    await janela.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
    await expect(enviar).toBeEnabled({ timeout: 20_000 })
    const antes = enviados().length
    await enviar.click()
    await expect.poll(() => enviados().length, { timeout: 20_000 }).toBe(antes + 1)
    expect((enviados().at(-1)!.corpo.template as { components: unknown }).components).toEqual(comImagem)
  })
  // O template é configuração da rede: escolher ao enviar não o muda.
  expect((await db().from('message_templates').select('header_imagem_path').eq('id', t.id).single()).data!.header_imagem_path).toBeNull()
})
