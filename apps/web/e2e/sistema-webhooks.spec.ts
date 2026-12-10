import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { chamarAcao } from './apoio/acao-direta'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { subirReceptor, type ReceptorDeWebhook } from './apoio/receptor-de-webhook'

/**
 * A aba Webhooks do sistema (desenho de 2026-12-09, Tarefa 3): o ADMIN
 * cadastra, testa e apaga os webhooks e reenvia o envio que falhou; o GERENTE
 * só vê, e as actions o recusam. O envio de verdade é o da Tarefa 2
 * (`sistema-webhooks-envio.spec.ts`); aqui é a tela e as actions.
 *
 * Contra o BUILD: o sistema sobe com `WEBHOOKS_HTTP_LOCAL_TESTE`, que deixa o
 * receptor em `http://127.0.0.1`. A fila é global: o que se confere é só o
 * deste webhook e desta rede.
 */
test.skip(!plataformaNoAr(), 'a aba mora no app do sistema: só contra o build')

const marca = Date.now().toString(36)
const db = () => banco()
const SIS = () => urlDaPlataforma('sistema')
const ROTA = () => `${SIS()}/webhooks`

let admin: AtendenteDeTeste
let gerente: AtendenteDeTeste
let outra: OutraRede
let receptor: ReceptorDeWebhook
let nome = `[e2e] Escala ${marca}`
let webhookId = ''
let envioId = ''
const nomeDaRede = `[e2e] Outra rede wh${marca}`

test.beforeAll(async () => {
  test.setTimeout(240_000)
  admin = await criarAtendente(`whad${marca}`, { papel: 'ADMIN' })
  gerente = await criarAtendente(`whge${marca}`, { papel: 'GERENTE' })
  outra = await criarOutraRede(`wh${marca}`)
  receptor = await subirReceptor()
})

test.afterAll(async () => {
  const falhas: string[] = []
  if (outra) {
    const { error } = await db().from('platform_webhook_envios').delete().eq('tenant_id', outra.tenantId)
    if (error) falhas.push(`envios: ${error.message}`)
  }
  const { error } = await db().from('platform_webhooks').delete().like('nome', `[e2e]%${marca}%`)
  if (error) falhas.push(`webhooks: ${error.message}`)
  if (receptor) await receptor.fechar()
  if (outra) await outra.limpar()
  for (const a of [gerente, admin]) if (a) await a.limpar()
  expect(falhas).toEqual([])
})

test.beforeEach(() => {
  if (receptor) { receptor.recebidos.length = 0; receptor.status = 200; receptor.atrasoMs = 0 }
})

/** O que chegou ao receptor com esta carga (o webhook [e2e] recebe toda rede [e2e] que paga ao lado). */
const recebidosCom = (name: string) => receptor.recebidos.filter(r => (r.corpo as { name?: string } | null)?.name === name)
const NOME_DO_TESTE = 'Teste do BellarisOS'
const nomeDoReenvio = `Rede reenvio ${marca}`

async function com(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

const tabelaDosWebhooks = (p: Page) => p.getByRole('table', { name: 'Webhooks' })
const tabelaDosEnvios = (p: Page) => p.getByRole('table', { name: 'Envios recentes' })
const linhaDoWebhook = (p: Page, n: string) => tabelaDosWebhooks(p).getByRole('row').filter({ hasText: n })
const linhaDoEnvio = (p: Page) => tabelaDosEnvios(p).getByRole('row').filter({ hasText: nomeDaRede })

async function registros(kind: string) {
  const { data, error } = await db().from('platform_audit_log').select('dados').eq('staff_id', admin.staffId).eq('kind', kind)
  expect(error, `ler os registros ${kind}`).toBeNull()
  return (data ?? []) as { dados: Record<string, unknown> }[]
}

async function envio() {
  const { data, error } = await db().from('platform_webhook_envios')
    .select('id, webhook_id, webhook_nome, situacao, tentativas, enviando_em, ultimo_status')
    .eq('id', envioId).maybeSingle<{ id: string; webhook_id: string | null; webhook_nome: string; situacao: string; tentativas: number; enviando_em: string | null; ultimo_status: number | null }>()
  expect(error, 'ler o envio').toBeNull()
  return data
}

test.describe.configure({ mode: 'serial' })

test('o ADMIN cria um webhook pela aba e ele aparece na lista com o endereço', async ({ browser }) => {
  await com(browser, admin.estado, async p => {
    await p.goto(ROTA())
    await expect(p.getByRole('heading', { name: 'Webhooks', exact: true, level: 1 })).toBeVisible({ timeout: 20_000 })
    await p.getByRole('button', { name: 'Novo webhook' }).click()
    const janela = p.getByRole('dialog', { name: 'Novo webhook' })
    await janela.getByLabel('Nome').fill(nome)
    await janela.getByLabel('Endereço').fill(receptor.url)
    await janela.getByRole('button', { name: 'Criar webhook' }).click()
    await expect(janela, 'a janela fecha ao criar').toHaveCount(0, { timeout: 15_000 })
    const linha = linhaDoWebhook(p, nome)
    await expect(linha).toContainText(receptor.url)
    await expect(linha).toContainText('Quando uma rede assina')
    await expect(linha).toContainText('Ligado')
  })
  const { data, error } = await db().from('platform_webhooks').select('id, url, ativo, evento').eq('nome', nome)
    .single<{ id: string; url: string; ativo: boolean; evento: string }>()
  expect(error).toBeNull()
  expect(data).toMatchObject({ url: receptor.url, ativo: true, evento: 'rede.assinou' })
  webhookId = data!.id
  expect((await registros('webhook.criado')).map(r => r.dados)).toContainEqual(expect.objectContaining({ nome, url: receptor.url, ativo: true }))
})

test('endereço sem https é recusado', async ({ browser }) => {
  const recusado = `[e2e] Sem https ${marca}`
  await com(browser, admin.estado, async p => {
    await p.goto(ROTA())
    await p.getByRole('button', { name: 'Novo webhook' }).click({ timeout: 20_000 })
    const janela = p.getByRole('dialog', { name: 'Novo webhook' })
    await janela.getByLabel('Nome').fill(recusado)
    await janela.getByLabel('Endereço').fill('http://exemplo.com.br/hook')
    await janela.getByRole('button', { name: 'Criar webhook' }).click()
    await expect(janela.getByText('O endereço precisa começar com https://.')).toBeVisible({ timeout: 15_000 })
  })
  expect((await db().from('platform_webhooks').select('id').eq('nome', recusado)).data ?? []).toHaveLength(0)
})

test('Enviar teste manda a carga de teste e mostra o código', async ({ browser }) => {
  await com(browser, admin.estado, async p => {
    await p.goto(ROTA())
    const linha = linhaDoWebhook(p, nome)
    await linha.getByRole('button', { name: 'Enviar teste' }).click({ timeout: 20_000 })
    await expect(linha).toContainText('200', { timeout: 15_000 })
  })
  expect(recebidosCom(NOME_DO_TESTE)).toHaveLength(1)
  expect(recebidosCom(NOME_DO_TESTE)[0]!.corpo).toEqual({
    name: 'Teste do BellarisOS', email: 'teste@bellarisos.com', phone: '11999998888', custom_fields: { 'Plano escolhido': 'Teste' },
  })
  // Fora da fila: nenhuma linha deste webhook com a carga de teste (a fila é global: outras redes [e2e] podem enfileirar para ele).
  expect((await db().from('platform_webhook_envios').select('id').eq('webhook_id', webhookId).eq('carga->>name', NOME_DO_TESTE)).data ?? []).toHaveLength(0)
  expect((await registros('webhook.teste')).map(r => r.dados)).toContainEqual(expect.objectContaining({ status: 200 }))
})

test('Reenviar devolve o falhou à fila e ele chega', async ({ browser }) => {
  const carga = { name: nomeDoReenvio, email: '', phone: '', custom_fields: { 'Plano escolhido': 'Pro' } }
  const { data, error } = await db().from('platform_webhook_envios').insert({
    webhook_id: webhookId, webhook_nome: nome, tenant_id: outra.tenantId, evento: 'rede.assinou', carga,
    situacao: 'falhou', tentativas: 6, ultimo_status: 500, ultimo_erro: 'O receptor respondeu 500.',
  }).select('id').single<{ id: string }>()
  expect(error, 'gravar o envio que falhou').toBeNull()
  envioId = data!.id

  await com(browser, admin.estado, async p => {
    await p.goto(ROTA())
    const linha = linhaDoEnvio(p)
    await expect(linha).toContainText('Falhou', { timeout: 20_000 })
    await expect(linha).toContainText(nome)
    await linha.getByRole('button', { name: 'Reenviar' }).click()
    await expect.poll(() => recebidosCom(nomeDoReenvio).length, { timeout: 20_000 }).toBe(1)
  })
  expect(recebidosCom(nomeDoReenvio)[0]!.corpo).toEqual(carga)
  await expect.poll(async () => (await envio())?.situacao, { timeout: 20_000 }).toBe('enviado')
  expect(await envio()).toMatchObject({ tentativas: 0, enviando_em: null, ultimo_status: 200 })
  expect((await registros('webhook.reenviado')).length).toBeGreaterThan(0)
})

test('o GERENTE vê a aba sem editar', async ({ browser }) => {
  // Um envio que falhou, para o Reenviar ter o que recusar.
  expect((await db().from('platform_webhook_envios').update({ situacao: 'falhou', tentativas: 6 }).eq('id', envioId)).error).toBeNull()
  const antes = await db().from('platform_webhooks').select('nome, url, ativo').eq('id', webhookId).single()

  await com(browser, gerente.estado, async p => {
    await p.goto(ROTA())
    await expect(p.getByRole('heading', { name: 'Webhooks', exact: true, level: 1 })).toBeVisible({ timeout: 20_000 })
    await expect(p.getByRole('button', { name: 'Novo webhook' })).toBeDisabled()
    const linha = linhaDoWebhook(p, nome)
    await expect(linha).toContainText(receptor.url)
    await expect(linha.getByRole('button', { name: 'Enviar teste' })).toBeDisabled()
    await expect(linha.getByRole('button', { name: 'Apagar' })).toBeDisabled()
    await expect(linhaDoEnvio(p).getByRole('button', { name: 'Reenviar' })).toBeDisabled()

    const tentativas: [string, unknown[]][] = [
      ['salvarWebhook', [{ id: webhookId, nome: `[e2e] Do gerente ${marca}`, url: 'https://exemplo.com.br/gerente', ativo: false }]],
      ['enviarTesteDoWebhook', [webhookId]],
      ['reenviarEnvio', [envioId]],
      ['apagarWebhook', [webhookId]],
    ]
    for (const [funcao, args] of tentativas) {
      const r = await chamarAcao(p, 'actions/webhooks.ts', funcao, ROTA(), args).catch(e => ({ texto: String(e) }))
      expect(r.texto, funcao).not.toContain('"ok":true')
    }
  })
  expect((await db().from('platform_webhooks').select('nome, url, ativo').eq('id', webhookId).single()).data).toEqual(antes.data)
  expect(await envio()).toMatchObject({ situacao: 'falhou', tentativas: 6 })
  expect([...recebidosCom(NOME_DO_TESTE), ...recebidosCom(nomeDoReenvio)]).toHaveLength(0)

  // O controle: o ADMIN, pela mesma action, muda o nome.
  const novoNome = `[e2e] Escala editado ${marca}`
  await com(browser, admin.estado, async p => {
    const r = await chamarAcao(p, 'actions/webhooks.ts', 'salvarWebhook', ROTA(), [{ id: webhookId, nome: novoNome, url: receptor.url, ativo: true }])
    expect(r.texto).toContain('"ok":true')
  })
  expect((await db().from('platform_webhooks').select('nome').eq('id', webhookId).single()).data).toEqual({ nome: novoNome })
  nome = novoNome
  expect((await registros('webhook.editado')).map(r => r.dados)).toContainEqual(expect.objectContaining({ nome: novoNome }))
})

test('webhook desligado: o Reenviar recusa, e o envio na fila mostra "Webhook desligado"', async ({ browser }) => {
  expect((await db().from('platform_webhooks').update({ ativo: false }).eq('id', webhookId)).error).toBeNull()
  expect((await db().from('platform_webhook_envios').update({ situacao: 'falhou', tentativas: 6 }).eq('id', envioId)).error).toBeNull()
  await com(browser, admin.estado, async p => {
    const r = await chamarAcao(p, 'actions/webhooks.ts', 'reenviarEnvio', ROTA(), [envioId])
    expect(r.texto).toContain('O webhook está desligado.')
  })
  expect(await envio()).toMatchObject({ situacao: 'falhou', tentativas: 6 })
  // A tela não oferece o Reenviar que só seria recusado.
  await com(browser, admin.estado, async p => {
    await p.goto(ROTA())
    const doEnvio = linhaDoEnvio(p)
    await expect(doEnvio).toContainText('Falhou', { timeout: 20_000 })
    await expect(doEnvio.getByRole('button', { name: 'Reenviar' })).toHaveCount(0)
  })

  // Na fila, com o webhook desligado, nada o manda: a tela diz por quê.
  expect((await db().from('platform_webhook_envios').update({ situacao: 'pendente', tentativas: 0 }).eq('id', envioId)).error).toBeNull()
  await com(browser, admin.estado, async p => {
    await p.goto(ROTA())
    const doEnvio = linhaDoEnvio(p)
    await expect(doEnvio).toContainText('Webhook desligado', { timeout: 20_000 })
    await expect(doEnvio).not.toContainText('Na fila')
  })
  expect([...recebidosCom(nomeDoReenvio)]).toHaveLength(0)

  // Volta ao estado do caso seguinte: o envio que falhou e o webhook ligado.
  expect((await db().from('platform_webhook_envios').update({ situacao: 'falhou', tentativas: 6 }).eq('id', envioId)).error).toBeNull()
  expect((await db().from('platform_webhooks').update({ ativo: true }).eq('id', webhookId)).error).toBeNull()
})

test('apagar o webhook mantém os envios dele na lista', async ({ browser }) => {
  // O envio na fila quando o webhook é apagado: nada vai mandá-lo.
  expect((await db().from('platform_webhook_envios').update({ situacao: 'pendente', tentativas: 0, webhook_nome: nome }).eq('id', envioId)).error).toBeNull()
  await com(browser, admin.estado, async p => {
    await p.goto(ROTA())
    const linha = linhaDoWebhook(p, nome)
    await linha.getByRole('button', { name: 'Apagar' }).click({ timeout: 20_000 })
    await expect(linha).toContainText('Apagar este webhook?')
    await linha.getByRole('button', { name: 'Apagar webhook' }).click()
    await expect(linhaDoWebhook(p, nome)).toHaveCount(0, { timeout: 15_000 })
    const doEnvio = linhaDoEnvio(p)
    await expect(doEnvio).toContainText(nome)
    await expect(doEnvio).toContainText('Webhook apagado')
    await expect(doEnvio.getByRole('button', { name: 'Reenviar' })).toHaveCount(0)
  })
  expect((await db().from('platform_webhooks').select('id').eq('id', webhookId)).data ?? []).toHaveLength(0)
  expect(await envio()).toMatchObject({ webhook_id: null, webhook_nome: nome })
  expect((await registros('webhook.apagado')).map(r => r.dados)).toContainEqual(expect.objectContaining({ nome }))
})
