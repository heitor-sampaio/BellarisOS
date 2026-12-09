import { test, expect, request } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { plataformaNoAr, urlDaPlataforma } from './apoio/plataforma'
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
  proporcional_pendente: { chave: string; valor_centavos: number; asaas_payment_id: string | null } | null
}
async function assinatura(tenantId: string) {
  const { data } = await db().from('tenant_subscriptions')
    .select('plan_id, cobranca, asaas_customer_id, asaas_subscription_id, recursos, agendado, agendado_vale_em, valor_no_asaas_centavos, cancelada_em, proporcional_pendente')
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
