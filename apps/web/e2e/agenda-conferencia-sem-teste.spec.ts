import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { haMinutosHoje } from './apoio/datas'
import { startOfDayTZ } from '../lib/datetime'

/**
 * Conferência das regras sem teste (17/12), agenda:
 *  - AG-25: o cartão de hoje que passou do horário em aberto tem a dica "…marque
 *    a falta, faça o check-in ou conclua" (agenda da unidade e da rede); o aviso
 *    dos abertos de dias anteriores olha os últimos 30 dias (pega o de 29 dias,
 *    não o de 31).
 *
 * Rede `[e2e]` própria, aberta 24 h.
 */

const marca = `ag${Date.now().toString(36)}`
const db = () => banco()
const TODO_DIA = { dias: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [{ de: '00:00', ate: '24:00' }]])) }
const DICA = 'marque a falta, faça o check-in ou conclua'
const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
const diaAntes = (n: number) => new Date(new Date(`${hojeSP()}T12:00:00-03:00`).getTime() - n * 86_400_000).toISOString().slice(0, 10)
const nome = (rotulo: string) => `${PREFIXO} ${rotulo} ${marca}`

let rede: OutraRede
let slug = ''
let recepcao: MembroDeTeste
let dona: MembroDeTeste

async function como(browser: Browser, quem: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem.estado, viewport: { width: 1440, height: 900 } })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function agendamento(rotulo: string, quando: string, status: string, extra: Record<string, unknown> = {}) {
  const cliente = await rede.criarCliente(rotulo)
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    scheduled_at: quando, duration_min: 10, price: 0, status, source: 'INTERNAL', ...extra,
  }).select('id').single<{ id: string }>()
  expect(error, rotulo).toBeNull()
  return data!.id
}

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(marca)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  expect((await db().from('branches').update({ horario: TODO_DIA }).eq('id', rede.branchId)).error).toBeNull()
  expect((await db().from('users').update({ branch_id: rede.branchId, atende_em: [rede.branchId], provides_services: true }).eq('id', rede.professionalId)).error).toBeNull()
  recepcao = await criarMembro(`r${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Recepcao',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }],
  })
  dona = await criarMembro(`d${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
})

test.afterAll(async () => {
  await dona?.limpar()
  await recepcao?.limpar()
  await rede?.limpar()
})

test('AG-25: o cartão de hoje que passou do horário diz, na dica, o que fazer (agenda da unidade e da rede); o futuro não', async ({ browser }) => {
  test.skip(Date.now() - startOfDayTZ(new Date()).getTime() < 20 * 60_000, 'meia-noite: nada de hoje já passou')
  const passou = await agendamento('Passou', haMinutosHoje(15), 'CONFIRMED')
  const futuro = await agendamento('Futuro', new Date(Date.now() + 3 * 3600_000).toISOString(), 'SCHEDULED')

  await como(browser, recepcao, async p => {
    await p.goto(`/${slug}/agenda`)
    await expect(p.locator('[data-grade-do-dia][data-rolagem="pronta"]')).toBeVisible({ timeout: 20_000 })
    const cartao = p.locator(`[data-grade-do-dia] [data-agendamento="${passou}"]`).first()
    await expect(cartao.locator('[data-passou-sem-fechar]')).toContainText('passou do horário')
    await expect(cartao).toHaveAttribute('title', new RegExp(`passou do horário sem check-in nem conclusão: ${DICA}`))
    await expect(p.locator(`[data-grade-do-dia] [data-agendamento="${futuro}"]`).first()).not.toHaveAttribute('title', new RegExp(DICA))
  })

  await como(browser, dona, async p => {
    await p.goto('/admin/agenda')
    const cartao = p.locator(`[data-grade-da-rede] [data-agendamento="${passou}"]`).first()
    await expect(cartao.locator('[data-passou-sem-fechar]')).toContainText('passou do horário', { timeout: 20_000 })
    await expect(cartao).toHaveAttribute('title', new RegExp(`passou do horário sem check-in nem conclusão: ${DICA}`))
    await expect(p.locator(`[data-grade-da-rede] [data-agendamento="${futuro}"]`).first()).not.toHaveAttribute('title', new RegExp(DICA))
  })
  expect((await db().from('appointments').select('status').eq('id', passou).single()).data?.status, 'nada se fecha sozinho').toBe('CONFIRMED')
})

test('AG-25: o aviso dos dias anteriores olha os últimos 30 dias: o de 29 dias entra, o de 31 não', async ({ browser }) => {
  // Abertos (chegou e ninguém fechou) e sem chegada (agendado que ninguém mexeu).
  await agendamento('Chegou ha 29', new Date(`${diaAntes(29)}T12:00:00-03:00`).toISOString(), 'ARRIVED',
    { arrived_at: new Date(`${diaAntes(29)}T12:02:00-03:00`).toISOString() })
  await agendamento('Chegou ha 31', new Date(`${diaAntes(31)}T12:00:00-03:00`).toISOString(), 'ARRIVED',
    { arrived_at: new Date(`${diaAntes(31)}T12:02:00-03:00`).toISOString() })
  await agendamento('Agendado ha 29', new Date(`${diaAntes(29)}T15:00:00-03:00`).toISOString(), 'SCHEDULED')
  await agendamento('Agendado ha 31', new Date(`${diaAntes(31)}T15:00:00-03:00`).toISOString(), 'SCHEDULED')

  await como(browser, recepcao, async p => {
    await p.goto(`/${slug}/agenda`)
    const abertos = p.locator('[data-abertos-de-antes] [data-grupo="abertos"]')
    await expect(abertos).toContainText('1 atendimento de dias anteriores ainda aberto', { timeout: 20_000 })
    await expect(abertos).toContainText(nome('Chegou ha 29'))
    await expect(abertos).not.toContainText(nome('Chegou ha 31'))
    const semChegada = p.locator('[data-abertos-de-antes] [data-grupo="sem-chegada"]')
    await expect(semChegada).toContainText('1 agendamento de dias anteriores passou sem check-in')
    await expect(semChegada).toContainText(nome('Agendado ha 29'))
    await expect(semChegada).not.toContainText(nome('Agendado ha 31'))
  })
})
