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

let proBis = ''      // 20000, outro plano com o mesmo total do Pro
let zap = ''         // 20000, com 1 WhatsApp e a conexão adicional a 5000
let mini = ''        // 300, abaixo do mínimo do Asaas

/** O retrato do plano Zap: o que o catálogo grava e a rede recebe. */
const RECURSOS_ZAP = {
  funcionalidades: ['agenda', 'inbox'],
  limites: { unidades: 1, membros: null, whatsapp: 1 },
  adicionais: { whatsapp: { valor_centavos: 5000 } },
}

async function plano(nome: string, valor: number, recursos?: Record<string, unknown>) {
  const { data, error } = await db().from('platform_plans')
    .insert({ nome: `[e2e] ${nome} ${marca}`, valor_centavos: valor, ...(recursos ? { recursos } : {}) })
    .select('id').single<{ id: string }>()
  expect(error, `criar o plano ${nome}`).toBeNull()
  return data!.id
}

test.beforeAll(async () => {
  test.setTimeout(120_000)
  outra = await criarOutraRede(`acc${marca}`)
  essencial = await plano('Essencial', 10000)
  pro = await plano('Pro', 20000)
  escala = await plano('Escala', 30000)
  proBis = await plano('Pro bis', 20000)
  zap = await plano('Zap', 20000, RECURSOS_ZAP)
  mini = await plano('Mini', 300)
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

/*
 * Tarefa 2: GRAVAR o pedido (`assinatura_rede_pedir`) e APLICAR o agendado
 * (`assinaturas_aplicar_agendadas`). A gravação usa a mesma decisão da
 * simulação; o `asaas` devolvido é o que o sistema leva ao Asaas depois.
 */
type Pedido = {
  tipo: 'escolha' | 'sobe' | 'desce' | 'igual' | 'cancela' | 'desfaz'
  asaas: 'nada' | 'criar_assinatura' | 'levar_valor' | 'remover_assinatura' | 'encerrar_mantendo_vencidas' | 'religar'
  vencimento: string | null
  proporcional: { chave: string; valor_centavos: number } | null
  antes: string
  depois: string
}
type Linha = {
  plan_id: string | null; valor_centavos: number; valor_total_centavos: number; valor_proximo_centavos: number
  recursos: Record<string, unknown> | null; adicionais: Record<string, { quantidade: number; valor_centavos: number }>
  agendado: Record<string, unknown> | null; agendado_vale_em: string | null
  proporcional_pendente: { chave: string; valor_centavos: number; descricao: string; asaas_payment_id: string | null } | null
  cancelada_em: string | null; cobranca: string
}

async function pedir(pedido: Record<string, unknown>, hoje: string): Promise<Pedido> {
  const { data, error } = await db().rpc('assinatura_rede_pedir', { p_tenant: outra.tenantId, p_pedido: pedido, p_hoje: hoje })
  expect(error, 'assinatura_rede_pedir').toBeNull()
  return data as Pedido
}

async function linha(): Promise<Linha> {
  const { data, error } = await db().from('tenant_subscriptions')
    .select('plan_id, valor_centavos, valor_total_centavos, valor_proximo_centavos, recursos, adicionais, agendado, agendado_vale_em, proporcional_pendente, cancelada_em, cobranca')
    .eq('tenant_id', outra.tenantId).single<Linha>()
  expect(error, 'ler a assinatura').toBeNull()
  return data!
}

async function situacao(plan_status: string, extra: Record<string, unknown> = {}) {
  const { error } = await db().from('tenants')
    .update({ plan_status, em_atraso_desde: null, atraso_perdoado_ate: null, ...extra }).eq('id', outra.tenantId)
  expect(error, 'mudar a situação da rede').toBeNull()
}

async function lerSituacao(): Promise<{ plan_status: string; plan_name: string | null }> {
  const { data } = await db().from('tenants').select('plan_status, plan_name').eq('id', outra.tenantId)
    .single<{ plan_status: string; plan_name: string | null }>()
  return data!
}

async function aplicarAgendadas(agora: string, antecipar = false) {
  const { data, error } = await db().rpc('assinaturas_aplicar_agendadas', { p_agora: agora, p_tenant: outra.tenantId, p_antecipar: antecipar })
  expect(error, 'assinaturas_aplicar_agendadas').toBeNull()
  return data as Aplicada[]
}

async function recursosDoPlano(id: string) {
  const { data } = await db().from('platform_plans').select('recursos').eq('id', id).single<{ recursos: Record<string, unknown> }>()
  return data!.recursos
}

/** A rede no Zap (20000) com o mês de 01/12 pago e N conexões de WhatsApp extras. */
async function redeNoZap(conexoes: number) {
  await redeNoPro({
    plan_id: zap, recursos: RECURSOS_ZAP,
    adicionais: conexoes ? { whatsapp: { quantidade: conexoes, valor_centavos: 5000 } } : {},
  })
  await fatura('2026-12-01', 'RECEIVED')
  await situacao('active')
}

/** Uma cobrança do Asaas como o webhook a manda (o mínimo que a função lê). */
/** 'AAAA-MM-DD' em São Paulo, N dias a partir de hoje. */
function dia(n: number) {
  return new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

/** Números de WhatsApp ativos da rede (o gatilho do limite confere cada um). */
async function ligarNumeros(n: number) {
  const erros: string[] = []
  for (let i = 0; i < n; i++) {
    const { error } = await db().from('whatsapp_numbers')
      .insert({ tenant_id: outra.tenantId, provider: 'uazapi', label: `[e2e] número ${marca} ${i}`, is_active: true })
    if (error) erros.push(error.message)
  }
  return erros
}

async function desligarNumeros() {
  expect((await db().from('whatsapp_numbers').delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
}

type Aplicada = { tenant_id: string; de: string | null; para: string | null; erro: string | null }

function cobrancaDoAsaas(vencimento: string, situacao_: string, mensalidade = true) {
  return {
    id: `pay_${marca}_${vencimento}_${situacao_}_${mensalidade}`, subscription: mensalidade ? `sub_${marca}` : null,
    value: 200, dueDate: vencimento, status: situacao_,
  }
}

test.describe.serial('o banco: gravar o pedido e aplicar o agendado', () => {
  test('subir com ciclo pago grava o plano já e um proporcional_pendente', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    const r = await pedir({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(r.tipo).toBe('sobe')
    expect(r.asaas).toBe('levar_valor')
    expect(r.proporcional?.valor_centavos).toBe(5161)
    expect(r.proporcional?.chave).toMatch(/^[0-9a-f-]{36}$/)
    const l = await linha()
    expect(l.plan_id).toBe(escala)
    expect(l.valor_centavos).toBe(30000)
    expect(l.valor_total_centavos).toBe(30000)
    expect(l.recursos).toEqual(await recursosDoPlano(escala))
    expect(l.agendado).toBeNull()
    expect(l.proporcional_pendente).toMatchObject({ chave: r.proporcional!.chave, valor_centavos: 5161, asaas_payment_id: null })
    expect((await lerSituacao()).plan_name).toBe(`[e2e] Escala ${marca}`)
  })

  test('dois pedir de subir seguidos geram um proporcional só', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    const primeiro = await pedir({ acao: 'plano', plano_id: escala }, '2026-12-16')
    const segundo = await pedir({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(segundo.tipo).toBe('igual')
    expect(segundo.asaas).toBe('nada')
    expect(segundo.proporcional).toBeNull()
    expect((await linha()).proporcional_pendente?.chave).toBe(primeiro.proporcional!.chave)
  })

  test('outro plano com o mesmo total é subida, sem proporcional', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    const s = await simular({ acao: 'plano', plano_id: proBis }, '2026-12-16')
    expect(s.tipo).toBe('sobe')
    expect(s.proporcional_centavos).toBe(0)
    const r = await pedir({ acao: 'plano', plano_id: proBis }, '2026-12-16')
    expect(r.tipo).toBe('sobe')
    expect(r.proporcional).toBeNull()
    expect((await linha()).plan_id).toBe(proBis)
  })

  test('descer guarda agendado para 01/01 e o retrato não muda', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    const antes = await linha()
    const r = await pedir({ acao: 'plano', plano_id: essencial }, '2026-12-16')
    expect(r.tipo).toBe('desce')
    expect(r.asaas).toBe('levar_valor')
    expect(r.proporcional).toBeNull()
    const l = await linha()
    expect(l.plan_id).toBe(pro)
    expect(l.recursos).toEqual(antes.recursos)
    expect(l.valor_total_centavos).toBe(20000)
    expect(l.valor_proximo_centavos).toBe(10000)
    expect(l.agendado).toMatchObject({ plan_id: essencial, valor_centavos: 10000, origem: 'rede' })
    expect(new Date(l.agendado_vale_em!).toISOString()).toBe('2027-01-01T03:00:00.000Z')
  })

  test('aplicar_agendadas em 01/01 troca o retrato e limpa; a segunda passagem não acha nada', async () => {
    // Continua do anterior: o Essencial agendado para 01/01.
    expect(await aplicarAgendadas('2026-12-31T23:00:00Z')).toEqual([])
    expect((await linha()).plan_id).toBe(pro)
    const aplicadas = await aplicarAgendadas('2027-01-01T03:00:00Z')
    expect(aplicadas).toEqual([{ tenant_id: outra.tenantId, de: 'active', para: 'active', erro: null }])
    const l = await linha()
    expect(l.plan_id).toBe(essencial)
    expect(l.valor_centavos).toBe(10000)
    expect(l.valor_total_centavos).toBe(10000)
    expect(l.recursos).toEqual(await recursosDoPlano(essencial))
    expect(l.agendado).toBeNull()
    expect(l.agendado_vale_em).toBeNull()
    expect((await lerSituacao()).plan_name).toBe(`[e2e] Essencial ${marca}`)
    expect(await aplicarAgendadas('2027-01-01T04:00:00Z')).toEqual([])
  })

  test('desfazer a descida apaga o agendado e leva o valor de volta', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    await pedir({ acao: 'plano', plano_id: essencial }, '2026-12-16')
    const r = await pedir({ acao: 'desfazer' }, '2026-12-17')
    expect(r.tipo).toBe('desfaz')
    expect(r.asaas).toBe('levar_valor')
    const l = await linha()
    expect(l.agendado).toBeNull()
    expect(l.valor_proximo_centavos).toBe(20000)
  })

  test('antecipar aplica o plano escolhido no teste', async () => {
    const b = db()
    expect((await b.from('subscription_invoices').delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
    expect((await b.from('tenant_subscriptions').delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
    // O teste vai até 23:59:59 de São Paulo do último dia, daqui a 5 dias.
    const ultimoDia = new Date(Date.now() + 5 * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
    const fim = `${ultimoDia}T23:59:59-03:00`
    await situacao('trial', { trial_ends_at: fim })
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
    const r = await pedir({ acao: 'plano', plano_id: pro }, hoje)
    expect(r.tipo).toBe('escolha')
    expect(r.asaas).toBe('criar_assinatura')
    expect(r.vencimento).toBe(ultimoDia)
    expect(r.proporcional).toBeNull()
    const l = await linha()
    expect(l.plan_id).toBe(pro)
    expect(l.valor_centavos).toBe(20000)
    expect(l.recursos).toBeNull()
    expect(l.agendado).toMatchObject({ recursos: await recursosDoPlano(pro) })
    expect(new Date(l.agendado_vale_em!).toISOString()).toBe(new Date(fim).toISOString())

    // No teste com o plano escolhido, adicional ainda não existe.
    const adicional = await simular({ acao: 'adicional', chave: 'whatsapp', quantidade: 1 }, hoje)
    expect(adicional.recusa).toBe('Os adicionais ficam disponíveis quando o plano começar a valer.')

    // Escolher outro plano no teste troca o escolhido.
    const outro = await pedir({ acao: 'plano', plano_id: escala }, hoje)
    expect(outro.tipo).toBe('escolha')
    expect((await linha()).agendado).toMatchObject({ recursos: await recursosDoPlano(escala) })

    expect(await aplicarAgendadas(new Date().toISOString())).toEqual([])
    const aplicadas = await aplicarAgendadas(new Date().toISOString(), true)
    expect(aplicadas).toEqual([{ tenant_id: outra.tenantId, de: 'trial', para: 'trial', erro: null }])
    const depois = await linha()
    expect(depois.plan_id).toBe(escala)
    expect(depois.recursos).toEqual(await recursosDoPlano(escala))
    expect(depois.agendado).toBeNull()
  })

  test('cancelar no teste agenda para o fim do teste e remove a assinatura do Asaas', async () => {
    // Continua do anterior: a rede no teste, com o Escala e a cobrança "ligada".
    expect((await db().from('tenant_subscriptions').update({ cobranca: 'ativa', asaas_subscription_id: `sub_${marca}` })
      .eq('tenant_id', outra.tenantId)).error).toBeNull()
    const { data: t } = await db().from('tenants').select('trial_ends_at').eq('id', outra.tenantId).single<{ trial_ends_at: string }>()
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
    const r = await pedir({ acao: 'cancelar', motivo: 'Preço' }, hoje)
    expect(r.tipo).toBe('cancela')
    expect(r.asaas).toBe('remover_assinatura')
    expect(r.depois).toBe('trial')
    const l = await linha()
    expect(l.agendado).toMatchObject({ cancelar: true, motivo: 'Preço', origem: 'rede' })
    expect(new Date(l.agendado_vale_em!).toISOString()).toBe(new Date(t!.trial_ends_at).toISOString())
    expect(l.valor_proximo_centavos).toBe(0)
  })

  test('cancelar em dia agenda o fim do ciclo; desfazer religa com o vencimento do fim do ciclo', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    const r = await pedir({ acao: 'cancelar', motivo: 'Fechando a rede' }, '2026-12-16')
    expect(r.tipo).toBe('cancela')
    expect(r.asaas).toBe('remover_assinatura')
    expect(r.antes).toBe('active')
    expect(r.depois).toBe('active')
    const l = await linha()
    expect(l.agendado).toMatchObject({ cancelar: true, motivo: 'Fechando a rede' })
    expect(new Date(l.agendado_vale_em!).toISOString()).toBe('2027-01-01T03:00:00.000Z')

    // Com o cancelamento agendado, trocar de plano fica para depois de desfazer.
    const troca = await simular({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(troca.recusa).toBe('Desfaça o cancelamento antes de mudar a assinatura.')

    // O sistema removeu a assinatura no Asaas (Tarefa 4): a cobrança fica cancelada.
    expect((await db().from('tenant_subscriptions').update({ cobranca: 'cancelada', asaas_subscription_id: null })
      .eq('tenant_id', outra.tenantId)).error).toBeNull()
    const d = await pedir({ acao: 'desfazer' }, '2026-12-17')
    expect(d.tipo).toBe('desfaz')
    expect(d.asaas).toBe('religar')
    expect(d.vencimento).toBe('2027-01-01')
    expect((await linha()).agendado).toBeNull()
  })

  test('cancelar no último dia do ciclo aplica no fim dele e a rede fica canceled', async () => {
    // Continua: cancela de novo e o cron chega a 01/01.
    expect((await db().from('tenant_subscriptions').update({ cobranca: 'ativa', asaas_subscription_id: `sub_${marca}` })
      .eq('tenant_id', outra.tenantId)).error).toBeNull()
    await pedir({ acao: 'cancelar', motivo: 'Fechando a rede' }, '2026-12-31')
    const aplicadas = await aplicarAgendadas('2027-01-01T03:00:00Z')
    expect(aplicadas).toEqual([{ tenant_id: outra.tenantId, de: 'active', para: 'canceled', erro: null }])
    expect((await lerSituacao()).plan_status).toBe('canceled')
    const l = await linha()
    expect(l.agendado).toBeNull()
    expect(l.cancelada_em).not.toBeNull()
  })

  test('cancelar em atraso vira canceled e o PAYMENT_DELETED de outra cobrança não reativa', async () => {
    // Datas relativas a hoje: a função do webhook decide "vencida" pelo relógio.
    const vencida = dia(-15)
    const outraCobranca = dia(30)
    await redeNoPro()
    await fatura(vencida, 'OVERDUE')
    await fatura(outraCobranca, 'PENDING')
    await situacao('past_due', { em_atraso_desde: vencida })
    const r = await pedir({ acao: 'cancelar', motivo: 'Sem dinheiro' }, dia(0))
    expect(r.tipo).toBe('cancela')
    expect(r.asaas).toBe('encerrar_mantendo_vencidas')
    expect(r.antes).toBe('past_due')
    expect(r.depois).toBe('canceled')
    expect((await lerSituacao()).plan_status).toBe('canceled')
    const l = await linha()
    expect(l.cancelada_em).not.toBeNull()
    expect(l.agendado).toBeNull()

    const { data, error } = await db().rpc('assinatura_aplicar_cobranca', {
      p_payment: { ...cobrancaDoAsaas(outraCobranca, 'PENDING'), deleted: true }, p_evento: 'PAYMENT_DELETED',
    })
    expect(error).toBeNull()
    expect((data as { depois: string }).depois).toBe('canceled')
    expect((await lerSituacao()).plan_status).toBe('canceled')
  })

  test('cancelar em atraso não apaga o proporcional que já está no Asaas', async () => {
    await redeNoPro({ proporcional_pendente: { chave: '00000000-0000-4000-8000-000000000001', valor_centavos: 5161, descricao: 'x', asaas_payment_id: `pay_prop_${marca}` } })
    await fatura(dia(-15), 'OVERDUE')
    await situacao('past_due', { em_atraso_desde: dia(-15) })
    await pedir({ acao: 'cancelar', motivo: 'Sem dinheiro' }, dia(0))
    expect((await linha()).proporcional_pendente?.asaas_payment_id).toBe(`pay_prop_${marca}`)
  })

  test('o PAYMENT_DELETED de uma cobrança que não venceu não tira a rede do atraso', async () => {
    // Em atraso pelo fim do teste, sem fatura vencida: só pagar (ou a equipe) tira.
    const noPrazo = dia(30)
    const vencida = dia(-15)
    await redeNoPro()
    await fatura(noPrazo, 'PENDING')
    await situacao('past_due', { em_atraso_desde: vencida })
    const { data, error } = await db().rpc('assinatura_aplicar_cobranca', {
      p_payment: { ...cobrancaDoAsaas(noPrazo, 'PENDING'), deleted: true }, p_evento: 'PAYMENT_DELETED',
    })
    expect(error).toBeNull()
    expect((data as { depois: string }).depois).toBe('past_due')

    // A exclusão da própria fatura vencida (a dívida apagada) segue reativando.
    await fatura(vencida, 'OVERDUE')
    const apagada = await db().rpc('assinatura_aplicar_cobranca', {
      p_payment: { ...cobrancaDoAsaas(vencida, 'OVERDUE'), deleted: true }, p_evento: 'PAYMENT_DELETED',
    })
    expect(apagada.error).toBeNull()
    expect((apagada.data as { depois: string }).depois).toBe('active')
  })

  test('fatura PENDING com vencimento passado conta como em atraso e recusa o pedido', async () => {
    await redeNoPro()
    await fatura('2026-12-10', 'PENDING')
    await situacao('active')
    const s = await simular({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(s.recusa).toBe('Pague a fatura em aberto antes de mudar a assinatura.')
    const { error } = await db().rpc('assinatura_rede_pedir', { p_tenant: outra.tenantId, p_pedido: { acao: 'plano', plano_id: escala }, p_hoje: '2026-12-16' })
    expect(error?.message).toBe('Pague a fatura em aberto antes de mudar a assinatura.')
    expect((await linha()).plan_id).toBe(pro)
  })

  test('pedido sem chave e plano que não é uuid são recusas limpas', async () => {
    await redeNoPro()
    await situacao('active')
    const semChave = await simular({ acao: 'adicional', quantidade: 1 }, '2026-12-16')
    expect(semChave.recusa).toBe('Pedido inválido.')
    const naoUuid = await simular({ acao: 'plano', plano_id: 'xyz' }, '2026-12-16')
    expect(naoUuid.recusa).toBe('Esse plano não está disponível.')
  })

  test('contratar um adicional no mês pago é subida com proporcional', async () => {
    await redeNoZap(0)
    const s = await simular({ acao: 'adicional', chave: 'whatsapp', quantidade: 1 }, '2026-12-16')
    expect(s.tipo).toBe('sobe')
    expect(s.total_novo).toBe(25000)
    // floor(5000 × 16 ÷ 31)
    expect(s.proporcional_centavos).toBe(2580)
    const r = await pedir({ acao: 'adicional', chave: 'whatsapp', quantidade: 1 }, '2026-12-16')
    expect(r.tipo).toBe('sobe')
    expect(r.asaas).toBe('levar_valor')
    expect(r.proporcional?.valor_centavos).toBe(2580)
    const l = await linha()
    expect(l.adicionais).toEqual({ whatsapp: { quantidade: 1, valor_centavos: 5000 } })
    expect(l.valor_total_centavos).toBe(25000)
    expect(l.proporcional_pendente?.valor_centavos).toBe(2580)
  })

  test('um agendado só de adicionais muda o valor_proximo e se aplica no fim do ciclo', async () => {
    await redeNoZap(2)
    const r = await pedir({ acao: 'adicional', chave: 'whatsapp', quantidade: 1 }, '2026-12-16')
    expect(r.tipo).toBe('desce')
    const l = await linha()
    expect(l.adicionais).toEqual({ whatsapp: { quantidade: 2, valor_centavos: 5000 } })
    expect(l.valor_total_centavos).toBe(30000)
    expect(l.valor_proximo_centavos).toBe(25000)
    expect(l.agendado).toMatchObject({ adicionais: { whatsapp: { quantidade: 1, valor_centavos: 5000 } } })
    expect(await aplicarAgendadas('2027-01-01T03:00:00Z')).toHaveLength(1)
    const depois = await linha()
    expect(depois.adicionais).toEqual({ whatsapp: { quantidade: 1, valor_centavos: 5000 } })
    expect(depois.plan_id).toBe(zap)
    expect(depois.valor_total_centavos).toBe(25000)
    expect(depois.agendado).toBeNull()
  })

  test('com a descida de conexão agendada, ligar um número até o limite de agora é aceito', async () => {
    // Até a data, a rede segue com o que pagou (o desenho: "segue com o que tinha até lá").
    await desligarNumeros()
    await redeNoZap(2)   // 1 do plano + 2 = 3 números; a descida para 1 deixará 2
    expect((await pedir({ acao: 'adicional', chave: 'whatsapp', quantidade: 1 }, '2026-12-16')).tipo).toBe('desce')
    expect(await ligarNumeros(3)).toEqual([])
    await desligarNumeros()
  })

  test('no cron, com números além da descida, a conexão fica, o valor próximo volta a subir e a linha traz o erro', async () => {
    await desligarNumeros()
    await redeNoZap(2)
    expect((await pedir({ acao: 'adicional', chave: 'whatsapp', quantidade: 1 }, '2026-12-16')).tipo).toBe('desce')
    expect((await linha()).valor_proximo_centavos).toBe(25000)
    expect(await ligarNumeros(3)).toEqual([])
    const aplicadas = await aplicarAgendadas('2027-01-01T03:00:00Z')
    expect(aplicadas).toEqual([{
      tenant_id: outra.tenantId, de: 'active', para: 'active',
      erro: 'A redução das conexões de WhatsApp não foi aplicada: há 3 números ligados.',
    }])
    const l = await linha()
    expect(l.adicionais).toEqual({ whatsapp: { quantidade: 2, valor_centavos: 5000 } })
    expect(l.valor_total_centavos).toBe(30000)
    expect(l.valor_proximo_centavos).toBe(30000)
    expect(l.agendado).toBeNull()
    await desligarNumeros()
  })

  test('total abaixo de R$ 5,00 é recusado na simulação, e o cron devolve o erro da rede que estoura', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    const s = await simular({ acao: 'plano', plano_id: mini }, '2026-12-16')
    expect(s.recusa).toBe('A mensalidade ficaria em R$ 3,00, abaixo do mínimo de R$ 5,00 que o Asaas cobra. Use cortesia (R$ 0,00) ou um desconto menor.')

    // Um agendado que estoura o mínimo ao aplicar: a falha volta numa linha, e o agendado fica.
    expect((await db().from('tenant_subscriptions').update({
      agendado: { plan_id: mini, valor_centavos: 300, origem: 'rede' }, agendado_vale_em: '2027-01-01T03:00:00Z',
    }).eq('tenant_id', outra.tenantId)).error).toBeNull()
    const aplicadas = await aplicarAgendadas('2027-01-01T03:00:00Z')
    expect(aplicadas).toHaveLength(1)
    expect(aplicadas[0]!.para).toBeNull()
    expect(aplicadas[0]!.erro).toMatch(/abaixo do mínimo/)
    expect((await linha()).agendado).not.toBeNull()
    expect((await db().from('tenant_subscriptions').update({ agendado: null, agendado_vale_em: null }).eq('tenant_id', outra.tenantId)).error).toBeNull()
  })

  test('a decisão usa o dia do pedido, não o relógio', async () => {
    // Um ciclo e um teste que, pelo relógio, já acabaram; pelo dia do pedido, não.
    await redeNoPro()
    await fatura('2026-10-01', 'RECEIVED')
    await situacao('active')
    const r = await pedir({ acao: 'cancelar', motivo: 'x' }, '2026-10-15')
    expect(r.depois).toBe('active')
    expect(new Date((await linha()).agendado_vale_em!).toISOString()).toBe('2026-11-01T03:00:00.000Z')

    const b = db()
    expect((await b.from('subscription_invoices').delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
    expect((await b.from('tenant_subscriptions').delete().eq('tenant_id', outra.tenantId)).error).toBeNull()
    await situacao('trial', { trial_ends_at: '2026-10-20T23:59:59-03:00' })
    const escolha = await simular({ acao: 'plano', plano_id: pro }, '2026-10-10')
    expect(escolha.tipo).toBe('escolha')
    expect(new Date(escolha.vale_em!).toISOString()).toBe(new Date('2026-10-20T23:59:59-03:00').toISOString())
  })
})

/*
 * A revisão final (09/12): o que a gravação ainda deixava passar. Cada caso é
 * um achado da revisão (o relatório está em
 * .superpowers/sdd/2026-12-09-assinatura-pela-rede/final-fix-report.md).
 */
test.describe.serial('o banco: a revisão final', () => {
  let zapMais = ''      // 30000, o mesmo retrato do Zap (oferece a conexão adicional)
  let umZap = ''        // 10000, 1 número de WhatsApp
  let semUnidade = ''   // 10000, nenhuma unidade
  let semMembro = ''    // 10000, nenhum membro

  test.beforeAll(async () => {
    zapMais = await plano('Zap mais', 30000, RECURSOS_ZAP)
    umZap = await plano('Um zap', 10000, { funcionalidades: ['agenda', 'inbox'], limites: { unidades: null, membros: null, whatsapp: 1 } })
    semUnidade = await plano('Sem unidade', 10000, { funcionalidades: ['agenda'], limites: { unidades: 0, membros: null, whatsapp: null } })
    semMembro = await plano('Sem membro', 10000, { funcionalidades: ['agenda'], limites: { unidades: null, membros: 0, whatsapp: null } })
  })

  test('subir sem assinatura no Asaas, com o mês pago, cria a assinatura no fim do ciclo e cobra só a diferença', async () => {
    await redeNoPro({ cobranca: 'sem_cobranca', asaas_subscription_id: null })
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active', { trial_ends_at: '2026-11-01T23:59:59-03:00' })
    const r = await pedir({ acao: 'plano', plano_id: escala }, '2026-12-16')
    expect(r.tipo).toBe('sobe')
    expect(r.asaas).toBe('criar_assinatura')
    // O mês pago vai até 01/01: a primeira fatura da assinatura nova vence lá, não hoje.
    expect(r.vencimento).toBe('2027-01-01')
    // Os 16 dias que faltam já pagos a 20000: só a diferença deles.
    expect(r.proporcional?.valor_centavos).toBe(5161)
  })

  test('descer sem assinatura no Asaas, com o mês pago, também cria a assinatura no fim do ciclo', async () => {
    await redeNoPro({ cobranca: 'sem_cobranca', asaas_subscription_id: null })
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active', { trial_ends_at: '2026-11-01T23:59:59-03:00' })
    const r = await pedir({ acao: 'plano', plano_id: essencial }, '2026-12-16')
    expect(r.tipo).toBe('desce')
    expect(r.asaas).toBe('criar_assinatura')
    expect(r.vencimento).toBe('2027-01-01')
    expect((await linha()).valor_proximo_centavos).toBe(10000)
  })

  // R120-3 e R122-2 (o Heitor, 17/12): membros e números, "Igual às unidades: a Admin escolhe
  // quais ficam", e a descida guarda a escolha até valer ("Quando o plano menor começa a valer,
  // no próximo ciclo"). Era recusado com "Desative um número antes de trocar de plano."
  test('trocar para um plano com menos números de WhatsApp do que os ligados pede a escolha do que fica', async () => {
    await desligarNumeros()
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    expect(await ligarNumeros(2)).toEqual([])
    const s = await simular({ acao: 'plano', plano_id: umZap }, '2026-12-16') as Simulacao & { excede?: unknown }
    expect(s.recusa).toBe('Escolha o que fica no plano.')
    expect(s.excede).toEqual({ whatsapp: { ativos: 2, limite: 1 } })
    const { error } = await db().rpc('assinatura_rede_pedir', { p_tenant: outra.tenantId, p_pedido: { acao: 'plano', plano_id: umZap }, p_hoje: '2026-12-16' })
    expect(error?.message).toBe('Escolha o que fica no plano.')
    expect((await linha()).agendado).toBeNull()
    // Com a escolha que faz caber, a descida se agenda e guarda a escolha; nada se desativa antes.
    const { data: numeros } = await db().from('whatsapp_numbers').select('id').eq('tenant_id', outra.tenantId).order('label')
    const escolha = { saem: { unidades: [], membros: [], whatsapp: [numeros![0]!.id] } }
    const r = await pedir({ acao: 'plano', plano_id: umZap, escolha }, '2026-12-16')
    expect(r.tipo).toBe('desce')
    expect((await linha()).agendado?.escolha).toEqual(escolha)
    const { count } = await db().from('whatsapp_numbers').select('id', { count: 'exact', head: true }).eq('tenant_id', outra.tenantId).eq('is_active', true)
    expect(count).toBe(2)
    await desligarNumeros()
  })

  // R111-7 e R120-3 (o Heitor, 17/12): "precisa escolher qual manter". Era a recusa com "Desative
  // uma unidade (um membro) antes de trocar de plano."
  test('trocar para um plano com menos unidades ou membros do que os ativos pede a escolha do que fica', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    const { count: unidades } = await db().from('branches').select('id', { count: 'exact', head: true }).eq('tenant_id', outra.tenantId).eq('is_active', true)
    const { count: membros } = await db().from('users').select('id', { count: 'exact', head: true }).eq('tenant_id', outra.tenantId).eq('is_active', true)
    expect(unidades).toBe(1)
    expect(membros).toBe(1)
    const u = await simular({ acao: 'plano', plano_id: semUnidade }, '2026-12-16') as Simulacao & { excede?: unknown }
    expect(u.recusa).toBe('Escolha o que fica no plano.')
    expect(u.excede).toEqual({ unidades: { ativos: 1, limite: 0 } })
    const m = await simular({ acao: 'plano', plano_id: semMembro }, '2026-12-16') as Simulacao & { excede?: unknown }
    expect(m.recusa).toBe('Escolha o que fica no plano.')
    expect(m.excede).toEqual({ membros: { ativos: 1, limite: 0 } })
  })

  test('no teste, escolher um plano não dá a recusa falsa pelos adicionais que o sistema deu', async () => {
    await redeNoPro({
      plan_id: zap, recursos: RECURSOS_ZAP, adicionais: { whatsapp: { quantidade: 1, valor_centavos: 5000 } },
      cobranca: 'sem_cobranca', asaas_subscription_id: null,
    })
    await situacao('trial', { trial_ends_at: '2026-12-20T23:59:59-03:00' })
    // O teste segue com tudo e o escolhido começa limpo: o total é o do plano.
    const s = await simular({ acao: 'plano', plano_id: zapMais }, '2026-12-16')
    expect(s.tipo).toBe('escolha')
    expect(s.total_novo).toBe(30000)
    const { data, error } = await db().rpc('assinatura_rede_pedir', { p_tenant: outra.tenantId, p_pedido: { acao: 'plano', plano_id: zapMais }, p_hoje: '2026-12-16' })
    expect(error).toBeNull()
    expect((data as Pedido).tipo).toBe('escolha')
    const l = await linha()
    expect(l.plan_id).toBe(zapMais)
    expect(l.adicionais).toEqual({})
    expect(l.valor_total_centavos).toBe(30000)
  })

  test('cancelar com a troca agendada diz que ela deixa de valer', async () => {
    await redeNoPro()
    await fatura('2026-12-01', 'RECEIVED')
    await situacao('active')
    expect((await pedir({ acao: 'plano', plano_id: essencial }, '2026-12-16')).tipo).toBe('desce')
    const s = await simular({ acao: 'cancelar' }, '2026-12-16')
    expect(s.perde).toEqual([`A troca agendada para o [e2e] Essencial ${marca} deixa de valer.`])
  })

  test('o pagamento da fatura proporcional a tira de pendente; a criação dela não', async () => {
    const chave = '00000000-0000-4000-8000-0000000000aa'
    const pagamento = `pay_prop_pago_${marca}`
    await redeNoPro({
      asaas_customer_id: `cus_${marca}`,
      proporcional_pendente: { chave, valor_centavos: 5161, descricao: 'x', asaas_payment_id: pagamento, invoice_url: 'https://asaas.invalid/i/x' },
    })
    await situacao('active')
    const avulsa = { id: pagamento, customer: `cus_${marca}`, subscription: null, externalReference: chave, value: 51.61, dueDate: dia(0) }
    const criada = await db().rpc('assinatura_aplicar_cobranca', { p_payment: { ...avulsa, status: 'PENDING' }, p_evento: 'PAYMENT_CREATED' })
    expect(criada.error).toBeNull()
    expect((await linha()).proporcional_pendente?.asaas_payment_id).toBe(pagamento)
    const paga = await db().rpc('assinatura_aplicar_cobranca', { p_payment: { ...avulsa, status: 'RECEIVED', paymentDate: dia(0) }, p_evento: 'PAYMENT_RECEIVED' })
    expect(paga.error).toBeNull()
    expect((await linha()).proporcional_pendente).toBeNull()
  })
})
