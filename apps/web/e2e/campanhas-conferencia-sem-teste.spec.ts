import { test, expect, type APIRequestContext } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { expirarRede } from './apoio/copilot'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'

/**
 * Conferência das regras sem teste (17/12), campanhas, pelo cron de verdade
 * (`/api/cron/notification-campaigns`):
 *  - EV-12: com a rede bloqueada, a campanha agendada vencida não sai e não é
 *    dada como concluída; desbloqueada, sai e conclui;
 *  - CP-05: duas passagens do envio ao mesmo tempo mandam uma vez por
 *    campanha, cliente e dia;
 *  - QM-04: fora do plano, a campanha agendada não sai por trás.
 *
 * Redes `[e2e]` próprias, mas o cron passa por todas: compartilhado. Os
 * aparelhos são inscrições de push com endpoint `.invalido` (nada sai da
 * máquina): contam como "com aparelho" no total enviado.
 */
test.setTimeout(240_000)

const marca = Date.now().toString(36)
const db = () => banco()
const redes: OutraRede[] = []
let planoBase = ''

async function cron(request: APIRequestContext) {
  const r = await request.get('/api/cron/notification-campaigns', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
  expect(r.status()).toBe(200)
  return r.json() as Promise<{ results: { id: string; sent: number; skipped: boolean }[] }>
}

async function campanhaVencida(rede: OutraRede, rotulo: string): Promise<string> {
  const { data, error } = await db().from('notification_campaigns').insert({
    tenant_id: rede.tenantId, name: `${PREFIXO} ${rotulo} ${marca}`, status: 'ACTIVE', type: 'SCHEDULED',
    title: 'Oi, {{first_name}}', body: `${PREFIXO} ${rotulo} ${marca}`, notification_type: 'promotion',
    audience_rules: {}, scheduled_at: new Date(Date.now() - 10 * 60_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error, error?.message).toBeNull()
  return data!.id
}

async function comAparelho(clientId: string) {
  const { error } = await db().from('web_push_subscriptions').insert({
    client_id: clientId, endpoint: `https://push.e2e.invalido/${clientId}`, keys: { p256dh: 'e2e', auth: 'e2e' },
  })
  expect(error, error?.message).toBeNull()
}

const avisos = async (campanha: string) => ((await db().from('client_notifications').select('client_id')
  .eq('data->>campaign_id', campanha)).data ?? []).map(n => n.client_id as string)
const situacao = async (campanha: string) => (await db().from('notification_campaigns')
  .select('status, last_run_at, total_sent').eq('id', campanha)
  .single<{ status: string; last_run_at: string | null; total_sent: number }>()).data!

async function novaRede(rotulo: string) {
  const r = await criarOutraRede(`${rotulo}${marca}`)
  redes.push(r)
  return r
}

test.afterAll(async () => {
  const falhas: string[] = []
  for (const r of redes) {
    const { data: fichas } = await db().from('clients').select('id').eq('tenant_id', r.tenantId)
    const ids = (fichas ?? []).map(f => f.id as string)
    if (ids.length) {
      for (const t of ['web_push_subscriptions', 'client_notifications'] as const) {
        const { error } = await db().from(t).delete().in('client_id', ids)
        if (error) falhas.push(`${t}: ${error.message}`)
      }
    }
    const { data: camps } = await db().from('notification_campaigns').select('id').eq('tenant_id', r.tenantId)
    const cids = (camps ?? []).map(c => c.id as string)
    if (cids.length) {
      const { error } = await db().from('campaign_dispatches').delete().in('campaign_id', cids)
      if (error) falhas.push(`disparos: ${error.message}`)
    }
    const { error: eC } = await db().from('notification_campaigns').delete().eq('tenant_id', r.tenantId)
    if (eC) falhas.push(`campanhas: ${eC.message}`)
    const { error: eS } = await db().from('tenant_subscriptions').delete().eq('tenant_id', r.tenantId)
    if (eS) falhas.push(`assinatura: ${eS.message}`)
    await r.limpar()
  }
  if (planoBase) {
    const { error } = await db().from('platform_plans').delete().eq('id', planoBase)
    if (error) falhas.push(`plano: ${error.message}`)
  }
  expect(falhas).toEqual([])
})

test('EV-12: com a rede bloqueada a campanha agendada não sai nem se conclui; desbloqueada, sai', async ({ request }) => {
  test.skip(!process.env.CRON_SECRET, 'CRON_SECRET não está no ambiente')
  const rede = await novaRede('ev12')
  const ficha = await rede.criarCliente('Cliente EV12')
  const campanha = await campanhaVencida(rede, 'Bloqueada')

  expect((await db().from('tenants').update({ plan_status: 'suspended' }).eq('id', rede.tenantId)).error).toBeNull()
  await expirarRede(rede.tenantId)
  await cron(request)
  expect(await avisos(campanha), 'com a rede bloqueada, nada sai').toEqual([])
  const parada = await situacao(campanha)
  expect(parada.status, 'a campanha não é dada como concluída').toBe('ACTIVE')
  expect(parada.last_run_at).toBeNull()
  expect(((await db().from('campaign_dispatches').select('id').eq('campaign_id', campanha)).data ?? [])).toHaveLength(0)

  // Desbloqueada: a próxima passagem manda e conclui.
  expect((await db().from('tenants').update({ plan_status: 'active' }).eq('id', rede.tenantId)).error).toBeNull()
  await expirarRede(rede.tenantId)
  await cron(request)
  expect(await avisos(campanha)).toEqual([ficha])
  expect((await situacao(campanha)).status).toBe('COMPLETED')
})

test('CP-05: duas passagens ao mesmo tempo mandam uma vez por campanha, cliente e dia', async ({ request }) => {
  test.skip(!process.env.CRON_SECRET, 'CRON_SECRET não está no ambiente')
  const rede = await novaRede('cp05')
  const fichas = [await rede.criarCliente('Cliente CP05 A'), await rede.criarCliente('Cliente CP05 B'), await rede.criarCliente('Cliente CP05 C')]
  for (const f of fichas) await comAparelho(f)
  const campanha = await campanhaVencida(rede, 'Concorrente')

  const [a, b] = await Promise.all([cron(request), cron(request)])

  const recebidas = await avisos(campanha)
  expect([...recebidas].sort(), 'um aviso por cliente').toEqual([...fichas].sort())
  const { data: disparos } = await db().from('campaign_dispatches').select('client_id, dia').eq('campaign_id', campanha)
  const chaves = (disparos ?? []).map(d => `${d.client_id}|${d.dia}`)
  expect(chaves, 'um disparo por cliente e dia').toHaveLength(fichas.length)
  expect(new Set(chaves).size).toBe(fichas.length)
  expect((await situacao(campanha)).status).toBe('COMPLETED')

  // Fora da regra (só anotado): o total enviado com duas passagens.
  const desta = (j: { results: { id: string; sent: number; skipped: boolean }[] }) => j.results.find(x => x.id === campanha) ?? null
  const fim = await situacao(campanha)
  const nota = `total_sent=${fim.total_sent} (esperado ${fichas.length}); passagem A=${JSON.stringify(desta(a))}; B=${JSON.stringify(desta(b))}`
  test.info().annotations.push({ type: 'fora da regra', description: nota })
  console.log(`[CP-05] ${nota}`)
})

test('QM-04: fora do plano, a campanha agendada não sai; com ela no plano, sai', async ({ request }) => {
  test.skip(!process.env.CRON_SECRET, 'CRON_SECRET não está no ambiente')
  const rede = await novaRede('qm04c')
  const ficha = await rede.criarCliente('Cliente QM04')
  const { data: base, error: eBase } = await db().from('platform_plans')
    .insert({ nome: `${PREFIXO} Plano base campanhas ${marca}`, valor_centavos: 0 }).select('id').single<{ id: string }>()
  expect(eBase).toBeNull()
  planoBase = base!.id
  const definir = async (funcionalidades: string[] | null) => {
    const recursos = funcionalidades ? { funcionalidades, limites: { unidades: null, membros: null, whatsapp: null } } : null
    expect((await db().from('tenant_subscriptions').upsert(
      { tenant_id: rede.tenantId, plan_id: planoBase, valor_centavos: 0, recursos }, { onConflict: 'tenant_id' })).error).toBeNull()
    await expirarRede(rede.tenantId)
  }
  const campanha = await campanhaVencida(rede, 'Fora do plano')

  await definir(FUNCIONALIDADES.map(f => f.chave).filter(c => c !== 'campanhas'))
  await cron(request)
  expect(await avisos(campanha), 'fora do plano, nada sai').toEqual([])
  expect((await situacao(campanha)).status).toBe('ACTIVE')

  // Controle: com as campanhas no plano (sem retrato = tudo), sai.
  await definir(null)
  await cron(request)
  expect(await avisos(campanha)).toEqual([ficha])
  expect((await situacao(campanha)).status).toBe('COMPLETED')
})
