import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { abrirVendaNoPdv } from './apoio/vender'
import { diaEmQueAUnidadeAbre } from './apoio/datas'

/**
 * Conferência das regras sem teste (17/12), vendas:
 *  - VD-04: sem ficha, a venda é recusada; no inbox, o "Vender" do contato sem
 *    ficha é de quem tem Clientes em Gerenciar, e o cadastro rápido (nome e
 *    telefone) leva ao PDV com a cliente nova;
 *  - PA-12: o pré-pago vendido numa unidade se agenda pela outra; o dinheiro é
 *    da unidade da venda (quem só alcança a outra não estorna); o "Mudar de
 *    unidade" do avulso sem lançamento passa ao preço próprio da unidade nova;
 *  - PR-02: o PDV vende só o de Venda direta, ativo e com preço; mostra as
 *    embalagens inteiras (a aberta não se vende).
 *
 * Rede `[e2e]` própria, com duas unidades.
 */
test.setTimeout(240_000)

const marca = `vd${Date.now().toString(36)}`
const db = () => banco()
const PIX = { forma: 'AVISTA', metodo: 'PIX' }
const SEM_VENDEDOR = { vendedorId: null, semVendedor: true }

let rede: OutraRede
let slugA = ''
let unidadeB = ''
let slugB = ''
let cliente = ''
let pacote = ''
let gestor: MembroDeTeste
let recepcaoDeB: MembroDeTeste
let soVeClientes: MembroDeTeste
const conversas: string[] = []

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado, viewport: { width: 1440, height: 900 } })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

const as10 = (dia: string) => new Date(`${dia}T10:00:00-03:00`).toISOString()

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
  expect((await b.from('procedures').update({ price: 100, duration_min: 30 }).eq('id', rede.procedureId)).error).toBeNull()
  expect((await b.from('users').update({ provides_services: true, atende_em: [rede.branchId, unidadeB] }).eq('id', rede.professionalId)).error).toBeNull()

  gestor = await criarMembro(`g${marca}`, {
    tenant: rede.tenantId, rotulo: 'Gestão',
    permissoes: (['cashier', 'financial', 'clients', 'agenda', 'medical_records', 'crm'] as const).map(modulo => ({ modulo, nivel: 'MANAGE' as const })),
  })
  recepcaoDeB = await criarMembro(`r${marca}`, {
    tenant: rede.tenantId, branchId: unidadeB, rotulo: 'Recepção B',
    permissoes: (['agenda', 'clients', 'cashier', 'financial'] as const).map(modulo => ({ modulo, nivel: 'MANAGE' as const })),
  })
  soVeClientes = await criarMembro(`v${marca}`, {
    tenant: rede.tenantId, rotulo: 'Comercial',
    permissoes: [{ modulo: 'crm', nivel: 'MANAGE' }, { modulo: 'cashier', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }],
  })

  cliente = await rede.criarCliente('Marina')
  const { data: sp, error } = await b.from('service_packages').insert({
    tenant_id: rede.tenantId, procedure_id: rede.procedureId, name: `${PREFIXO} Pacote ${marca}`, total_sessions: 2, price: 200,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  pacote = sp!.id
  expect((await b.from('service_package_items').insert({ tenant_id: rede.tenantId, package_id: pacote, procedure_id: rede.procedureId, quantity: 2 })).error).toBeNull()
})

test.afterAll(async () => {
  for (const c of conversas) {
    await db().from('messages').delete().eq('conversation_id', c)
    await db().from('conversations').delete().eq('id', c)
  }
  if (rede) await db().from('contacts').delete().eq('tenant_id', rede.tenantId)
  await soVeClientes?.limpar()
  await recepcaoDeB?.limpar()
  await gestor?.limpar()
  await rede?.limpar()
})

async function conversaSemFicha(rotulo: string): Promise<{ id: string; nome: string }> {
  const nome = `${PREFIXO} ${rotulo} ${marca}`
  const fone = '55489' + String(Date.now()).slice(-8)
  const { data, error } = await db().from('conversations').insert({
    tenant_id: rede.tenantId, status: 'open', channel: 'whatsapp', provider: 'uazapi',
    contact_name: nome, contact_phone: fone, contact_external_id: fone, contact_aliases: [fone],
    last_message_at: new Date().toISOString(), last_message: 'oi',
  }).select('id').single<{ id: string }>()
  expect(error, 'criar a conversa').toBeNull()
  conversas.push(data!.id)
  return { id: data!.id, nome }
}

test.describe.serial('VD-04: sem ficha, primeiro o cadastro', () => {
  test('VD-04: pacote, pré-pago e crédito com a cliente vazia são recusados e nada se grava', async ({ browser }) => {
    const vendasAntes = ((await db().from('procedure_sales').select('id').eq('tenant_id', rede.tenantId)).data ?? []).length
    await como(browser, gestor, async p => {
      const pac = await chamarAcao(p, 'actions/pacotes.ts', 'venderPacote', '/admin/pdv',
        ['', pacote, rede.branchId, PIX, null, null, { vendedorId: null, semVendedor: true, semResponsavel: true }])
      expect(pac.texto).toContain('Dados inválidos.')
      const pre = await chamarAcao(p, 'actions/pre-pago.ts', 'venderProcedimento', '/admin/pdv',
        ['', rede.procedureId, rede.branchId, 1, null, PIX, null, null, SEM_VENDEDOR])
      expect(pre.texto).toContain('Dados inválidos.')
      const cred = await chamarAcao(p, 'actions/credito-interno.ts', 'venderCredito', '/admin/pdv',
        ['', rede.branchId, '100', PIX, null])
      expect(cred.texto).toContain('Escolha a cliente.')
    })
    expect((await db().from('client_packages').select('id').eq('package_id', pacote)).data ?? []).toHaveLength(0)
    expect(((await db().from('procedure_sales').select('id').eq('tenant_id', rede.tenantId)).data ?? []).length).toBe(vendasAntes)
    const { data: txs } = await db().from('financial_transactions').select('id').in('branch_id', [rede.branchId, unidadeB])
    expect(txs ?? [], 'nenhum lançamento').toHaveLength(0)
  })

  test('VD-04: no contato sem ficha, o "Vender" é de quem tem Clientes em Gerenciar', async ({ browser }) => {
    const conv = await conversaSemFicha('Contato sem ficha')
    await como(browser, soVeClientes, async p => {
      await p.goto(`/admin/inbox?c=${conv.id}`)
      // O painel carregou (o histórico das oportunidades), e o Vender não está.
      await expect(p.getByText('Nenhuma oportunidade aberta.').first()).toBeVisible({ timeout: 20_000 })
      await expect(p.getByRole('button', { name: 'Vender', exact: true })).toHaveCount(0)
      await expect(p.getByRole('link', { name: 'Vender', exact: true })).toHaveCount(0)
    })
    // Controle: com Clientes em Gerenciar, o Vender aparece.
    await como(browser, gestor, async p => {
      await p.goto(`/admin/inbox?c=${conv.id}`)
      await expect(p.getByRole('button', { name: 'Vender', exact: true })).toBeVisible({ timeout: 20_000 })
    })
  })

  test('VD-04: o cadastro rápido (só nome e telefone) serve: ao salvar, abre o PDV com a cliente nova', async ({ browser }) => {
    const conv = await conversaSemFicha('Cadastro rápido')
    await como(browser, gestor, async p => {
      await p.goto(`/admin/inbox?c=${conv.id}`)
      await p.getByRole('button', { name: 'Vender', exact: true }).click()
      await expect(p.getByText('Para vender, primeiro o cadastro.')).toBeVisible()
      // Nada além do que a conversa já traz: nome e telefone.
      await expect(p.locator('input[name="email"]')).toHaveValue('')
      await expect(p.locator('input[name="document"]')).toHaveValue('')
      await p.getByRole('button', { name: 'Cadastrar cliente' }).last().click()
      await expect(p).toHaveURL(/\/admin\/pdv\?nova=1&cliente=/, { timeout: 20_000 })
      const { data: novo } = await db().from('conversations').select('client_id').eq('id', conv.id).single()
      expect(novo?.client_id, 'o cadastro liga a conversa à cliente nova').toBeTruthy()
      await expect(p).toHaveURL(new RegExp(`cliente=${novo!.client_id as string}`))
      const { data: ficha } = await db().from('clients').select('name, tenant_id').eq('id', novo!.client_id as string).single()
      expect(ficha).toEqual({ name: conv.nome, tenant_id: rede.tenantId })
    })
  })
})

test.describe.serial('PA-12: o tratamento é da rede, o dinheiro é da unidade da venda', () => {
  let venda = ''
  test('PA-12: o pré-pago vendido na unidade A se agenda pela unidade B', async ({ browser }) => {
    await como(browser, gestor, async p => {
      const r = await chamarAcao(p, 'actions/pre-pago.ts', 'venderProcedimento', '/admin/pdv',
        [cliente, rede.procedureId, rede.branchId, 1, null, PIX, null, null, SEM_VENDEDOR])
      venda = /"saleId":"([0-9a-f-]{36})"/.exec(r.texto)?.[1] ?? ''
      expect(venda, r.texto).not.toBe('')
    })
    const { data: unidades } = await db().from('procedure_sale_units').select('id').eq('sale_id', venda)
    expect(unidades ?? []).toHaveLength(1)
    await como(browser, recepcaoDeB, async p => {
      const rota = `/${slugB}/clients/${cliente}`
      await p.goto(rota)
      const r = await chamarAcao(p, 'actions/pre-pago.ts', 'agendarUnidadePrePaga', rota, [{
        unidadeId: unidades![0]!.id, branchId: unidadeB, professionalId: rede.professionalId, scheduledAt: as10(diaEmQueAUnidadeAbre(3)),
      }])
      const ag = /"appointmentId":"([0-9a-f-]{36})"/.exec(r.texto)?.[1] ?? ''
      expect(ag, r.texto).not.toBe('')
      const { data: appt } = await db().from('appointments').select('branch_id').eq('id', ag).single<{ branch_id: string }>()
      expect(appt!.branch_id, 'agendada na unidade B').toBe(unidadeB)
    })
  })

  test('PA-12: quem só alcança a unidade B não estorna o pagamento da venda feita na A', async ({ browser }) => {
    test.skip(!venda, 'depende da venda do teste anterior')
    const { data: tx } = await db().from('financial_transactions').select('id, branch_id').eq('procedure_sale_id', venda)
      .eq('type', 'INCOME').single<{ id: string; branch_id: string }>()
    expect(tx!.branch_id, 'o dinheiro é da unidade da venda').toBe(rede.branchId)
    await como(browser, recepcaoDeB, async p => {
      const r = await chamarAcao(p, 'actions/financial.ts', 'reverseTransaction', `/${slugB}/financeiro`,
        [tx!.id, slugB, 'e2e: estorno de outra unidade'])
      expect(r.texto).toContain('Lançamento não encontrado.')
    })
    const { data: depois } = await db().from('financial_transactions').select('notes').eq('id', tx!.id).single<{ notes: string | null }>()
    expect(depois!.notes).not.toBe('Estornada')
    expect((await db().from('financial_transactions').select('id').eq('estorno_de', tx!.id)).data ?? []).toHaveLength(0)
  })

  test('PA-12: "Mudar de unidade" do avulso sem lançamento passa ao preço próprio da unidade nova; o pago fica', async ({ browser }) => {
    expect((await db().from('procedure_branch_pricing').insert({ procedure_id: rede.procedureId, branch_id: unidadeB, price: 150 })).error).toBeNull()
    const novo = async (dias: number) => {
      const { data, error } = await db().from('appointments').insert({
        branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: rede.professionalId,
        scheduled_at: as10(diaEmQueAUnidadeAbre(dias)), duration_min: 30, price: 100, status: 'SCHEDULED', source: 'INTERNAL',
      }).select('id').single<{ id: string }>()
      expect(error, error?.message).toBeNull()
      return data!.id
    }
    const avulso = await novo(5)
    const pago = await novo(6)
    expect((await db().from('financial_transactions').insert({
      branch_id: rede.branchId, client_id: cliente, appointment_id: pago, type: 'INCOME', category: 'Serviços',
      description: `${PREFIXO} pago antes ${marca}`, amount: 100, is_paid: true, paid_at: new Date().toISOString(), payment_method: 'PIX', created_by: 'e2e',
    })).error).toBeNull()
    await como(browser, gestor, async p => {
      for (const ag of [avulso, pago]) {
        const r = await chamarAcao(p, 'actions/appointments.ts', 'mudarUnidadeDoAgendamento', `/${slugA}/agenda`,
          [ag, { branchId: unidadeB, professionalId: rede.professionalId, roomId: null }])
        // A resposta traz a página revalidada junto; o resultado da action é o `{ de, para }`.
        expect(r.texto, 'a mudança passou').toMatch(/"para":"/)
      }
    })
    const ler = async (id: string) => (await db().from('appointments').select('branch_id, price').eq('id', id).single<{ branch_id: string; price: number | string }>()).data!
    const a = await ler(avulso)
    expect([a.branch_id, Number(a.price)], 'o avulso sem lançamento passa ao preço da unidade B').toEqual([unidadeB, 150])
    const b = await ler(pago)
    expect([b.branch_id, Number(b.price)], 'o que já tem lançamento fica com o preço').toEqual([unidadeB, 100])
  })
})

test('PR-02: o PDV vende só o de Venda direta e ativo, e mostra só as embalagens inteiras', async ({ browser }) => {
  const b = db()
  const produto = async (rotulo: string, linha: Record<string, unknown>, entrada: number) => {
    const { data, error } = await b.from('products').insert({ tenant_id: rede.tenantId, name: `${PREFIXO} ${rotulo} ${marca}`, unit: 'un', ...linha })
      .select('id').single<{ id: string }>()
    expect(error, error?.message).toBeNull()
    expect((await b.rpc('estoque_entrada', {
      p_produto: data!.id, p_unidade: rede.branchId, p_quantidade: entrada, p_custo: 10, p_observacao: null,
      p_lote: `L-${rotulo.slice(0, 3)}-${marca}`, p_validade: '2030-12-31', p_autor: 'e2e',
    })).error).toBeNull()
    return data!.id
  }
  const insumo = await produto('Insumo', { uso: 'INSUMO', sale_price: 50 }, 5)
  const inativo = await produto('Inativo', { uso: 'REVENDA', sale_price: 50 }, 5)
  expect((await b.from('products').update({ is_active: false }).eq('id', inativo)).error).toBeNull()
  const aberto = await produto('Frasco aberto', { uso: 'REVENDA', sale_price: 80, unit: 'frasco', consumption_unit: 'ml', units_per_package: 10 }, 2)
  // 1,5 embalagem: uma fechada e uma aberta com 5 ml.
  expect((await b.from('branch_product_stock').update({ current_rendimento: 15 }).eq('product_id', aberto).eq('branch_id', rede.branchId)).error).toBeNull()
  const vendas = async () => ((await b.from('product_sales').select('id').eq('client_id', cliente)).data ?? []).length
  const antes = await vendas()

  await como(browser, gestor, async p => {
    const vender = (id: string, qtd: number) => chamarAcao(p, 'actions/produtos.ts', 'venderProduto', '/admin/pdv',
      [cliente, id, rede.branchId, qtd, PIX, null, null, SEM_VENDEDOR])
    expect((await vender(insumo, 1)).texto).toContain('não é de Venda direta')
    expect((await vender(inativo, 1)).texto).toContain('está desativado.')
    const duas = await vender(aberto, 2)
    expect(duas.texto, 'a aberta não se vende: há 1 inteira').toMatch(/"error":"/)
    expect(duas.texto).not.toContain('vendaId')

    const venda = await abrirVendaNoPdv(p, `/${slugA}`, cliente, rede.branchId)
    await venda.getByRole('button', { name: 'Produto', exact: true }).click()
    const lista = venda.getByLabel('Produto', { exact: true })
    await expect(lista).toBeVisible()
    const opcoes = await lista.locator('option').allTextContents()
    expect(opcoes.join(' | ')).not.toContain(`Insumo ${marca}`)
    expect(opcoes.join(' | ')).not.toContain(`Inativo ${marca}`)
    expect(opcoes.find(o => o.includes(`Frasco aberto ${marca}`)) ?? '').toMatch(/· 1 frasco em estoque/)
  })
  expect(await vendas(), 'nenhuma venda gravada').toBe(antes)
})
