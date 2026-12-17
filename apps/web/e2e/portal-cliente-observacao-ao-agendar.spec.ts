import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { clienteComSessao, criarMembro, type ClienteDeTeste, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * AG-47 (o Heitor, 17/12, fora da lista: "Corrigir"): a cliente pode mandar
 * observações ao agendar pelo app, e o agendar não tinha o campo. O campo é
 * opcional, no Confirmar; grava em `appointments.client_notes`, e a equipe lê
 * a "Solicitação da cliente" na tela do atendimento.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let cliente: ClienteDeTeste | null = null
let equipe: MembroDeTeste | null = null
let slug = ''
const observacao = `Tenho alergia a látex ${marca}`

/** O primeiro dia ÚTIL depois de amanhã (a grade padrão não abre no fim de semana). */
const diaUtil = () => {
  for (let i = 2; ; i++) {
    const d = new Date(Date.now() + i * 86_400_000)
    const semana = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short' }).format(d)
    if (semana !== 'Sat' && semana !== 'Sun') return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
  }
}

async function como(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

/**
 * Abre o agendar e escolhe o procedimento. Com uma profissional só, o passo
 * "Tem preferência de profissional?" não aparece (A2 da 10ª): vai direto à data.
 * O clique antes da hidratação se perde: repete até a data aparecer.
 */
async function abrirOAgendar(p: Page) {
  await p.goto(`/${slug}/cliente/agendamentos/novo`)
  const data = p.getByLabel('Data')
  await expect(async () => {
    if (!(await data.isVisible())) await p.getByRole('button', { name: new RegExp(`Proc oba${marca}`) }).click({ timeout: 2000 })
    await expect(data).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 30_000 })
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`oba${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  expect((await db().from('users').update({ branch_id: rede.branchId, provides_services: true }).eq('id', rede.professionalId)).error).toBeNull()
  expect((await db().from('procedures').update({ visible_on_client_app: true, duration_min: 30 }).eq('id', rede.procedureId)).error).toBeNull()
  cliente = await clienteComSessao(`obac${marca}`, { id: rede.branchId, slug }, { tenant: rede.tenantId })
  equipe = await criarMembro(`obae${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Agenda e atendimento',
    permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }, { modulo: 'atendimento', nivel: 'VIEW' }, { modulo: 'clients', nivel: 'VIEW' }],
  })
})

test.afterAll(async () => {
  if (rede) await db().from('appointments').delete().eq('branch_id', rede.branchId)
  await equipe?.limpar(); await cliente?.limpar(); await rede?.limpar()
})

test('a observação do Confirmar grava e a equipe a lê na tela do atendimento', async ({ browser }) => {
  const data = diaUtil()
  await como(browser, cliente!.estado, async p => {
    await abrirOAgendar(p)
    await p.getByLabel('Data').fill(data)
    await p.getByRole('button', { name: '10:00', exact: true }).click()
    await p.getByLabel('Observações (opcional)').fill(`  ${observacao}  `)
    await p.getByRole('button', { name: 'Confirmar agendamento' }).click()
    await expect(p).toHaveURL(new RegExp(`/${slug}/cliente/agendamentos$`))
  })

  const { data: ag } = await db().from('appointments').select('id, client_notes, notes')
    .eq('client_id', cliente!.clientId).eq('scheduled_at', new Date(`${data}T10:00:00-03:00`).toISOString())
    .single<{ id: string; client_notes: string | null; notes: string | null }>()
  expect(ag?.client_notes, 'grava sem os espaços das pontas').toBe(observacao)
  expect(ag?.notes, 'a observação interna da equipe fica vazia').toBeNull()

  await como(browser, equipe!.estado, async p => {
    await p.goto(`/${slug}/agenda/${ag!.id}`)
    await expect(p.getByText('Solicitação da cliente')).toBeVisible()
    await expect(p.getByText(observacao)).toBeVisible()
  })
})

test('sem observação, o agendamento grava sem ela', async ({ browser }) => {
  const data = diaUtil()
  await como(browser, cliente!.estado, async p => {
    await abrirOAgendar(p)
    await p.getByLabel('Data').fill(data)
    await p.getByRole('button', { name: '11:00', exact: true }).click()
    await p.getByRole('button', { name: 'Confirmar agendamento' }).click()
    await expect(p).toHaveURL(new RegExp(`/${slug}/cliente/agendamentos$`))
  })
  const { data: ag } = await db().from('appointments').select('client_notes')
    .eq('client_id', cliente!.clientId).eq('scheduled_at', new Date(`${data}T11:00:00-03:00`).toISOString())
    .single<{ client_notes: string | null }>()
  expect(ag?.client_notes).toBeNull()
})
