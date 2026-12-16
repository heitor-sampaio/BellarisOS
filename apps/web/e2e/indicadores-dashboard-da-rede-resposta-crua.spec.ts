import { test, expect, type Browser } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Conferência 2, Indicadores (FV-01): quem atende e não tem o Financeiro vê só
 * o dinheiro DELE (a vista pessoal). A tela do dashboard da rede escondia o
 * ranking de unidades, mas a resposta do servidor levava o faturamento de
 * TODOS por unidade ao navegador. O que a pessoa não pode ver não sai do
 * servidor (CLAUDE.md §4, "quem viu o corpo leu o dado").
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let propria: MembroDeTeste | null = null
let gestora: MembroDeTeste | null = null

// Valores que não aparecem por acaso noutro lugar da resposta.
const DELA = 1234.56
const DA_OUTRA = 7531.31
const DE_TODOS = 8765.87

async function pago(professionalId: string, valor: number, rotulo: string) {
  const agora = new Date().toISOString()
  const cliente = await rede!.criarCliente(rotulo)
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede!.branchId, client_id: cliente, procedure_id: rede!.procedureId, professional_id: professionalId,
    status: 'COMPLETED', source: 'INTERNAL', duration_min: 30, price: valor, scheduled_at: agora, completed_at: agora,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  expect((await db().from('financial_transactions').insert({
    branch_id: rede!.branchId, client_id: cliente, appointment_id: data!.id, type: 'INCOME', category: 'Serviços',
    description: `[e2e] pago ${rotulo} ${marca}`, amount: valor, payment_method: 'PIX', is_paid: true, paid_at: agora, created_by: 'e2e',
  })).error).toBeNull()
}

test.beforeAll(async () => {
  test.setTimeout(120_000)
  rede = await criarOutraRede(`rc${marca}`)
  expect((await db().from('users').update({ branch_id: rede.branchId, provides_services: true }).eq('id', rede.professionalId)).error).toBeNull()
  propria = await criarMembro(`rcp${marca}`, { tenant: rede.tenantId, rotulo: 'Quem atende', permissoes: [{ modulo: 'clients', nivel: 'VIEW' }] })
  expect((await db().from('users').update({ provides_services: true }).eq('id', propria.userId)).error).toBeNull()
  gestora = await criarMembro(`rcg${marca}`, { tenant: rede.tenantId, rotulo: 'Com o Financeiro', permissoes: [{ modulo: 'financial', nivel: 'VIEW' }] })
  await pago(propria.userId, DELA, 'Dela')
  await pago(rede.professionalId, DA_OUTRA, 'Da outra')
})

test.afterAll(async () => {
  if (rede) {
    await db().from('financial_transactions').delete().eq('branch_id', rede.branchId)
    await db().from('appointments').delete().eq('branch_id', rede.branchId)
  }
  await propria?.limpar(); await gestora?.limpar(); await rede?.limpar()
})

async function respostaCrua(browser: Browser, quem: MembroDeTeste) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try {
    const r = await ctx.request.get('/admin/dashboard?period=month')
    expect(r.status()).toBe(200)
    return await r.text()
  } finally { await ctx.close() }
}

test('a resposta do dashboard da rede não leva o faturamento de todos a quem só vê o dele', async ({ browser }) => {
  const corpo = await respostaCrua(browser, propria!)
  expect(corpo, 'controle: o dinheiro dela está na resposta').toContain(String(DELA))
  expect(corpo.includes(String(DE_TODOS)), 'o faturamento de todos, por unidade').toBe(false)
  expect(corpo.includes(String(DA_OUTRA)), 'o dinheiro da outra').toBe(false)
})

test('quem tem o Financeiro recebe o faturamento de todos (controle)', async ({ browser }) => {
  expect(await respostaCrua(browser, gestora!)).toContain(String(DE_TODOS))
})
