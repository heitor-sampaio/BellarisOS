import { test, expect } from '@playwright/test'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { apagarAgendamentos } from './apoio/limpeza'

/**
 * Conferência 2, etapa 9 (16/12/2026), PN-09 ("sem os injetáveis, … esse campo nas
 * fichas que já o têm fica só para ver"): no atendimento em aberto de uma rede cujo
 * plano não tem os injetáveis, o campo vazio da ficha oferecia "Novo planejamento" e
 * o mapa do planejamento abria com o salvar.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let profissional: MembroDeTeste
let planoBase = ''
let fichaId = ''
let atendimento = ''
let slug = ''
const MAPA = `[e2e] Toxina ${marca}`

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`pfp${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const plano = await db().from('platform_plans').insert({ nome: `[e2e] Sem injetáveis ${marca}`, valor_centavos: 0 }).select('id').single<{ id: string }>()
  expect(plano.error).toBeNull()
  planoBase = plano.data!.id
  const recursos = {
    funcionalidades: FUNCIONALIDADES.map(f => f.chave).filter(c => c !== 'injetaveis'),
    limites: { unidades: null, membros: null, whatsapp: null },
  }
  expect((await db().from('tenant_subscriptions').upsert(
    { tenant_id: rede.tenantId, plan_id: planoBase, valor_centavos: 0, recursos }, { onConflict: 'tenant_id' })).error).toBeNull()
  const ficha = await db().from('forms').insert({
    tenant_id: rede.tenantId, name: `Ficha ${marca}`, is_active: true, tipo: 'PROCEDIMENTO',
    schema: { rows: [
      { id: 'r1', fields: [{ id: 'regiao', type: 'text', label: 'Região tratada' }] },
      { id: 'r2', fields: [{ id: 'mapa', type: 'injectable_map', label: 'Planejador de injetáveis', options: ['Toxina botulínica'] }] },
    ] },
  }).select('id').single<{ id: string }>()
  expect(ficha.error).toBeNull()
  fichaId = ficha.data!.id
  expect((await db().from('procedures').update({ form_id: fichaId, price: 0 }).eq('id', rede.procedureId)).error).toBeNull()
  profissional = await criarMembro(`pfpp${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Profissional',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }, { modulo: 'medical_records', nivel: 'MANAGE' }],
  })
  expect((await db().from('users').update({ provides_services: true }).eq('id', profissional.userId)).error).toBeNull()
  const cliente = await rede.criarCliente('Com mapa')
  expect((await db().from('injectable_maps').insert({
    tenant_id: rede.tenantId, branch_id: rede.branchId, client_id: cliente, name: MAPA, view: 'rosto_f',
    points: [{ id: 'p1', x: 0.42, y: 0.28, product: 'Toxina botulínica', dose: 4, unit: 'UI', applied: null, view: 'rosto_f' }],
  })).error).toBeNull()
  const ag = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: profissional.userId,
    status: 'IN_PROGRESS', source: 'INTERNAL', duration_min: 30, price: 0,
    scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 20 * 60_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(ag.error).toBeNull()
  atendimento = ag.data!.id
})

test.afterAll(async () => {
  if (!rede) return
  await db().from('injectable_maps').delete().eq('tenant_id', rede.tenantId)
  if (atendimento) expect(await apagarAgendamentos([atendimento])).toEqual([])
  await db().from('procedures').update({ form_id: null }).eq('id', rede.procedureId)
  if (fichaId) await db().from('forms').delete().eq('id', fichaId)
  await profissional?.limpar()
  await db().from('tenant_subscriptions').delete().eq('tenant_id', rede.tenantId)
  await rede.limpar()
  if (planoBase) await db().from('platform_plans').delete().eq('id', planoBase)
})

test('sem os injetáveis no plano, o campo do planejador na ficha só mostra: sem "Novo planejamento" e sem salvar o mapa', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: profissional.estado })
  try {
    const p = await ctx.newPage()
    await p.goto(`/${slug}/agenda/${atendimento}`)
    const campo = p.locator('[data-campo="mapa"]')
    await expect(campo.getByText(MAPA)).toBeVisible()
    await expect(campo.getByRole('button', { name: 'Novo planejamento' })).toHaveCount(0)
    await campo.getByText(MAPA).click()
    await expect(campo.getByRole('heading', { name: MAPA })).toBeVisible()
    await expect(campo.getByRole('button', { name: /Salvar planejamento|Registrar aplicação/ })).toHaveCount(0)
  } finally { await ctx.close() }
})
