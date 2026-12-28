import { test, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'

/**
 * A fila dos e-mails do teste grátis (o Heitor, 27/12: "uma sequencia de emails
 * para ser enviada, um por dia, para quem tiver no periodo de teste"). O banco
 * diz quem está na vez e reserva cada envio: dois agendamentos juntos não mandam
 * o mesmo e-mail duas vezes.
 */
test.describe.configure({ mode: 'serial' })
test.setTimeout(120_000)
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let dona: MembroDeTeste
let authId = ''

const emDias = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString()
const naFila = async () => {
  const { data, error } = await db().rpc('emails_do_teste_fila')
  expect(error).toBeNull()
  return (data as { tenant_id: string; auth_id: string; tem_unidade: boolean; ultimo_numero: number }[]).find(r => r.tenant_id === rede.tenantId)
}
const reservar = async (numero: number, teto = 100_000) => {
  const { data, error } = await db().rpc('emails_do_teste_reservar', { p_tenant: rede.tenantId, p_numero: numero, p_teto: teto })
  expect(error).toBeNull()
  return data as boolean
}
const situacaoDaRede = async (campos: Record<string, unknown>) =>
  expect((await db().from('tenants').update(campos).eq('id', rede.tenantId)).error).toBeNull()

test.beforeAll(async () => {
  test.setTimeout(300_000) // abrir a sessão pode esperar o limite do Auth
  rede = await criarOutraRede(`emt${marca}`)
  dona = await criarMembro(`emt${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  authId = (await db().from('users').select('auth_id').eq('id', dona.userId).single<{ auth_id: string }>()).data!.auth_id
  await situacaoDaRede({ plan_status: 'trial', is_active: true, trial_ends_at: emDias(5) })
})
test.afterAll(async () => {
  await db().from('platform_emails_saidas').delete().eq('auth_id', authId)
  await db().from('platform_audit_log').delete().eq('tenant_id', rede.tenantId)
  await dona?.limpar(); await rede?.limpar()
})

test('a sessão não lê, não grava e não executa nada disto', async () => {
  const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${dona.accessToken}` } },
  })
  for (const [tabela, linha] of [
    ['platform_emails_do_teste', { tenant_id: rede.tenantId, numero: 1 }], ['platform_emails_saidas', { auth_id: authId }],
    ['platform_emails_textos', { numero: 7, conteudo: {} }],
  ] as const) {
    expect((await s.from(tabela).select('*')).data ?? []).toEqual([])
    expect((await s.from(tabela).insert(linha)).error, tabela).not.toBeNull()
  }
  expect((await s.rpc('emails_do_teste_fila')).error).not.toBeNull()
  expect((await s.rpc('emails_do_teste_reservar', { p_tenant: rede.tenantId, p_numero: 1, p_teto: 60 })).error).not.toBeNull()
})

test('a rede em teste entra na fila com quem criou a conta; duas reservas juntas dão uma só', async () => {
  expect(await naFila()).toMatchObject({ auth_id: authId, tem_unidade: true, ultimo_numero: 0 })
  expect((await Promise.all([reservar(1), reservar(1), reservar(1)])).filter(Boolean)).toHaveLength(1)
})

test('o que falhou se reserva de novo; o que está saindo, só depois de 15 minutos; o enviado, nunca', async () => {
  const mudar = async (campos: Record<string, unknown>) => expect((await db().from('platform_emails_do_teste').update(campos)
    .eq('tenant_id', rede.tenantId).eq('numero', 1)).error).toBeNull()
  expect(await reservar(1)).toBe(false)
  await mudar({ reservado_em: new Date(Date.now() - 16 * 60_000).toISOString() })
  expect(await reservar(1)).toBe(true)
  await mudar({ situacao: 'falhou' })
  expect(await reservar(1)).toBe(true)
  await mudar({ situacao: 'enviado', enviado_em: new Date().toISOString() })
  expect(await reservar(1)).toBe(false)
  expect(await naFila()).toMatchObject({ ultimo_numero: 1 })
})

test('o teto do dia recusa', async () => {
  expect(await reservar(2, 0)).toBe(false)
  expect((await db().from('platform_emails_do_teste').select('numero').eq('tenant_id', rede.tenantId).eq('numero', 2)).data).toEqual([])
})

test('assinou, foi desligada, venceu, nasceu pelo "Nova rede" ou saiu da lista: fora da fila e sem reserva', async () => {
  const fora = async (motivo: string) => {
    expect(await naFila(), motivo).toBeUndefined()
    expect(await reservar(2), motivo).toBe(false)
  }
  await situacaoDaRede({ plan_status: 'active' }); await fora('assinou')
  // Quem assina durante o teste segue em 'trial' até a primeira fatura.
  expect((await db().from('tenant_subscriptions').upsert({ tenant_id: rede.tenantId, valor_centavos: 19900, cobranca: 'ativa' })).error).toBeNull()
  await situacaoDaRede({ plan_status: 'trial' }); await fora('assinou no teste')
  await db().from('tenant_subscriptions').update({ cobranca: 'sem_cobranca' }).eq('tenant_id', rede.tenantId)
  await situacaoDaRede({ plan_status: 'trial', is_active: false }); await fora('desligada')
  await situacaoDaRede({ is_active: true, trial_ends_at: emDias(-1) }); await fora('venceu')
  await situacaoDaRede({ trial_ends_at: emDias(5) })
  expect((await db().from('platform_emails_saidas').insert({ auth_id: authId })).error).toBeNull()
  await fora('saiu da lista')
  await db().from('platform_emails_saidas').delete().eq('auth_id', authId)
  expect(await naFila(), 'controle: volta à fila').toBeDefined()
  expect((await db().from('platform_audit_log').insert({ tenant_id: rede.tenantId, kind: 'rede.criada', dados: {} })).error).toBeNull()
  await fora('nova rede')
})
