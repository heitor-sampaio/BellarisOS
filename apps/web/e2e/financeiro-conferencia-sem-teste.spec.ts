import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * Conferência das regras sem teste (17/12), financeiro:
 *  - EX-05: a janela do estorno de um recebimento com comissão diz a quem vê a
 *    comissão de todos o nome e o valor da comissão que volta a aguardar;
 *  - MQ-04: antecipar a parcela da operadora pede a unidade dela ao alcance;
 *  - FC-13: no Fechamento do dia, "Quem recebeu não registrado"; a saída e o
 *    estorno fora das linhas de quem recebeu; o pagamento estornado no mesmo
 *    dia fora da linha de quem o recebeu.
 *
 * Rede `[e2e]` própria, com duas unidades (o Fechamento é o da unidade B,
 * só com o que este arquivo lança nela).
 */
test.setTimeout(240_000)

const marca = `fc${Date.now().toString(36)}`
const db = () => banco()
const n = (v: unknown) => Number(v ?? 0)

let rede: OutraRede
let slugA = ''
let unidadeB = ''
let slugB = ''
let cliente = ''
let gestor: MembroDeTeste
let vendedora: MembroDeTeste
let financeiroDeB: MembroDeTeste
let elaine: MembroDeTeste

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado, viewport: { width: 1440, height: 900 } })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(300_000)
  rede = await criarOutraRede(marca)
  const b = db()
  expect((await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slugA = (await b.from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const { data: ub, error: eB } = await b.from('branches')
    .insert({ tenant_id: rede.tenantId, name: `${PREFIXO} Unidade B ${marca}`, slug: `e2e-b-${marca}` })
    .select('id, slug').single<{ id: string; slug: string }>()
  expect(eB).toBeNull()
  unidadeB = ub!.id; slugB = ub!.slug
  expect((await b.from('procedures').update({ price: 500 }).eq('id', rede.procedureId)).error).toBeNull()
  expect((await b.from('commission_configs').upsert({
    tenant_id: rede.tenantId, modo: 'INTEGRAL', desconta_insumos: false, desconta_taxa: false, base_com_pontos: 'PRECO', periodo: 'MENSAL',
    plano_pct: 5, produto_pct: 2, produto_modo: 'TOTAL',
  }, { onConflict: 'tenant_id' })).error).toBeNull()

  gestor = await criarMembro(`g${marca}`, {
    tenant: rede.tenantId, rotulo: 'Gestão',
    permissoes: (['cashier', 'financial', 'clients'] as const).map(modulo => ({ modulo, nivel: 'MANAGE' as const })),
  })
  vendedora = await criarMembro(`v${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Vendedora',
    permissoes: [{ modulo: 'crm', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }],
  })
  expect((await b.from('users').update({ comissao_venda_pct: 3 }).eq('id', vendedora.userId)).error).toBeNull()
  financeiroDeB = await criarMembro(`f${marca}`, {
    tenant: rede.tenantId, branchId: unidadeB, rotulo: 'Financeiro B',
    permissoes: [{ modulo: 'financial', nivel: 'MANAGE' }, { modulo: 'cashier', nivel: 'MANAGE' }],
  })
  elaine = await criarMembro(`e${marca}`, {
    tenant: rede.tenantId, branchId: unidadeB, rotulo: 'Elaine',
    permissoes: [{ modulo: 'cashier', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'financial', nivel: 'VIEW' }],
  })
  cliente = await rede.criarCliente('Beatriz')
})

test.afterAll(async () => {
  await elaine?.limpar(); await financeiroDeB?.limpar(); await vendedora?.limpar(); await gestor?.limpar()
  await rede?.limpar()
})

test('EX-05: a janela do estorno diz, a quem vê a comissão de todos, o nome e o valor da comissão que volta a aguardar', async ({ browser }) => {
  let venda = ''
  await como(browser, gestor, async p => {
    const r = await chamarAcao(p, 'actions/pre-pago.ts', 'venderProcedimento', `/${slugA}/pdv`,
      [cliente, rede.procedureId, rede.branchId, 2, null, { forma: 'AVISTA', metodo: 'PIX' }, null, null, { vendedorId: vendedora.userId }])
    venda = /"saleId":"([0-9a-f-]{36})"/.exec(r.texto)?.[1] ?? ''
    expect(venda, r.texto).not.toBe('')
  })
  // À vista: a comissão de venda (3% de R$ 1.000) liberada na hora.
  const { data: linhas } = await db().from('commission_lines').select('id').eq('procedure_sale_id', venda)
  expect(linhas ?? []).toHaveLength(1)
  await expect.poll(async () => {
    const { data } = await db().from('commissions').select('amount').eq('line_id', linhas![0]!.id)
    return (data ?? []).reduce((s, c) => s + n(c.amount), 0)
  }).toBe(30)
  const { data: tx } = await db().from('financial_transactions').select('id').eq('procedure_sale_id', venda).eq('type', 'INCOME')
    .single<{ id: string }>()
  const nome = `${PREFIXO} Vendedora v${marca}`

  await como(browser, gestor, async p => {
    await p.goto(`/${slugA}/financeiro?aba=movimentacoes`)
    await p.locator(`[data-lancamento="${tx!.id}"]`).getByRole('button', { name: 'Estornar' }).click()
    const janela = p.getByRole('dialog', { name: 'Estornar este lançamento?' })
    const frase = janela.locator('[data-comissao-e-taxa-do-estorno]')
    await expect(frase).toContainText(`A comissão de ${nome} (`)
    await expect(frase).toContainText(/\(R\$\s30,00\) volta a aguardar o pagamento\./)
    // Só abre a janela: não estorna.
    await janela.getByRole('button', { name: 'Voltar', exact: true }).click()
    await expect(janela).toBeHidden()
  })
})

test('MQ-04: quem só alcança a unidade B não antecipa a parcela da operadora da unidade A', async ({ browser }) => {
  const { data: tx, error } = await db().from('financial_transactions').insert({
    branch_id: rede.branchId, client_id: cliente, type: 'INCOME', category: 'Serviços',
    description: `${PREFIXO} Venda no cartão ${marca}`, amount: 300, payment_method: 'CREDIT_CARD', cartao_vezes: 3,
    is_paid: true, paid_at: new Date().toISOString(), created_by: 'e2e',
  }).select('id').single<{ id: string }>()
  expect(error, error?.message).toBeNull()
  const parcelas = async () => {
    const { data, error: e } = await db().rpc('recebiveis_do_cartao_lista', { p_tenant: rede.tenantId, p_branch_ids: null, p_from: null, p_to: null })
    expect(e).toBeNull()
    return ((data ?? []) as { id: string; transaction_id: string; parcela_numero: number; situacao: string }[])
      .filter(r => r.transaction_id === tx!.id).sort((a, b) => a.parcela_numero - b.parcela_numero)
  }
  const [primeira] = await parcelas()
  expect(primeira?.situacao).toBe('A_RECEBER')

  await como(browser, financeiroDeB, async p => {
    const r = await chamarAcao(p, 'actions/financial.ts', 'anteciparParcelaDaOperadora', `/${slugB}/financeiro`, [primeira!.id, slugB])
    expect(r.texto).toContain('Parcela não encontrada.')
  })
  expect((await parcelas())[0]!.situacao, 'segue a receber').toBe('A_RECEBER')

  // Controle: quem é da rede (Financeiro em Gerenciar) antecipa a mesma parcela.
  await como(browser, gestor, async p => {
    const r = await chamarAcao(p, 'actions/financial.ts', 'anteciparParcelaDaOperadora', '/admin/financeiro', [primeira!.id])
    expect(r.texto).toContain('success')
  })
  expect((await parcelas())[0]!.situacao).not.toBe('A_RECEBER')
})

test('FC-13: "Quem recebeu não registrado"; a saída e o estorno fora das linhas; o estornado no mesmo dia sai da linha de quem recebeu', async ({ browser }) => {
  const agora = new Date().toISOString()
  const lancar = async (linha: Record<string, unknown>) => {
    const { data, error } = await db().from('financial_transactions').insert({
      branch_id: unidadeB, category: 'Serviços', is_paid: true, paid_at: agora, ...linha,
    }).select('id').single<{ id: string }>()
    expect(error, error?.message).toBeNull()
    return data!.id
  }
  // Recebidos pela Elaine: R$ 100 no Pix (fica) e R$ 70 no Pix (estornado hoje).
  await lancar({ client_id: cliente, type: 'INCOME', description: `${PREFIXO} Pix da Elaine ${marca}`, amount: 100, payment_method: 'PIX', created_by: elaine.userId, recebido_por: elaine.userId })
  const estornado = await lancar({ client_id: cliente, type: 'INCOME', description: `${PREFIXO} Pix estornado ${marca}`, amount: 70, payment_method: 'PIX', created_by: elaine.userId, recebido_por: elaine.userId })
  // Uma saída lançada por ela.
  await lancar({ type: 'EXPENSE', category: 'Material', description: `${PREFIXO} Saída da Elaine ${marca}`, amount: 40, payment_method: 'CASH', created_by: elaine.userId })
  // Sem quem recebeu registrado.
  await lancar({ client_id: cliente, type: 'INCOME', description: `${PREFIXO} Sem quem recebeu ${marca}`, amount: 25, payment_method: 'CASH', created_by: 'e2e' })

  await como(browser, gestor, async p => {
    const r = await chamarAcao(p, 'actions/financial.ts', 'reverseTransaction', `/${slugB}/financeiro`, [estornado, slugB, 'e2e: devolvido no mesmo dia'])
    expect(r.texto).toContain('success')
  })
  expect((await db().from('financial_transactions').select('notes').eq('id', estornado).single<{ notes: string | null }>()).data?.notes).toBe('Estornada')

  await como(browser, gestor, async p => {
    await p.goto(`/${slugB}/pdv?fechar=1`)
    await p.locator('[data-detalhes-do-dia] summary').click()
    const quadro = p.locator('[data-por-quem-recebeu]')
    await expect(quadro).toBeVisible()

    const semRegistro = quadro.locator('[data-quem-recebeu="nao-registrado"]')
    await expect(semRegistro).toContainText('Quem recebeu não registrado')
    await expect(semRegistro).toContainText(/Dinheiro\s*R\$\s25,00/)

    const daElaine = quadro.locator(`[data-quem-recebeu="${elaine.userId}"]`)
    await expect(daElaine).toContainText('Elaine')
    await expect(daElaine.locator('[data-total-de-quem-recebeu]')).toHaveText(/R\$\s100,00/)
    await expect(daElaine).toContainText(/Pix\s*R\$\s100,00/)
    await expect(daElaine, 'o estornado no mesmo dia não está na linha dela').not.toContainText('70,00')
    await expect(daElaine, 'nem o pagamento somado ao estornado').not.toContainText('170,00')
    await expect(quadro, 'a saída não entra em linha nenhuma').not.toContainText('40,00')
  })
})
