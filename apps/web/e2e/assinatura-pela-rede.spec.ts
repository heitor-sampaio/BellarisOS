import { test, expect, request, type Browser, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { chamarAcao } from './apoio/acao-direta'
import { subirAsaasFalso, type AsaasFalso } from './apoio/asaas-falso'

/**
 * A rede assina, troca de plano e cancela sozinha (desenho de 2026-12-09,
 * Tarefa 4): o SISTEMA atende o pedido (`/api/interno/assinatura`), grava pelo
 * banco (`assinatura_rede_pedir`) e leva ao Asaas o que o banco devolveu. O
 * cron `assinaturas` aplica o agendado e leva o que ficou pendente; o webhook
 * do primeiro pagamento no teste aplica o plano escolhido.
 *
 * Contra o BUILD, com o Asaas FALSO na porta fixa (como
 * `assinaturas-asaas.spec.ts`). A rota é chamada direto, como o app da rede
 * chama, com o `INTERNO_SECRET`.
 */
test.skip(!process.env.ASAAS_BASE_URL_TESTE || !plataformaNoAr(), 'só contra o build: o sistema precisa subir com ASAAS_BASE_URL_TESTE')

const PORTA = 3198
const marca = Date.now().toString(36)
const db = () => banco()
const TOKEN = process.env.ASAAS_WEBHOOK_TOKEN ?? ''
const documento = (n: number) => `${n}${String(Date.now()).slice(-10)}`

let asaas: AsaasFalso
let equipe: AtendenteDeTeste
let essencial = ''  // 10000
let pro = ''        // 20000
let escala = ''     // 30000
const redes: OutraRede[] = []
const membros: MembroDeTeste[] = []

/** O dia em São Paulo, `n` dias a partir de hoje. */
const dia = (n = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + n * 86_400_000))
const diaEmSP = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso))
/** Um mês depois de `d` (AAAA-MM-DD), como o `interval '1 month'` do Postgres. */
function mesDepois(d: string) {
  const [a, m, x] = d.split('-').map(Number) as [number, number, number]
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(a, m, Math.min(x, ultimo))).toISOString().slice(0, 10)
}

async function plano(nome: string, valor: number) {
  const { data, error } = await db().from('platform_plans')
    .insert({ nome: `[e2e] ${nome} ${marca}`, valor_centavos: valor, ativo: true })
    .select('id').single<{ id: string }>()
  expect(error, `criar o plano ${nome}`).toBeNull()
  return data!.id
}

async function novaRede(rotulo: string, dados: Record<string, unknown>) {
  const r = await criarOutraRede(`${rotulo}${marca}`)
  redes.push(r)
  expect((await db().from('tenants').update(dados).eq('id', r.tenantId)).error).toBeNull()
  return r
}

test.beforeAll(async () => {
  test.setTimeout(300_000)
  asaas = await subirAsaasFalso(PORTA)
  equipe = await criarAtendente(`pradm${marca}`, { papel: 'ADMIN' })
  essencial = await plano('Essencial', 10000)
  pro = await plano('Pro', 20000)
  escala = await plano('Escala', 30000)
})

test.afterAll(async () => {
  const b = db()
  const falhas: string[] = []
  const anote = (o: string, e: { message: string } | null) => { if (e) falhas.push(`${o}: ${e.message}`) }
  for (const m of membros) {
    anote('notificações', (await b.from('user_notifications').delete().eq('user_id', m.userId)).error)
    await m.limpar()
  }
  anote('eventos', (await b.from('asaas_events').delete().like('id', `evt_${marca}%`)).error)
  for (const r of redes) {
    for (const t of ['subscription_invoices', 'tenant_subscriptions', 'platform_audit_log'] as const) {
      anote(t, (await b.from(t).delete().eq('tenant_id', r.tenantId)).error)
    }
    await r.limpar()
  }
  anote('planos', (await b.from('platform_plans').delete().like('nome', `[e2e]%${marca}`)).error)
  if (equipe) await equipe.limpar()
  if (asaas) await asaas.fechar()
  expect(falhas).toEqual([])
})

type Resposta = { status: number; json: { ok?: boolean; error?: string; aviso?: string; faturaUrl?: string } }

/** O app da rede pedindo ao sistema (o mesmo que `pedirAoSistema` fará). */
async function pedir(tenantId: string, pedido: Record<string, unknown>): Promise<Resposta> {
  const ctx = await request.newContext({ baseURL: urlDaPlataforma('sistema') })
  try {
    const r = await ctx.post('/api/interno/assinatura', {
      headers: { authorization: `Bearer ${process.env.INTERNO_SECRET}` },
      data: { tenantId, pedido, ator: { id: randomUUID(), nome: '[e2e] Admin da rede' } },
      timeout: 60_000,
    })
    return { status: r.status(), json: await r.json().catch(() => ({})) }
  } finally { await ctx.dispose() }
}

async function cron() {
  const ctx = await request.newContext({ baseURL: urlDaPlataforma('sistema') })
  try {
    const r = await ctx.get('/api/cron/assinaturas', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, timeout: 120_000 })
    expect(r.status(), await r.text()).toBe(200)
  } finally { await ctx.dispose() }
}

async function webhook(corpo: Record<string, unknown>) {
  const ctx = await request.newContext({ baseURL: urlDaPlataforma('sistema') })
  try {
    const r = await ctx.post('/api/webhooks/asaas', { headers: { 'asaas-access-token': TOKEN }, data: corpo })
    return { status: r.status(), json: await r.json().catch(() => ({})) as Record<string, unknown> }
  } finally { await ctx.dispose() }
}

type Assinatura = {
  plan_id: string | null; cobranca: string; asaas_customer_id: string | null; asaas_subscription_id: string | null
  recursos: unknown; agendado: Record<string, unknown> | null; agendado_vale_em: string | null
  valor_no_asaas_centavos: number | null; cancelada_em: string | null
  proporcional_pendente: { chave: string; valor_centavos: number; asaas_payment_id: string | null; invoice_url?: string | null } | null
  valor_proximo_centavos: number; valor_total_centavos: number
}
async function assinatura(tenantId: string) {
  const { data } = await db().from('tenant_subscriptions')
    .select('plan_id, cobranca, asaas_customer_id, asaas_subscription_id, recursos, agendado, agendado_vale_em, valor_no_asaas_centavos, cancelada_em, proporcional_pendente, valor_proximo_centavos, valor_total_centavos')
    .eq('tenant_id', tenantId).maybeSingle<Assinatura>()
  return data
}
async function rede(tenantId: string) {
  const { data } = await db().from('tenants').select('plan_status, plan_name, document').eq('id', tenantId)
    .single<{ plan_status: string; plan_name: string | null; document: string | null }>()
  return data!
}
const chamadasDe = (metodo: string, caminho: string | RegExp) =>
  asaas.chamadas.filter(c => c.metodo === metodo && (typeof caminho === 'string' ? c.caminho === caminho : caminho.test(c.caminho)))

/**
 * A rede no MÊS PAGO: o Pro com a cobrança ligada e a mensalidade de 5 dias
 * atrás paga (o ciclo vai até um mês depois dela).
 */
async function redeNoMesPago(rotulo: string) {
  const r = await novaRede(rotulo, { plan_status: 'active', document: documento(5), trial_ends_at: new Date(Date.now() - 40 * 86_400_000).toISOString() })
  const sub = `sub_${marca}_${rotulo}`
  expect((await db().from('tenant_subscriptions').insert({
    tenant_id: r.tenantId, plan_id: pro, valor_centavos: 20000,
    recursos: { funcionalidades: ['agenda'], limites: { unidades: null, membros: null, whatsapp: null } },
    cobranca: 'ativa', asaas_customer_id: `cus_${marca}_${rotulo}`, asaas_subscription_id: sub, valor_no_asaas_centavos: 20000,
  })).error, 'gravar a assinatura').toBeNull()
  expect((await db().from('subscription_invoices').insert({
    tenant_id: r.tenantId, asaas_payment_id: `pay_${marca}_${rotulo}_pago`, asaas_subscription_id: sub,
    valor_centavos: 20000, vencimento: dia(-5), situacao: 'RECEIVED', pago_em: new Date().toISOString(),
  })).error, 'gravar a fatura paga').toBeNull()
  return { r, sub }
}

test.describe.serial('assinar no teste', () => {
  let ra: OutraRede
  const fimDoTeste = new Date(Date.now() + 6 * 86_400_000).toISOString()

  test('assinar no teste cria cliente e assinatura vencendo no fim do teste, sem proporcional', async () => {
    ra = await novaRede('ra', { plan_status: 'trial', trial_ends_at: fimDoTeste, document: documento(3) })
    const r = await pedir(ra.tenantId, { acao: 'plano', planoId: pro })
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ ok: true })

    const cliente = chamadasDe('POST', '/customers').find(c => c.corpo.externalReference === ra.tenantId)
    expect(cliente?.corpo).toMatchObject({ externalReference: ra.tenantId })
    const criada = chamadasDe('POST', '/subscriptions').filter(c => c.corpo.externalReference === ra.tenantId)
    expect(criada).toHaveLength(1)
    expect(criada[0]!.corpo).toMatchObject({ billingType: 'UNDEFINED', cycle: 'MONTHLY', value: 200, nextDueDate: diaEmSP(fimDoTeste) })
    const s = await assinatura(ra.tenantId)
    // Nada foi pago no teste: nenhuma cobrança avulsa.
    expect(chamadasDe('POST', '/payments').filter(c => c.corpo.customer === s?.asaas_customer_id)).toHaveLength(0)
    expect(s).toMatchObject({ plan_id: pro, cobranca: 'ativa', recursos: null, valor_no_asaas_centavos: 20000, proporcional_pendente: null })
    expect(s!.asaas_subscription_id).toMatch(/^sub_falsa_/)
    expect(s!.agendado).toMatchObject({ de_escolha: true, origem: 'rede' })
    expect((await rede(ra.tenantId)).plan_status).toBe('trial')
    // O pedido fica na auditoria da plataforma, com quem pediu e a origem.
    const { data: log } = await db().from('platform_audit_log').select('dados').eq('tenant_id', ra.tenantId).eq('kind', 'assinatura.pela_rede')
    expect(log).toHaveLength(1)
    expect(log![0]!.dados).toMatchObject({ origem: 'clinica', ator: { nome: '[e2e] Admin da rede' }, pedido: { acao: 'plano', planoId: pro } })
  })

  test('o webhook de pagamento no teste aplica o plano e deixa active; repetido não aplica de novo', async () => {
    const s = (await assinatura(ra.tenantId))!
    const pagamento = {
      id: `pay_${marca}_ra`, subscription: s.asaas_subscription_id, customer: s.asaas_customer_id, value: 200,
      dueDate: diaEmSP(fimDoTeste), status: 'RECEIVED', paymentDate: dia(), invoiceUrl: `https://asaas.invalid/i/${marca}-ra`,
    }
    expect((await webhook({ id: `evt_${marca}_ra1`, event: 'PAYMENT_RECEIVED', payment: pagamento })).status).toBe(200)
    await expect.poll(async () => (await assinatura(ra.tenantId))?.agendado, { timeout: 20_000 }).toBeNull()
    const depois = (await assinatura(ra.tenantId))!
    expect(depois.recursos).not.toBeNull()
    expect(depois.plan_id).toBe(pro)
    expect((await rede(ra.tenantId)).plan_status).toBe('active')

    // O mesmo evento: já recebido. Outro evento do mesmo pagamento: nada a aplicar.
    expect((await webhook({ id: `evt_${marca}_ra1`, event: 'PAYMENT_RECEIVED', payment: pagamento })).json).toMatchObject({ repetido: true })
    expect((await webhook({ id: `evt_${marca}_ra2`, event: 'PAYMENT_CONFIRMED', payment: { ...pagamento, status: 'CONFIRMED' } })).status).toBe(200)
    await expect.poll(async () => (await db().from('asaas_events').select('processado_em').eq('id', `evt_${marca}_ra2`).single()).data?.processado_em,
      { timeout: 20_000 }).not.toBeNull()
    const { data: aplicados } = await db().from('platform_audit_log').select('id').eq('tenant_id', ra.tenantId).eq('kind', 'assinatura.agendado_aplicado')
    expect(aplicados).toHaveLength(1)
  })
})

test.describe.serial('o documento da rede', () => {
  let rb: OutraRede

  test('assinar sem documento recusa; com documento grava na rede e cria', async () => {
    rb = await novaRede('rb', { plan_status: 'trial', trial_ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), document: null })
    const sem = await pedir(rb.tenantId, { acao: 'plano', planoId: pro })
    expect(sem.status).toBe(200)
    expect(sem.json.error).toMatch(/CPF ou CNPJ/)
    expect((await assinatura(rb.tenantId))?.plan_id ?? null).toBeNull()
    expect(chamadasDe('POST', '/customers').some(c => c.corpo.externalReference === rb.tenantId)).toBe(false)

    const doc = documento(4)
    const com = await pedir(rb.tenantId, { acao: 'plano', planoId: pro, documento: doc })
    expect(com.json).toMatchObject({ ok: true })
    expect((await rede(rb.tenantId)).document).toBe(doc)
    expect(chamadasDe('POST', '/customers').find(c => c.corpo.externalReference === rb.tenantId)?.corpo).toMatchObject({ cpfCnpj: doc })
    expect((await assinatura(rb.tenantId))).toMatchObject({ plan_id: pro, cobranca: 'ativa' })
  })

  test('o Asaas recusa o CPF: o erro dele volta, nada fica gravado, e tentar de novo assina', async () => {
    const rc = await novaRede('rbx', { plan_status: 'trial', trial_ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), document: null })
    const recusado = await pedir(rc.tenantId, { acao: 'plano', planoId: pro, documento: '00000000000' })
    expect(recusado.status).toBe(200)
    expect(recusado.json.error).toBe('O CPF/CNPJ informado é inválido.')
    const s = await assinatura(rc.tenantId)
    expect(s?.plan_id ?? null).toBeNull()
    expect(s?.cobranca ?? 'sem_cobranca').toBe('sem_cobranca')
    expect(await rede(rc.tenantId)).toMatchObject({ document: null, plan_name: null, plan_status: 'trial' })

    const doc = documento(6)
    const de_novo = await pedir(rc.tenantId, { acao: 'plano', planoId: pro, documento: doc })
    expect(de_novo.json).toMatchObject({ ok: true })
    expect(await assinatura(rc.tenantId)).toMatchObject({ plan_id: pro, cobranca: 'ativa' })
    expect(chamadasDe('POST', '/subscriptions').filter(c => c.corpo.externalReference === rc.tenantId)).toHaveLength(1)
  })
})

test('dois pedidos de assinar ao mesmo tempo criam uma assinatura', async () => {
  const rc = await novaRede('rc', { plan_status: 'trial', trial_ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), document: documento(7) })
  const [a, b] = await Promise.all([pedir(rc.tenantId, { acao: 'plano', planoId: pro }), pedir(rc.tenantId, { acao: 'plano', planoId: pro })])
  expect([a.status, b.status]).toEqual([200, 200])
  expect([a.json, b.json].filter(j => j.ok)).not.toHaveLength(0)
  expect(chamadasDe('POST', '/subscriptions').filter(c => c.corpo.externalReference === rc.tenantId)).toHaveLength(1)
  expect(await assinatura(rc.tenantId)).toMatchObject({ plan_id: pro, cobranca: 'ativa' })
})

test.describe.serial('no mês pago', () => {
  let rd: OutraRede
  let sub = ''
  let dono: MembroDeTeste

  test.beforeAll(async () => {
    test.setTimeout(180_000)
    const x = await redeNoMesPago('rd')
    rd = x.r
    sub = x.sub
    dono = await criarMembro(`rddono${marca}`, { tenant: rd.tenantId, donoDaRede: true, permissoes: [] })
    membros.push(dono)
  })

  test('subir no mês pago cria UMA cobrança avulsa com a referência da chave, mesmo pedida duas vezes', async () => {
    const r = await pedir(rd.tenantId, { acao: 'plano', planoId: escala })
    expect(r.json).toMatchObject({ ok: true })
    const s = (await assinatura(rd.tenantId))!
    expect(s.plan_id).toBe(escala)
    const pendente = s.proporcional_pendente!
    expect(pendente.valor_centavos).toBeGreaterThan(0)
    const avulsas = () => chamadasDe('POST', '/payments').filter(c => c.corpo.externalReference === pendente.chave)
    expect(avulsas()).toHaveLength(1)
    expect(avulsas()[0]!.corpo).toMatchObject({
      customer: `cus_${marca}_rd`, billingType: 'UNDEFINED', value: pendente.valor_centavos / 100, dueDate: dia(),
    })
    expect(pendente.asaas_payment_id).toMatch(/^pay_falsa_/)
    expect(r.json.faturaUrl).toBe(`https://asaas.invalid/i/${pendente.asaas_payment_id}`)
    // As próximas faturas, com o total novo.
    expect(asaas.assinaturas.get(sub)).toMatchObject({ value: 300, updatePendingPayments: true })
    expect(s.valor_no_asaas_centavos).toBe(30000)

    // O mesmo pedido de novo: nada muda.
    expect((await pedir(rd.tenantId, { acao: 'plano', planoId: escala })).json).toMatchObject({ ok: true })
    // A gravação do id se perdeu depois de o Asaas criar: o cron acha pela referência, não cria outra.
    expect((await db().from('tenant_subscriptions').update({ proporcional_pendente: { ...pendente, asaas_payment_id: null } })
      .eq('tenant_id', rd.tenantId)).error).toBeNull()
    await cron()
    expect(chamadasDe('GET', '/payments').length).toBeGreaterThan(0)
    expect(avulsas()).toHaveLength(1)
    expect((await assinatura(rd.tenantId))!.proporcional_pendente?.asaas_payment_id).toBe(pendente.asaas_payment_id)
  })

  test('descer leva o valor menor ao Asaas e o retrato fica até o cron de 01/01', async () => {
    const r = await pedir(rd.tenantId, { acao: 'plano', planoId: essencial })
    expect(r.json).toMatchObject({ ok: true })
    expect(asaas.assinaturas.get(sub)).toMatchObject({ value: 100 })
    let s = (await assinatura(rd.tenantId))!
    expect(s.plan_id).toBe(escala)
    expect(s.agendado).toMatchObject({ plan_id: essencial })
    expect(s.valor_no_asaas_centavos).toBe(10000)

    // A data chega (o agendado com a data vencida) e o cron passa.
    expect((await db().from('tenant_subscriptions').update({ agendado_vale_em: new Date(Date.now() - 60_000).toISOString() })
      .eq('tenant_id', rd.tenantId)).error).toBeNull()
    await cron()
    s = (await assinatura(rd.tenantId))!
    expect(s.plan_id).toBe(essencial)
    expect(s.agendado).toBeNull()
    expect((await rede(rd.tenantId))).toMatchObject({ plan_status: 'active', plan_name: `[e2e] Essencial ${marca}` })
    const { data: avisos } = await db().from('user_notifications').select('body, type').eq('user_id', dono.userId)
    expect(avisos).toContainEqual({ body: `Seu plano agora é o [e2e] Essencial ${marca}.`, type: 'assinatura' })
  })

  test('cancelar em dia remove a assinatura e a rede segue active até o fim do ciclo', async () => {
    const r = await pedir(rd.tenantId, { acao: 'cancelar', motivo: 'Vou fechar a clínica' })
    expect(r.json).toMatchObject({ ok: true })
    expect(chamadasDe('DELETE', `/subscriptions/${sub}`)).toHaveLength(1)
    const s = (await assinatura(rd.tenantId))!
    expect(s).toMatchObject({ cobranca: 'cancelada', asaas_subscription_id: null })
    expect(s.cancelada_em).not.toBeNull()
    expect(s.agendado).toMatchObject({ cancelar: true, motivo: 'Vou fechar a clínica' })
    expect(diaEmSP(s.agendado_vale_em!)).toBe(mesDepois(dia(-5)))
    expect((await rede(rd.tenantId)).plan_status).toBe('active')
  })

  test('desfazer o cancelamento religa com o vencimento do fim do ciclo', async () => {
    const antes = chamadasDe('POST', '/subscriptions').length
    const r = await pedir(rd.tenantId, { acao: 'desfazer' })
    expect(r.json).toMatchObject({ ok: true })
    const nova = chamadasDe('POST', '/subscriptions').slice(antes)
    expect(nova).toHaveLength(1)
    expect(nova[0]!.corpo).toMatchObject({ externalReference: rd.tenantId, nextDueDate: mesDepois(dia(-5)), value: 100 })
    const s = (await assinatura(rd.tenantId))!
    expect(s).toMatchObject({ cobranca: 'ativa', agendado: null })
    expect(s.asaas_subscription_id).toMatch(/^sub_falsa_/)
    sub = s.asaas_subscription_id!
  })

  test('com o Asaas fora do ar, o pedido fica feito com aviso, e o cron leva o valor e o proporcional', async () => {
    asaas.falhas.add(`PUT /subscriptions/${sub}`)
    asaas.falhas.add('POST /payments')
    try {
      const r = await pedir(rd.tenantId, { acao: 'plano', planoId: pro })
      expect(r.json).toEqual({ ok: true, aviso: 'Feito. A cobrança é atualizada em até uma hora.' })
    } finally {
      asaas.falhas.clear()
    }
    let s = (await assinatura(rd.tenantId))!
    expect(s.plan_id).toBe(pro)
    expect(s.valor_no_asaas_centavos).toBe(10000)
    expect(s.proporcional_pendente?.asaas_payment_id).toBeNull()
    await cron()
    s = (await assinatura(rd.tenantId))!
    expect(s.valor_no_asaas_centavos).toBe(20000)
    expect(asaas.assinaturas.get(sub)).toMatchObject({ value: 200 })
    expect(s.proporcional_pendente?.asaas_payment_id).toMatch(/^pay_falsa_/)
  })
})

test('cancelar em atraso encerra mantendo a vencida (nenhum DELETE /payments da vencida) e a rede fica canceled', async () => {
  const { r: re, sub } = await redeNoMesPago('re')
  const vencida = `pay_${marca}_re_vencida`
  const proxima = `pay_${marca}_re_proxima`
  expect((await db().from('subscription_invoices').insert({
    tenant_id: re.tenantId, asaas_payment_id: vencida, asaas_subscription_id: sub, valor_centavos: 20000, vencimento: dia(-2), situacao: 'OVERDUE',
  })).error).toBeNull()
  expect((await db().from('tenants').update({ plan_status: 'past_due', em_atraso_desde: dia(-2) }).eq('id', re.tenantId)).error).toBeNull()
  asaas.cobrancas.set(sub, [
    { id: vencida, subscription: sub, value: 200, dueDate: dia(-2), status: 'OVERDUE' },
    { id: proxima, subscription: sub, value: 200, dueDate: dia(28), status: 'PENDING' },
  ])

  const r = await pedir(re.tenantId, { acao: 'cancelar', motivo: 'Sem dinheiro' })
  expect(r.json).toMatchObject({ ok: true })
  expect(asaas.assinaturas.get(sub)).toMatchObject({ endDate: dia() })
  expect(chamadasDe('DELETE', `/payments/${proxima}`)).toHaveLength(1)
  expect(chamadasDe('DELETE', `/payments/${vencida}`)).toHaveLength(0)
  expect(chamadasDe('DELETE', `/subscriptions/${sub}`)).toHaveLength(0)
  expect((await rede(re.tenantId)).plan_status).toBe('canceled')
  expect((await assinatura(re.tenantId))!.cobranca).toBe('cancelada')
})

test.describe.serial('as reservas do cron', () => {
  test('o cron encerra só a cobrança da rede que cancelou (com cancelada_em), sem levar valor a ela, e registra', async () => {
    // A rede que cancelou em atraso e o Asaas não recebeu o encerramento: canceled, cobrança ativa, cancelada_em gravado.
    const { r: rg, sub: subG } = await redeNoMesPago('rg')
    expect((await db().from('tenants').update({ plan_status: 'canceled' }).eq('id', rg.tenantId)).error).toBeNull()
    expect((await db().from('tenant_subscriptions').update({ cancelada_em: new Date().toISOString(), valor_no_asaas_centavos: 10000 })
      .eq('tenant_id', rg.tenantId)).error).toBeNull()
    // A rede cancelada cuja cobrança o sistema ligou de novo (sem cancelada_em): não é dela que o cron cuida.
    const { r: rf, sub: subF } = await redeNoMesPago('rf')
    expect((await db().from('tenants').update({ plan_status: 'canceled' }).eq('id', rf.tenantId)).error).toBeNull()

    await cron()
    const putsG = chamadasDe('PUT', `/subscriptions/${subG}`)
    expect(putsG.map(c => c.corpo)).toEqual([{ endDate: dia() }])
    expect((await assinatura(rg.tenantId))!.cobranca).toBe('cancelada')
    const { data: log } = await db().from('platform_audit_log').select('id').eq('tenant_id', rg.tenantId).eq('kind', 'assinatura.cobranca_encerrada_pelo_cron')
    expect(log).toHaveLength(1)

    expect(chamadasDe('PUT', `/subscriptions/${subF}`)).toHaveLength(0)
    expect((await assinatura(rf.tenantId))!.cobranca).toBe('ativa')
  })

  test('o agendado que o banco não aplica avisa a Admin da rede uma vez, sem o texto do banco', async () => {
    const { r: rh } = await redeNoMesPago('rh')
    const dono = await criarMembro(`rhdono${marca}`, { tenant: rh.tenantId, donoDaRede: true, permissoes: [] })
    membros.push(dono)
    // Um plano de R$ 3,00 agendado: o gatilho do total recusa na hora de aplicar.
    expect((await db().from('tenant_subscriptions').update({
      agendado: { plan_id: essencial, valor_centavos: 300, origem: 'rede' }, agendado_vale_em: new Date(Date.now() - 60_000).toISOString(),
    }).eq('tenant_id', rh.tenantId)).error).toBeNull()

    await cron()
    await cron()
    const { data: avisos } = await db().from('user_notifications').select('title, body').eq('user_id', dono.userId).eq('type', 'assinatura')
    expect(avisos).toEqual([{
      title: 'Mudança na assinatura',
      body: 'Não conseguimos aplicar a mudança agendada da sua assinatura. A equipe do BellarisOS já foi avisada.',
    }])
    const { data: log } = await db().from('platform_audit_log').select('dados').eq('tenant_id', rh.tenantId).eq('kind', 'assinatura.agendado_com_erro')
    expect(log).toHaveLength(1)
    expect(String((log![0]!.dados as { erro?: string }).erro)).toContain('R$ 3,00')
  })
})

/** A equipe do sistema (ADMIN) mexendo na assinatura da rede, pelas actions da tela. */
async function comSessao(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: equipe.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const rotaDaRede = (tenantId: string) => `${urlDaPlataforma('sistema')}/redes/${tenantId}`
const agir = (p: Page, tenantId: string, funcao: string, args: unknown[]) =>
  chamarAcao(p, 'actions/sistema.ts', funcao, rotaDaRede(tenantId), [tenantId, ...args])
/** dd/mm em São Paulo, como o bloco da rede mostra. */
const ddmm = (iso: string) => diaEmSP(iso).split('-').reverse().slice(0, 2).join('/')

test.describe.serial('a equipe vê e vence o agendado', () => {
  test('definirAssinatura do sistema apaga a descida agendada e o valor próximo volta ao atual', async ({ browser }) => {
    const { r: ri, sub } = await redeNoMesPago('ri')
    expect((await pedir(ri.tenantId, { acao: 'plano', planoId: essencial })).json).toMatchObject({ ok: true })
    let s = (await assinatura(ri.tenantId))!
    expect(s.agendado).toMatchObject({ plan_id: essencial })
    expect(s.valor_proximo_centavos).toBe(10000)
    expect(s.valor_total_centavos).toBe(20000)
    expect(asaas.assinaturas.get(sub)).toMatchObject({ value: 100 })

    await comSessao(browser, async p => {
      expect((await agir(p, ri.tenantId, 'definirAssinatura', [{ planoId: pro, valorCentavos: 20000 }])).texto).toContain('"ok":true')
    })
    s = (await assinatura(ri.tenantId))!
    expect(s.agendado).toBeNull()
    expect(s.agendado_vale_em).toBeNull()
    expect(s.valor_proximo_centavos).toBe(20000)
    // A próxima fatura volta ao valor atual no Asaas (o fluxo de sempre).
    expect(asaas.assinaturas.get(sub)).toMatchObject({ value: 200 })
    expect(s.valor_no_asaas_centavos).toBe(20000)
  })

  test('definirAssinatura apaga o proporcional que ainda não foi cobrado e mantém o que já tem cobrança no Asaas', async ({ browser }) => {
    const { r: rj } = await redeNoMesPago('rj')
    expect((await pedir(rj.tenantId, { acao: 'plano', planoId: escala })).json).toMatchObject({ ok: true })
    let s = (await assinatura(rj.tenantId))!
    const cobrado = s.proporcional_pendente!
    expect(cobrado.asaas_payment_id).toMatch(/^pay_falsa_/)

    await comSessao(browser, async p => {
      expect((await agir(p, rj.tenantId, 'definirAssinatura', [{ planoId: escala, valorCentavos: 30000 }])).texto).toContain('"ok":true')
      s = (await assinatura(rj.tenantId))!
      // A cobrança de dias já usados existe no Asaas: a coluna fica, para a rede achar o link.
      expect(s.proporcional_pendente).toMatchObject({ chave: cobrado.chave, asaas_payment_id: cobrado.asaas_payment_id })

      expect((await db().from('tenant_subscriptions').update({
        proporcional_pendente: { chave: `${marca}-sem-cobranca`, valor_centavos: 500, descricao: 'x', asaas_payment_id: null },
        agendado: { plan_id: essencial, valor_centavos: 10000, origem: 'rede' }, agendado_vale_em: new Date(Date.now() + 86_400_000).toISOString(),
      }).eq('tenant_id', rj.tenantId)).error).toBeNull()
      expect((await agir(p, rj.tenantId, 'definirAssinatura', [{ planoId: escala, valorCentavos: 30000 }])).texto).toContain('"ok":true')
    })
    s = (await assinatura(rj.tenantId))!
    expect(s.proporcional_pendente).toBeNull()
    expect(s.agendado).toBeNull()
  })

  test('cancelar e reabrir pela equipe apagam o agendado', async ({ browser }) => {
    const { r: rk } = await redeNoMesPago('rk')
    expect((await pedir(rk.tenantId, { acao: 'plano', planoId: essencial })).json).toMatchObject({ ok: true })
    expect((await assinatura(rk.tenantId))!.agendado).not.toBeNull()
    await comSessao(browser, async p => {
      expect((await agir(p, rk.tenantId, 'cancelarAssinatura', ['Cancelado pela equipe'])).texto).toContain('"ok":true')
      const s = (await assinatura(rk.tenantId))!
      expect(s).toMatchObject({ cobranca: 'cancelada', agendado: null, agendado_vale_em: null })
      expect((await rede(rk.tenantId)).plan_status).toBe('canceled')

      expect((await db().from('tenant_subscriptions').update({
        agendado: { cancelar: true, motivo: 'x', origem: 'rede' }, agendado_vale_em: new Date(Date.now() + 86_400_000).toISOString(),
        proporcional_pendente: { chave: `${marca}-rk`, valor_centavos: 500, descricao: 'x', asaas_payment_id: null },
      }).eq('tenant_id', rk.tenantId)).error).toBeNull()
      expect((await agir(p, rk.tenantId, 'reabrirAssinatura', [])).texto).toContain('"ok":true')
    })
    expect(await assinatura(rk.tenantId)).toMatchObject({ agendado: null, agendado_vale_em: null, proporcional_pendente: null })
    expect((await rede(rk.tenantId)).plan_status).toBe('active')
  })

  test('estender o teste leva o vale_em e o vencimento no Asaas (PUT com nextDueDate)', async ({ browser }) => {
    const rl = await novaRede('rl', { plan_status: 'trial', trial_ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), document: documento(8) })
    expect((await pedir(rl.tenantId, { acao: 'plano', planoId: pro })).json).toMatchObject({ ok: true })
    const s0 = (await assinatura(rl.tenantId))!
    const sub = s0.asaas_subscription_id!
    expect(s0.agendado).toMatchObject({ de_escolha: true })
    const novoFim = dia(20)

    await comSessao(browser, async p => {
      // O Asaas fora do ar: o erro volta e nenhuma data se move.
      asaas.falhas.add(`PUT /subscriptions/${sub}`)
      try {
        const r = await agir(p, rl.tenantId, 'estenderTeste', [novoFim])
        expect(r.texto).toContain('"ok":false')
      } finally { asaas.falhas.clear() }
      let s = (await assinatura(rl.tenantId))!
      expect(s.agendado_vale_em).toBe(s0.agendado_vale_em)
      expect(Date.parse((await db().from('tenants').select('trial_ends_at').eq('id', rl.tenantId).single<{ trial_ends_at: string }>()).data!.trial_ends_at))
        .toBe(Date.parse(s0.agendado_vale_em!))

      expect((await agir(p, rl.tenantId, 'estenderTeste', [novoFim])).texto).toContain('"ok":true')
      s = (await assinatura(rl.tenantId))!
      expect(diaEmSP(s.agendado_vale_em!)).toBe(novoFim)
      expect(s.agendado).toMatchObject({ de_escolha: true })
      expect(asaas.assinaturas.get(sub)).toMatchObject({ nextDueDate: novoFim, updatePendingPayments: true })
    })
    const t = (await db().from('tenants').select('trial_ends_at').eq('id', rl.tenantId).single<{ trial_ends_at: string }>()).data!
    expect(diaEmSP(t.trial_ends_at)).toBe(novoFim)
  })

  test('a ficha da rede mostra o agendado', async ({ browser }) => {
    const { r: rm } = await redeNoMesPago('rm')
    expect((await pedir(rm.tenantId, { acao: 'plano', planoId: essencial })).json).toMatchObject({ ok: true })
    const s = (await assinatura(rm.tenantId))!
    const ctx = await browser.newContext({ storageState: equipe.estado })
    try {
      const p = await ctx.newPage()
      await p.goto(rotaDaRede(rm.tenantId))
      const bloco = p.getByRole('region', { name: 'Assinatura' })
      await expect(bloco.getByText(`Agendado pela rede: Plano [e2e] Essencial ${marca} a partir de ${ddmm(s.agendado_vale_em!)}`)).toBeVisible({ timeout: 30_000 })
      await expect(bloco.getByText('Próxima mensalidade')).toBeVisible()

      // O cancelamento agendado, com o motivo.
      expect((await pedir(rm.tenantId, { acao: 'cancelar', motivo: 'Vou fechar a clínica' })).json).toMatchObject({ ok: true })
      const c = (await assinatura(rm.tenantId))!
      await p.reload()
      await expect(p.getByRole('region', { name: 'Assinatura' })
        .getByText(`Cancelamento em ${ddmm(c.agendado_vale_em!)} — motivo: Vou fechar a clínica`)).toBeVisible({ timeout: 30_000 })
    } finally { await ctx.close() }
  })
})

/*
 * A revisão final (09/12): cobrar cada dia uma vez só, a equipe não deixar a
 * rede sem cobrança, o teste estendido mover só a fatura do teste, os avisos
 * que faltavam e a fatura proporcional paga sair de pendente.
 */
test.describe('a revisão final', () => {
  test('a equipe redefine o plano com cancelamento agendado e a cobrança religa no fim do ciclo', async ({ browser }) => {
    const { r: rn, sub } = await redeNoMesPago('rn')
    expect((await pedir(rn.tenantId, { acao: 'cancelar', motivo: 'Preço' })).json).toMatchObject({ ok: true })
    expect(chamadasDe('DELETE', `/subscriptions/${sub}`)).toHaveLength(1)
    expect((await assinatura(rn.tenantId))!.cobranca).toBe('cancelada')

    await comSessao(browser, async p => {
      expect((await agir(p, rn.tenantId, 'definirAssinatura', [{ planoId: pro, valorCentavos: 20000 }])).texto).toContain('"ok":true')
    })
    // O cancelamento saiu: a rede segue pagando, a partir do fim do mês que já pagou.
    const nova = chamadasDe('POST', '/subscriptions').filter(c => c.corpo.externalReference === rn.tenantId)
    expect(nova).toHaveLength(1)
    expect(nova[0]!.corpo).toMatchObject({ customer: `cus_${marca}_rn`, value: 200, nextDueDate: mesDepois(dia(-5)) })
    const s = (await assinatura(rn.tenantId))!
    expect(s).toMatchObject({ cobranca: 'ativa', agendado: null, cancelada_em: null, valor_no_asaas_centavos: 20000 })
    expect(s.asaas_subscription_id).toMatch(/^sub_falsa_/)
    expect((await rede(rn.tenantId)).plan_status).toBe('active')
  })

  test('subir sem assinatura com ciclo pago não vence hoje e não cobra em dobro', async () => {
    const { r: ro } = await redeNoMesPago('ro')
    expect((await db().from('tenant_subscriptions').update({ cobranca: 'sem_cobranca', asaas_subscription_id: null, valor_no_asaas_centavos: null })
      .eq('tenant_id', ro.tenantId)).error).toBeNull()
    expect((await pedir(ro.tenantId, { acao: 'plano', planoId: escala })).json).toMatchObject({ ok: true })
    // A mensalidade nova começa no fim do mês pago, não hoje.
    const criada = chamadasDe('POST', '/subscriptions').filter(c => c.corpo.externalReference === ro.tenantId)
    expect(criada).toHaveLength(1)
    expect(criada[0]!.corpo).toMatchObject({ value: 300, nextDueDate: mesDepois(dia(-5)) })
    // Os dias que faltam no mês pago: só a diferença, numa avulsa.
    const s = (await assinatura(ro.tenantId))!
    expect(s.cobranca).toBe('ativa')
    const avulsas = chamadasDe('POST', '/payments').filter(c => c.corpo.customer === `cus_${marca}_ro`)
    expect(avulsas).toHaveLength(1)
    expect(avulsas[0]!.corpo).toMatchObject({ value: s.proporcional_pendente!.valor_centavos / 100, dueDate: dia() })
    expect(s.proporcional_pendente!.valor_centavos).toBeLessThan(10000)
  })

  test('a cortesia que acaba no mês pago religa a cobrança no fim do ciclo, não em 3 dias', async ({ browser }) => {
    const { r: rp } = await redeNoMesPago('rp')
    expect((await db().from('tenant_subscriptions').update({
      cobranca: 'cortesia', asaas_subscription_id: null, valor_no_asaas_centavos: null, condicoes: { plano: { tipo: 'cortesia' } },
    }).eq('tenant_id', rp.tenantId)).error).toBeNull()
    await comSessao(browser, async p => {
      expect((await agir(p, rp.tenantId, 'definirCondicao', [{ item: 'plano', condicao: null }])).texto).toContain('"ok":true')
    })
    const criada = chamadasDe('POST', '/subscriptions').filter(c => c.corpo.externalReference === rp.tenantId)
    expect(criada).toHaveLength(1)
    expect(criada[0]!.corpo).toMatchObject({ value: 200, nextDueDate: mesDepois(dia(-5)) })
  })

  test('estender o teste move a fatura em aberto (PUT /payments) e não mexe no Asaas da rede ativa', async ({ browser }) => {
    asaas.faturaAoAssinar = true
    let rq: OutraRede
    try {
      rq = await novaRede('rq', { plan_status: 'trial', trial_ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), document: documento(9) })
      expect((await pedir(rq.tenantId, { acao: 'plano', planoId: pro })).json).toMatchObject({ ok: true })
    } finally { asaas.faturaAoAssinar = false }
    const sub = (await assinatura(rq.tenantId))!.asaas_subscription_id!
    const fatura = asaas.cobrancas.get(sub)![0]!
    const { r: rr, sub: subAtiva } = await redeNoMesPago('rr')
    const novoFim = dia(20)

    await comSessao(browser, async p => {
      expect((await agir(p, rq.tenantId, 'estenderTeste', [novoFim])).texto).toContain('"ok":true')
      expect((await agir(p, rr.tenantId, 'estenderTeste', [novoFim])).texto).toContain('"ok":true')
    })
    // A fatura do teste já gerada anda junto: o Asaas não a move pelo nextDueDate.
    expect(chamadasDe('PUT', `/payments/${fatura.id}`).map(c => c.corpo)).toEqual([{ billingType: 'UNDEFINED', value: 200, dueDate: novoFim }])
    // E a próxima que o Asaas vai gerar é a do mês seguinte: com nextDueDate no
    // novo fim, ele geraria outra fatura no mesmo dia da que andou (dois meses de uma vez).
    expect(chamadasDe('PUT', `/subscriptions/${sub}`).map(c => c.corpo.nextDueDate)).toEqual([mesDepois(novoFim)])
    expect(asaas.cobrancas.get(sub)![0]).toMatchObject({ dueDate: novoFim })
    // A rede ativa paga o mês: o vencimento dela no Asaas fica onde está.
    expect(chamadasDe('PUT', `/subscriptions/${subAtiva}`)).toHaveLength(0)
  })

  test('a descida só de adicionais avisa a Admin da rede quando vale', async () => {
    const { r: rs } = await redeNoMesPago('rs')
    const dono = await criarMembro(`rsdono${marca}`, { tenant: rs.tenantId, donoDaRede: true, permissoes: [] })
    membros.push(dono)
    expect((await db().from('tenant_subscriptions').update({
      adicionais: { copilot: { quantidade: 1, valor_centavos: 5000 } }, valor_no_asaas_centavos: 25000,
      agendado: { adicionais: {}, origem: 'rede' }, agendado_vale_em: new Date(Date.now() - 60_000).toISOString(),
    }).eq('tenant_id', rs.tenantId)).error).toBeNull()
    await cron()
    expect((await assinatura(rs.tenantId))!.agendado).toBeNull()
    const { data: avisos } = await db().from('user_notifications').select('title, body').eq('user_id', dono.userId).eq('type', 'assinatura')
    expect(avisos).toEqual([{ title: 'Assinatura alterada', body: 'Sua assinatura mudou: sem o Copilot avulso.' }])
  })

  test('o plano escolhido no teste avisa a Admin da rede quando passa a valer', async () => {
    const rt = await novaRede('rt', { plan_status: 'trial', trial_ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), document: documento(1) })
    const dono = await criarMembro(`rtdono${marca}`, { tenant: rt.tenantId, donoDaRede: true, permissoes: [] })
    membros.push(dono)
    expect((await pedir(rt.tenantId, { acao: 'plano', planoId: pro })).json).toMatchObject({ ok: true })
    // O fim do teste chega para o agendado.
    expect((await db().from('tenant_subscriptions').update({ agendado_vale_em: new Date(Date.now() - 60_000).toISOString() })
      .eq('tenant_id', rt.tenantId)).error).toBeNull()
    await cron()
    expect((await assinatura(rt.tenantId))!.agendado).toBeNull()
    const { data: avisos } = await db().from('user_notifications').select('title, body').eq('user_id', dono.userId).eq('type', 'assinatura')
    expect(avisos).toEqual([{ title: 'Plano alterado', body: `Seu plano agora é o [e2e] Pro ${marca}.` }])
  })

  test('a fatura proporcional paga sai de pendente pelo webhook e, perdido ele, pela reconciliação', async ({ browser }) => {
    const { r: ru } = await redeNoMesPago('ru')
    expect((await pedir(ru.tenantId, { acao: 'plano', planoId: escala })).json).toMatchObject({ ok: true })
    const p1 = (await assinatura(ru.tenantId))!.proporcional_pendente!
    const avulsa1 = asaas.avulsas.get(p1.chave)![0]!
    const recebido = await webhook({ id: `evt_${marca}_ru1`, event: 'PAYMENT_RECEIVED', payment: { ...avulsa1, status: 'RECEIVED', paymentDate: dia() } })
    expect(recebido.status).toBe(200)
    await expect.poll(async () => (await assinatura(ru.tenantId))?.proporcional_pendente, { timeout: 20_000 }).toBeNull()

    // O webhook se perdeu: a reconciliação busca a avulsa pela referência.
    const { r: rv } = await redeNoMesPago('rv')
    expect((await pedir(rv.tenantId, { acao: 'plano', planoId: escala })).json).toMatchObject({ ok: true })
    const p2 = (await assinatura(rv.tenantId))!.proporcional_pendente!
    Object.assign(asaas.avulsas.get(p2.chave)![0]!, { status: 'RECEIVED', paymentDate: dia() })
    await comSessao(browser, async p => {
      expect((await agir(p, rv.tenantId, 'sincronizarComOAsaas', [])).texto).toContain('"ok":true')
    })
    expect((await assinatura(rv.tenantId))!.proporcional_pendente).toBeNull()
    const { data: faturas } = await db().from('subscription_invoices').select('situacao, valor_centavos').eq('asaas_payment_id', p2.asaas_payment_id!)
    expect(faturas).toEqual([{ situacao: 'RECEIVED', valor_centavos: p2.valor_centavos }])
  })

  test('a troca que muda enquanto a avulsa é criada remove a cobrança órfã e registra', async () => {
    const { r: rw } = await redeNoMesPago('rw')
    const daRede = () => chamadasDe('POST', '/payments').filter(c => c.corpo.customer === `cus_${marca}_rw`)
    asaas.atrasos.set('POST /payments', 3000)
    let resposta: Resposta
    try {
      [resposta] = await Promise.all([
        pedir(rw.tenantId, { acao: 'plano', planoId: escala }),
        (async () => {
          await expect.poll(() => daRede().length, { timeout: 20_000 }).toBe(1)
          // No meio da criação, a equipe refaz o plano: o proporcional sem cobrança sai.
          expect((await db().from('tenant_subscriptions').update({ proporcional_pendente: null }).eq('tenant_id', rw.tenantId)).error).toBeNull()
        })(),
      ])
    } finally { asaas.atrasos.clear() }
    expect(resposta!.json).toMatchObject({ ok: true })
    expect(resposta!.json.faturaUrl).toBeUndefined()
    const orfa = [...asaas.avulsas.values()].flat().find(c => c.customer === `cus_${marca}_rw`)!
    expect(chamadasDe('DELETE', `/payments/${orfa.id}`)).toHaveLength(1)
    const { data: log } = await db().from('platform_audit_log').select('dados').eq('tenant_id', rw.tenantId).eq('kind', 'assinatura.proporcional_orfao_removido')
    expect(log).toHaveLength(1)
    expect(log![0]!.dados).toMatchObject({ cobranca: orfa.id })
  })

  test('o Asaas recusa o CPF ao trocar no teste: o desconto do plano de antes volta', async () => {
    const rx = await novaRede('rx', { plan_status: 'trial', trial_ends_at: new Date(Date.now() + 6 * 86_400_000).toISOString(), document: null })
    expect((await db().from('tenant_subscriptions').insert({
      tenant_id: rx.tenantId, plan_id: pro, valor_centavos: 20000,
      recursos: { funcionalidades: ['agenda'], limites: { unidades: null, membros: null, whatsapp: null } },
      condicoes: { plano: { tipo: 'percentual', percentual: 20 } },
    })).error).toBeNull()
    const r = await pedir(rx.tenantId, { acao: 'plano', planoId: escala, documento: '00000000000' })
    expect(r.json.error).toBe('O CPF/CNPJ informado é inválido.')
    const { data } = await db().from('tenant_subscriptions').select('plan_id, condicoes, valor_total_centavos').eq('tenant_id', rx.tenantId)
      .single<{ plan_id: string; condicoes: Record<string, unknown>; valor_total_centavos: number }>()
    expect(data).toEqual({ plan_id: pro, condicoes: { plano: { tipo: 'percentual', percentual: 20 } }, valor_total_centavos: 16000 })
  })
})
