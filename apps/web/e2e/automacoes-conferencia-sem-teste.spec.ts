import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, type AtendenteDeTeste } from './apoio/plataforma'
import { chamarAcao } from './apoio/acao-direta'
import { apagarAgendamentos } from './apoio/limpeza'
import { autorizarPor, entrarComo, limparSuporteDaRede } from './apoio/suporte'
import { expirarRede } from './apoio/copilot'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'

/**
 * Conferência das regras sem teste (17/12), automações:
 *  - GT-06: o que o suporte grava na rede não dispara automação; o que a
 *    equipe faz no mesmo período dispara;
 *  - QM-06: na sessão de suporte o editor da automação ligada abre só para
 *    leitura (sem Salvar, sem Ligar, o nome desabilitado) e mostra "Desligar";
 *  - QM-04: fora do plano, a automação não roda por trás (o fato do banco
 *    passa pelo cron e não vira execução).
 *
 * Redes `[e2e]` próprias; chama o cron das automações (compartilhado).
 */
test.skip(!plataformaNoAr(), 'a sessão de suporte roda em apps próprios: só contra o build (playwright.build.config.ts)')
test.setTimeout(300_000)

const marca = Date.now().toString(36)
const db = () => banco()
const TITULO = `${PREFIXO} aviso conferência ${marca}`
const CRON = () => ({ authorization: `Bearer ${process.env.CRON_SECRET}` })

let outra: OutraRede | null = null
let alvo: MembroDeTeste | null = null
let atendente: AtendenteDeTeste | null = null
let clienteId = ''
let automacao = ''
const agendamentos: string[] = []
let sup: { ctx: BrowserContext; page: Page } | null = null

// QM-04: outra rede, com plano.
let redePlano: OutraRede | null = null
let autoPlano = ''
let planoBase = ''

function grafoDe(evento: string, alvoId: string) {
  return {
    nos: [
      { id: 'g1', tipo: 'gatilho.evento', pos: { x: 0, y: 0 }, config: { evento } },
      // A espera deixa a execução parada: nada sai, e a execução fica contada.
      { id: 'e1', tipo: 'espera.duracao', pos: { x: 260, y: 0 }, config: { quantidade: 1, unidade: 'dias' } },
      { id: 'a1', tipo: 'acao.notificar_equipe', pos: { x: 520, y: 0 },
        config: { alvo: 'usuario', alvoId, titulo: TITULO, corpo: 'conferência' } },
    ],
    ligacoes: [{ id: 'l1', de: 'g1', para: 'e1' }, { id: 'l2', de: 'e1', para: 'a1' }],
  }
}

async function agendamento(): Promise<string> {
  const { data, error } = await db().from('appointments').insert({
    branch_id: outra!.branchId, client_id: clienteId, procedure_id: outra!.procedureId,
    professional_id: outra!.professionalId, status: 'SCHEDULED', source: 'INTERNAL',
    scheduled_at: new Date(Date.now() + 48 * 3600_000 + agendamentos.length * 3600_000).toISOString(), duration_min: 30, price: 0,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  agendamentos.push(data!.id)
  return data!.id
}

const execucoes = async (automationId: string) =>
  ((await db().from('automation_runs').select('id, evento_id').eq('automation_id', automationId)).data ?? []) as { id: string; evento_id: string | null }[]

async function apagarAutomacao(id: string) {
  if (!id) return
  const ids = (await execucoes(id)).map(r => r.id)
  if (ids.length) await db().from('automation_run_steps').delete().in('run_id', ids)
  await db().from('automation_runs').delete().eq('automation_id', id)
  await db().from('automation_versions').delete().eq('automation_id', id)
  await db().from('automations').delete().eq('id', id)
}

test.beforeAll(async () => {
  test.setTimeout(600_000)
  outra = await criarOutraRede(`gt06${marca}`)
  // A Admin da rede: fora do suporte ela edita e liga a automação (o
  // controle do QM-06), e é ela quem autoriza o suporte.
  alvo = await criarMembro(`gtalvo${marca}`, {
    tenant: outra.tenantId, rotulo: 'Alvo', donoDaRede: true, permissoes: [],
  })
  atendente = await criarAtendente(`gt06${marca}`, { papel: 'SUPORTE' })
  clienteId = await outra.criarCliente('Paciente GT06')
  const { data, error } = await db().from('automations').insert({
    tenant_id: outra.tenantId, nome: `${PREFIXO} Confirmado ${marca}`, status: 'ATIVA',
    gatilhos: ['agendamento.confirmado'], grafo: grafoDe('agendamento.confirmado', alvo.userId),
  }).select('id').single<{ id: string }>()
  expect(error, error?.message).toBeNull()
  automacao = data!.id
})

test.afterAll(async () => {
  if (sup) await sup.ctx.close()
  const falhas: string[] = []
  if (outra) falhas.push(...await limparSuporteDaRede(outra.tenantId))
  await db().from('user_notifications').delete().eq('title', TITULO)
  await apagarAutomacao(automacao)
  await apagarAutomacao(autoPlano)
  await apagarAgendamentos(agendamentos)
  for (const r of [outra, redePlano]) if (r) await db().from('domain_events').delete().eq('tenant_id', r.tenantId)
  if (redePlano) {
    const { error } = await db().from('tenant_subscriptions').delete().eq('tenant_id', redePlano.tenantId)
    if (error) falhas.push(`assinatura: ${error.message}`)
  }
  if (planoBase) {
    const { error } = await db().from('platform_plans').delete().eq('id', planoBase)
    if (error) falhas.push(`plano: ${error.message}`)
  }
  if (alvo) {
    await db().from('user_notifications').delete().eq('user_id', alvo.userId)
    await alvo.limpar()
  }
  if (atendente) await atendente.limpar()
  if (outra) await outra.limpar()
  if (redePlano) await redePlano.limpar()
  expect(falhas).toEqual([])
})

test.describe.serial('na sessão de suporte', () => {
  test('GT-06: o que o suporte confirma não dispara a automação; o que a equipe confirma dispara', async ({ browser }) => {
    await autorizarPor(browser, alvo!.estado, alvo!.userId)
    sup = await entrarComo(browser, atendente!.estado, outra!.tenantId, `Alvo gtalvo${marca}`)

    const doSuporte = await agendamento()
    const r = await chamarAcao(sup.page, 'actions/appointments.ts', 'updateAppointmentStatus', '/admin/agenda',
      [doSuporte, 'CONFIRMED', 'x'])
    expect(r.status).toBe(200)
    // O fato fica registrado, com a marca da sessão de suporte.
    await expect.poll(async () => {
      const { data } = await db().from('domain_events').select('suporte_sessao_id')
        .eq('entidade_id', doSuporte).eq('nome', 'agendamento.confirmado')
      return (data ?? []).map(e => e.suporte_sessao_id as string | null)
    }, { timeout: 20_000 }).toEqual([expect.any(String)])

    // Controle: a própria Admin da rede confirma outro agendamento → dispara.
    const daEquipe = await agendamento()
    const ctx = await browser.newContext({ storageState: alvo!.estado })
    try {
      const p = await ctx.newPage()
      const r2 = await chamarAcao(p, 'actions/appointments.ts', 'updateAppointmentStatus', '/admin/agenda', [daEquipe, 'CONFIRMED', 'x'])
      expect(r2.status).toBe(200)
    } finally { await ctx.close() }
    const { data: evEquipe } = await db().from('domain_events').select('id')
      .eq('entidade_id', daEquipe).eq('nome', 'agendamento.confirmado').single<{ id: string }>()
    await expect.poll(async () => (await execucoes(automacao)).map(e => e.evento_id), {
      message: 'a confirmação da equipe cria a execução', timeout: 20_000,
    }).toContain(evEquipe!.id)

    // E nada do suporte, mesmo depois do despacho da equipe ter andado.
    const { data: evSup } = await db().from('domain_events').select('id')
      .eq('entidade_id', doSuporte).eq('nome', 'agendamento.confirmado').single<{ id: string }>()
    const runs = await execucoes(automacao)
    expect(runs.map(e => e.evento_id), 'o fato do suporte não vira execução').not.toContain(evSup!.id)
    expect(runs).toHaveLength(1)
  })

  test('QM-06: o editor da automação ligada abre só para leitura, com "Desligar"', async ({ browser }) => {
    const p = sup!.page
    await p.goto(`/admin/automacoes/${automacao}`)
    await expect(p.locator('[data-suporte-so-pausa]')).toBeVisible()
    await expect(p.locator('[data-suporte-so-pausa]')).toHaveText(/Desligar/)
    await expect(p.getByRole('button', { name: 'Salvar' })).toHaveCount(0)
    await expect(p.getByRole('button', { name: 'Ligar', exact: true })).toHaveCount(0)
    await expect(p.getByLabel('Nome da automação')).toBeDisabled()

    // Controle: a própria Admin, fora do suporte, tem o Salvar e o nome editável.
    const ctx = await browser.newContext({ storageState: alvo!.estado })
    try {
      const q = await ctx.newPage()
      await q.goto(`/admin/automacoes/${automacao}`)
      await expect(q.getByRole('button', { name: 'Salvar' })).toBeVisible()
      await expect(q.getByLabel('Nome da automação')).toBeEnabled()
      await expect(q.locator('[data-suporte-so-pausa]')).toHaveCount(0)
    } finally { await ctx.close() }
  })
})

test('QM-04: fora do plano, a automação não roda por trás (o fato do banco não vira execução)', async ({ request }) => {
  redePlano = await criarOutraRede(`qm04${marca}`)
  const { data: base, error: eBase } = await db().from('platform_plans')
    .insert({ nome: `${PREFIXO} Plano base qm04 ${marca}`, valor_centavos: 0 }).select('id').single<{ id: string }>()
  expect(eBase).toBeNull()
  planoBase = base!.id
  const definir = async (funcionalidades: string[] | null) => {
    const recursos = funcionalidades ? { funcionalidades, limites: { unidades: null, membros: null, whatsapp: null } } : null
    expect((await db().from('tenant_subscriptions').upsert(
      { tenant_id: redePlano!.tenantId, plan_id: planoBase, valor_centavos: 0, recursos }, { onConflict: 'tenant_id' })).error).toBeNull()
    await expirarRede(redePlano!.tenantId)
  }
  const { data: auto, error } = await db().from('automations').insert({
    tenant_id: redePlano.tenantId, nome: `${PREFIXO} Pagamento qm04 ${marca}`, status: 'ATIVA',
    gatilhos: ['pagamento.recebido'], grafo: grafoDe('pagamento.recebido', redePlano.professionalId),
  }).select('id').single<{ id: string }>()
  expect(error, error?.message).toBeNull()
  autoPlano = auto!.id
  const fato = async () => {
    const { data, error: e } = await db().from('domain_events').insert({
      tenant_id: redePlano!.tenantId, branch_id: redePlano!.branchId, nome: 'pagamento.recebido', entidade: 'pagamento',
      dados: { valor: 150, metodo: 'PIX' }, origem: 'banco', ator_tipo: 'sistema',
    }).select('id').single<{ id: string }>()
    expect(e, e?.message).toBeNull()
    return data!.id
  }

  await definir(FUNCIONALIDADES.map(f => f.chave).filter(c => c !== 'automacoes'))
  const foraDoPlano = await fato()
  expect((await request.get('/api/cron/automacoes', { headers: CRON() })).ok()).toBe(true)
  // O cron passou pelo fato (despachou), e ele não virou execução.
  const { data: marcado } = await db().from('domain_events').select('despachado_em').eq('id', foraDoPlano).single<{ despachado_em: string | null }>()
  expect(marcado?.despachado_em, 'o cron passou pelo fato').not.toBeNull()
  expect((await execucoes(autoPlano)).map(e => e.evento_id), 'fora do plano, não roda').not.toContain(foraDoPlano)

  // Controle: com as automações no plano (sem retrato = tudo), o mesmo fato roda.
  await definir(null)
  const noPlano = await fato()
  expect((await request.get('/api/cron/automacoes', { headers: CRON() })).ok()).toBe(true)
  await expect.poll(async () => (await execucoes(autoPlano)).map(e => e.evento_id), { timeout: 20_000 }).toContain(noPlano)
  expect(await execucoes(autoPlano)).toHaveLength(1)
})
