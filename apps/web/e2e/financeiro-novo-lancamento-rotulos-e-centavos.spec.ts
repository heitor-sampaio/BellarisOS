import { test, expect, type Browser, type Locator, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Conferência 2, etapa 9 (16/12/2026), os campos:
 * - XF-01 ("todo rótulo é ligado ao seu campo … grupo de opções tem um nome de grupo"):
 *   no "Novo lançamento", "Unidade *", "Desconto", os vencimentos e a "Frequência" não
 *   levavam ao campo, e os grupos (Receita/Despesa, %/R$, Situação) não tinham nome; no
 *   Agendar, o rótulo "Cliente *".
 * - XF-03 ("dinheiro no campo se escreve e se mostra com os centavos"): o "Valor bruto"
 *   era um campo numérico, e 380 ficava "380".
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let dona: MembroDeTeste
let segunda = ''

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`nlr${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  const u = await db().from('branches').insert({ tenant_id: rede.tenantId, name: `[e2e] Segunda ${marca}`, slug: `e2e-nlr2-${marca}`, is_active: true })
    .select('id').single<{ id: string }>()
  expect(u.error).toBeNull()
  segunda = u.data!.id
  dona = await criarMembro(`nlrd${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
})
test.afterAll(async () => {
  await db().from('financial_transactions').delete().eq('tenant_id', rede.tenantId)
  await dona?.limpar()
  await db().from('branches').delete().eq('id', segunda)
  await rede?.limpar()
})

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: dona.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
async function rotuloLevaAoCampo(onde: Locator, rotulo: string) {
  await onde.getByText(rotulo, { exact: true }).click()
  await expect(onde.getByLabel(rotulo, { exact: true })).toBeFocused()
}

test('o "Novo lançamento": os rótulos levam aos campos, os grupos têm nome, e o valor se mostra com os centavos', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto('/admin/financeiro')
    await p.getByRole('button', { name: 'Novo lançamento' }).first().click()
    const janela = p.locator('dialog[open]')
    await rotuloLevaAoCampo(janela, 'Unidade *')
    await rotuloLevaAoCampo(janela, 'Desconto')
    for (const grupo of ['Tipo', 'Desconto em', 'Situação']) await expect(janela.getByRole('group', { name: grupo, exact: true }), grupo).toBeVisible()

    const valor = janela.getByLabel('Valor bruto (R$) *')
    await valor.fill('1380')
    await valor.blur()
    await expect(valor).toHaveValue('1.380,00')
    const desconto = janela.getByLabel('Desconto', { exact: true })
    await janela.getByRole('group', { name: 'Desconto em' }).getByRole('button', { name: 'R$' }).click()
    await desconto.fill('80,5')
    await desconto.blur()
    await expect(desconto).toHaveValue('80,50')
    await expect(janela.getByText('R$ 1.299,50')).toBeVisible()

    // A despesa: o agendamento, com os campos dele.
    await janela.getByRole('group', { name: 'Tipo' }).getByRole('button', { name: 'Despesa' }).click()
    const agendamento = janela.getByRole('group', { name: 'Agendamento de pagamento' })
    await agendamento.getByRole('button', { name: 'Parcelado' }).click()
    await rotuloLevaAoCampo(janela, 'Vencimento da 1ª parcela')
    await agendamento.getByRole('button', { name: 'Recorrente' }).click()
    await rotuloLevaAoCampo(janela, 'Frequência')
    await rotuloLevaAoCampo(janela, 'Primeiro vencimento')
  })
})

test('lançar com o valor à brasileira grava o valor certo, e o que não se lê é recusado sem gravar', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto('/admin/financeiro')
    await p.getByRole('button', { name: 'Novo lançamento' }).first().click()
    const janela = p.locator('dialog[open]')
    await janela.getByLabel('Unidade *').selectOption(rede.branchId)
    await janela.getByLabel('Descrição *').fill(`Curso ${marca}`)
    await janela.getByLabel('Categoria *').selectOption({ index: 1 })
    await janela.getByLabel('Forma de pagamento').selectOption('PIX')
    const valor = janela.getByLabel('Valor bruto (R$) *')
    await valor.fill('1,400.50')
    await janela.getByRole('button', { name: 'Lançar' }).click()
    await expect(janela.getByText('Valor não entendido: use vírgula para os centavos (ex.: 1.400,00 ou 0,50).')).toBeVisible()
    await valor.fill('1.400,50')
    await janela.getByRole('button', { name: 'Lançar' }).click()
    await expect(janela).toBeHidden()
  })
  const { data } = await db().from('financial_transactions').select('amount').eq('branch_id', rede.branchId).eq('description', `Curso ${marca}`)
  expect((data ?? []).map(t => Number(t.amount))).toEqual([1400.5])
})

test('o Agendar: o rótulo "Cliente *" leva à busca da cliente', async ({ browser }) => {
  await como(browser, async p => {
    await p.goto('/admin/agenda')
    await p.getByRole('button', { name: /Agendar/ }).first().click()
    const janela = p.getByRole('dialog')
    await janela.getByText('Cliente *', { exact: true }).click()
    await expect(janela.getByPlaceholder('Buscar cliente por nome ou telefone…')).toBeFocused()
  })
})
