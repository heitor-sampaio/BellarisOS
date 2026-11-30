import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Os atritos do CRM da 11ª simulação (2026-11-10, a Tatiane, comercial da
 * [sim] Clínica Violeta), numa rede [e2e] própria:
 *
 * - A1: o "Agendar" do card trazia tudo em "Selecione…" — sem o procedimento
 *   de interesse (Bioestimulador).
 * - A2: `?aba=fichas` de quem não tem o Prontuário caía calado na Visão geral.
 * - A3: o menu "…" do card só tinha ganho e perdido; mover de etapa exigia
 *   arrastar (pesado no celular) ou abrir o editor.
 * - A4: depois do plano de R$ 8.400, o card seguia com R$ 2.600 (o preço do
 *   procedimento de interesse).
 */

test.setTimeout(180_000)

const marca = Date.now().toString(36)
const db = () => banco()
const nome = (r: string) => `${PREFIXO} ${r} ${marca}`
let rede: OutraRede
let tatiane: MembroDeTeste
let bio = ''
const etapa: Record<'novo' | 'avaliacao' | 'ganho' | 'perdido', string> = { novo: '', avaliacao: '', ganho: '', perdido: '' }

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ storageState: m.estado, viewport })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function lead(rotulo: string, campos: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await db().from('leads').insert({
    tenant_id: rede.tenantId, name: nome(rotulo), phone: `5548${String(Date.now()).slice(-4)}${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`,
    crm_stage_id: etapa.novo, ...campos,
  }).select('id').single<{ id: string }>()
  expect(error, `criar o lead ${rotulo}`).toBeNull()
  return data!.id
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`cr11a${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  const { data: f } = await db().from('crm_funnels').insert({ tenant_id: rede.tenantId, name: 'Vendas', is_default: true, position: 0 }).select('id').single<{ id: string }>()
  const etapas = [['novo', 'Novo', 'OPEN'], ['avaliacao', 'Avaliação', 'OPEN'], ['ganho', 'Fechado', 'WON'], ['perdido', 'Perdido', 'LOST']] as const
  for (const [i, [k, n, o]] of etapas.entries()) {
    const { data } = await db().from('crm_stages').insert({ tenant_id: rede.tenantId, funnel_id: f!.id, name: n, color: '#c34d6b', position: i, outcome: o }).select('id').single<{ id: string }>()
    etapa[k] = data!.id
  }
  const { data: p, error } = await db().from('procedures')
    .insert({ tenant_id: rede.tenantId, name: nome('Bioestimulador'), category: 'Injetáveis', duration_min: 60, price: 2600 })
    .select('id').single<{ id: string }>()
  expect(error).toBeNull()
  bio = p!.id
  // A profissional atende na unidade (é ela que o Agendar oferece).
  expect((await db().from('users').update({ atende_em: [rede.branchId], provides_services: true }).eq('id', rede.professionalId)).error).toBeNull()
  tatiane = await criarMembro(`cr11t${marca}`, {
    tenant: rede.tenantId, rotulo: 'Comercial',
    permissoes: [{ modulo: 'crm', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }, { modulo: 'agenda', nivel: 'MANAGE' }],
  })
})

test.afterAll(async () => {
  await tatiane?.limpar()
  await rede?.limpar()
})

test('A1: o "Agendar" do card traz o procedimento de interesse escolhido, e diz de onde ele veio', async ({ browser }) => {
  const id = await lead('Beatriz Bio')
  expect((await db().from('lead_procedures').insert({ lead_id: id, procedure_id: bio })).error).toBeNull()
  await como(browser, tatiane, async p => {
    await p.goto(`/admin/oportunidades?lead=${id}`)
    const card = p.getByRole('dialog').filter({ hasText: 'Editar oportunidade' })
    await card.getByRole('button', { name: 'Agendar', exact: true }).click()
    const janela = p.getByRole('dialog').filter({ hasText: 'Novo agendamento' })
    await expect(janela).toBeVisible()
    await expect(janela.getByLabel('Procedimento')).toHaveValue(bio, { timeout: 15_000 })
    await expect(janela.locator('[data-procedimento-sugerido="interesse"]')).toContainText('procedimento de interesse')
  })
})

test('A2: o Prontuário pela URL, para quem não o abre, diz que as permissões não abrem a aba', async ({ browser }) => {
  const cliente = await rede.criarCliente('Helena A2')
  await como(browser, tatiane, async p => {
    await p.goto(`/admin/clients/${cliente}?aba=fichas`)
    await expect(p.locator('[data-aba-sem-acesso="fichas"]')).toContainText('Suas permissões não abrem a aba Prontuário')
    await expect(p.getByRole('tab', { name: 'Visão geral' })).toHaveAttribute('aria-selected', 'true')
  })
})

test('A3: o menu "…" do card move para outra etapa aberta, no celular, sem arrastar', async ({ browser }) => {
  const id = await lead('Larissa Etapa')
  await como(browser, tatiane, async p => {
    await p.goto('/admin/oportunidades')
    await p.locator(`[data-lead-id="${id}"]`).getByTitle('Ações da oportunidade').click()
    const grupo = p.getByRole('group', { name: 'Mover para a etapa' })
    await expect(grupo.getByRole('menuitem')).toHaveText(['Avaliação'])
    await grupo.getByRole('menuitem', { name: 'Avaliação' }).click()
    // Com a página ABERTA: mover pergunta antes ao servidor pelas automações
    // (A35 da 22ª) e só depois grava — fechar logo após o clique cortava a
    // gravação (completa de 18/11).
    await expect.poll(async () => (await db().from('leads').select('crm_stage_id').eq('id', id).single<{ crm_stage_id: string }>()).data?.crm_stage_id)
      .toBe(etapa.avaliacao)
  }, { width: 412, height: 900 })
})

test('A4: a cliente comprou um plano depois do lead — o card diz o VENDIDO, não o preço do interesse', async ({ browser }) => {
  const cliente = await rede.criarCliente('Beatriz Plano')
  const umMinutoAtras = new Date(Date.now() - 60_000).toISOString()
  const id = await lead('Beatriz Plano', { client_id: cliente, created_at: umMinutoAtras })
  expect((await db().from('lead_procedures').insert({ lead_id: id, procedure_id: bio })).error).toBeNull()
  const { data: plano, error } = await db().from('treatment_plans').insert({
    branch_id: rede.branchId, professional_id: rede.professionalId, client_id: cliente, status: 'ACCEPTED',
    name: nome('Plano Bio'), aceito_em: new Date().toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  for (const preco of [4200, 4200]) {
    const { data: s } = await db().from('treatment_plan_sessions').insert({ plan_id: plano!.id, sort_order: 0 }).select('id').single<{ id: string }>()
    expect((await db().from('treatment_plan_session_procedures').insert({ session_id: s!.id, procedure_id: bio, price: preco })).error).toBeNull()
  }
  // O plano é compra no PRIMEIRO pagamento, não no aceite (o Heitor, 18/11:
  // "Uma coisa só foi vendida se foi paga."; migration 20261124700001).
  await como(browser, tatiane, async p => {
    await p.goto('/admin/oportunidades')
    await expect(p.locator(`[data-lead-id="${id}"]`)).toBeVisible()
    await expect(p.locator('[data-sugere-ganho]').filter({ hasText: 'Plano' }), 'aceito sem dinheiro ainda não é compra').toHaveCount(0)
  })
  expect((await db().from('financial_transactions').insert({
    branch_id: rede.branchId, client_id: cliente, treatment_plan_id: plano!.id, type: 'INCOME', category: 'Serviços',
    description: 'Plano Bio — entrada', amount: 1000, is_paid: true, paid_at: new Date().toISOString(),
    payment_method: 'PIX', created_by: 'e2e',
  })).error).toBeNull()
  await como(browser, tatiane, async p => {
    await p.goto('/admin/oportunidades')
    const sugestao = p.locator('[data-sugere-ganho]').filter({ hasText: 'Plano' })
    await expect(sugestao).toBeVisible()
    const card = p.locator('[data-valor-vendido]')
    await expect(card).toContainText('R$ 8.400,00')
    await expect(card).toContainText('vendido')
  })
})

test('OP-30: o card GANHO segue dizendo o VENDIDO (não volta ao preço do interesse)', async ({ browser }) => {
  const cliente = await rede.criarCliente('Adriele Ganho')
  const id = await lead('Adriele Ganho', { client_id: cliente, created_at: new Date(Date.now() - 60_000).toISOString(), crm_stage_id: etapa.ganho })
  expect((await db().from('lead_procedures').insert({ lead_id: id, procedure_id: bio })).error).toBeNull()
  const { data: plano, error } = await db().from('treatment_plans').insert({
    branch_id: rede.branchId, professional_id: rede.professionalId, client_id: cliente, status: 'ACCEPTED',
    name: nome('Plano Ganho'), aceito_em: new Date().toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const { data: s } = await db().from('treatment_plan_sessions').insert({ plan_id: plano!.id, sort_order: 0 }).select('id').single<{ id: string }>()
  expect((await db().from('treatment_plan_session_procedures').insert({ session_id: s!.id, procedure_id: bio, price: 510 })).error).toBeNull()
  expect((await db().from('financial_transactions').insert({
    branch_id: rede.branchId, client_id: cliente, treatment_plan_id: plano!.id, type: 'INCOME', category: 'Serviços',
    description: 'Plano Ganho — entrada', amount: 510, is_paid: true, paid_at: new Date().toISOString(),
    payment_method: 'PIX', created_by: 'e2e',
  })).error).toBeNull()
  await como(browser, tatiane, async p => {
    await p.goto('/admin/oportunidades')
    const card = p.locator(`[data-lead-id="${id}"]`)
    await expect(card.locator('[data-valor-vendido]')).toContainText('R$ 510,00')
    await expect(card.locator('[data-valor-vendido]')).toContainText('vendido')
    await expect(card.locator('[data-sugere-ganho]'), 'ganho não sugere mais o ganho').toHaveCount(0)
  })
})

test('OP-01: o valor estimado aparece no card e se edita na janela', async ({ browser }) => {
  const id = await lead('Brisa Estimado', { value: 1600 })
  expect((await db().from('lead_procedures').insert({ lead_id: id, procedure_id: bio })).error).toBeNull()
  const semValor = await lead('Franciele Tabela')
  expect((await db().from('lead_procedures').insert({ lead_id: semValor, procedure_id: bio })).error).toBeNull()
  await como(browser, tatiane, async p => {
    await p.goto('/admin/oportunidades')
    await expect(p.locator(`[data-lead-id="${id}"] [data-valor-do-card="estimado"]`)).toContainText('R$ 1.600,00 estimado')
    // Sem o estimado, o card diz que é o preço de tabela do procedimento de interesse.
    await expect(p.locator(`[data-lead-id="${semValor}"] [data-valor-do-card="tabela"]`)).toContainText('R$ 2.600,00 de tabela')
    await p.locator(`[data-lead-id="${id}"]`).click()
    const janela = p.locator('dialog[open]')
    const campo = janela.getByLabel('Valor estimado', { exact: true })
    await expect(campo).toHaveValue('1600,00')
    await campo.fill('1.750,00')
    await janela.getByRole('button', { name: 'Salvar' }).click()
    await expect.poll(async () => Number((await db().from('leads').select('value').eq('id', id).single<{ value: number }>()).data?.value))
      .toBe(1750)
  })
})

/**
 * D8 da 51ª (princípio 3: a tela não diz o que não é): no card que comprou,
 * quem tem o CRM em Ver lia "(este funil não tem etapa de ganho)", e o funil
 * tem o Fechado. A etapa de ganho é do funil; mover para ela, de quem tem o CRM
 * em Gerenciar (o botão não aparece a quem só vê).
 */
test('D8 da 51ª: com o CRM em Ver, o card que comprou não diz que o funil não tem etapa de ganho', async ({ browser }) => {
  const soVe = await criarMembro(`cr11v${marca}`, {
    tenant: rede.tenantId, rotulo: 'Só vê o CRM',
    permissoes: [{ modulo: 'crm', nivel: 'VIEW' }, { modulo: 'clients', nivel: 'VIEW' }],
  })
  try {
    const cliente = await rede.criarCliente('Isaltina Comprou')
    const id = await lead('Isaltina Comprou', { client_id: cliente, created_at: new Date(Date.now() - 60_000).toISOString() })
    const { data: plano, error } = await db().from('treatment_plans').insert({
      branch_id: rede.branchId, professional_id: rede.professionalId, client_id: cliente, status: 'ACCEPTED',
      name: nome('Plano D8'), aceito_em: new Date().toISOString(),
    }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    const { data: s } = await db().from('treatment_plan_sessions').insert({ plan_id: plano!.id, sort_order: 0 }).select('id').single<{ id: string }>()
    expect((await db().from('treatment_plan_session_procedures').insert({ session_id: s!.id, procedure_id: bio, price: 400 })).error).toBeNull()
    expect((await db().from('financial_transactions').insert({
      branch_id: rede.branchId, client_id: cliente, treatment_plan_id: plano!.id, type: 'INCOME', category: 'Serviços',
      description: 'Plano D8 — entrada', amount: 400, is_paid: true, paid_at: new Date().toISOString(),
      payment_method: 'PIX', created_by: 'e2e',
    })).error).toBeNull()
    await como(browser, soVe, async p => {
      await p.goto('/admin/oportunidades')
      const sugestao = p.locator(`[data-lead-id="${id}"] [data-sugere-ganho]`)
      await expect(sugestao).toContainText('A oportunidade segue aberta.')
      await expect(sugestao).not.toContainText('não tem etapa de ganho')
      await expect(sugestao.getByRole('button', { name: 'Mover para Fechado' }), 'mover é de quem tem o CRM em Gerenciar').toHaveCount(0)
    })
    // Controle: quem move tem o botão.
    await como(browser, tatiane, async p => {
      await p.goto('/admin/oportunidades')
      await expect(p.locator(`[data-lead-id="${id}"] [data-sugere-ganho]`).getByRole('button', { name: 'Mover para Fechado' })).toBeVisible()
    })
  } finally {
    await soVe.limpar()
  }
})
