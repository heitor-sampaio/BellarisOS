import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcaoComFormulario } from './apoio/acao-direta'
import { responderAnamnese } from './apoio/anamnese'
import { diaEmQueAUnidadeAbre } from './apoio/datas'

/**
 * Conferência das regras sem teste (17/12), procedimentos:
 *  - PC-10: o agendamento guarda o preço e a duração de quando foi marcado
 *    (mudar o preço, a duração e o "no app" do procedimento não mexe nele); a
 *    comissão sai do preço gravado; o histórico de preço é só o da rede (mudar o
 *    preço da unidade não grava linha); o plano propõe o preço da unidade.
 *
 * Rede `[e2e]` própria, com duas unidades (a B tem preço próprio).
 */
test.describe.configure({ mode: 'serial' })
test.setTimeout(240_000)

const marca = `pc${Date.now().toString(36)}`
const db = () => banco()

let rede: OutraRede
let slugA = ''
let unidadeB = ''
let slugB = ''
let nomeDoProc = ''
let avaliacao = ''
let dona: MembroDeTeste
let profissional: MembroDeTeste
let cliente = ''
let marcado = ''
let emAndamento = ''

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado, viewport: { width: 1440, height: 900 } })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

/** O formulário do procedimento como a tela manda (`updateProcedure`). */
function formulario(preco: string, duracao: string, noApp: boolean, precoNaB: number) {
  return {
    _procedureId: rede.procedureId, name: nomeDoProc, category: 'e2e', duration_min: duracao, price: preco,
    ...(noApp ? { visible_on_client_app: 'on' } : {}),
    branch_ids: '[]', products: '[]',
    branch_pricing: JSON.stringify([{ branch_id: unidadeB, price: precoNaB, labor_cost: null }]),
  }
}
const historico = async () => ((await db().from('procedure_price_history').select('price').eq('procedure_id', rede.procedureId)).data ?? [])
  .map(h => Number(h.price))

test.beforeAll(async () => {
  test.setTimeout(240_000)
  rede = await criarOutraRede(marca)
  const b = db()
  expect((await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slugA = (await b.from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const { data: ub, error: eB } = await b.from('branches')
    .insert({ tenant_id: rede.tenantId, name: `${PREFIXO} Unidade B ${marca}`, slug: `e2e-b-${marca}` })
    .select('id, slug').single<{ id: string; slug: string }>()
  expect(eB).toBeNull()
  unidadeB = ub!.id; slugB = ub!.slug
  nomeDoProc = `${PREFIXO} Limpeza ${marca}`
  expect((await b.from('procedures').update({ name: nomeDoProc, price: 100, duration_min: 30, visible_on_client_app: false }).eq('id', rede.procedureId)).error).toBeNull()
  expect((await b.from('procedure_branch_pricing').insert({ procedure_id: rede.procedureId, branch_id: unidadeB, price: 150 })).error).toBeNull()
  const { data: av, error: eAv } = await b.from('procedures')
    .insert({ tenant_id: rede.tenantId, name: `${PREFIXO} Avaliacao ${marca}`, category: 'e2e', duration_min: 30, price: 0 })
    .select('id').single<{ id: string }>()
  expect(eAv).toBeNull()
  avaliacao = av!.id

  dona = await criarMembro(`d${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  profissional = await criarMembro(`p${marca}`, {
    tenant: rede.tenantId, rotulo: 'Profissional', atendeEm: [rede.branchId, unidadeB],
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }, { modulo: 'medical_records', nivel: 'MANAGE' }],
  })
  expect((await b.from('users').update({ provides_services: true }).eq('id', profissional.userId)).error).toBeNull()
  expect((await b.from('commission_rules').insert({
    tenant_id: rede.tenantId, professional_id: profissional.userId, procedure_id: null, type: 'PERCENTAGE', value: 10, is_active: true,
  })).error).toBeNull()
  cliente = await rede.criarCliente('Ana')
  await responderAnamnese(cliente, rede.tenantId)
})

test.afterAll(async () => {
  if (rede) await db().from('commission_rules').delete().eq('tenant_id', rede.tenantId)
  await profissional?.limpar()
  await dona?.limpar()
  await rede?.limpar()
})

test('PC-10: mudar o preço, a duração e o "no app" do procedimento não mexe no agendamento já marcado; o histórico ganha o preço da rede', async ({ browser }) => {
  const dia = diaEmQueAUnidadeAbre(4)
  await como(browser, dona, async p => {
    const r = await chamarAcaoComFormulario(p, 'actions/appointments.ts', 'addAppointment', `/${slugA}/agenda`, [undefined], {
      _branchId: rede.branchId, _slug: slugA, client_id: cliente, procedure_id: rede.procedureId,
      professional_id: profissional.userId, scheduled_at: new Date(`${dia}T10:00:00-03:00`).toISOString(), notes: '',
    })
    expect(r.texto, 'agendou').toContain('"success":true')
  })
  const { data: ag } = await db().from('appointments').select('id, price, duration_min').eq('client_id', cliente).eq('procedure_id', rede.procedureId).single()
  marcado = ag!.id as string
  expect({ preco: Number(ag!.price), duracao: ag!.duration_min }).toEqual({ preco: 100, duracao: 30 })
  // O atendimento em andamento, marcado a R$ 100 (é o da comissão, no próximo teste).
  const { data: and, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: profissional.userId,
    status: 'IN_PROGRESS', source: 'INTERNAL', duration_min: 30, price: 100,
    scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 20 * 60_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  emAndamento = and!.id

  expect(await historico()).toEqual([])
  await como(browser, dona, async p => {
    const r = await chamarAcaoComFormulario(p, 'actions/procedures.ts', 'updateProcedure', '/admin/procedures', [undefined],
      formulario('200', '60', true, 150))
    expect(r.texto).toContain('"success":true')
  })
  const { data: proc } = await db().from('procedures').select('price, duration_min, visible_on_client_app').eq('id', rede.procedureId).single()
  expect({ preco: Number(proc!.price), duracao: proc!.duration_min, app: proc!.visible_on_client_app }).toEqual({ preco: 200, duracao: 60, app: true })
  const { data: depois } = await db().from('appointments').select('price, duration_min').in('id', [marcado, emAndamento])
  expect((depois ?? []).map(a => [Number(a.price), a.duration_min]), 'o agendamento segue com o gravado').toEqual([[100, 30], [100, 30]])
  expect(await historico(), 'o histórico guarda o preço de antes da rede').toEqual([100])
})

test('PC-10: a comissão da sessão concluída sai do preço gravado (100), não do novo (200)', async ({ browser }) => {
  await como(browser, profissional, async p => {
    await p.goto(`/${slugA}/agenda/${emAndamento}`)
    await p.getByRole('button', { name: 'Finalizar atendimento' }).click()
    await p.getByRole('button', { name: 'Confirmar conclusão' }).click()
    await expect.poll(async () => (await db().from('appointments').select('status').eq('id', emAndamento).single()).data?.status, { timeout: 30_000 }).toBe('COMPLETED')
  })
  const { data: linhas } = await db().from('commission_lines').select('preco, regra_tipo, regra_valor').eq('appointment_id', emAndamento)
  expect((linhas ?? []).map(l => [Number(l.preco), l.regra_tipo, Number(l.regra_valor)])).toEqual([[100, 'PERCENTAGE', 10]])
})

test('PC-10: mudar só o preço da unidade não grava linha no histórico de preço', async ({ browser }) => {
  const antes = await historico()
  await como(browser, dona, async p => {
    const r = await chamarAcaoComFormulario(p, 'actions/procedures.ts', 'updateProcedure', '/admin/procedures', [undefined],
      formulario('200', '60', true, 170))
    expect(r.texto).toContain('"success":true')
  })
  const { data: naB } = await db().from('procedure_branch_pricing').select('price').eq('procedure_id', rede.procedureId).eq('branch_id', unidadeB).single()
  expect(Number(naB!.price), 'o preço da unidade mudou').toBe(170)
  expect(await historico(), 'nenhuma linha nova').toEqual(antes)
})

test('PC-10: o plano montado na unidade com preço próprio propõe o preço dela', async ({ browser }) => {
  const { data, error } = await db().from('appointments').insert({
    branch_id: unidadeB, client_id: cliente, procedure_id: avaliacao, professional_id: profissional.userId,
    status: 'IN_PROGRESS', source: 'INTERNAL', duration_min: 30, price: 0,
    scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 20 * 60_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  await como(browser, profissional, async p => {
    await p.goto(`/${slugB}/agenda/${data!.id}`)
    await p.getByRole('button', { name: 'Nova sessão' }).click()
    await p.getByRole('button', { name: 'Adicionar procedimento' }).click()
    await p.locator('select').filter({ hasText: 'Selecionar procedimento…' }).selectOption({ label: nomeDoProc })
    await expect(p.locator('[data-preco-do-procedimento]').first(), 'o preço da Unidade B, não o da rede (200)').toHaveValue('170')
  })
})
