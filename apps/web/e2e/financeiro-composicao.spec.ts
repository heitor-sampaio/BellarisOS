import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * A composição do financeiro (por forma de pagamento e por categoria), contada
 * no banco — metrics_financeiro_composicao.
 *
 * A simulação de um dia de clínica (2026-10-20) viu as "Categorias de despesa"
 * somarem R$ 6.950 contra o KPI de R$ 6.900: a tela somava a lista, tirando só
 * a transação "Estornada" — a contra-transação (categoria "Estorno") entrava
 * como despesa. A regra do estorno é a de metrics_core: sai dos DOIS lados.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null

test.beforeAll(async () => { rede = await criarOutraRede(`fc${marca}`) })
test.afterAll(async () => {
  if (!rede) return
  await db().from('financial_transactions').delete().eq('branch_id', rede.branchId)
  await rede.limpar()
})

test('o estorno sai dos dois lados; despesa e receita por categoria e por forma', async () => {
  const agora = new Date().toISOString()
  const lanca = async (linha: Record<string, unknown>) => {
    const { data, error } = await db().from('financial_transactions').insert({
      branch_id: rede!.branchId, is_paid: true, paid_at: agora, created_by: 'e2e', ...linha,
    }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    return data!.id
  }
  await lanca({ type: 'EXPENSE', category: 'Aluguel', description: `${PREFIXO} aluguel`, amount: 2500, payment_method: 'PIX' })
  await lanca({ type: 'INCOME', category: 'Serviços', description: `${PREFIXO} limpeza`, amount: 180, payment_method: 'PIX' })
  const avulsa = await lanca({ type: 'INCOME', category: 'Produtos', description: `${PREFIXO} venda`, amount: 50, payment_method: 'CASH' })
  const { error: eE } = await db().rpc('estornar_transacao', { p_transacao: avulsa, p_tenant: rede!.tenantId, p_ator: 'e2e' })
  expect(eE, 'estornar').toBeNull()

  const { data, error } = await db().rpc('metrics_financeiro_composicao', {
    p_tenant: rede!.tenantId, p_branch_ids: [rede!.branchId],
    p_from: new Date(Date.now() - 3_600_000).toISOString(), p_to: new Date(Date.now() + 3_600_000).toISOString(),
  })
  expect(error, 'a função existe').toBeNull()
  const linhas = ((data ?? []) as { grupo: string; chave: string; valor: number }[])
    .map(l => `${l.grupo}:${l.chave}:${Number(l.valor)}`).sort()
  expect(linhas).toEqual(['DESPESA:Aluguel:2500', 'FORMA:PIX:180', 'RECEITA:Serviços:180'])
})

test('a despesa a pagar e a série por semana vêm do banco', async () => {
  const agora = new Date()
  await db().from('financial_transactions').insert([
    { branch_id: rede!.branchId, type: 'EXPENSE', category: 'Fornecedor', description: 'e2e a pagar', amount: 300, is_paid: false, due_date: agora.toISOString(), created_by: 'e2e' },
    { branch_id: rede!.branchId, type: 'EXPENSE', category: 'Fornecedor', description: 'e2e paga', amount: 40, is_paid: true, paid_at: agora.toISOString(), created_by: 'e2e' },
  ])
  const janela = { p_tenant: rede!.tenantId, p_branch_ids: [rede!.branchId], p_from: new Date(Date.now() - 3_600_000).toISOString(), p_to: new Date(Date.now() + 3_600_000).toISOString() }
  const { data: aPagar, error } = await db().rpc('metrics_a_pagar', janela)
  expect(error, 'a função existe').toBeNull()
  expect(Number(aPagar)).toBe(300)
  const { data: semanas, error: eS } = await db().rpc('metrics_series', { ...janela, p_granularity: 'week' })
  expect(eS).toBeNull()
  const s = (semanas ?? []) as { bucket: string }[]
  expect(s.length).toBeGreaterThan(0)
  // O balde da semana começa na segunda-feira.
  expect(new Date(s[0]!.bucket).getUTCDay()).toBe(1)
})

/**
 * D3 da 48ª (RE-01, RE-06: o estorno conta no período em que foi feito, "com a
 * forma de pagamento e a categoria do pagamento que ele estornou"; princípio
 * 3): a receita "Outro" de R$ 500 do mês passado, estornada neste mês, desconta
 * R$ 500 da categoria "Outro" neste mês — a soma das categorias é a receita. Os
 * Relatórios tiravam a linha negativa do gráfico (só "Serviços" à vista, ao
 * lado da receita menor); agora ela fica embaixo das barras, com o valor.
 */
test('D3 da 48ª: o estorno de uma receita do mês passado desconta na categoria dela, nas duas telas', async ({ browser }) => {
  const b = db()
  expect((await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)).error).toBeNull()
  const lanca = async (linha: Record<string, unknown>) => {
    const { data, error } = await b.from('financial_transactions').insert({
      branch_id: rede!.branchId, type: 'INCOME', is_paid: true, created_by: 'e2e', ...linha,
    }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    return data!.id
  }
  await lanca({ category: 'Serviços', description: `${PREFIXO} d3 serviços`, amount: 2160, payment_method: 'PIX', paid_at: new Date().toISOString() })
  const antes = await lanca({ category: 'Outro', description: `${PREFIXO} d3 outro`, amount: 500, payment_method: 'PIX',
    paid_at: new Date(Date.now() - 40 * 86_400_000).toISOString() })
  const { error: eE } = await b.rpc('estornar_transacao', { p_transacao: antes, p_tenant: rede!.tenantId, p_ator: 'e2e' })
  expect(eE, 'estornar').toBeNull()

  const { data, error } = await b.rpc('metrics_financeiro_composicao', {
    p_tenant: rede!.tenantId, p_branch_ids: [rede!.branchId],
    p_from: new Date(Date.now() - 3_600_000).toISOString(), p_to: new Date(Date.now() + 3_600_000).toISOString(),
  })
  expect(error).toBeNull()
  const receitas = ((data ?? []) as { grupo: string; chave: string; valor: number }[]).filter(l => l.grupo === 'RECEITA')
  expect(receitas.find(l => l.chave === 'Outro')?.valor, 'o estorno na categoria do pagamento').toBe(-500)
  expect(receitas.reduce((s, l) => s + Number(l.valor), 0), 'a soma das categorias é a receita').toBeGreaterThanOrEqual(1660 - 0.001)

  let dona: MembroDeTeste | null = null
  try {
    dona = await criarMembro(`fcd3${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
    const ctx = await browser.newContext({ storageState: dona.estado, viewport: { width: 1440, height: 900 } })
    const p = await ctx.newPage()
    await p.goto('/admin/reports?tab=financeiro&period=month')
    const cartao = p.getByText('Receita por Categoria', { exact: true }).locator('xpath=ancestor::div[contains(@class,"card")][1]')
    await expect(cartao.locator('[data-negativo-do-grafico]').filter({ hasText: 'Outro' })).toContainText(/−R\$\s?500,00/, { timeout: 30_000 })
    await ctx.close()
  } finally {
    await dona?.limpar()
  }
})
