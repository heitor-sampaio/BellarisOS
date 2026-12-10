import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { diaEmQueAUnidadeAbre } from './apoio/datas'

/**
 * AG-15 (atendimento): quem só tem a Agenda cria a ficha rápida da cliente nova
 * ao agendar. A D3 da 83ª escondeu o "Novo cliente" de quem não tem as Clientes
 * em Gerenciar, mas a ficha rápida (garantirClienteRapido) não pede as
 * Clientes: o botão funcionava e sumiu. Aqui, a pessoa SEM as Clientes nem em
 * Ver vê o "Novo cliente", agenda com nome e telefone e a ficha nasce.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let slug = ''
let soAgenda: MembroDeTeste | null = null

test.beforeAll(async () => {
  rede = await criarOutraRede(`nc${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  expect((await db().from('users').update({ atende_em: [rede.branchId] }).eq('id', rede.professionalId)).error).toBeNull()
  soAgenda = await criarMembro(`nca${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Só a Agenda',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }],
  })
})
test.afterAll(async () => {
  if (rede) {
    const ids = ((await db().from('appointments').select('id').eq('branch_id', rede.branchId)).data ?? []).map(a => a.id)
    if (ids.length) await db().from('appointment_history').delete().in('appointment_id', ids)
  }
  await soAgenda?.limpar(); await rede?.limpar()
})

test('AG-15: só com a Agenda, o Novo cliente aparece e a ficha rápida nasce ao agendar', async ({ browser }) => {
  const dia = diaEmQueAUnidadeAbre(10)
  const nome = `Cliente nova ${marca}`
  const telefone = `(48) 9${String(Date.now()).slice(-8, -4)}-${String(Date.now()).slice(-4)}`
  const ctx = await browser.newContext({ storageState: soAgenda!.estado })
  try {
    const page = await ctx.newPage()
    await page.goto(`/${slug}/agenda?date=${dia}`)
    await page.getByRole('button', { name: 'Agendar' }).first().click()
    await expect(page.getByText('Novo agendamento')).toBeVisible()
    const modal = page.locator('form').filter({ has: page.locator('input[name="client_name"], input[placeholder*="Buscar cliente"]') }).first()
    await page.getByRole('button', { name: 'Novo cliente', exact: true }).click()
    await page.locator('input[name="client_name"]').fill(nome)
    await page.locator('input[name="client_phone"]').fill(telefone)
    const procedimento = modal.locator('select[name="procedure_id"]')
    const profissional = modal.locator('select[name="professional_id"]')
    await expect(procedimento.locator('option')).not.toHaveCount(1)
    await procedimento.selectOption({ index: 1 })
    await expect(profissional.locator('option')).not.toHaveCount(1)
    await profissional.selectOption({ index: 1 })
    await modal.locator('input[type="datetime-local"]').fill(`${dia}T10:00`)
    await page.getByRole('button', { name: 'Confirmar agendamento' }).click()
    await expect(page.getByText('Novo agendamento')).toBeHidden()
  } finally { await ctx.close() }
  const ficha = (await db().from('clients').select('id').eq('tenant_id', rede!.tenantId).eq('name', nome).maybeSingle<{ id: string }>()).data
  expect(ficha, 'a ficha rápida nasceu').not.toBeNull()
  const ag = (await db().from('appointments').select('id').eq('client_id', ficha!.id)).data ?? []
  expect(ag, 'o agendamento é da ficha nova').toHaveLength(1)
})
