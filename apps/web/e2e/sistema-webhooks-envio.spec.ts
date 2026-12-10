import { test, expect, request } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { plataformaNoAr, urlDaPlataforma } from './apoio/plataforma'
import { subirReceptor, type ReceptorDeWebhook } from './apoio/receptor-de-webhook'

/**
 * O envio dos webhooks do sistema (desenho de 2026-12-09, Tarefa 2): o
 * pagamento da primeira fatura chega ao receptor, a falha espera e tenta de
 * novo, a sexta desiste, o webhook desligado não envia e duas passagens do
 * cron não enviam duas vezes. O gatilho é o real: o `POST /api/webhooks/asaas`
 * de um `PAYMENT_RECEIVED`, e o envio sai do `after()` dele.
 *
 * Contra o BUILD (o sistema sobe com `WEBHOOKS_HTTP_LOCAL_TESTE`, que deixa o
 * receptor em `http://127.0.0.1`). A fila é GLOBAL: o que se confere aqui é só
 * o que é deste webhook e desta rede.
 */
test.skip(!plataformaNoAr(), 'o envio mora no app do sistema: só contra o build')

const marca = Date.now().toString(36)
const db = () => banco()
const TOKEN = process.env.ASAAS_WEBHOOK_TOKEN ?? ''

let outra: OutraRede
let receptor: ReceptorDeWebhook
let planoId = ''
const webhooks: string[] = []
let seq = 0
/** O `name` das cargas deste spec: o da outra rede (sem Admin da rede, o pagamento leva o nome dela) e o da linha pronta. */
const NOMES_DA_CARGA = [`[e2e] Outra rede whe${marca}`, `Rede de teste ${marca}`]
/** O que chegou ao receptor vindo deste spec (o webhook [e2e] recebe toda rede [e2e] que paga ao lado). */
const recebidosDeste = () => receptor.recebidos.filter(r => NOMES_DA_CARGA.includes((r.corpo as { name?: string } | null)?.name ?? ''))

test.beforeAll(async () => {
  test.setTimeout(120_000)
  outra = await criarOutraRede(`whe${marca}`)
  const { data, error } = await db().from('platform_plans')
    .insert({ nome: `[e2e] Pro ${marca}`, valor_centavos: 20000 }).select('id').single<{ id: string }>()
  expect(error, 'criar o plano').toBeNull()
  planoId = data!.id
})

test.afterAll(async () => {
  const falhas: string[] = []
  if (outra) {
    for (const t of ['platform_webhook_envios', 'subscription_invoices', 'tenant_subscriptions'] as const) {
      const { error } = await db().from(t).delete().eq('tenant_id', outra.tenantId)
      if (error) falhas.push(`${t}: ${error.message}`)
    }
  }
  if (webhooks.length) {
    const { error } = await db().from('platform_webhooks').delete().in('id', webhooks)
    if (error) falhas.push(`webhooks: ${error.message}`)
  }
  const { error: eEv } = await db().from('asaas_events').delete().like('id', `evt_whe_${marca}%`)
  if (eEv) falhas.push(`eventos: ${eEv.message}`)
  if (outra) await outra.limpar()
  const { error } = await db().from('platform_plans').delete().like('nome', `[e2e]%${marca}`)
  if (error) falhas.push(`planos: ${error.message}`)
  expect(falhas).toEqual([])
})

test.beforeEach(async () => {
  receptor = await subirReceptor()
})
test.afterEach(async () => {
  await receptor.fechar()
})

/** Zera o que o caso anterior deixou nesta rede (e só nela). */
async function preparar() {
  const b = db()
  for (const t of ['platform_webhook_envios', 'subscription_invoices', 'tenant_subscriptions'] as const) {
    expect((await b.from(t).delete().eq('tenant_id', outra.tenantId)).error, `limpar ${t}`).toBeNull()
  }
  if (webhooks.length) expect((await b.from('platform_webhooks').delete().in('id', webhooks)).error).toBeNull()
  webhooks.length = 0
  const sub = `sub_whe_${marca}_${++seq}`
  const { error } = await b.from('tenant_subscriptions').insert({
    tenant_id: outra.tenantId, plan_id: planoId, valor_centavos: 20000,
    cobranca: 'ativa', asaas_customer_id: `cus_whe_${marca}`, asaas_subscription_id: sub, valor_no_asaas_centavos: 20000,
  })
  expect(error, 'gravar a assinatura').toBeNull()
  return sub
}

async function novoWebhook(opcoes: { ativo?: boolean } = {}) {
  const { data, error } = await db().from('platform_webhooks')
    .insert({ nome: `[e2e] envio ${marca}-${++seq}`, url: receptor.url, ativo: opcoes.ativo ?? true })
    .select('id').single<{ id: string }>()
  expect(error, 'criar o webhook').toBeNull()
  webhooks.push(data!.id)
  return data!.id
}

/** O pagamento da primeira fatura, como o Asaas manda. */
async function pagar(sub: string) {
  const ctx = await request.newContext({ baseURL: urlDaPlataforma('sistema') })
  try {
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
    const r = await ctx.post('/api/webhooks/asaas', {
      headers: { 'asaas-access-token': TOKEN },
      data: {
        id: `evt_whe_${marca}_${++seq}`, event: 'PAYMENT_RECEIVED',
        payment: {
          id: `pay_whe_${marca}_${seq}`, subscription: sub, customer: `cus_whe_${marca}`, value: 200,
          dueDate: dia, status: 'RECEIVED', paymentDate: dia, invoiceUrl: `https://asaas.invalid/i/${marca}-${seq}`,
        },
      },
    })
    expect(r.status(), await r.text()).toBe(200)
  } finally { await ctx.dispose() }
}

async function cron() {
  const ctx = await request.newContext({ baseURL: urlDaPlataforma('sistema') })
  try {
    const r = await ctx.get('/api/cron/webhooks', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, timeout: 120_000 })
    expect(r.status(), await r.text()).toBe(200)
    return await r.json() as { ok: boolean; enviados: number; falhas: number }
  } finally { await ctx.dispose() }
}

type Envio = {
  id: string; situacao: string; tentativas: number; proxima_em: string; enviando_em: string | null
  ultimo_status: number | null; ultimo_erro: string | null; enviado_em: string | null; carga: unknown
}
async function envioDe(webhookId: string) {
  const { data, error } = await db().from('platform_webhook_envios').select('*')
    .eq('webhook_id', webhookId).eq('tenant_id', outra.tenantId).maybeSingle<Envio>()
  expect(error, 'ler o envio').toBeNull()
  return data
}

/** Uma linha pendente pronta para enviar, sem passar pelo pagamento. */
async function linhaPronta(webhookId: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('platform_webhook_envios').insert({
    webhook_id: webhookId, webhook_nome: '[e2e] envio', tenant_id: outra.tenantId, evento: 'rede.assinou',
    carga: { name: `Rede de teste ${marca}`, email: '', phone: '', custom_fields: { 'Plano escolhido': 'x' } },
    proxima_em: new Date(Date.now() - 1000).toISOString(), ...extra,
  }).select('id').single<{ id: string }>()
  expect(error, 'gravar a linha da fila').toBeNull()
  return data!.id
}

test.describe.configure({ mode: 'serial' })

test('o pagamento da primeira fatura chega ao receptor em segundos, com a carga exata', async () => {
  const sub = await preparar()
  const id = await novoWebhook()
  await pagar(sub)

  await expect.poll(() => recebidosDeste().length, { timeout: 20_000 }).toBe(1)
  await expect.poll(async () => (await envioDe(id))?.situacao, { timeout: 20_000 }).toBe('enviado')
  const e = (await envioDe(id))!
  expect(recebidosDeste()[0]!.tipo).toBe('application/json')
  expect(recebidosDeste()[0]!.corpo).toEqual(e.carga)
  expect(e).toMatchObject({ ultimo_status: 200, tentativas: 0, enviando_em: null })
  expect(e.enviado_em).not.toBeNull()
})

test('receptor com 500: fica pendente, tentativas 1, próxima em ~5 min', async () => {
  const sub = await preparar()
  receptor.status = 500
  const id = await novoWebhook()
  await pagar(sub)

  await expect.poll(async () => (await envioDe(id))?.tentativas, { timeout: 20_000 }).toBe(1)
  const e = (await envioDe(id))!
  expect(e).toMatchObject({ situacao: 'pendente', ultimo_status: 500, enviando_em: null })
  expect(e.ultimo_erro).toBeTruthy()
  const espera = (new Date(e.proxima_em).getTime() - Date.now()) / 60_000
  expect(espera).toBeGreaterThan(4)
  expect(espera).toBeLessThan(6)
})

test('receptor que demora 15 s: conta como falha', async () => {
  test.setTimeout(90_000)
  const sub = await preparar()
  receptor.atrasoMs = 15_000
  const id = await novoWebhook()
  await pagar(sub)

  await expect.poll(async () => (await envioDe(id))?.tentativas, { timeout: 45_000 }).toBe(1)
  const e = (await envioDe(id))!
  expect(e).toMatchObject({ situacao: 'pendente', ultimo_status: null, enviando_em: null })
  expect(e.ultimo_erro).toBeTruthy()
})

test('na sexta falha vira falhou', async () => {
  await preparar()
  receptor.status = 500
  const id = await novoWebhook()
  await linhaPronta(id, { tentativas: 5 })

  const r = await cron()
  expect(r.ok).toBe(true)
  const e = (await envioDe(id))!
  expect(e).toMatchObject({ situacao: 'falhou', tentativas: 6, ultimo_status: 500, enviando_em: null })
  expect(recebidosDeste()).toHaveLength(1)
})

test('webhook desligado depois de entrar na fila: o cron não envia', async () => {
  await preparar()
  const id = await novoWebhook()
  await linhaPronta(id)
  expect((await db().from('platform_webhooks').update({ ativo: false }).eq('id', id)).error).toBeNull()

  await cron()
  expect(recebidosDeste()).toHaveLength(0)
  expect(await envioDe(id)).toMatchObject({ situacao: 'pendente', tentativas: 0, enviando_em: null })
})

test('duas passagens do cron ao mesmo tempo enviam uma vez só', async () => {
  await preparar()
  const id = await novoWebhook()
  await linhaPronta(id)

  await Promise.all([cron(), cron()])
  expect(recebidosDeste()).toHaveLength(1)
  expect(await envioDe(id)).toMatchObject({ situacao: 'enviado', ultimo_status: 200 })
})
