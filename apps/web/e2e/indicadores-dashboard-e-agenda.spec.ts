import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Dashboard e Relatórios dizem a mesma coisa (A37, A38 da simulação de
 * 2026-10-27):
 * - numa rede sem mês anterior o dashboard mostrava "100,0% vs. mês anterior"
 *   (crescimento inventado a partir do zero) e os Relatórios, "sem dados
 *   anteriores";
 * - a aba Agenda dos Relatórios fechava o período em "agora" e deixava de fora
 *   os agendamentos futuros e o cancelamento de amanhã, sem aviso.
 */
const marca = Date.now().toString(36)
let rede: OutraRede | null = null
let dono: MembroDeTeste | null = null
let clienteId = ''

test.beforeAll(async () => {
  rede = await criarOutraRede(`di${marca}`)
  const db = banco()
  expect((await db.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  clienteId = await rede.criarCliente(`di${marca}`)
  dono = await criarMembro(`di${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })

  // Dois agendamentos ainda neste mês, no futuro: um marcado e um cancelado.
  const agora = Date.now()
  const fimDoMes = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(agora)).slice(0, 7)}-01T00:00:00-03:00`)
  fimDoMes.setUTCMonth(fimDoMes.getUTCMonth() + 1)
  const quando = new Date(Math.min(agora + 26 * 3600_000, fimDoMes.getTime() - 3600_000))
  for (const status of ['SCHEDULED', 'CANCELLED']) {
    const { error } = await db.from('appointments').insert({
      branch_id: rede.branchId, client_id: clienteId, procedure_id: rede.procedureId, professional_id: rede.professionalId,
      status, source: 'CLIENT_APP', duration_min: 30, price: 0, scheduled_at: quando.toISOString(),
    })
    expect(error, 'agendar').toBeNull()
  }
})
test.afterAll(async () => {
  if (rede) await banco().from('appointments').delete().eq('branch_id', rede.branchId)
  await dono?.limpar(); await rede?.limpar()
})

test('A37: sem mês anterior, o dashboard diz "sem dados anteriores" — não 100% de crescimento', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: dono!.estado })
  try {
    const p = await ctx.newPage()
    await p.goto('/admin/dashboard?period=month')
    await expect(p.getByText('Novos clientes').first()).toBeVisible()
    await expect(p.getByText(/100,0% vs/)).toHaveCount(0)
    await expect(p.getByText('sem dados anteriores').first()).toBeVisible()
  } finally { await ctx.close() }
})

test('Noronha (PI-01/PI-02): o Financeiro da rede, sem dinheiro no anterior, diz "sem dados anteriores" com o rótulo', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: dono!.estado })
  try {
    const p = await ctx.newPage()
    await p.goto('/admin/financeiro?period=today')
    const receita = p.locator('[data-kpi="receita"]')
    await expect(receita).toBeVisible()
    await expect(receita).toContainText(/sem dados anteriores \(ontem até \d{2}:\d{2}/)
    await expect(p.locator('[data-kpi="despesas"]')).toContainText(/sem dados anteriores \(ontem até \d{2}:\d{2}/)

    // PI-01: com a unidade filtrada, o cartão compara com o anterior DELA (era nenhuma comparação).
    await p.goto(`/admin/financeiro?period=today&unidade=${rede!.branchId}`)
    await expect(p.locator('[data-kpi="receita"]')).toContainText('Receita bruta da unidade')
    await expect(p.locator('[data-kpi="receita"]')).toContainText(/sem dados anteriores \(ontem até \d{2}:\d{2}/)
    await expect(p.locator('[data-kpi="despesas"]')).toContainText(/sem dados anteriores \(ontem até \d{2}:\d{2}/)
  } finally { await ctx.close() }
})

test('A38: a aba Agenda do mês conta os futuros e os cancelados até o fim do período, e avisa', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: dono!.estado })
  try {
    const p = await ctx.newPage()
    await p.goto('/admin/reports?tab=agenda&period=month')
    const cartao = p.getByText('Total Agendamentos', { exact: true }).locator('xpath=ancestor::div[contains(@class,"card")][1]')
    await expect.poll(async () => (await cartao.innerText()).replace(/\D/g, ''), { timeout: 10_000 }).toBe('2')
    // O aviso do recorte mora na dica do total (2026-11-16).
    await p.getByRole('button', { name: 'Quais agendamentos entram' }).hover()
    await expect(p.getByText(/inclui os agendamentos até o fim do período/i)).toBeVisible()
  } finally { await ctx.close() }
})

// D1 da 65ª (PI-01, FU-03, FU-04): com uma unidade de Noronha recortada no
// Financeiro da rede, a comparação dizia a hora de Brasília e não dizia o
// relógio — a janela era a das unidades da rede inteira (dois relógios). No
// recorte, a janela e o rótulo são os de Noronha; na rede inteira e na unidade
// de Brasília, a hora de Brasília, sem nota. A unidade de Noronha nasce aqui, no
// fim do arquivo: os casos de cima contam a rede de uma unidade.
test('D1 (65ª): o Financeiro da rede recortado em Noronha compara no relógio de Noronha', async ({ browser }) => {
  // Uma rede só deste caso: a unidade de Noronha nasce antes de qualquer página da rede abrir, e nenhum
  // cache das unidades (`branches:<rede>`) guarda a rede de uma unidade só.
  const outra = await criarOutraRede(`dn${marca}`)
  const slugN = `e2e-nor-${marca}`
  const { error } = await banco().from('branches')
    .insert({ tenant_id: outra.tenantId, name: `[e2e] Noronha ${marca}`, slug: slugN, fuso: 'America/Noronha' })
  expect(error, 'criar a unidade de Noronha').toBeNull()
  expect((await banco().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', outra.tenantId)).error).toBeNull()
  const donaDaOutra = await criarMembro(`dn${marca}`, { tenant: outra.tenantId, donoDaRede: true, permissoes: [] })
  const minutos = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h! * 60 + m! }
  const horaEm = (fuso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
  const perto = (a: string, b: string) => { const d = Math.abs(minutos(a) - minutos(b)); return Math.min(d, 1440 - d) <= 2 }
  const ctx = await browser.newContext({ storageState: donaDaOutra.estado })
  try {
    const p = await ctx.newPage()
    await p.goto(`/admin/financeiro?period=today&unidade=${slugN}`)
    const receita = p.locator('[data-kpi="receita"]')
    await expect(receita).toContainText('Receita bruta da unidade')
    await expect(receita).toContainText(/sem dados anteriores \(ontem até \d{2}:\d{2} · Horário de Fernando de Noronha\)/)
    const hora = (await receita.innerText()).match(/ontem até (\d{2}:\d{2}) · Horário de Fernando de Noronha/)![1]!
    expect(perto(hora, horaEm('America/Noronha')), `${hora} é a hora de Noronha`).toBe(true)
    await expect(p.locator('[data-kpi="despesas"]')).toContainText('· Horário de Fernando de Noronha)')

    // A unidade de Brasília e a rede inteira (dois relógios): a hora de Brasília, sem nota.
    for (const url of [`/admin/financeiro?period=today&unidade=${outra.branchId}`, '/admin/financeiro?period=today']) {
      await p.goto(url)
      const r = p.locator('[data-kpi="receita"]')
      await expect(r).toContainText(/sem dados anteriores \(ontem até \d{2}:\d{2}\)/)
      expect(perto((await r.innerText()).match(/ontem até (\d{2}:\d{2})/)![1]!, horaEm('America/Sao_Paulo')), url).toBe(true)
      await expect(r).not.toContainText('Horário de')
    }
  } finally {
    await ctx.close()
    await banco().from('branches').delete().eq('slug', slugN)
    await donaDaOutra.limpar(); await outra.limpar()
  }
})
