import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * O Heitor, 17/12, fora da lista da Conferência 2 (etapa 3, Busca): "Corrigir".
 * Quem tem a Agenda em Gerenciar e não tem Clientes em Ver não achava cliente
 * pela busca do topo. Agora acha, para agendar: a linha leva ao novo
 * agendamento com ela, e a ficha continua fechada (pede Clientes em Ver). Sem
 * o Clientes, a cliente se acha só pelo nome (AL-01).
 *
 * Numa rede `[e2e]` própria; membros de verdade com o cargo de cada caso.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let outra: OutraRede
let agenda: MembroDeTeste
let soVeAgenda: MembroDeTeste
let clienteId = ''
let nome = ''
let telefone = ''
const criados: MembroDeTeste[] = []

test.beforeAll(async () => {
  test.setTimeout(240_000)
  outra = await criarOutraRede(`bs${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', outra.tenantId)).error).toBeNull()
  agenda = await criarMembro(`bsag${marca}`, { tenant: outra.tenantId, rotulo: 'Agenda sem clientes', permissoes: [
    { modulo: 'agenda', nivel: 'MANAGE' },
  ] })
  soVeAgenda = await criarMembro(`bsve${marca}`, { tenant: outra.tenantId, rotulo: 'Só vê a agenda', permissoes: [
    { modulo: 'agenda', nivel: 'VIEW' },
  ] })
  criados.push(agenda, soVeAgenda)
  clienteId = await outra.criarCliente('Agendavel Rosa')
  telefone = `859${String(Date.now()).slice(-8)}`
  const { data, error } = await db().from('clients').update({ phone: telefone }).eq('id', clienteId).select('name').single<{ name: string }>()
  expect(error).toBeNull()
  nome = data!.name
})
test.afterAll(async () => {
  for (const m of criados) await m.limpar()
  await outra?.limpar()
})

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const buscaDireta = async (p: Page, termo: string) =>
  (await chamarAcao(p, 'actions/busca.ts', 'buscarTudo', '/admin/dashboard', [termo, null])).texto

test('a Agenda em Gerenciar sem o Clientes acha a cliente pelo nome, e a linha abre o agendar com ela', async ({ browser }) => {
  await como(browser, agenda, async p => {
    const achou = await buscaDireta(p, `agendavel rosa bs${marca}`)
    expect(achou, 'acha pelo nome').toContain(nome)
    expect(achou, 'a linha é para agendar').toContain('"paraAgendar":true')
    expect(achou, 'sem o telefone que ela não vê').not.toContain(telefone)
    expect(await buscaDireta(p, telefone), 'o telefone não a acha (só pelo nome)').not.toContain(nome)

    await p.goto('/admin/dashboard')
    const campo = p.getByRole('combobox', { name: 'Busca universal' })
    await campo.click()
    await campo.fill(`agendavel rosa bs${marca}`)
    const lista = p.getByRole('listbox', { name: 'Resultados da busca' })
    await expect(lista.getByRole('option', { name: `Agendar para ${nome}` }), 'a ação de agendar na linha').toBeVisible({ timeout: 15_000 })
    await lista.getByRole('option', { name: new RegExp(`^${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first().click()
    await expect(p).toHaveURL(/\/admin\/agenda/, { timeout: 20_000 })
    const modal = p.getByRole('dialog', { name: 'Novo agendamento' })
    await expect(modal).toBeVisible()
    await expect(modal.getByText(nome)).toBeVisible()
  })
})

test('a ficha continua fechada a quem só agenda', async ({ browser }) => {
  await como(browser, agenda, async p => {
    await p.goto(`/admin/clients/${clienteId}`)
    await expect(p.getByText('Você não tem acesso a esta área'), 'a ficha pede Clientes em Ver').toBeVisible({ timeout: 20_000 })
    await expect(p.getByText(telefone)).toHaveCount(0)
  })
})

test('a Agenda só em Ver não agenda: não acha a cliente', async ({ browser }) => {
  await como(browser, soVeAgenda, async p => {
    expect(await buscaDireta(p, `agendavel rosa bs${marca}`)).not.toContain(nome)
  })
})
