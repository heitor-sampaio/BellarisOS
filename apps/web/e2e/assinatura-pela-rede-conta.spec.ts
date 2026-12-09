import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * A CONTA da assinatura pela própria rede (desenho de 2026-12-09, Tarefa 1):
 * o ciclo pago, o proporcional e a simulação, tudo no banco. A tela mostra o
 * que `assinatura_rede_simular` devolve; a função que grava (Tarefa 2) usa as
 * mesmas contas privadas. Só banco, pela service role: não precisa de build.
 */
const marca = Date.now().toString(36)
const db = () => banco()

let outra: OutraRede
let essencial = ''   // 10000
let pro = ''         // 20000
let escala = ''      // 30000

type Simulacao = {
  tipo: 'escolha' | 'sobe' | 'desce' | 'igual' | 'cancela'
  total_atual: number
  total_novo: number
  proporcional_centavos: number
  vale_em: string | null
  perde: string[]
  recusa: string | null
}

async function plano(nome: string, valor: number) {
  const { data, error } = await db().from('platform_plans')
    .insert({ nome: `[e2e] ${nome} ${marca}`, valor_centavos: valor }).select('id').single<{ id: string }>()
  expect(error, `criar o plano ${nome}`).toBeNull()
  return data!.id
}

test.beforeAll(async () => {
  test.setTimeout(120_000)
  outra = await criarOutraRede(`acc${marca}`)
  essencial = await plano('Essencial', 10000)
  pro = await plano('Pro', 20000)
  escala = await plano('Escala', 30000)
})

test.afterAll(async () => {
  const falhas: string[] = []
  if (outra) {
    for (const t of ['subscription_invoices', 'tenant_subscriptions'] as const) {
      const { error } = await db().from(t).delete().eq('tenant_id', outra.tenantId)
      if (error) falhas.push(`${t}: ${error.message}`)
    }
    await outra.limpar()
  }
  const { error } = await db().from('platform_plans').delete().like('nome', `[e2e]%${marca}`)
  if (error) falhas.push(`planos: ${error.message}`)
  expect(falhas).toEqual([])
})

/** A rede no Pro (20000) com a assinatura gravada à mão; sem faturas. */
async function redeNoPro(extra: Record<string, unknown> = {}) {
  const b = db()
  expect((await b.from('subscription_invoices').delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
  expect((await b.from('tenant_subscriptions').delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
  await b.from('platform_plans').update({ ativo: true }).eq('id', pro)
  const { error } = await b.from('tenant_subscriptions').insert({
    tenant_id: outra.tenantId, plan_id: pro, valor_centavos: 20000,
    recursos: { funcionalidades: ['agenda'], limites: { unidades: null, membros: null, whatsapp: null } },
    cobranca: 'ativa', asaas_subscription_id: `sub_${marca}`, ...extra,
  })
  expect(error, 'gravar a assinatura').toBeNull()
}

async function fatura(vencimento: string, situacao: string, mensalidade = true) {
  const { error } = await db().from('subscription_invoices').insert({
    tenant_id: outra.tenantId, asaas_payment_id: `pay_${marca}_${vencimento}_${situacao}_${mensalidade}`,
    asaas_subscription_id: mensalidade ? `sub_${marca}` : null,
    valor_centavos: 20000, vencimento, situacao,
    pago_em: ['RECEIVED', 'CONFIRMED'].includes(situacao) ? `${vencimento}T12:00:00Z` : null,
  })
  expect(error, 'gravar a fatura').toBeNull()
}

async function simular(pedido: Record<string, unknown>, hoje: string): Promise<Simulacao> {
  const { data, error } = await db().rpc('assinatura_rede_simular', { p_tenant: outra.tenantId, p_pedido: pedido, p_hoje: hoje })
  expect(error, 'assinatura_rede_simular').toBeNull()
  return data as Simulacao
}

test.describe.serial('o banco: a conta da assinatura pela rede', () => {
  test('no teste, escolher o Pro é escolha sem proporcional', async () => {
    const b = db()
    expect((await b.from('subscription_invoices').delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
    expect((await b.from('tenant_subscriptions').delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
    const fim = '2026-12-18T03:00:00Z'
    expect((await b.from('tenants').update({ plan_status: 'trial', trial_ends_at: fim }).eq('id', outra.tenantId)).error).toBeNull()
    const s = await simular({ acao: 'plano', plano_id: pro }, '2026-12-10')
    expect(s.tipo).toBe('escolha')
    expect(s.proporcional_centavos).toBe(0)
    expect(s.total_novo).toBe(20000)
    expect(s.recusa).toBeNull()
    expect(new Date(s.vale_em!).toISOString()).toBe(new Date(fim).toISOString())
  })

  test('ciclo pago de 01/12 a 01/01, subir de 20000 para 30000 em 16/12 cobra 5161', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    const s = await simular({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(s.tipo).toBe('sobe')
    expect(s.total_atual).toBe(20000)
    expect(s.total_novo).toBe(30000)
    expect(s.proporcional_centavos).toBe(5161)
    expect(s.recusa).toBeNull()
  })

  test('descer vale em 01/01 sem proporcional', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    const s = await simular({ acao: 'plano', plano_id: essencial }, '2026-12-16')
    expect(s.tipo).toBe('desce')
    expect(s.proporcional_centavos).toBe(0)
    // 01/01 00:00 em São Paulo (UTC-3).
    expect(new Date(s.vale_em!).toISOString()).toBe('2027-01-01T03:00:00.000Z')
  })

  test('proporcional de R$ 3,22 vale zero', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    // Último dia do ciclo: 1 dia de 31, sobre 10000 de diferença.
    const s = await simular({ acao: 'plano', plano_id: escala }, '2026-12-31')
    expect(s.tipo).toBe('sobe')
    expect(s.proporcional_centavos).toBe(0)
  })

  test('fatura vencida em aberto recusa trocar e deixa cancelar', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'OVERDUE')
    const troca = await simular({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(troca.recusa).toBe('Pague a fatura em aberto antes de mudar a assinatura.')
    const adicional = await simular({ acao: 'adicional', chave: 'whatsapp', quantidade: 1 }, '2026-12-16')
    expect(adicional.recusa).toBe('Pague a fatura em aberto antes de mudar a assinatura.')
    const cancelar = await simular({ acao: 'cancelar' }, '2026-12-16')
    expect(cancelar.recusa).toBeNull()
    expect(cancelar.tipo).toBe('cancela')
    expect(cancelar.total_novo).toBe(0)
  })

  test('a cortesia do plano aparece em perde ao trocar', async () => {
    await redeNoPro({ condicoes: { plano: { tipo: 'cortesia' } } })
    await fatura('2026-12-01', 'RECEIVED')
    const cortesia = await simular({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(cortesia.perde).toEqual(['A cortesia dada pelo BellarisOS acaba com a troca.'])

    await db().from('tenant_subscriptions').update({ condicoes: { plano: { tipo: 'percentual', percentual: 20 } } }).eq('tenant_id', outra.tenantId)
    const desconto = await simular({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(desconto.perde).toEqual(['O desconto dado pelo BellarisOS acaba com a troca.'])

    await db().from('tenant_subscriptions').update({ condicoes: {} }).eq('tenant_id', outra.tenantId)
    await db().from('platform_plans').update({ ativo: false }).eq('id', pro)
    const fora = await simular({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(fora.perde).toEqual([`O plano [e2e] Pro ${marca} não volta a ser oferecido.`])
  })

  test('valor_proximo_centavos segue o agendado e zera ao cancelar', async () => {
    await redeNoPro()
    const proximo = async () => (await db().from('tenant_subscriptions').select('valor_proximo_centavos, valor_total_centavos')
      .eq('tenant_id', outra.tenantId).single<{ valor_proximo_centavos: number; valor_total_centavos: number }>()).data!
    expect(await proximo()).toEqual({ valor_proximo_centavos: 20000, valor_total_centavos: 20000 })

    const agendado = { plan_id: essencial, valor_centavos: 10000, cancelar: false, motivo: null, origem: 'rede' }
    const vale = '2027-01-01T03:00:00Z'
    expect((await db().from('tenant_subscriptions').update({ agendado, agendado_vale_em: vale }).eq('tenant_id', outra.tenantId)).error).toBeNull()
    expect(await proximo()).toEqual({ valor_proximo_centavos: 10000, valor_total_centavos: 20000 })

    expect((await db().from('tenant_subscriptions').update({ agendado: { ...agendado, cancelar: true } }).eq('tenant_id', outra.tenantId)).error).toBeNull()
    expect((await proximo()).valor_proximo_centavos).toBe(0)

    expect((await db().from('tenant_subscriptions').update({ agendado: null, agendado_vale_em: null }).eq('tenant_id', outra.tenantId)).error).toBeNull()
    expect((await proximo()).valor_proximo_centavos).toBe(20000)
  })
})
