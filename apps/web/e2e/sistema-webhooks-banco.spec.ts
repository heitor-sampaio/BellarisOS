import { test, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { varrerSobras } from './apoio/limpeza'

/**
 * Os webhooks do sistema, no banco (desenho de 2026-12-09, Tarefa 1): a fila
 * `platform_webhook_envios`, o gatilho que a alimenta na PRIMEIRA fatura paga
 * da rede e a reivindicação `webhooks_reivindicar`. Só banco, pela service
 * role (o padrão de `assinatura-pela-rede-conta.spec.ts`): o envio em si é da
 * Tarefa 2.
 */
const marca = Date.now().toString(36)
const db = () => banco()

let outra: OutraRede
let membro: MembroDeTeste | null = null
let essencial = ''
let pro = ''
let nomePro = ''
let responsavelId = ''
let emailDoResponsavel = ''
let cargoAdminId = ''
const webhooks: string[] = []
let seq = 0

test.beforeAll(async () => {
  test.setTimeout(120_000)
  outra = await criarOutraRede(`whk${marca}`)
  const plano = async (nome: string, valor: number) => {
    const { data, error } = await db().from('platform_plans')
      .insert({ nome: `[e2e] ${nome} ${marca}`, valor_centavos: valor })
      .select('id').single<{ id: string }>()
    expect(error, `criar o plano ${nome}`).toBeNull()
    return data!.id
  }
  essencial = await plano('Essencial', 10000)
  pro = await plano('Pro', 20000)
  nomePro = `[e2e] Pro ${marca}`

  const { data: u } = await db().from('users').select('id, email').eq('tenant_id', outra.tenantId).single<{ id: string; email: string }>()
  responsavelId = u!.id
  emailDoResponsavel = u!.email
  const { data: cargo, error } = await db().from('tenant_roles').select('id')
    .eq('tenant_id', outra.tenantId).eq('key', 'NETWORK_ADMIN').eq('is_system', true).single<{ id: string }>()
  expect(error, 'cargo Admin da rede da outra rede').toBeNull()
  cargoAdminId = cargo!.id
})

test.afterAll(async () => {
  const falhas: string[] = []
  if (membro) await membro.limpar()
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
  if (outra) await outra.limpar()
  const { error } = await db().from('platform_plans').delete().like('nome', `[e2e]%${marca}`)
  if (error) falhas.push(`planos: ${error.message}`)
  expect(falhas).toEqual([])
})

/** Zera o que o caso anterior deixou e deixa a rede com responsável, telefone e plano. */
async function preparar(opcoes: { telefone?: string | null; planoId?: string | null; agendado?: Record<string, unknown> | null; semResponsavel?: boolean; nomeDaRede?: string } = {}) {
  const b = db()
  for (const t of ['platform_webhook_envios', 'subscription_invoices', 'tenant_subscriptions'] as const) {
    expect((await b.from(t).delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
  }
  expect((await b.from('platform_webhooks').delete().in('id', webhooks)).error).toBeNull()
  webhooks.length = 0
  // A trava da última Admin impede tirar o cargo do membro; "sem responsável"
  // é o cargo de sistema perder a chave que o gatilho procura (e voltar).
  expect((await b.from('tenant_roles').update({ key: opcoes.semResponsavel ? 'E2E_SEM_ADMIN' : 'NETWORK_ADMIN' }).eq('id', cargoAdminId)).error).toBeNull()
  expect((await b.from('users').update({
    role_id: cargoAdminId,
    phone: opcoes.telefone === undefined ? '+55 (11) 99999-8888' : opcoes.telefone,
  }).eq('id', responsavelId)).error).toBeNull()
  expect((await b.from('tenants').update({
    phone: null, name: opcoes.nomeDaRede ?? `[e2e] Outra rede whk${marca}`,
  }).eq('id', outra.tenantId)).error).toBeNull()
  const planoId = opcoes.planoId === undefined ? pro : opcoes.planoId
  if (planoId || opcoes.agendado) {
    const { error } = await b.from('tenant_subscriptions').insert({
      tenant_id: outra.tenantId, plan_id: planoId, valor_centavos: 20000,
      ...(opcoes.agendado ? { agendado: opcoes.agendado } : {}),
    })
    expect(error, 'gravar a assinatura').toBeNull()
  }
}

async function webhook(opcoes: { ativo?: boolean; nome?: string; url?: string } = {}) {
  ++seq
  const { data, error } = await db().from('platform_webhooks')
    .insert({ nome: opcoes.nome ?? `[e2e] hook ${marca}-${seq}`, url: opcoes.url ?? `https://exemplo.invalid/${marca}/${seq}`, ativo: opcoes.ativo ?? true })
    .select('id, nome').single<{ id: string; nome: string }>()
  expect(error, 'criar o webhook').toBeNull()
  webhooks.push(data!.id)
  return data!
}

let faturaSeq = 0
async function fatura(situacao: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('subscription_invoices').insert({
    tenant_id: outra.tenantId, asaas_payment_id: `pay_e2e_${marca}_${++faturaSeq}`,
    valor_centavos: 20000, vencimento: '2030-01-10', situacao, ...extra,
  }).select('id').single<{ id: string }>()
  expect(error, 'gravar a fatura').toBeNull()
  return data!.id
}

async function pagar(id: string, situacao = 'CONFIRMED') {
  const { error } = await db().from('subscription_invoices').update({ situacao, pago_em: new Date().toISOString() }).eq('id', id)
  expect(error, 'pagar a fatura').toBeNull()
}

/** Os envios desta rede para os webhooks deste spec (a fila é global: outro spec pode ter webhook [e2e] ligado). */
async function envios() {
  const { data, error } = await db().from('platform_webhook_envios').select('*')
    .eq('tenant_id', outra.tenantId).in('webhook_id', webhooks).order('created_at')
  expect(error, 'ler os envios').toBeNull()
  return data ?? []
}

test.describe.configure({ mode: 'serial' })

test('a primeira fatura paga gera um envio por webhook ativo, com a carga exata', async () => {
  await preparar()
  const ligado = await webhook()
  await webhook({ ativo: false })
  const id = await fatura('PENDING')
  expect(await envios()).toHaveLength(0)
  await pagar(id)

  const e = await envios()
  expect(e).toHaveLength(1)
  expect(e[0]).toMatchObject({
    webhook_id: ligado.id, webhook_nome: ligado.nome, evento: 'rede.assinou',
    situacao: 'pendente', tentativas: 0, enviando_em: null,
  })
  expect(e[0].carga).toEqual({
    name: `[e2e] Prof whk${marca}`,
    email: emailDoResponsavel,
    phone: '11999998888',
    custom_fields: { 'Plano escolhido': nomePro },
  })
})

test('a fatura que já nasce paga (insert) também gera', async () => {
  await preparar()
  await webhook()
  await fatura('RECEIVED', { pago_em: new Date().toISOString() })
  expect(await envios()).toHaveLength(1)
})

test('a segunda fatura paga não gera outro envio', async () => {
  await preparar()
  await webhook()
  await fatura('CONFIRMED', { pago_em: new Date().toISOString() })
  const segunda = await fatura('PENDING')
  await pagar(segunda, 'RECEIVED')
  await fatura('RECEIVED_IN_CASH', { pago_em: new Date().toISOString() })
  expect(await envios()).toHaveLength(1)
})

test('a fatura paga removida não conta como primeira', async () => {
  await preparar()
  await webhook()
  await fatura('CONFIRMED', { pago_em: new Date().toISOString(), removida: true })
  expect(await envios()).toHaveLength(0)
  const id = await fatura('PENDING')
  await pagar(id)
  expect(await envios()).toHaveLength(1)
})

test('o plano escolhido no teste vem do agendado', async () => {
  await preparar({ planoId: essencial, agendado: { plan_id: pro } })
  await webhook()
  await fatura('CONFIRMED', { pago_em: new Date().toISOString() })
  const e = await envios()
  expect(e).toHaveLength(1)
  expect(e[0].carga.custom_fields).toEqual({ 'Plano escolhido': nomePro })
})

test('sem telefone em lugar nenhum, phone vai vazio', async () => {
  await preparar({ telefone: null })
  await webhook()
  await fatura('CONFIRMED', { pago_em: new Date().toISOString() })
  const e = await envios()
  expect(e[0].carga.phone).toBe('')
})

test('sem responsável, name é o nome da rede e o e-mail vai vazio', async () => {
  await preparar({ semResponsavel: true, nomeDaRede: `[e2e] Rede sem dono ${marca}` })
  await webhook()
  await fatura('CONFIRMED', { pago_em: new Date().toISOString() })
  const e = await envios()
  expect(e).toHaveLength(1)
  expect(e[0].carga).toMatchObject({ name: `[e2e] Rede sem dono ${marca}`, email: '' })
})

test('rede [sim] não gera envio', async () => {
  await preparar({ nomeDaRede: `[sim] Rede de simulação ${marca}` })
  await webhook()
  await fatura('CONFIRMED', { pago_em: new Date().toISOString() })
  expect(await envios()).toHaveLength(0)
})

test('reivindicar não entrega a mesma linha a duas chamadas', async () => {
  await preparar()
  const w = await webhook()
  const desligado = await webhook({ ativo: false })
  const linha = (webhookId: string, extra: Record<string, unknown>) => ({
    webhook_id: webhookId, webhook_nome: 'x', tenant_id: outra.tenantId, evento: `teste.${++seq}`, carga: { a: 1 },
    // As deste caso na frente da fila (global): a reivindicação as pega antes das de outro spec.
    situacao: 'pendente', proxima_em: '2000-01-01T00:00:00.000Z', enviando_em: null, ...extra,
  })
  const { data, error } = await db().from('platform_webhook_envios').insert([
    linha(w.id, {}),
    linha(w.id, {}),
    linha(w.id, {}),
    linha(w.id, { enviando_em: new Date(Date.now() - 6 * 60_000).toISOString() }),   // abandonada: volta
    linha(w.id, { enviando_em: new Date(Date.now() - 60_000).toISOString() }),       // em curso: não
    linha(w.id, { proxima_em: new Date(Date.now() + 3600_000).toISOString() }),      // no futuro: não
    linha(w.id, { situacao: 'enviado' }),                                            // já enviada: não
    linha(desligado.id, {}),                                                         // webhook desligado: não
  ]).select('id, enviando_em, proxima_em, situacao, webhook_id')
  expect(error, 'gravar a fila').toBeNull()
  const ids = data!.map(l => l.id as string)
  const devem = new Set(ids.slice(0, 4))

  const [a, b] = await Promise.all([
    db().rpc('webhooks_reivindicar', { p_limite: 2 }),
    db().rpc('webhooks_reivindicar', { p_limite: 20 }),
  ])
  expect(a.error).toBeNull()
  expect(b.error).toBeNull()
  const idsA = (a.data as { id: string }[]).map(l => l.id).filter(i => ids.includes(i))
  const idsB = (b.data as { id: string }[]).map(l => l.id).filter(i => ids.includes(i))
  expect(idsA.filter(i => idsB.includes(i))).toEqual([])
  expect(new Set([...idsA, ...idsB])).toEqual(devem)
  const linhaA = ((a.data as Record<string, unknown>[])[0] ?? (b.data as Record<string, unknown>[])[0])!
  expect(Object.keys(linhaA).sort()).toEqual(['carga', 'enviando_em', 'id', 'tentativas', 'url'])
  expect(String(linhaA.url)).toContain('https://exemplo.invalid/')

  const { data: depois } = await db().from('platform_webhook_envios').select('id, enviando_em').in('id', [...devem])
  for (const l of depois ?? []) expect(l.enviando_em, 'marcada como em envio').not.toBeNull()
})

test('reivindicar leva no máximo o limite, e o resto fica livre para a próxima chamada', async () => {
  await preparar()
  const w = await webhook()
  // Fora de ordem de propósito, com uma já enviada no meio: com a escolha refeita a cada
  // linha da tabela, a chamada levava mais que o limite e travava linha que não entregava.
  const linha = (minuto: number, situacao = 'pendente') => ({
    webhook_id: w.id, webhook_nome: 'x', tenant_id: outra.tenantId, evento: `teste.${++seq}`, carga: { a: 1 },
    situacao, proxima_em: `2000-01-01T00:0${minuto}:00.000Z`,
  })
  const { data, error } = await db().from('platform_webhook_envios')
    .insert([linha(3), linha(1), linha(0, 'enviado'), linha(2), linha(4)]).select('id')
  expect(error, 'gravar a fila').toBeNull()
  const [m3, m1, , m2, m4] = data!.map(l => l.id as string)
  const pegar = async () => {
    const r = await db().rpc('webhooks_reivindicar', { p_limite: 2 })
    expect(r.error).toBeNull()
    return (r.data as { id: string }[]).map(l => l.id).sort()
  }
  expect(await pegar(), 'as duas mais antigas').toEqual([m1, m2].sort())
  expect(await pegar(), 'as duas seguintes').toEqual([m3, m4].sort())
})

test('webhook real (sem [e2e]) não recebe rede [e2e]', async () => {
  await preparar()
  const real = await webhook({ nome: `Webhook real ${marca}` })
  const deTeste = await webhook()
  try {
    await fatura('CONFIRMED', { pago_em: new Date().toISOString() })
    expect((await envios()).map(e => e.webhook_id)).toEqual([deTeste.id])
  } finally {
    // Fora do [e2e]: não fica no ar nem o tempo do próximo caso.
    expect((await db().from('platform_webhook_envios').delete().eq('webhook_id', real.id)).error).toBeNull()
    expect((await db().from('platform_webhooks').delete().eq('id', real.id)).error).toBeNull()
  }
})

test('agendado com plan_id que não é uuid: a fatura grava e o plano é o da assinatura', async () => {
  await preparar({ planoId: pro, agendado: { plan_id: 'lixo' } })
  await webhook()
  await fatura('CONFIRMED', { pago_em: new Date().toISOString() })
  const e = await envios()
  expect(e).toHaveLength(1)
  expect(e[0].carga.custom_fields).toEqual({ 'Plano escolhido': nomePro })
})

test('reivindicar só pega endereço http quando o build de teste pede', async () => {
  await preparar()
  const local = await webhook({ url: 'http://127.0.0.1:9/hook' })
  const { data, error } = await db().from('platform_webhook_envios').insert({
    webhook_id: local.id, webhook_nome: 'x', tenant_id: outra.tenantId, evento: `teste.${++seq}`, carga: { a: 1 },
    proxima_em: '2000-01-01T00:00:00.000Z',
  }).select('id').single<{ id: string }>()
  expect(error, 'gravar a linha http').toBeNull()
  const pegas = (r: { data: unknown }) => ((r.data ?? []) as { id: string }[]).map(l => l.id)

  const sem = await db().rpc('webhooks_reivindicar', { p_limite: 1, p_http_local: false })
  expect(sem.error).toBeNull()
  expect(pegas(sem)).not.toContain(data!.id)
  const com = await db().rpc('webhooks_reivindicar', { p_limite: 1, p_http_local: true })
  expect(com.error).toBeNull()
  expect(pegas(com)).toContain(data!.id)
})

test('a varredura leva o webhook [e2e] com mais de uma hora e os envios dele', async () => {
  test.setTimeout(120_000)
  await preparar()
  const velho = await webhook({ nome: `[e2e] hook velho ${marca}` })
  expect((await db().from('platform_webhooks').update({ created_at: new Date(Date.now() - 2 * 3600_000).toISOString() }).eq('id', velho.id)).error).toBeNull()
  const novo = await webhook()
  await fatura('CONFIRMED', { pago_em: new Date().toISOString() })
  expect((await envios()).map(e => e.webhook_id).sort()).toEqual([velho.id, novo.id].sort())

  await varrerSobras()
  expect((await db().from('platform_webhooks').select('id').in('id', [velho.id, novo.id])).data?.map(w => w.id)).toEqual([novo.id])
  expect((await db().from('platform_webhook_envios').select('webhook_id').eq('tenant_id', outra.tenantId)
    .in('webhook_id', [velho.id, novo.id])).data?.map(e => e.webhook_id)).toEqual([novo.id])
  expect((await db().from('platform_webhook_envios').select('id').eq('tenant_id', outra.tenantId).is('webhook_id', null)).data ?? [],
    'nenhum envio órfão do webhook varrido').toEqual([])
})

test('a sessão não lê nem executa', async () => {
  await preparar()
  await webhook()
  await db().from('platform_webhook_envios').insert({
    webhook_id: webhooks[0], webhook_nome: 'x', tenant_id: outra.tenantId, evento: 'rede.assinou', carga: {},
  })
  membro = await criarMembro(`whk${marca}`, {
    tenant: outra.tenantId, permissoes: [{ modulo: 'settings', nivel: 'MANAGE' }],
  })
  const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${membro.accessToken}` } },
  })
  for (const t of ['platform_webhooks', 'platform_webhook_envios']) {
    const r = await s.from(t).select('id')
    expect(r.data ?? [], `${t} lido pela sessão`).toEqual([])
    const w = await s.from(t).insert(t === 'platform_webhooks'
      ? { nome: 'invasor', url: 'https://x.invalid' } : { webhook_nome: 'x', tenant_id: outra.tenantId, evento: 'e', carga: {} })
    expect(w.error, `${t} gravado pela sessão`).not.toBeNull()
  }
  const r = await s.rpc('webhooks_reivindicar', { p_limite: 5 })
  expect(r.error).not.toBeNull()
})
