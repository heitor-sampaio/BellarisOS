import { test, expect, request } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { plataformaNoAr, urlDaPlataforma } from './apoio/plataforma'
import { subirAsaasFalso, type AsaasFalso } from './apoio/asaas-falso'

/**
 * Conferência das regras sem teste (17/12), assinaturas (AS-11), pelo webhook
 * do Asaas no sistema, com o Asaas FALSO na porta fixa:
 *  - o dia do pagamento é o de São Paulo: `pago_em` é o meio-dia de São Paulo
 *    do `paymentDate` (`assinatura_aplicar_cobranca`, migration
 *    20270124100002: `(v_dia_pago + time '12:00') at time zone 'America/Sao_Paulo'`);
 *  - a assinatura cancelada não volta sozinha com um pagamento.
 *
 * Rede `[e2e]` própria; a assinatura é gravada direto no banco (o id que o
 * webhook procura), sem passar pela ativação.
 */
test.skip(!process.env.ASAAS_BASE_URL_TESTE || !plataformaNoAr(), 'só contra o build: o sistema precisa subir com ASAAS_BASE_URL_TESTE')
test.setTimeout(180_000)

const PORTA = 3198
const marca = Date.now().toString(36)
const db = () => banco()
const TOKEN = process.env.ASAAS_WEBHOOK_TOKEN ?? ''

let asaas: AsaasFalso
let rede: OutraRede
const ASSINATURA = `sub_conf_${marca}`

async function webhook(corpo: Record<string, unknown>) {
  const ctx = await request.newContext({ baseURL: urlDaPlataforma('sistema') })
  try {
    const r = await ctx.post('/api/webhooks/asaas', { headers: { 'asaas-access-token': TOKEN }, data: corpo })
    return r.status()
  } finally { await ctx.dispose() }
}

const hojeSP = (deslocamentoDias = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + deslocamentoDias * 86_400_000))

test.beforeAll(async () => {
  asaas = await subirAsaasFalso(PORTA)
  rede = await criarOutraRede(`as11${marca}`)
  expect((await db().from('tenants').update({ plan_status: 'active' }).eq('id', rede.tenantId)).error).toBeNull()
  const { error } = await db().from('tenant_subscriptions').insert({
    tenant_id: rede.tenantId, valor_centavos: 19990, asaas_subscription_id: ASSINATURA,
  })
  expect(error, error?.message).toBeNull()
})

test.afterAll(async () => {
  const b = db()
  const falhas: string[] = []
  const anote = (o: string, e: { message: string } | null) => { if (e) falhas.push(`${o}: ${e.message}`) }
  if (rede) {
    anote('eventos', (await b.from('asaas_events').delete().like('id', `evt_conf_${marca}%`)).error)
    anote('faturas', (await b.from('subscription_invoices').delete().eq('tenant_id', rede.tenantId)).error)
    anote('assinatura', (await b.from('tenant_subscriptions').delete().eq('tenant_id', rede.tenantId)).error)
    anote('registro', (await b.from('platform_audit_log').delete().eq('tenant_id', rede.tenantId)).error)
    await rede.limpar()
  }
  if (asaas) await asaas.fechar()
  expect(falhas).toEqual([])
})

test.describe.serial('AS-11', () => {
  test('AS-11: o dia do pagamento é o de São Paulo (pago_em = meio-dia de São Paulo do paymentDate)', async () => {
    const dia = hojeSP(-3)
    expect(await webhook({ id: `evt_conf_${marca}_1`, event: 'PAYMENT_RECEIVED', payment: {
      id: `pay_conf_${marca}_1`, subscription: ASSINATURA, value: 199.9, dueDate: dia, status: 'RECEIVED', paymentDate: dia,
    } })).toBe(200)
    await expect.poll(async () => (await db().from('subscription_invoices').select('pago_em')
      .eq('asaas_payment_id', `pay_conf_${marca}_1`).maybeSingle<{ pago_em: string | null }>()).data?.pago_em ?? null, { timeout: 20_000 })
      .not.toBeNull()
    const { data } = await db().from('subscription_invoices').select('pago_em').eq('asaas_payment_id', `pay_conf_${marca}_1`).single<{ pago_em: string }>()
    // 12:00 em São Paulo (UTC−3) = 15:00 UTC.
    expect(new Date(data!.pago_em).toISOString()).toBe(new Date(`${dia}T12:00:00-03:00`).toISOString())
    expect(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(data!.pago_em)), 'o dia em São Paulo').toBe(dia)
  })

  test('AS-11: o pagamento que chega para a assinatura cancelada não a reativa', async () => {
    expect((await db().from('tenants').update({ plan_status: 'canceled' }).eq('id', rede.tenantId)).error).toBeNull()
    const dia = hojeSP(-1)
    expect(await webhook({ id: `evt_conf_${marca}_2`, event: 'PAYMENT_RECEIVED', payment: {
      id: `pay_conf_${marca}_2`, subscription: ASSINATURA, value: 199.9, dueDate: dia, status: 'RECEIVED', paymentDate: dia,
    } })).toBe(200)
    // O evento foi processado (a fatura gravada), e a rede segue cancelada.
    await expect.poll(async () => (await db().from('asaas_events').select('processado_em')
      .eq('id', `evt_conf_${marca}_2`).maybeSingle<{ processado_em: string | null }>()).data?.processado_em ?? null, { timeout: 20_000 })
      .not.toBeNull()
    expect((await db().from('subscription_invoices').select('situacao').eq('asaas_payment_id', `pay_conf_${marca}_2`)
      .single<{ situacao: string }>()).data?.situacao).toBe('RECEIVED')
    const { data: t } = await db().from('tenants').select('plan_status').eq('id', rede.tenantId).single<{ plan_status: string }>()
    expect(t!.plan_status).toBe('canceled')
  })
})
