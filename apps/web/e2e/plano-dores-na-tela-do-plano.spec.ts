import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { responderAnamnese } from './apoio/anamnese'
import { chamarAcao } from './apoio/acao-direta'

/**
 * R114-4 + R124 (o Heitor, 18/12: "Também edita, para quem tem Atendimento e
 * Prontuário em Gerenciar, gravando como correção no histórico do registro").
 * O "Aceitar plano" do plano que veio de uma avaliação pedia "Registre as
 * dores/queixas do cliente antes de enviar.", e a tela do plano não tinha o
 * campo. Agora tem: quem tem os dois em Gerenciar edita ali (na avaliação
 * aberta, grava no registro; na concluída, é a correção, com a versão de
 * antes), quem só vê lê, e a action recusa a quem não pode.
 * Numa rede [e2e] própria.
 */

const marca = `dp${Date.now().toString(36)}`
const db = () => banco()
const RECUSA = 'Editar as dores pede o Atendimento e o Prontuário em Gerenciar.'
let rede: OutraRede
let slug = ''
let edita: MembroDeTeste
let soVe: MembroDeTeste
let semProntuario: MembroDeTeste
let nomeDeQuemEdita = ''

test.use({ storageState: { cookies: [], origins: [] } })

async function como(browser: Browser, quem: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

/** Uma avaliação na situação pedida, com o plano dela em rascunho (com a observação e uma sessão). */
async function avaliacaoComPlano(nome: string, status: 'IN_PROGRESS' | 'COMPLETED', registro?: { notes?: string; queixas?: string }) {
  const cliente = await rede.criarCliente(nome)
  await responderAnamnese(cliente, rede.tenantId)
  const agora = new Date().toISOString()
  const a = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: edita.userId,
    scheduled_at: agora, duration_min: 30, price: 0, status, source: 'INTERNAL',
    ...(status === 'COMPLETED' ? { completed_at: agora } : {}),
  }).select('id').single<{ id: string }>()
  expect(a.error, a.error?.message).toBeNull()
  const agendamento = a.data!.id
  if (registro) {
    // O prontuário nasceu com a ficha de saúde (responderAnamnese).
    const mr = await db().from('medical_records').select('id').eq('client_id', cliente).single<{ id: string }>()
    expect(mr.error, mr.error?.message).toBeNull()
    const e = await db().from('medical_record_entries').insert({
      medical_record_id: mr.data!.id, appointment_id: agendamento, professional_id: edita.userId,
      notes: registro.notes ?? null, queixas: registro.queixas ?? null,
    })
    expect(e.error, e.error?.message).toBeNull()
  }
  const r = await db().rpc('plano_gravar_sessoes', {
    p_tenant: rede.tenantId, p_plano: null,
    p_sessoes: [{ procedimentos: [{ procedure_id: rede.procedureId, price: 100, sort_order: 0, products: [] }] }],
    p_cabecalho: { avaliacao: agendamento, profissional: edita.userId, montado_por: edita.userId },
  })
  expect(r.error, r.error?.message).toBeNull()
  const plano = r.data as string
  expect((await db().from('treatment_plans').update({ professional_notes: `${PREFIXO} observação ${marca}` }).eq('id', plano)).error).toBeNull()
  return { cliente, agendamento, plano }
}

async function dores(agendamento: string): Promise<string | null> {
  const { data, error } = await db().from('medical_record_entries').select('queixas').eq('appointment_id', agendamento).maybeSingle<{ queixas: string | null }>()
  expect(error, error?.message).toBeNull()
  return data?.queixas ?? null
}
async function versoes(agendamento: string) {
  const { data, error } = await db().from('prontuario_versoes').select('evolucao, queixas, editada_por, editada_por_nome').eq('appointment_id', agendamento)
  expect(error, error?.message).toBeNull()
  return data ?? []
}
const statusDoPlano = async (id: string) => (await db().from('treatment_plans').select('status').eq('id', id).single<{ status: string }>()).data!.status
const campo = (p: Page) => p.locator('[data-dores-do-plano]').getByLabel('Dores/queixas')

test.beforeAll(async () => {
  rede = await criarOutraRede(marca)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const base = { tenant: rede.tenantId, branchId: rede.branchId }
  edita = await criarMembro(`ed${marca}`, { ...base, rotulo: 'Os dois em Gerenciar', atendeEm: [rede.branchId], permissoes: [
    { modulo: 'atendimento', nivel: 'MANAGE' }, { modulo: 'medical_records', nivel: 'MANAGE' },
    { modulo: 'clients', nivel: 'VIEW' }, { modulo: 'agenda', nivel: 'MANAGE' },
  ] })
  soVe = await criarMembro(`sv${marca}`, { ...base, rotulo: 'Monta, Prontuário em Ver', permissoes: [
    { modulo: 'atendimento', nivel: 'MANAGE' }, { modulo: 'medical_records', nivel: 'VIEW' },
    { modulo: 'clients', nivel: 'VIEW' }, { modulo: 'agenda', nivel: 'MANAGE' },
  ] })
  semProntuario = await criarMembro(`sp${marca}`, { ...base, rotulo: 'Monta, sem o Prontuário', permissoes: [
    { modulo: 'atendimento', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }, { modulo: 'agenda', nivel: 'MANAGE' },
  ] })
  nomeDeQuemEdita = (await db().from('users').select('name').eq('id', edita.userId).single<{ name: string }>()).data!.name
})

test.afterAll(async () => {
  const { data: cs } = await db().from('clients').select('id').eq('tenant_id', rede.tenantId)
  const ids = (cs ?? []).map(c => c.id as string)
  if (ids.length) {
    const { data: ps } = await db().from('treatment_plans').select('id').in('client_id', ids)
    const pl = (ps ?? []).map(p => p.id as string)
    if (pl.length) { await db().from('domain_events').delete().in('entidade_id', pl); await db().from('treatment_plans').delete().in('id', pl) }
  }
  await edita?.limpar(); await soVe?.limpar(); await semProntuario?.limpar(); await rede?.limpar()
})

test('avaliação aberta: quem tem os dois em Gerenciar preenche as dores na tela do plano, e o "Aceitar plano" passa', async ({ browser }) => {
  const { agendamento, plano } = await avaliacaoComPlano('Aberta', 'IN_PROGRESS')
  await como(browser, edita, async p => {
    await p.goto(`/${slug}/planejamentos/${plano}`)
    await expect(campo(p)).toHaveValue('')
    // Sem as dores, o aceite recusa (o que a conferência viu).
    await p.getByRole('button', { name: 'Aceitar plano' }).click()
    await expect(p.locator('[data-erro-do-botao]')).toContainText('Registre as dores/queixas do cliente antes de enviar.')
    await campo(p).fill('Dor lombar há três meses')
    await p.locator('[data-dores-do-plano]').getByRole('button', { name: 'Salvar dores' }).click()
    await expect.poll(() => dores(agendamento)).toBe('Dor lombar há três meses')
    // Avaliação aberta: grava como o atendimento grava, sem versão.
    expect(await versoes(agendamento)).toEqual([])
    await p.getByRole('button', { name: 'Aceitar plano' }).click()
    await expect.poll(() => statusDoPlano(plano)).toBe('ACCEPTED')
  })
})

test('avaliação concluída: a edição é a correção do registro, e a versão de antes fica guardada', async ({ browser }) => {
  const { agendamento, plano } = await avaliacaoComPlano('Concluída', 'COMPLETED', { notes: 'Evolução do dia' })
  await como(browser, edita, async p => {
    await p.goto(`/${slug}/planejamentos/${plano}`)
    await expect(campo(p)).toHaveValue('')
    await campo(p).fill('Manchas na testa')
    await p.locator('[data-dores-do-plano]').getByRole('button', { name: 'Salvar dores' }).click()
    await expect.poll(() => dores(agendamento)).toBe('Manchas na testa')
    expect(await versoes(agendamento)).toEqual([
      { evolucao: 'Evolução do dia', queixas: null, editada_por: edita.userId, editada_por_nome: nomeDeQuemEdita },
    ])
    await p.getByRole('button', { name: 'Aceitar plano' }).click()
    await expect.poll(() => statusDoPlano(plano)).toBe('ACCEPTED')
  })
  // A evolução ficou como estava: a correção trocou só as dores.
  expect((await db().from('medical_record_entries').select('notes').eq('appointment_id', agendamento).single<{ notes: string }>()).data!.notes).toBe('Evolução do dia')
})

test('quem só vê o Prontuário lê as dores e não edita, nem pela action; sem o Prontuário, o campo não aparece', async ({ browser }) => {
  const { agendamento, plano } = await avaliacaoComPlano('Só vê', 'COMPLETED', { notes: 'Evolução', queixas: 'Dor no ombro' })
  const rota = `/${slug}/planejamentos/${plano}`
  await como(browser, soVe, async p => {
    await p.goto(rota)
    await expect(p.locator('[data-dores-do-plano]')).toContainText('Dor no ombro')
    await expect(p.locator('[data-dores-do-plano] textarea')).toHaveCount(0)
    await expect(p.getByRole('button', { name: 'Salvar dores' })).toHaveCount(0)
    const res = await chamarAcao(p, 'actions/dores-do-plano.ts', 'salvarDoresDoPlano', rota, [plano, 'Trocado por quem só vê'])
    expect(JSON.stringify(res)).toContain(RECUSA)
  })
  expect(await dores(agendamento)).toBe('Dor no ombro')
  expect(await versoes(agendamento)).toEqual([])
  await como(browser, semProntuario, async p => {
    await p.goto(rota)
    // Controle: a página abriu (o plano está na tela), e o clínico não.
    await expect(p.locator('[data-profissional-do-plano]')).toBeVisible()
    await expect(p.locator('[data-dores-do-plano]')).toHaveCount(0)
    await expect(p.getByText('Dor no ombro')).toHaveCount(0)
    const res = await chamarAcao(p, 'actions/dores-do-plano.ts', 'salvarDoresDoPlano', rota, [plano, 'Trocado sem o Prontuário'])
    expect(JSON.stringify(res)).toContain(RECUSA)
  })
  expect(await dores(agendamento)).toBe('Dor no ombro')
  // Controle: a mesma chamada, de quem tem os dois em Gerenciar, grava (com a versão de antes).
  await como(browser, edita, async p => {
    const res = await chamarAcao(p, 'actions/dores-do-plano.ts', 'salvarDoresDoPlano', rota, [plano, 'Dor no ombro direito'])
    expect(JSON.stringify(res)).not.toContain(RECUSA)
  })
  await expect.poll(() => dores(agendamento)).toBe('Dor no ombro direito')
  expect((await versoes(agendamento)).map(v => v.queixas)).toEqual(['Dor no ombro'])
})
