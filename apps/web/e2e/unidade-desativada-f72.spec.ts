import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, clienteComSessao, type MembroDeTeste, type ClienteDeTeste } from './apoio/sessao'
import { chamarAcao, chamarAcaoComFormulario } from './apoio/acao-direta'

/**
 * F72 — a unidade DESATIVADA (D1, D2 e A32 da 14ª simulação; H6 em
 * `plataforma.md`, C45 em `indicadores.md`).
 *
 * Fechada a Pampulha, cada tela decidia sozinha: o dashboard a contava, os
 * Relatórios não (R$ 1.846 × R$ 2.476, e o cabeçalho com o nome da outra
 * unidade), o estoque tirava R$ 894,80 do total, e o "Ver os agendamentos" da
 * janela abria a agenda da rede inteira — a Pampulha não estava mais no
 * `?unidade=`. A regra é uma: o que tem movimento, saldo ou pendência na
 * desativada continua CONTADO e ALCANÇÁVEL, com o selo; só o que é NOVO
 * (agendar, dar entrada, transferir para) fica nas ativas. A janela de
 * desativar diz tudo o que fica e leva a cada lugar.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null
let cliente: ClienteDeTeste | null = null
let slugA = ''
let pampulha = ''
let produto = ''
let agendamento = ''
const NOME = `${PREFIXO} Pampulha ${marca}`
const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + 2 * 86_400_000))

async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

const desativar = async () => {
  expect((await db().from('branches').update({ is_active: false }).eq('id', pampulha)).error).toBeNull()
}


test.beforeAll(async () => {
  const b = db()
  rede = await criarOutraRede(`f72${marca}`)
  slugA = (await b.from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const { data: u, error } = await b.from('branches')
    .insert({ tenant_id: rede.tenantId, name: NOME, slug: `e2e-f72-pa-${marca}` }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  pampulha = u!.id
  dona = await criarMembro(`f72d${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)
  // A profissional atende nas duas: a única recusa que sobra é a da unidade fechada.
  expect((await b.from('users').update({ atende_em: [rede.branchId, pampulha] }).eq('id', rede.professionalId)).error).toBeNull()

  cliente = await clienteComSessao(`f72c${marca}`, { id: rede.branchId, slug: slugA }, { tenant: rede.tenantId })
  const { data: ag, error: eAg } = await b.from('appointments').insert({
    branch_id: pampulha, client_id: cliente.clientId, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    scheduled_at: new Date(`${dia}T10:00:00-03:00`).toISOString(), duration_min: 30, price: 0, status: 'SCHEDULED', source: 'INTERNAL',
  }).select('id').single<{ id: string }>()
  expect(eAg).toBeNull()
  agendamento = ag!.id

  // R$ 200 de estoque em cada unidade (4 un × R$ 50).
  produto = await rede.criarProduto('Ácido f72', 4)
  expect((await b.from('products').update({ cost_price: 50 }).eq('id', produto)).error).toBeNull()
  expect((await b.from('branch_product_stock').insert({ product_id: produto, branch_id: pampulha, current_stock: 4, min_stock: 0 })).error).toBeNull()
  // R$ 330 a receber na Pampulha.
  const vence = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)
  expect((await b.from('financial_transactions').insert({
    branch_id: pampulha, type: 'INCOME', category: 'Atendimento', description: `[e2e] parcela f72 ${marca}`,
    amount: 330, payment_method: 'PIX', is_paid: false, due_date: vence, created_by: 'e2e',
  })).error).toBeNull()
})

test.afterAll(async () => { await cliente?.limpar(); await dona?.limpar(); await rede?.limpar() })

test('D2/A32: a janela de desativar diz a agenda, o estoque e o a receber, e leva a cada um', async ({ browser }) => {
  test.setTimeout(120_000)
  await como(browser, dona!.estado, async p => {
    await p.goto('/admin/settings?tab=unidades')
    const cartao = p.locator(`[data-unidade-card="${pampulha}"]`)
    await cartao.getByRole('button', { name: 'Desativar' }).click()
    const janela = p.locator('[data-desativar-unidade]')
    await expect(janela).toContainText('1 agendamento marcado', { timeout: 20_000 })
    await expect(janela).toContainText(/R\$\s*200,00 em estoque \(1 item\)/)
    await expect(janela).toContainText(/R\$\s*330,00 a receber/)
    await expect(janela.locator(`a[href="/admin/agenda?unidade=${pampulha}&date=${dia}"]`)).toBeVisible()
    await expect(janela.locator(`a[href="/admin/estoque?unidade=${pampulha}"]`)).toBeVisible()
    await expect(janela.locator(`a[href="/admin/financeiro?aba=a-receber&unidade=${pampulha}"]`)).toBeVisible()

    await janela.getByRole('button', { name: 'Desativar mesmo assim' }).click()
    await expect(janela).toHaveCount(0, { timeout: 20_000 })
    // Depois do clique, o cartão da desativada continua dizendo o que ficou, com os mesmos caminhos.
    const ficou = cartao.locator('[data-o-que-ficou]')
    await expect(ficou).toContainText('1 agendamento marcado', { timeout: 20_000 })
    await ficou.locator(`a[href="/admin/agenda?unidade=${pampulha}&date=${dia}"]`).click()
    await expect(p).toHaveURL(new RegExp(`unidade=${pampulha}`))
    await expect(p.locator(`[data-agendamento="${agendamento}"]`).first(), 'o agendamento da Pampulha na agenda dela').toBeAttached({ timeout: 20_000 })
    await expect(p.locator('[data-selo-unidade-desativada]')).toBeVisible()
  })
  const { data } = await db().from('branches').select('is_active').eq('id', pampulha).single<{ is_active: boolean }>()
  expect(data!.is_active).toBe(false)
})

test('D1: as telas de leitura contam a desativada e a alcançam pelo ?unidade=, com o selo', async ({ browser }) => {
  test.setTimeout(150_000)
  await desativar()
  await como(browser, dona!.estado, async p => {
    // Relatórios: duas unidades nos números — o cabeçalho diz "Rede", não o nome da outra.
    await p.goto('/admin/reports?period=month')
    await expect(p.locator('[data-escopo-dos-relatorios]')).toContainText('Rede', { timeout: 20_000 })
    await p.goto(`/admin/reports?period=month&unidade=${pampulha}`)
    await expect(p.locator('[data-escopo-dos-relatorios]')).toContainText('unidade desativada', { ignoreCase: true, timeout: 20_000 })

    // Estoque: o total soma os R$ 200 da Pampulha (H6 + princípio 3).
    await p.goto('/admin/estoque')
    await expect(p.locator('[data-kpis-do-estoque]')).toContainText(/R\$\s*400,00/, { timeout: 20_000 })
    await p.goto(`/admin/estoque?unidade=${pampulha}`)
    await expect(p.locator('[data-kpis-do-estoque]')).toContainText(/R\$\s*200,00/, { timeout: 20_000 })
    await expect(p.locator('[data-selo-unidade-desativada]').first()).toBeVisible()

    // Financeiro: a lista do a receber da Pampulha abre nela.
    await p.goto(`/admin/financeiro?aba=a-receber&unidade=${pampulha}`)
    await expect(p.getByText(`[e2e] parcela f72 ${marca}`)).toBeVisible({ timeout: 20_000 })

    // Comissões e fechamento: a Pampulha está no filtro.
    await p.goto(`/admin/financeiro/comissoes?unidade=${pampulha}`)
    await expect(p.locator('[data-selo-unidade-desativada]').first()).toBeVisible({ timeout: 20_000 })
    await p.goto(`/admin/pdv?fechar=1&unidade=${pampulha}`)
    await expect(p.locator('[data-selo-unidade-desativada]').first()).toBeVisible({ timeout: 20_000 })

    // Dashboard: o recorte da desativada não cai na rede.
    await p.goto(`/admin/dashboard?unidade=${pampulha}`)
    await expect(p.locator('[data-selo-unidade-desativada]').first()).toBeVisible({ timeout: 20_000 })
  })
})

// D7 da 44ª: o drill-down da rede é `?unidade=<id|slug>` (CLAUDE.md §6) — as
// Comissões da rede só filtravam com o id, e o endereço caía em "Todas".
test('as Comissões da rede filtram a desativada também pelo endereço (?unidade=<slug>)', async ({ browser }) => {
  await desativar()
  await como(browser, dona!.estado, async p => {
    await p.goto(`/admin/financeiro/comissoes?unidade=e2e-f72-pa-${marca}`)
    await expect(p.getByRole('combobox', { name: 'Unidade' })).toHaveValue(pampulha, { timeout: 20_000 })
    await expect(p.locator('[data-selo-unidade-desativada]').first()).toBeVisible()
  })
})

test('nada NOVO na desativada: entrada, transferência para ela e agendamento são recusados', async ({ browser }) => {
  await desativar()
  const saldo = async () => Number((await db().from('branch_product_stock').select('current_stock')
    .eq('product_id', produto).eq('branch_id', pampulha).single<{ current_stock: number }>()).data!.current_stock)
  await como(browser, dona!.estado, async p => {
    const entrada = await chamarAcaoComFormulario(p, 'actions/stock.ts', 'adminAddStock', '/admin/estoque', [undefined],
      { productId: produto, branchId: pampulha, quantity: '2', _envio: `f72-e-${marca}` })
    expect(entrada.texto).toContain('desativada')
    const transf = await chamarAcaoComFormulario(p, 'actions/stock.ts', 'adminTransferStock', '/admin/estoque', [undefined],
      { productId: produto, fromBranchId: rede!.branchId, toBranchId: pampulha, quantity: '1', _envio: `f72-t-${marca}` })
    expect(transf.texto).toContain('desativada')
    const ag = await chamarAcao(p, 'actions/crm-scheduling.ts', 'createCrmAppointment', '/admin/inbox', [{
      leadId: '', branchId: pampulha, professionalId: rede!.professionalId, procedureId: rede!.procedureId,
      scheduledAt: new Date(`${dia}T14:00:00-03:00`).toISOString(), roomId: null,
      contato: { nome: `${PREFIXO} Nova f72 ${marca}`, telefone: '5548933372072' },
    }])
    expect(ag.texto).toContain('desativada')
  })
  expect(await saldo(), 'o saldo da Pampulha não mudou').toBe(4)
  const { count } = await db().from('appointments').select('id', { count: 'exact', head: true }).eq('branch_id', pampulha)
  expect(count, 'só o agendamento que já estava').toBe(1)
})

test('UN-14: o PDV da desativada não vende — sem a "Nova venda" na tela, e a action recusa', async ({ browser }) => {
  test.setTimeout(120_000)
  await desativar()
  const lancamentos = async () => (await db().from('financial_transactions').select('id', { count: 'exact', head: true })
    .eq('branch_id', pampulha)).count
  const antes = await lancamentos()
  await como(browser, dona!.estado, async p => {
    // A Pampulha tem o a receber: o PDV dela abre (recebe o que ficou), sem vender.
    await p.goto(`/admin/pdv?unidade=${pampulha}`)
    await expect(p.locator('[data-unidade-nao-vende]')).toBeVisible({ timeout: 20_000 })
    await expect(p.getByRole('link', { name: 'Nova venda' })).toHaveCount(0)
    await p.goto(`/admin/pdv?unidade=${pampulha}&nova=1&cliente=${cliente!.clientId}`)
    await expect(p.locator('[data-nova-venda]')).toHaveCount(0, { timeout: 20_000 })
    await expect(p.locator('[data-unidade-nao-vende]')).toBeVisible()
    // A action direta, pelo id da unidade: recusa.
    const r = await chamarAcao(p, 'actions/credito-interno.ts', 'venderCredito', '/admin/pdv',
      [cliente!.clientId, pampulha, 50, { forma: 'AVISTA', metodo: 'PIX' }, `f72-v-${marca}`])
    expect(r.texto).toContain('desativada')
  })
  expect(await lancamentos(), 'nada entrou na Pampulha').toBe(antes)
})

test('o app da cliente diz no cartão que a unidade do agendamento foi desativada', async ({ browser }) => {
  await desativar()
  await como(browser, cliente!.estado, async p => {
    await p.goto(`/${slugA}/cliente/agendamentos`)
    await expect(p.locator('[data-unidade-desativada]').first()).toContainText('foi desativada', { timeout: 20_000 })
  })
})

// UN-10/UN-11: "só desta unidade" é quem tem só ela (o Heitor, 28/11, à R51:
// "Só quem tem só ela vai junto; quem tem outra fica, e a próxima vira a
// principal (a proposta)"). Na 44ª, a de Xaxim (a principal) e de Concórdia foi
// listada como "só de Xaxim", e o botão a levou a Xanxerê — onde não estava.
test('desativar a unidade: quem tem outra fica onde está, e a outra vira a principal; só quem tem só ela muda de unidade', async ({ browser }) => {
  test.setTimeout(150_000)
  const b = db()
  const { data: novas, error } = await b.from('branches').insert([
    { tenant_id: rede!.tenantId, name: `${PREFIXO} Xaxim ${marca}`, slug: `e2e-f72-xx-${marca}` },
    { tenant_id: rede!.tenantId, name: `${PREFIXO} Xanxere ${marca}`, slug: `e2e-f72-xe-${marca}` },
  ]).select('id, slug')
  expect(error).toBeNull()
  const xaxim = novas!.find(n => n.slug === `e2e-f72-xx-${marca}`)!.id
  const xanxere = novas!.find(n => n.slug === `e2e-f72-xe-${marca}`)!.id
  const concordia = rede!.branchId
  const celoi = await criarMembro(`f72ce${marca}`, {
    tenant: rede!.tenantId, branchId: xaxim, outrasUnidades: [concordia], rotulo: 'Celoi duas', permissoes: [],
    atendeEm: [xaxim, concordia],
  })
  const soXaxim = await criarMembro(`f72sx${marca}`, { tenant: rede!.tenantId, branchId: xaxim, rotulo: 'Só Xaxim', permissoes: [] })
  const unidades = async (id: string) => (await b.from('users').select('branch_id, outras_unidades, atende_em, auth_id').eq('id', id)
    .single<{ branch_id: string; outras_unidades: string[]; atende_em: string[]; auth_id: string }>()).data!
  try {
    await como(browser, dona!.estado, async p => {
      // A janela conta só quem tem só ela.
      await p.goto('/admin/settings?tab=unidades')
      await p.locator(`[data-unidade-card="${xaxim}"]`).getByRole('button', { name: 'Desativar' }).click()
      const janela = p.locator('[data-desativar-unidade]')
      await expect(janela).toContainText('1 pessoa da equipe só nela', { timeout: 20_000 })
      await expect(janela).toContainText('Só Xaxim')
      await expect(janela).not.toContainText('Celoi duas')
      await janela.getByRole('button', { name: 'Voltar' }).click()

      // "Mudar a equipe de unidade" leva só quem tem só ela.
      const r = await chamarAcao(p, 'actions/branches.ts', 'moverEquipeDaUnidade', '/admin/settings?tab=unidades', [xaxim, xanxere])
      expect(r.texto).toContain('"movidos":1')
    })
    expect((await unidades(soXaxim.userId)).branch_id, 'quem só tinha Xaxim passou para Xanxerê').toBe(xanxere)
    const antes = await unidades(celoi.userId)
    expect(antes.branch_id, 'a de duas unidades não foi a Xanxerê').toBe(xaxim)
    expect(antes.outras_unidades).toEqual([concordia])

    // Desativada Xaxim, a outra dela vira a principal; Xaxim continua dela.
    await como(browser, dona!.estado, async p => {
      const r = await chamarAcao(p, 'actions/branches.ts', 'toggleBranchStatus', '/admin/settings?tab=unidades', [xaxim, false])
      expect(r.status, r.texto.slice(0, 300)).toBe(200)
    })
    const depois = await unidades(celoi.userId)
    expect(depois.branch_id, 'Concórdia virou a principal').toBe(concordia)
    expect(depois.outras_unidades, 'Xaxim continua entre as dela').toEqual([xaxim])
    expect([...depois.atende_em].sort(), 'o "Atende" ficou nas unidades dela').toEqual([xaxim, concordia].sort())
    const { data: login } = await b.auth.admin.getUserById(depois.auth_id)
    expect(login.user?.app_metadata?.branch_id, 'a claim segue a principal').toBe(concordia)
  } finally {
    await celoi.limpar(); await soXaxim.limpar()
    await b.from('branches').delete().in('id', [xaxim, xanxere])
  }
})

test('UN-13: o endereço da desativada não é 404 — quem tem outra vai a ela com o aviso; quem só tinha ela lê o fato e sai', async ({ browser }) => {
  test.setTimeout(150_000)
  await desativar()
  const dasDuas = await criarMembro(`f72m${marca}`, { tenant: rede!.tenantId, branchId: pampulha, outrasUnidades: [rede!.branchId], rotulo: 'Duas', permissoes: [] })
  const soDela = await criarMembro(`f72s${marca}`, { tenant: rede!.tenantId, branchId: pampulha, rotulo: 'Só Pampulha', permissoes: [] })
  try {
    // A de duas unidades: a principal desativada → a outra, com o nome no aviso.
    await como(browser, dasDuas.estado, async p => {
      await p.goto(`/e2e-f72-pa-${marca}/dashboard`)
      await expect(p).toHaveURL(new RegExp(`/${slugA}/dashboard`), { timeout: 20_000 })
      await expect(p.locator('[data-aviso-da-url]')).toContainText(`A unidade ${NOME} foi desativada. Você está na sua unidade.`)
      await expect(p).not.toHaveURL(/aviso=|desativada=/)
    })
    // A dona (a rede inteira): o portal da rede, com o aviso.
    await como(browser, dona!.estado, async p => {
      await p.goto(`/e2e-f72-pa-${marca}/agenda`)
      await expect(p).toHaveURL(/\/admin\/dashboard/, { timeout: 20_000 })
      await expect(p.locator('[data-aviso-da-url]')).toContainText(`A unidade ${NOME} foi desativada.`)
    })
    // Quem só tinha a Pampulha: o endereço e o login levam à tela, com o Sair.
    await como(browser, soDela.estado, async p => {
      await p.goto(`/e2e-f72-pa-${marca}/dashboard`)
      await expect(p).toHaveURL(/\/auth\/unidade-desativada/, { timeout: 20_000 })
      await expect(p.locator('[data-unidade-desativada]')).toContainText(`A unidade ${NOME} foi desativada. Fale com quem administra a rede.`)
      await p.goto('/login')
      await expect(p).toHaveURL(/\/auth\/unidade-desativada/, { timeout: 20_000 })
      await p.getByRole('button', { name: 'Sair' }).click()
      await expect(p).toHaveURL(/\/login/, { timeout: 20_000 })
    })
    // O endereço que não existe segue 404.
    await como(browser, dona!.estado, async p => {
      const r = await p.goto(`/e2e-f72-nada-${marca}/dashboard`)
      expect(r?.status()).toBe(404)
    })
  } finally {
    await dasDuas.limpar(); await soDela.limpar()
  }
})
