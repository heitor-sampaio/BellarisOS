import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { abrirVendaNoPdv, receberPlanoNoPdv, receberAtendimentoNoPdv, botaoDeReceber, oQueVender } from './apoio/vender'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * A37 da 6ª simulação: o Pix era o padrão CALADO em toda tela de cobrança, e
 * o `?receber=1` abre a janela do pagamento sozinha — um clique gravou o
 * peeling do Jorge no Pix, que ele pagou no cartão (e virou um estorno). A
 * forma nasce VAZIA e é obrigatória (princípio 3): nada se confirma sem ela.
 *
 * As telas: o recebimento do atendimento (desde o PDV7, a comanda dele no
 * PDV — a janela "Confirmar pagamento" e o `?receber=1` saíram), o saldo do
 * plano (no PDV da cliente desde a 28ª: era o "Receber" do plano no check-in,
 * que saiu — PV-01, o Heitor, 13/11), o checkout do plano e o "Vender" da ficha
 * (`CamposDoPagamento`: pacote, pré-pago, produto e o pagamento do contrato).
 *
 * Numa rede [e2e] própria.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let caixa: MembroDeTeste | null = null
let slug = ''

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: caixa!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`fnv${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  expect((await db().from('procedures').update({ price: 280 }).eq('id', rede.procedureId)).error).toBeNull()
  caixa = await criarMembro(`fnvc${marca}`, {
    tenant: rede.tenantId, rotulo: 'Recepção e caixa',
    permissoes: [
      { modulo: 'cashier', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'agenda', nivel: 'MANAGE' },
      { modulo: 'medical_records', nivel: 'MANAGE' }, { modulo: 'documents', nivel: 'MANAGE' }, { modulo: 'procedures', nivel: 'VIEW' },
    ],
  })
})

test.afterAll(async () => {
  const falhas: string[] = []
  if (rede) {
    const b = db()
    for (const [o, q] of [
      ['comissão', b.from('commission_lines').delete().eq('tenant_id', rede.tenantId)],
      ['lançamentos', b.from('financial_transactions').delete().eq('branch_id', rede.branchId)],
    ] as const) {
      const { error } = await q
      if (error) falhas.push(`${o}: ${error.message}`)
    }
  }
  await caixa?.limpar()
  await rede?.limpar()
  expect(falhas).toEqual([])
})

test('a comanda do atendimento no PDV não tem forma: nada se recebe sem escolher', async ({ browser }) => {
  const c = await rede!.criarCliente('Jorge')
  const agora = new Date().toISOString()
  const { data: ap, error } = await db().from('appointments').insert({
    branch_id: rede!.branchId, client_id: c, procedure_id: rede!.procedureId, professional_id: rede!.professionalId,
    status: 'COMPLETED', source: 'INTERNAL', duration_min: 30, price: 280, scheduled_at: agora, completed_at: agora,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  await como(browser, async p => {
    const dlg = await receberAtendimentoNoPdv(p, `/${slug}`, ap!.id)
    const formas = dlg.getByRole('radiogroup', { name: /Forma de pagamento/ })
    await expect(formas).toBeVisible()
    await expect(formas.locator('[aria-checked="true"]')).toHaveCount(0)
    await expect(botaoDeReceber(dlg)).toBeDisabled()
  })
  expect((await db().from('financial_transactions').select('id').eq('appointment_id', ap!.id)).data, 'nada foi gravado').toEqual([])
})

test('o receber do plano no PDV e a venda no PDV: o meio nasce vazio e o botão espera', async ({ browser }) => {
  const c = await rede!.criarCliente('Paula')
  const { data: pl, error } = await db().from('treatment_plans').insert({
    branch_id: rede!.branchId, professional_id: rede!.professionalId, client_id: c, status: 'PROPOSED', name: `${PREFIXO} Plano ${marca}`,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const { data: s } = await db().from('treatment_plan_sessions').insert({ plan_id: pl!.id, sort_order: 0 }).select('id').single<{ id: string }>()
  expect((await db().from('treatment_plan_session_procedures').insert({ session_id: s!.id, procedure_id: rede!.procedureId, price: 280 })).error).toBeNull()
  await como(browser, async p => {
    // O receber do plano é no PDV (fase 3, PT1b).
    const janela = await receberPlanoNoPdv(p, '/admin', pl!.id)
    await janela.getByRole('button', { name: 'Confirmar plano' }).click()
    // Nenhuma forma escolhida: nenhum bloco marcado, e seguir é recusado.
    await expect(janela.getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(janela.getByRole('button', { name: 'Ir para a documentação' })).toBeDisabled()
    await janela.getByRole('radio', { name: 'Pix', exact: true }).click()
    await expect(janela.getByRole('button', { name: 'Ir para a documentação' })).toBeEnabled()

    // A venda no PDV (procedimento pré-pago; era o "Vender" da ficha até o PDV7): a forma nasce vazia.
    const dlg = await abrirVendaNoPdv(p, '/admin', c, rede!.branchId)
    await oQueVender(dlg, 'Procedimento pré-pago')
    await dlg.getByLabel('Procedimento', { exact: true }).selectOption(rede!.procedureId)
    await expect(dlg.getByRole('radiogroup', { name: /Forma de pagamento/ }).getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(dlg.getByRole('button', { name: /Vender por/ })).toBeDisabled()
  })
  expect((await db().from('financial_transactions').select('id').eq('treatment_plan_id', pl!.id)).data ?? [], 'nada recebido').toEqual([])
})

// O saldo do plano se recebe no PDV da cliente (o Heitor, 13/11, PV-01: "o
// pagamento acontece por dentro desse PDV, seja do que for"; AT-13 e PV-13: a
// tela do atendimento não recebe). Era o "Receber" do plano no check-in.
test('o saldo do plano, no PDV da cliente: a forma nasce vazia', async ({ browser }) => {
  const c = await rede!.criarCliente('Márcia')
  const { data: pl, error } = await db().from('treatment_plans').insert({
    branch_id: rede!.branchId, professional_id: rede!.professionalId, client_id: c, status: 'ACCEPTED', name: `${PREFIXO} Plano aceito ${marca}`,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  expect((await db().from('financial_transactions').insert({
    branch_id: rede!.branchId, client_id: c, treatment_plan_id: pl!.id, type: 'INCOME', category: 'Serviços',
    description: 'Plano de tratamento', amount: 280, is_paid: false, created_by: 'e2e',
  })).error).toBeNull()
  await como(browser, async p => {
    await p.goto(`/${slug}/pdv?nova=1&cliente=${c}`)
    const emAberto = p.getByRole('region', { name: 'Vender' }).locator('[data-parcela-em-aberto]', { hasText: 'R$ 280,00' })
    // R81 (o Heitor, 03/12: "\"Receber R$ 150,00\" no valor único (a proposta)"): o saldo do plano diz o valor.
    await emAberto.getByRole('button', { name: /^Receber R\$\s280,00$/ }).click()
    const dlg = p.getByRole('dialog', { name: /^Receber R\$\s280,00$/ })
    await expect(dlg.getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(dlg.getByRole('button', { name: /^Receber R\$/ })).toBeDisabled()
  })
})
