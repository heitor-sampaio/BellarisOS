import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * D1 e A1 da 71ª simulação (2026-12-08), o aviso dos agendamentos de dias
 * anteriores (atendimento AG-25; indicadores FU-02 e FU-04; CLAUDE.md §14).
 *
 * Numa unidade de Plácido de Castro (horário de Rio Branco), o aviso dizia a
 * hora de Brasília (15:15 para o agendamento das 13:15), e a linha levava quem
 * tem a Agenda e não o Atendimento a "Você não tem acesso a esta área". A hora
 * sai no relógio da unidade, e a linha abre o agendamento na agenda.
 */
const marca = Date.now().toString(36)
const db = () => banco()
const RIO_BRANCO = 'America/Rio_Branco'
let rede: OutraRede | null = null
let recepcao: MembroDeTeste | null = null
let slug = ''
let agendamento = ''
const hojeRB = () => new Intl.DateTimeFormat('en-CA', { timeZone: RIO_BRANCO }).format(new Date())
const ontem = () => new Date(new Date(`${hojeRB()}T12:00:00-05:00`).getTime() - 86_400_000).toISOString().slice(0, 10)
const nome = `${PREFIXO} Sem check-in rb${marca}`

async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  rede = await criarOutraRede(`rb${marca}`)
  const b = (await db().from('branches').update({ fuso: RIO_BRANCO }).eq('id', rede.branchId).select('slug').single<{ slug: string }>())
  expect(b.error).toBeNull()
  slug = b.data!.slug
  // A Agenda em Gerenciar, o Atendimento sem acesso (explícito: o apoio daria o Ver).
  recepcao = await criarMembro(`rbr${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Agenda sem Atendimento',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'atendimento', nivel: 'NONE' }, { modulo: 'clients', nivel: 'VIEW' }],
  })
  const cliente = await rede.criarCliente('Sem check-in')
  // Ontem, 13:15 de Rio Branco (15:15 de Brasília), agendado e sem check-in.
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    scheduled_at: new Date(`${ontem()}T13:15:00-05:00`).toISOString(), duration_min: 30, price: 0, status: 'SCHEDULED', source: 'INTERNAL',
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  agendamento = data!.id
})

test.afterAll(async () => {
  if (rede) await db().from('appointments').delete().eq('branch_id', rede.branchId)
  await recepcao?.limpar(); await rede?.limpar()
})

test('D1 e A1: a hora no relógio de Rio Branco, e a linha abre o agendamento na agenda', async ({ browser }) => {
  await como(browser, recepcao!.estado, async p => {
    await p.goto(`/${slug}/agenda`)
    const semChegada = p.locator('[data-abertos-de-antes] [data-grupo="sem-chegada"]')
    await expect(semChegada).toContainText(nome)
    const dia = ontem().slice(8, 10) + '/' + ontem().slice(5, 7)
    await expect(semChegada).toContainText(`${dia} 13:15`)
    await expect(semChegada).not.toContainText(`${dia} 15:15`)

    const linha = semChegada.getByRole('link', { name: new RegExp(nome.replace(/[[\]]/g, '\\$&')) })
    await expect(linha).toHaveAttribute('href', `/${slug}/agenda?date=${ontem()}&agendamento=${agendamento}`)
    await linha.click()
    await expect(p.getByText('Você não tem acesso a esta área')).toHaveCount(0)
    await expect(p.getByRole('dialog', { name: 'Agendamento' })).toContainText(nome)
  })
})
