import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, clienteComSessao, type MembroDeTeste, type ClienteDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao, chamarAcaoComFormulario } from './apoio/acao-direta'
import { responderAnamnese } from './apoio/anamnese'

/**
 * Conferência das regras sem teste (17/12), atendimento:
 *  - AT-13: a sessão de pacote e a de plano não se cobram no atendimento (a
 *    tela não oferece "Receber", o banco recusa); com o pacote em crediário,
 *    "incluída no pacote", com o valor em aberto só a quem pode receber;
 *  - AT-21: a desistência (iniciado → cancelado) gasta a unidade do pré-pago;
 *    a falta devolve a sessão do pacote; o cancelar da cliente pelo app, no
 *    prazo, devolve a sessão e a ficha diz "por <nome> (app)"; o dinheiro já
 *    recebido fica;
 *  - PT-18: concluir sem ajustar a diferença entre o mapa e a baixa não é
 *    recusado, e a baixa é a da tela;
 *  - FI-01: a ficha do procedimento aparece na sessão de plano e no plano
 *    gerado na avaliação, e só a quem vê o prontuário.
 *
 * Rede `[e2e]` própria.
 */
test.setTimeout(240_000)

const marca = `at${Date.now().toString(36)}`
const db = () => banco()
const FICHA = `Ficha de peeling ${marca}`
const nomeDaCliente = `${PREFIXO} Cliente portal c${marca}`

let rede: OutraRede
let slug = ''
let nomeDoProc = ''
let pacoteModelo = ''
let recepcao: MembroDeTeste
let soAgenda: MembroDeTeste
let profissional: MembroDeTeste
let dona: MembroDeTeste
let clientePortal: ClienteDeTeste
let fichaId = ''

async function como(browser: Browser, m: { estado: string }, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado, viewport: { width: 1440, height: 900 } })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function agendamento(cliente: string, status: string, extra: Record<string, unknown> = {}) {
  const agora = Date.now()
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: profissional.userId,
    source: 'INTERNAL', duration_min: 30, price: 150, status,
    scheduled_at: new Date(agora - 40 * 60_000).toISOString(),
    ...(status === 'IN_PROGRESS' || status === 'COMPLETED' ? { started_at: new Date(agora - 30 * 60_000).toISOString() } : {}),
    ...(status === 'COMPLETED' ? { completed_at: new Date(agora - 5 * 60_000).toISOString() } : {}),
    ...extra,
  }).select('id').single<{ id: string }>()
  expect(error, `agendar ${status}`).toBeNull()
  return data!.id
}

/** O pacote de 2 sessões a R$ 150 vendido à cliente: pago, ou no crediário (R$ 200 em aberto). */
async function venderPacote(cliente: string, crediario = false): Promise<string> {
  const { data, error } = await db().rpc('pacote_vender', {
    p_tenant: rede.tenantId, p_cliente: cliente, p_pacote: pacoteModelo, p_unidade: rede.branchId, p_ator: null,
    p_lancamentos: crediario
      ? [{ amount: 100, payment_method: 'PIX', is_paid: true }, { amount: 200, is_paid: false }]
      : [{ amount: 300, payment_method: 'PIX', is_paid: true }],
    p_sessoes: [{ procedure_id: rede.procedureId, preco: 150 }, { procedure_id: rede.procedureId, preco: 150 }],
  })
  expect(error, 'vender o pacote').toBeNull()
  return data as string
}
async function ligarSessao(pacote: string, numero: number, agendamentoId: string) {
  expect((await db().from('package_sessions').update({ appointment_id: agendamentoId })
    .eq('client_package_id', pacote).eq('session_number', numero)).error).toBeNull()
}
const sessao = async (pacote: string, numero: number) => (await db().from('package_sessions').select('appointment_id, status')
  .eq('client_package_id', pacote).eq('session_number', numero).single()).data

test.beforeAll(async () => {
  test.setTimeout(300_000)
  rede = await criarOutraRede(marca)
  const b = db()
  slug = (await b.from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const { data: ficha, error: eF } = await b.from('forms').insert({
    tenant_id: rede.tenantId, name: FICHA, is_active: true, tipo: 'PROCEDIMENTO',
    schema: { rows: [{ id: 'r1', fields: [{ id: 'acido', type: 'text', label: 'Ácido utilizado' }] }] },
  }).select('id').single<{ id: string }>()
  expect(eF).toBeNull()
  fichaId = ficha!.id
  nomeDoProc = `${PREFIXO} Peeling ${marca}`
  expect((await b.from('procedures').update({ name: nomeDoProc, price: 150, form_id: fichaId }).eq('id', rede.procedureId)).error).toBeNull()
  const { data: pac, error: eP } = await b.rpc('pacote_salvar', {
    p_tenant: rede.tenantId, p_id: null, p_nome: `${PREFIXO} Pacote ${marca}`, p_preco: 300, p_validade: null, p_ativo: true,
    p_itens: [{ procedure_id: rede.procedureId, quantity: 2 }],
  })
  expect(eP, 'criar o pacote').toBeNull()
  pacoteModelo = pac as string

  recepcao = await criarMembro(`r${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Recebe',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'cashier', nivel: 'MANAGE' }],
  })
  soAgenda = await criarMembro(`a${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'So agenda',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }],
  })
  profissional = await criarMembro(`p${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Profissional',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }, { modulo: 'medical_records', nivel: 'MANAGE' }],
  })
  expect((await b.from('users').update({ provides_services: true, atende_em: [rede.branchId] }).eq('id', profissional.userId)).error).toBeNull()
  dona = await criarMembro(`d${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  clientePortal = await clienteComSessao(`c${marca}`, { id: rede.branchId, slug }, { tenant: rede.tenantId })
})

test.afterAll(async () => {
  await clientePortal?.limpar()
  for (const m of [dona, profissional, soAgenda, recepcao]) await m?.limpar()
  await rede?.limpar()
})

test.describe('AT-13: a sessão de pacote e a de plano não se cobram no atendimento', () => {
  test('AT-13: a tela da sessão de pacote diz "já paga" e não oferece "Receber no PDV" (o avulso, sim)', async ({ browser }) => {
    const cliente = await rede.criarCliente('Pacote pago')
    const pacote = await venderPacote(cliente)
    const doPacote = await agendamento(cliente, 'COMPLETED')
    await ligarSessao(pacote, 1, doPacote)
    const avulso = await agendamento(await rede.criarCliente('Avulso'), 'COMPLETED')
    await como(browser, recepcao, async p => {
      await p.goto(`/${slug}/agenda/${doPacote}`)
      await expect(p.locator('[data-sessao-do-pacote]')).toContainText('já paga.', { timeout: 20_000 })
      await expect(p.getByRole('link', { name: 'Receber no PDV' })).toHaveCount(0)
      // Controle: o avulso concluído, a quem recebe, leva à comanda.
      await p.goto(`/${slug}/agenda/${avulso}`)
      await expect(p.getByRole('link', { name: 'Receber no PDV' }).first()).toBeVisible({ timeout: 20_000 })
    })
  })

  test('AT-13: o banco recusa receber no atendimento a sessão de plano e a de pacote', async () => {
    const { planId, clientId } = await rede.criarPlanoProposto('Plano')
    const doPlano = await agendamento(clientId, 'COMPLETED', { treatment_plan_id: planId })
    const cliente = await rede.criarCliente('Pacote rpc')
    const pacote = await venderPacote(cliente)
    const doPacote = await agendamento(cliente, 'COMPLETED')
    await ligarSessao(pacote, 1, doPacote)
    const receber = (ag: string) => db().rpc('confirmar_pagamento_do_atendimento', {
      p_agendamento: ag, p_tenant: rede.tenantId, p_ator: null, p_ator_nome: 'e2e', p_dados: { metodo: 'PIX', valor_final: 150 },
    })
    expect((await receber(doPlano)).error?.message).toBe('Sessão de plano de tratamento: o pagamento é recebido no plano, não no atendimento.')
    expect((await receber(doPacote)).error?.message).toBe('Sessão de pacote: já foi paga na venda do pacote.')
    const { data: tx } = await db().from('financial_transactions').select('id').in('appointment_id', [doPlano, doPacote])
    expect(tx ?? [], 'nenhum lançamento').toHaveLength(0)
  })

  test('AT-13: com o pacote em crediário, "incluída no pacote"; o valor em aberto só a quem pode receber', async ({ browser }) => {
    const cliente = await rede.criarCliente('Crediario')
    const pacote = await venderPacote(cliente, true)
    const ag = await agendamento(cliente, 'SCHEDULED', { scheduled_at: new Date(Date.now() + 26 * 3600_000).toISOString() })
    await ligarSessao(pacote, 1, ag)
    await como(browser, soAgenda, async p => {
      await p.goto(`/${slug}/agenda/${ag}`)
      const faixa = p.locator('[data-sessao-do-pacote]')
      await expect(faixa).toContainText('incluída no pacote, que tem parcelas em aberto.', { timeout: 20_000 })
      await expect(faixa).not.toContainText('R$')
    })
    await como(browser, recepcao, async p => {
      await p.goto(`/${slug}/agenda/${ag}`)
      await expect(p.locator('[data-sessao-do-pacote]')).toContainText(/incluída no pacote, que tem R\$\s?200,00 em aberto\./, { timeout: 20_000 })
    })
  })
})

test.describe('AT-21: o que o cancelar gasta e o que devolve', () => {
  test('AT-21: a desistência (iniciado → cancelado) gasta a unidade do pré-pago; cancelar antes de iniciar devolve', async () => {
    const cliente = await rede.criarCliente('Pre-pago')
    const { data: venda, error } = await db().rpc('procedimento_vender', {
      p_tenant: rede.tenantId, p_cliente: cliente, p_procedimento: rede.procedureId, p_unidade: rede.branchId,
      p_ator: null, p_quantidade: 2, p_desconto: 0, p_validade_dias: null,
      p_lancamentos: [{ amount: 300, payment_method: 'PIX', is_paid: true }], p_unidades: [{ preco: 150 }, { preco: 150 }],
    })
    expect(error, 'vender o pré-pago').toBeNull()
    const unidade = async (n: number) => (await db().from('procedure_sale_units').select('id, status, appointment_id').eq('sale_id', venda as string).eq('numero', n).single()).data!
    const iniciado = await agendamento(cliente, 'IN_PROGRESS')
    const agendado = await agendamento(cliente, 'SCHEDULED', { scheduled_at: new Date(Date.now() + 26 * 3600_000).toISOString() })
    expect((await db().from('procedure_sale_units').update({ appointment_id: iniciado }).eq('id', (await unidade(1)).id)).error).toBeNull()
    expect((await db().from('procedure_sale_units').update({ appointment_id: agendado }).eq('id', (await unidade(2)).id)).error).toBeNull()
    for (const id of [iniciado, agendado]) {
      expect((await db().from('appointments').update({ status: 'CANCELLED', cancellation_reason: `${PREFIXO} desistiu` }).eq('id', id)).error).toBeNull()
    }
    expect((await unidade(1)).status, 'a desistência gasta a unidade').toBe('USADA')
    const devolvida = await unidade(2)
    expect({ status: devolvida.status, ag: devolvida.appointment_id }, 'cancelar antes de iniciar devolve').toEqual({ status: 'DISPONIVEL', ag: null })
  })

  test('AT-21: a falta na sessão de pacote devolve a sessão', async () => {
    const cliente = await rede.criarCliente('Falta')
    const pacote = await venderPacote(cliente)
    const ag = await agendamento(cliente, 'SCHEDULED')
    await ligarSessao(pacote, 1, ag)
    expect((await db().from('appointments').update({ status: 'NO_SHOW' }).eq('id', ag)).error).toBeNull()
    expect(await sessao(pacote, 1)).toEqual({ appointment_id: null, status: 'AVAILABLE' })
  })

  test('AT-21: a cliente cancela pelo app no prazo: a sessão do pacote fica livre e a ficha diz "por <nome> (app)"', async ({ browser }) => {
    const pacote = await venderPacote(clientePortal.clientId)
    const ag = await agendamento(clientePortal.clientId, 'SCHEDULED', {
      source: 'CLIENT_APP', scheduled_at: new Date(Date.now() + 4 * 86_400_000).toISOString(),
    })
    await ligarSessao(pacote, 1, ag)
    await como(browser, clientePortal, async p => {
      const r = await chamarAcao(p, 'actions/portal-agendamentos.ts', 'cancelarPelaCliente', `/${slug}/cliente/agendamentos/${ag}`, [ag, ''])
      expect(r.texto).toContain('"ok":true')
    })
    expect((await db().from('appointments').select('status').eq('id', ag).single()).data?.status).toBe('CANCELLED')
    expect(await sessao(pacote, 1), 'a sessão volta a ficar livre').toEqual({ appointment_id: null, status: 'AVAILABLE' })
    await como(browser, dona, async p => {
      await p.goto(`/admin/clients/${clientePortal.clientId}?aba=historico`)
      const linha = p.locator('div', { has: p.getByText(/^Cancelado:/) }).filter({ hasText: `por ${nomeDaCliente} (app)` })
      await expect(linha.last()).toBeVisible({ timeout: 20_000 })
    })
  })

  test('AT-21: a desistência com a comanda já paga deixa o lançamento pago intacto', async ({ browser }) => {
    const ag = await agendamento(await rede.criarCliente('Pagou e desistiu'), 'IN_PROGRESS')
    const { error } = await db().rpc('confirmar_pagamento_do_atendimento', {
      p_agendamento: ag, p_tenant: rede.tenantId, p_ator: null, p_ator_nome: 'e2e', p_dados: { metodo: 'PIX', valor_final: 150 },
    })
    expect(error, 'receber no atendimento em andamento').toBeNull()
    const { data: antes } = await db().from('financial_transactions').select('id, amount, is_paid, paid_at').eq('appointment_id', ag)
    expect((antes ?? []).map(t => [Number(t.amount), t.is_paid])).toEqual([[150, true]])
    await como(browser, profissional, async p => {
      const r = await chamarAcaoComFormulario(p, 'actions/appointments.ts', 'cancelAppointmentSession', `/${slug}/agenda/${ag}`,
        [null], { appointment_id: ag, cancellation_reason: `${PREFIXO} passou mal`, slug, desistencia: '1' })
      expect(r.status).toBeLessThan(400)
    })
    expect((await db().from('appointments').select('status').eq('id', ag).single()).data?.status).toBe('CANCELLED')
    const { data: depois } = await db().from('financial_transactions').select('id, amount, is_paid, paid_at, estorno_motivo, notes').eq('appointment_id', ag)
    expect((depois ?? []).map(t => ({ id: t.id, valor: Number(t.amount), pago: t.is_paid, pagoEm: t.paid_at, estorno: t.estorno_motivo, notas: t.notes ?? null })))
      .toEqual(antes!.map(t => ({ id: t.id, valor: 150, pago: true, pagoEm: t.paid_at, estorno: null, notas: null })))
    const { data: estornos } = await db().from('financial_transactions').select('id').in('estorno_de', antes!.map(t => t.id as string))
    expect(estornos ?? [], 'nenhum estorno').toHaveLength(0)
  })
})

test.describe('PT-18: o "Finalizar" avisa a diferença da dose, sem recusar', () => {
  test('PT-18: concluir sem ajustar a diferença entre o mapa e a baixa conclui, e a baixa é a da tela', async ({ browser }) => {
    const b = db()
    const { data: fichaMapa, error: eF } = await b.from('forms').insert({
      tenant_id: rede.tenantId, name: `Ficha de toxina ${marca}`, is_active: true, tipo: 'PROCEDIMENTO',
      schema: { rows: [{ id: 'r1', fields: [{ id: 'mapa', type: 'injectable_map', label: 'Planejador de injetáveis' }] }] },
    }).select('id').single<{ id: string }>()
    expect(eF).toBeNull()
    const { data: toxina, error: eT } = await b.from('procedures').insert({
      tenant_id: rede.tenantId, name: `${PREFIXO} Toxina ${marca}`, category: 'e2e', duration_min: 30, price: 0, form_id: fichaMapa!.id,
    }).select('id').single<{ id: string }>()
    expect(eT).toBeNull()
    const produto = await rede.criarProduto('Toxina', 5)
    const nomeDoProduto = (await b.from('products').select('name').eq('id', produto).single<{ name: string }>()).data!.name
    expect((await b.from('products').update({ units_per_package: 100, consumption_unit: 'UI', uso: 'INSUMO', cost_price: 900 }).eq('id', produto)).error).toBeNull()
    expect((await b.from('procedure_products').insert({ procedure_id: toxina!.id, product_id: produto, quantity: 30 })).error).toBeNull()
    const cliente = await rede.criarCliente('Mapa')
    await responderAnamnese(cliente, rede.tenantId)
    const ponto = (id: string) => ({ id, x: 0.4 + Math.random() * 0.2, y: 0.3, product: nomeDoProduto, dose: 4, unit: 'UI', applied: null, view: 'rosto_f' })
    expect((await b.from('injectable_maps').insert({
      tenant_id: rede.tenantId, branch_id: rede.branchId, client_id: cliente, name: `${PREFIXO} Mapa ${marca}`, view: 'rosto_f', points: [ponto('p1'), ponto('p2')],
    })).error).toBeNull()
    const ag = await agendamento(cliente, 'IN_PROGRESS', { procedure_id: toxina!.id, price: 0 })
    await como(browser, profissional, async p => {
      await p.goto(`/${slug}/agenda/${ag}`)
      const campo = p.locator('[data-campo="mapa"]')
      await campo.getByText(`${PREFIXO} Mapa ${marca}`).click()
      await expect(campo.getByText(`${nomeDoProduto}: 8 UI`)).toBeVisible()
      await p.getByRole('button', { name: 'Finalizar atendimento' }).click()
      await expect(p.locator('[data-dose-do-mapa]')).toContainText(`O mapa soma 8 UI de ${nomeDoProduto}; a baixa está em 30 UI.`)
      // Sem o atalho de ajustar: conclui assim mesmo.
      await p.getByRole('button', { name: 'Confirmar conclusão' }).click()
      await expect.poll(async () => (await db().from('appointments').select('status').eq('id', ag).single()).data?.status, { timeout: 30_000 }).toBe('COMPLETED')
    })
    const { data: mov } = await db().from('stock_movements').select('quantity').eq('appointment_id', ag).eq('product_id', produto)
    expect(mov?.map(m => Number(m.quantity)), 'a baixa é a da tela (30 UI), não a do mapa').toEqual([-30])
  })
})

test.describe('FI-01: a ficha do procedimento em todo caminho do atendimento, só a quem vê o prontuário', () => {
  test('FI-01: na sessão de plano a ficha aparece a quem tem o Prontuário, e não a quem não tem', async ({ browser }) => {
    const { planId, clientId } = await rede.criarPlanoProposto('Sessao de plano', { semTermo: true })
    expect((await db().from('treatment_plans').update({ status: 'ACCEPTED', professional_id: profissional.userId }).eq('id', planId)).error).toBeNull()
    await responderAnamnese(clientId, rede.tenantId)
    const ag = await agendamento(clientId, 'IN_PROGRESS', { treatment_plan_id: planId })
    expect((await db().from('treatment_plan_sessions').update({ appointment_id: ag }).eq('plan_id', planId)).error).toBeNull()
    await como(browser, profissional, async p => {
      await p.goto(`/${slug}/agenda/${ag}`)
      await expect(p.getByText(FICHA, { exact: true })).toBeVisible({ timeout: 20_000 })
      await expect(p.getByRole('textbox', { name: 'Ácido utilizado' })).toBeVisible()
    })
    await como(browser, soAgenda, async p => {
      await p.goto(`/${slug}/agenda/${ag}`)
      await p.waitForLoadState('networkidle')
      const html = await p.content()
      expect(html, 'a tela abriu').toContain(nomeDoProc)
      expect(html, 'sem o Prontuário, nada da ficha').not.toContain(FICHA)
      await expect(p.getByRole('textbox', { name: 'Ácido utilizado' })).toHaveCount(0)
    })
  })

  test('FI-01: depois de gerado o plano na avaliação, a ficha continua na tela do atendimento', async ({ browser }) => {
    const cliente = await rede.criarCliente('Plano gerado')
    await responderAnamnese(cliente, rede.tenantId)
    const ag = await agendamento(cliente, 'IN_PROGRESS', { price: 0 })
    expect((await db().from('treatment_plans').insert({
      branch_id: rede.branchId, professional_id: profissional.userId, client_id: cliente, status: 'PROPOSED',
      name: `${PREFIXO} Plano gerado ${marca}`, evaluation_appointment_id: ag,
    })).error).toBeNull()
    await como(browser, profissional, async p => {
      await p.goto(`/${slug}/agenda/${ag}`)
      await expect(p.getByText(FICHA, { exact: true })).toBeVisible({ timeout: 20_000 })
      await expect(p.getByRole('textbox', { name: 'Ácido utilizado' })).toBeVisible()
    })
  })
})
