import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { responderAnamnese } from './apoio/anamnese'

/**
 * A comissão desconta a taxa que o PAGAMENTO teve (Conferência 2, etapa 4,
 * 2026-12-15; vendas-financeiro:MQ-14, "Cada lançamento guarda a taxa que
 * tinha quando foi feito: trocar a taxa da maquininha não muda o passado";
 * comissoes:CT-01, CT-05). A conta lia a taxa cadastrada HOJE: o pacote pago no
 * Pix a 2%, com a taxa mudada depois para 10%, tirava 10% da sessão seguinte.
 * Os indicadores já liam a gravada (`taxa_pct_retrato`).
 *
 * A conta é do banco, então os casos vão direto às funções, numa rede [e2e]
 * própria (a configuração e as taxas são da rede).
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let cliente = ''

async function taxaDoPix(pct: number) {
  expect((await db().rpc('comissao_taxas_definir', { p_tenant: rede!.tenantId, p_taxas: [{ metodo: 'PIX', parcelas: 1, taxa_pct: pct }] })).error).toBeNull()
  expect(Number((await db().from('tenants').select('pix_taxa_pct').eq('id', rede!.tenantId).single()).data!.pix_taxa_pct), 'a taxa do Pix cadastrada').toBe(pct)
}
async function atendimento(preco: number, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede!.branchId, client_id: cliente, professional_id: rede!.professionalId, procedure_id: rede!.procedureId,
    scheduled_at: new Date().toISOString(), duration_min: 30, price: preco, status: 'IN_PROGRESS', source: 'INTERNAL', ...extra,
  }).select('id').single<{ id: string }>()
  expect(error, 'criar o atendimento').toBeNull()
  return data!.id
}
async function concluir(ap: string, preco: number, origem: string, plano: string | null = null) {
  const { error } = await db().rpc('concluir_atendimento', {
    p_agendamento: ap, p_tenant: rede!.tenantId, p_ator: null, p_ator_nome: null,
    p_dados: { insumos: [], comissoes: [{ procedure_id: rede!.procedureId, origem, treatment_plan_id: plano, regra_tipo: 'PERCENTAGE', regra_valor: 10, preco }] },
  })
  expect(error, 'concluir').toBeNull()
}
async function comissaoDo(ap: string) {
  const { data } = await db().from('commissions').select('amount').eq('appointment_id', ap)
  return Math.round((data ?? []).reduce((s, c) => s + Number(c.amount), 0) * 100) / 100
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`ctp${marca}`)
  expect((await db().from('users').update({ provides_services: true }).eq('id', rede.professionalId)).error).toBeNull()
  expect((await db().from('commission_configs').upsert({
    tenant_id: rede.tenantId, desconta_insumos: false, desconta_taxa: true, base_com_pontos: 'PRECO', periodo: 'MENSAL',
  }, { onConflict: 'tenant_id' })).error).toBeNull()
  cliente = await rede.criarCliente('Taxa do pagamento')
  await responderAnamnese(cliente, rede.tenantId)
})
test.afterAll(async () => { await rede?.limpar() })

test('a sessão do pacote já pago desconta a taxa que o pagamento teve, não a de hoje', async () => {
  const b = db()
  await taxaDoPix(2)
  const { data: pacote, error } = await b.rpc('pacote_salvar', {
    p_tenant: rede!.tenantId, p_id: null, p_nome: `${PREFIXO} Pacote da taxa ${marca}`, p_preco: 1000, p_validade: null, p_ativo: true,
    p_itens: [{ procedure_id: rede!.procedureId, quantity: 2 }],
  })
  expect(error, 'criar o pacote').toBeNull()
  const { data: cp, error: eV } = await b.rpc('pacote_vender', {
    p_tenant: rede!.tenantId, p_cliente: cliente, p_pacote: pacote, p_unidade: rede!.branchId, p_ator: null,
    p_lancamentos: [{ amount: 1000, payment_method: 'PIX', is_paid: true }],
    p_sessoes: Array.from({ length: 2 }, () => ({ procedure_id: rede!.procedureId, preco: 500 })),
  })
  expect(eV, 'vender o pacote').toBeNull()

  await taxaDoPix(10)
  const ap = await atendimento(500)
  expect((await b.from('package_sessions').update({ appointment_id: ap }).eq('client_package_id', cp as string).eq('session_number', 1)).error).toBeNull()
  await concluir(ap, 500, 'PACOTE')
  // (500 − 2%) × 10% = 49. Pela taxa de hoje seriam 45.
  expect(await comissaoDo(ap)).toBe(49)
})

test('CT-05: no plano pago em duas vezes, a média é das taxas que cada recebimento teve', async () => {
  const b = db()
  const { data: plano, error } = await b.from('treatment_plans').insert({
    client_id: cliente, branch_id: rede!.branchId, professional_id: rede!.professionalId, status: 'ACCEPTED', name: `${PREFIXO} Plano da taxa ${marca}`,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const { data: sessao } = await b.from('treatment_plan_sessions').insert({ plan_id: plano!.id, sort_order: 0 }).select('id').single<{ id: string }>()
  expect((await b.from('treatment_plan_session_procedures').insert({ session_id: sessao!.id, procedure_id: rede!.procedureId, price: 1000, sort_order: 0 })).error).toBeNull()
  const receber = async (valor: number) => expect((await b.from('financial_transactions').insert({
    branch_id: rede!.branchId, client_id: cliente, treatment_plan_id: plano!.id, type: 'INCOME', category: 'Serviços',
    description: `${PREFIXO} plano`, amount: valor, payment_method: 'PIX', is_paid: true, paid_at: new Date().toISOString(), created_by: 'e2e',
  })).error).toBeNull()

  await taxaDoPix(2)
  await receber(500)
  await taxaDoPix(10)
  const ap = await atendimento(1000, { treatment_plan_id: plano!.id })
  expect((await b.from('treatment_plan_sessions').update({ appointment_id: ap }).eq('id', sessao!.id)).error).toBeNull()
  await concluir(ap, 1000, 'PLANO', plano!.id)
  await receber(500)
  // 500 a 2% e 500 a 10%: a média é 6%. (1000 − 60) × 10% = 94. Pela taxa de hoje seriam 90.
  expect(await comissaoDo(ap)).toBe(94)
})

test('o extrato do lançamento de antes do retrato também lê a taxa do pagamento', async () => {
  const b = db()
  await taxaDoPix(2)
  const ap = await atendimento(200)
  await concluir(ap, 200, 'AVULSO')
  expect((await b.rpc('confirmar_pagamento_do_atendimento', {
    p_agendamento: ap, p_tenant: rede!.tenantId, p_ator: null, p_ator_nome: null, p_dados: { metodo: 'PIX', pontos: 0, desconto: 0, valor_final: 200 },
  })).error, 'pagar').toBeNull()
  expect(await comissaoDo(ap)).toBe(19.6)
  // Os lançamentos de antes de 18/11 não têm o retrato da base: o extrato refaz a conta do pagamento.
  expect((await b.from('commissions').update({ base_retrato: null }).eq('appointment_id', ap)).error).toBeNull()

  await taxaDoPix(10)
  const { data, error } = await b.rpc('comissoes_extrato_com_regra', {
    p_tenant: rede!.tenantId, p_branch_ids: [rede!.branchId], p_inicio: new Date(Date.now() - 86_400_000).toISOString(),
    p_fim: new Date(Date.now() + 86_400_000).toISOString(), p_profissional: rede!.professionalId,
  })
  expect(error).toBeNull()
  const linha = (data as { appointment_id: string; base_taxa: number | string }[]).find(l => l.appointment_id === ap)
  expect(Number(linha!.base_taxa), '2% de R$ 200').toBe(4)
})

/**
 * CT-04 ("a taxa de cada parte desconta da parte dela… a forma sem taxa não
 * desconta nada"): com "Sobre o preço", os pontos e o voucher ficam na base,
 * mas não pagaram taxa nenhuma. A conta tirava a taxa do Pix também deles
 * (R$ 18 de taxa num Pix que custou R$ 14, na conferência de 15/12).
 */
test('CT-04: no plano pago com pontos, a taxa é só a do que foi pago no Pix', async () => {
  const b = db()
  await taxaDoPix(2)
  const { data: plano, error } = await b.from('treatment_plans').insert({
    client_id: cliente, branch_id: rede!.branchId, professional_id: rede!.professionalId, status: 'ACCEPTED', name: `${PREFIXO} Plano com pontos ${marca}`,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const { data: sessao } = await b.from('treatment_plan_sessions').insert({ plan_id: plano!.id, sort_order: 0 }).select('id').single<{ id: string }>()
  expect((await b.from('treatment_plan_session_procedures').insert({ session_id: sessao!.id, procedure_id: rede!.procedureId, price: 1000, sort_order: 0 })).error).toBeNull()
  expect((await b.from('financial_transactions').insert({
    branch_id: rede!.branchId, client_id: cliente, treatment_plan_id: plano!.id, type: 'INCOME', category: 'Serviços', description: `${PREFIXO} plano com pontos`,
    amount: 700, loyalty_discount: 300, payment_method: 'PIX', is_paid: true, paid_at: new Date().toISOString(), created_by: 'e2e',
  })).error).toBeNull()
  const ap = await atendimento(1000, { treatment_plan_id: plano!.id })
  expect((await b.from('treatment_plan_sessions').update({ appointment_id: ap }).eq('id', sessao!.id)).error).toBeNull()
  await concluir(ap, 1000, 'PLANO', plano!.id)
  // 2% de R$ 700 = 14. (1000 − 14) × 10% = 98,60. Com a taxa nos pontos seriam 98.
  expect(await comissaoDo(ap)).toBe(98.6)
})

test('CT-04: no avulso pago com pontos também, na comissão e no extrato antigo', async () => {
  const b = db()
  await taxaDoPix(2)
  const ap = await atendimento(400)
  await concluir(ap, 400, 'AVULSO')
  expect((await b.from('financial_transactions').insert({
    branch_id: rede!.branchId, client_id: cliente, appointment_id: ap, type: 'INCOME', category: 'Serviços', description: `${PREFIXO} avulso com pontos`,
    amount: 300, loyalty_discount: 100, payment_method: 'PIX', is_paid: true, paid_at: new Date().toISOString(), created_by: 'e2e',
  })).error).toBeNull()
  // 2% de R$ 300 = 6. (400 − 6) × 10% = 39,40. Com a taxa nos pontos seriam 39,20.
  expect(await comissaoDo(ap)).toBe(39.4)

  expect((await b.from('commissions').update({ base_retrato: null }).eq('appointment_id', ap)).error).toBeNull()
  const { data, error } = await b.rpc('comissoes_extrato_com_regra', {
    p_tenant: rede!.tenantId, p_branch_ids: [rede!.branchId], p_inicio: new Date(Date.now() - 86_400_000).toISOString(),
    p_fim: new Date(Date.now() + 86_400_000).toISOString(), p_profissional: rede!.professionalId,
  })
  expect(error).toBeNull()
  const linha = (data as { appointment_id: string; base_taxa: number | string }[]).find(l => l.appointment_id === ap)
  expect(Number(linha!.base_taxa)).toBe(6)
})
