import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { responderAnamnese } from './apoio/anamnese'

/**
 * Conferência 2, etapa 3 (15/12/2026): a mesma causa do "Criar membro" que
 * voltava o cargo ao primeiro da lista (equipe-recusa-guarda-o-digitado). O
 * React 19 limpa o formulário enviado por `<form action>`, também quando o
 * servidor recusa. Aqui, os que perdiam dado sem dizer:
 *
 * - "Finalizar atendimento": a evolução e as intercorrências digitadas na
 *   janela sumiam com a recusa, e a conclusão seguinte gravava o prontuário
 *   sem elas;
 * - o procedimento, a unidade e os dados da rede: os campos voltavam ao valor
 *   gravado (ou a vazio), e o próximo "Salvar" gravava esse valor.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let dona: MembroDeTeste
let slug = ''

test.describe.configure({ timeout: 180_000 })
test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`frg${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  dona = await criarMembro(`frgd${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  expect((await db().from('users').update({ provides_services: true }).eq('id', dona.userId)).error).toBeNull()
})
test.afterAll(async () => {
  if (rede) {
    await db().from('financial_transactions').delete().eq('branch_id', rede.branchId)
    await db().from('appointments').delete().eq('branch_id', rede.branchId)
  }
  await dona?.limpar(); await rede?.limpar()
})

async function comoDona(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: dona.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test('Finalizar atendimento: a recusa guarda a evolução, e ela chega ao prontuário', async ({ browser }) => {
  const cliente = await rede.criarCliente('Recusa')
  await responderAnamnese(cliente, rede.tenantId)
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: dona.userId,
    status: 'IN_PROGRESS', source: 'INTERNAL', duration_min: 30, price: 0,
    scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 20 * 60_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const id = data!.id
  const situacao = async (status: string) => expect((await db().from('appointments').update({ status }).eq('id', id)).error).toBeNull()

  await comoDona(browser, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    await p.getByRole('button', { name: 'Finalizar atendimento' }).click()
    await p.locator('#conclusao-evolucao').fill(`Evolução digitada ${marca}`)
    await p.locator('#conclusao-intercorrencias').fill(`Vermelhidão leve ${marca}`)

    // Outro aparelho mudou a situação: o servidor recusa esta conclusão.
    await situacao('CONFIRMED')
    await p.getByRole('button', { name: 'Confirmar conclusão' }).click()
    await expect(p.getByText(/Só se conclui o atendimento que foi iniciado/)).toBeVisible({ timeout: 20_000 })
    await expect(p.locator('#conclusao-evolucao')).toHaveValue(`Evolução digitada ${marca}`)
    await expect(p.locator('#conclusao-intercorrencias')).toHaveValue(`Vermelhidão leve ${marca}`)

    await situacao('IN_PROGRESS')
    await p.getByRole('button', { name: 'Confirmar conclusão' }).click()
    await expect.poll(async () => (await db().from('appointments').select('status').eq('id', id).single()).data?.status, { timeout: 20_000 }).toBe('COMPLETED')
  })
  const { data: entrada } = await db().from('medical_record_entries').select('notes').eq('appointment_id', id).single<{ notes: string | null }>()
  expect(entrada?.notes).toContain(`Evolução digitada ${marca}`)
})

test('Novo procedimento: a recusa guarda a categoria, a descrição e o app', async ({ browser }) => {
  await comoDona(browser, async p => {
    await p.goto('/admin/procedures')
    await p.getByRole('button', { name: /Novo procedimento/ }).first().click()
    const f = p.locator('form:has(input[name="duration_min"])')
    const categoria = await f.locator('select[name="category"] option').evaluateAll(os => os.map(o => (o as HTMLOptionElement).value).filter(Boolean).at(-1)!)
    await f.locator('input[name="name"]').fill('   ')
    await f.locator('select[name="category"]').selectOption(categoria)
    await f.locator('input[name="duration_min"]').fill('75')
    await f.locator('textarea[name="description"]').fill(`Descrição ${marca}`)
    await f.locator('input[name="price"]').fill('150,00')
    await f.locator('input[name="visible_on_client_app"]').check()
    await f.getByRole('button', { name: 'Criar procedimento' }).click()
    await expect(f.getByText('Nome e categoria são obrigatórios.')).toBeVisible({ timeout: 20_000 })

    await expect(f.locator('select[name="category"]')).toHaveValue(categoria)
    await expect(f.locator('input[name="duration_min"]')).toHaveValue('75')
    await expect(f.locator('textarea[name="description"]')).toHaveValue(`Descrição ${marca}`)
    await expect(f.locator('input[name="visible_on_client_app"]')).toBeChecked()
  })
})

test('Editar a unidade: a recusa guarda o telefone e o e-mail digitados', async ({ browser }) => {
  await comoDona(browser, async p => {
    await p.goto(`/admin/branches/${rede.branchId}`)
    const nome = p.locator('form:has(#be-phone) input[name="name"]')
    await nome.fill('   ')
    await p.locator('#be-phone').fill('(48) 99999-1234')
    await p.locator('#be-email').fill(`unidade-${marca}@bellaris.invalid`)
    await p.locator('form:has(#be-phone) button[type="submit"]').click()
    await expect(p.getByText('Nome é obrigatório.')).toBeVisible({ timeout: 20_000 })
    await expect(p.locator('#be-phone')).toHaveValue('(48) 99999-1234')
    await expect(p.locator('#be-email')).toHaveValue(`unidade-${marca}@bellaris.invalid`)

    await nome.fill(`${PREFIXO} Unidade corrigida ${marca}`)
    await p.locator('form:has(#be-phone) button[type="submit"]').click()
    await expect.poll(async () => (await db().from('branches').select('email').eq('id', rede.branchId).single()).data?.email, { timeout: 20_000 }).toBe(`unidade-${marca}@bellaris.invalid`)
  })
})

test('Dados da rede: a recusa guarda a escolha do seletor e o e-mail', async ({ browser }) => {
  await comoDona(browser, async p => {
    await p.goto('/admin/settings?tab=geral')
    const f = p.locator('form:has(select[name="avaliacao_o_que"])')
    const sel = f.locator('select[name="pacote_vencido_cancela"]')
    const outro = (await sel.inputValue()) === 'sim' ? 'nao' : 'sim'
    await f.locator('input[name="name"]').fill('   ')
    await f.locator('input[name="email"]').fill(`rede-${marca}@bellaris.invalid`)
    await sel.selectOption(outro)
    await f.locator('button[type="submit"]').click()
    await expect(p.getByText('O nome da rede é obrigatório.')).toBeVisible({ timeout: 20_000 })
    await expect(sel).toHaveValue(outro)
    await expect(f.locator('input[name="email"]')).toHaveValue(`rede-${marca}@bellaris.invalid`)
  })
})

test('Novo lançamento: a recusa guarda a forma de pagamento e a data', async ({ browser }) => {
  await comoDona(browser, async p => {
    await p.goto(`/${slug}/financeiro`)
    await p.getByRole('button', { name: /Novo lançamento/ }).first().click()
    const f = p.locator('dialog[open] form')
    const categoria = await f.locator('#lanc-categoria option').evaluateAll(os => (os.at(-1) as HTMLOptionElement).value)
    const data = `${new Date().getFullYear() - 1}-06-10`
    await f.locator('#lanc-descricao').fill('   ')
    await f.locator('#lanc-categoria').selectOption(categoria)
    await f.locator('#lanc-valor').fill('90')
    await f.locator('#lanc-forma').selectOption('PIX')
    await f.locator('#lanc-pago-em').fill(data)
    await f.locator('#lanc-nota').fill(`NF ${marca}`)
    await f.locator('button[type="submit"]').click()
    await expect(f.getByText('Descrição é obrigatória.')).toBeVisible({ timeout: 20_000 })

    await f.locator('#lanc-descricao').fill(`Venda corrigida ${marca}`)
    await expect(f.locator('#lanc-categoria')).toHaveValue(categoria)
    await expect(f.locator('#lanc-forma')).toHaveValue('PIX')
    await expect(f.locator('#lanc-pago-em')).toHaveValue(data)
    await f.locator('button[type="submit"]').click()
    await expect(p.locator('dialog[open]')).toHaveCount(0, { timeout: 20_000 })
  })
  const { data: tx } = await db().from('financial_transactions').select('payment_method, nota_fiscal')
    .eq('branch_id', rede.branchId).eq('description', `Venda corrigida ${marca}`).single()
  expect(tx).toEqual({ payment_method: 'PIX', nota_fiscal: `NF ${marca}` })
})
