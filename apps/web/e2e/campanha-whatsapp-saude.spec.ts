import { test, expect, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { chamarAcao } from './apoio/acao-direta'
import { subirGraphFalsa, type GraphFalsa } from './apoio/graph-falsa'

/** A campanha por template não gasta a primeira pessoa para descobrir que o número parou (o Heitor, 28/12). */
test.describe.configure({ timeout: 90_000 })
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede, graph: GraphFalsa, admin: MembroDeTeste
let seq = Date.now() % 1_000_000
test.beforeAll(async () => {
  test.setTimeout(120_000)
  ;[rede, graph] = await Promise.all([criarOutraRede(`cws${marca}`), subirGraphFalsa()])
  admin = await criarMembro(`cws${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
})
test.afterAll(async () => { await admin?.limpar(); await rede?.limpar(); await graph?.fechar() })

const horasAtras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
/** Número com a saúde gravada e uma campanha de template, duas clientes, na fila. */
async function cenario(situacao: string, tipo: string | null, lidaHa = 0, meta: { envio?: string; semPagamento?: boolean } = {}) {
  const fone = `7${Date.now()}${Math.floor(Math.random() * 1000)}`, waba = `5${Date.now()}${Math.floor(Math.random() * 1000)}`
  const { data: n, error } = await db().from('whatsapp_numbers').insert({ tenant_id: rede.tenantId, provider: 'official', label: `${PREFIXO} ${fone}`, is_active: true, is_default: false,
    phone_number_id: fone, waba_id: waba, config: { accessToken: 'x', phoneNumberId: fone, wabaId: waba, graphBase: graph.url } }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const boa = { envio: { podeEnviar: 'AVAILABLE', bloqueios: [] }, qualidade: 'alta', pagamento: true, tokenRecusado: false }
  expect((await db().from('whatsapp_saude').insert({ numero_id: n!.id, tenant_id: rede.tenantId, situacao, avisada: situacao === 'nao_conferido' ? 'ok' : situacao,
    motivos: tipo ? [{ tipo, curto: 'x', texto: `Motivo ${tipo}.`, lugar: null }] : [], leitura: boa, lida_em: horasAtras(lidaHa), tentada_em: horasAtras(lidaHa) })).error).toBeNull()
  graph.responder(`/${fone}`, { id: fone, health_status: { can_send_message: meta.envio ?? 'AVAILABLE', entities: [] }, quality_rating: 'GREEN', whatsapp_business_manager_messaging_limit: 'TIER_2K' })
  graph.responder(`/${waba}`, { id: waba, ...(meta.semPagamento ? {} : { primary_funding_id: '9' }) })
  const { data: t } = await db().from('message_templates').insert({ tenant_id: rede.tenantId, waba_id: waba, name: `t_${randomUUID().slice(0, 8)}`, language: 'pt_BR', body_text: 'Volte', status: 'APPROVED' }).select('id').single<{ id: string }>()
  const { data: cs } = await db().from('clients').insert([0, 1].map(i => ({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: `S${i} ${PREFIXO}`, phone: `48996${String(++seq % 1_000_000).padStart(6, '0')}` }))).select('id')
  const { data: camp } = await db().from('notification_campaigns').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} saúde`, status: 'ACTIVE', type: 'IMMEDIATE', title: 'Oi', body: 'C', notification_type: 'promotion', channels: ['whatsapp'] }).select('id').single<{ id: string }>()
  const config = { numeroId: n!.id, mensagem: { tipo: 'modelo', modelo: { templateId: t!.id, valores: {}, imagem: null } }, intervaloMin: 1, intervaloMax: 1, horaInicio: '00:00', horaFim: '23:59', maxPorDia: null, quemRecebe: 'nao_saiu' }
  const { data: rodada, error: e2 } = await db().rpc('campanha_criar_rodada', { p_tenant: rede.tenantId, p_campanha: camp!.id, p_dia: '2026-12-28', p_clientes: cs!.map(c => c.id), p_config: config })
  expect(e2).toBeNull()
  return {
    numeroId: n!.id, rodadaId: rodada as string, campanhaId: camp!.id,
    ler: async () => (await db().from('campanha_rodadas').select('situacao, motivo, pausada_por_sistema').eq('id', rodada as string).single()).data!,
    mandadas: () => graph.chamadas.filter(c => c.caminho.endsWith(`/${fone}/messages`)).length,
  }
}
type Cenario = Awaited<ReturnType<typeof cenario>>
const cron = (r: APIRequestContext) => r.get('/api/cron/automacoes', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
const espera = (c: Cenario, s: string) => expect.poll(async () => (await c.ler()).situacao, { timeout: 40_000 }).toBe(s)

test('parado: pausa com o motivo, sem mandar a ninguém', async ({ request }) => {
  const c = await cenario('parado', 'bloqueado')
  await cron(request)
  await espera(c, 'PAUSADA')
  expect(await c.ler()).toMatchObject({ pausada_por_sistema: true, motivo: 'Motivo bloqueado.' })
  expect(c.mandadas()).toBe(0)
})

test('a leitura velha é refeita antes de pausar: a Meta diz que está tudo certo, e o envio sai', async ({ request }) => {
  const c = await cenario('parado', 'bloqueado', 2)
  await cron(request)
  await espera(c, 'CONCLUIDA')
  expect(c.mandadas()).toBe(2)
})

for (const [situacao, tipo] of [['atencao', 'qualidade_baixa'], ['nao_conferido', null]] as const) {
  test(`${situacao} não pausa`, async ({ request }) => {
    const c = await cenario(situacao, tipo)
    await cron(request)
    await espera(c, 'CONCLUIDA')
    expect(c.mandadas()).toBe(2)
  })
}

const continuar = async (browser: import('@playwright/test').Browser, c: Cenario) => {
  const ctx = await browser.newContext({ storageState: admin.estado })
  try {
    const r = await chamarAcao(await ctx.newPage(), 'actions/campanha-whatsapp.ts', 'continuarEnvio', `/admin/notificacoes/${c.campanhaId}`, [c.rodadaId])
    expect(r.texto.match(/^1:.*$/m)?.[0]).toBe('1:{}')
  } finally { await ctx.close() }
}

test('continuada à mão: a dúvida do pagamento não a prende, o bloqueio que continua pausa de novo', async ({ request, browser }) => {
  const pagamento = await cenario('parado', 'sem_pagamento', 0, { semPagamento: true }), bloqueio = await cenario('parado', 'bloqueado', 0, { envio: 'BLOCKED' })
  await cron(request)
  await espera(pagamento, 'PAUSADA'); await espera(bloqueio, 'PAUSADA')
  await continuar(browser, pagamento)
  await espera(pagamento, 'CONCLUIDA')
  expect(pagamento.mandadas()).toBe(2)
  await continuar(browser, bloqueio)
  await espera(bloqueio, 'PAUSADA')
  expect(bloqueio.mandadas()).toBe(0)
})

test('resolvido na Meta, continuar pergunta de novo e o envio sai na hora', async ({ request, browser }) => {
  const c = await cenario('parado', 'bloqueado')
  await cron(request)
  await espera(c, 'PAUSADA')
  await continuar(browser, c)
  await espera(c, 'CONCLUIDA')
  expect(c.mandadas()).toBe(2)
})
