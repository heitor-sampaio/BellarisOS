import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { apagarDocumentosEmitidos } from './apoio/limpeza'
import { responderAnamnese } from './apoio/anamnese'

/**
 * R109 (o Heitor, 16/12: "O plano mostra e deixa trocar a profissional (a
 * proposta)"): "o plano mostra a profissional responsável e deixa trocar, entre
 * quem atende na unidade, até o contrato ser assinado. Quem monta e atende já
 * vem escolhido; se quem monta não atende, o plano pede para escolher."
 * Numa rede [e2e] própria.
 */

const marca = `pr${Date.now().toString(36)}`
const db = () => banco()
const PROC = `${PREFIXO} Proc ${marca}`
let rede: OutraRede
let slug = ''
let atende: MembroDeTeste
let naoAtende: MembroDeTeste
let modelo = ''
let cliente = ''
const nomes = new Map<string, string>()

test.use({ storageState: { cookies: [], origins: [] } })

async function como(browser: Browser, quem: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const campo = (p: Page) => p.getByLabel('Profissional responsável')
async function doPlano(id: string) {
  const { data, error } = await db().from('treatment_plans').select('professional_id, montado_por').eq('id', id).single<{ professional_id: string | null; montado_por: string | null }>()
  expect(error, error?.message).toBeNull()
  return data!
}
async function planoNovo(clienteId: string, professional: string | null, status = 'DRAFT') {
  const { data, error } = await db().from('treatment_plans').insert({
    branch_id: rede.branchId, client_id: clienteId, professional_id: professional, status, name: `${PREFIXO} Plano ${marca}`,
  }).select('id').single<{ id: string }>()
  expect(error, error?.message).toBeNull()
  const s = await db().from('treatment_plan_sessions').insert({ plan_id: data!.id, sort_order: 0 }).select('id').single<{ id: string }>()
  expect((await db().from('treatment_plan_session_procedures').insert({ session_id: s.data!.id, procedure_id: rede.procedureId, price: 100 })).error).toBeNull()
  return data!.id
}
async function montarUm(p: Page, clienteId: string) {
  await p.goto(`/${slug}/clients/${clienteId}?aba=planejamento`)
  await p.getByRole('button', { name: 'Novo plano' }).click()
  await p.getByRole('button', { name: 'Nova sessão' }).click()
  await p.getByRole('button', { name: 'Adicionar procedimento' }).click()
  await p.locator('select').filter({ hasText: 'Selecionar procedimento…' }).selectOption({ label: PROC })
  await expect(p.locator('[data-gravacao-do-plano="salvo"]')).toBeVisible({ timeout: 15_000 })
  const { data } = await db().from('treatment_plans').select('id').eq('client_id', clienteId).order('created_at', { ascending: false }).limit(1)
  return data![0]!.id as string
}

test.beforeAll(async () => {
  rede = await criarOutraRede(marca)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const base = { tenant: rede.tenantId, branchId: rede.branchId }
  const permissoes = [
    { modulo: 'atendimento', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'VIEW' }, { modulo: 'agenda', nivel: 'MANAGE' },
    { modulo: 'medical_records', nivel: 'MANAGE' },
  ] as const
  atende = await criarMembro(`at${marca}`, { ...base, rotulo: 'Monta e atende', atendeEm: [rede.branchId], permissoes: [...permissoes] })
  naoAtende = await criarMembro(`na${marca}`, { ...base, rotulo: 'Monta sem atender', permissoes: [...permissoes] })
  const { data: us } = await db().from('users').select('id, name').in('id', [atende.userId, naoAtende.userId])
  for (const u of us ?? []) nomes.set(u.id as string, u.name as string)
  const m = await db().rpc('documento_modelo_salvar', {
    p_tenant: rede.tenantId, p_modelo: null, p_nome: `Termo ${marca}`, p_tipo: 'TERMO', p_origem: 'EDITOR',
    p_momento: 'AGENDAMENTO', p_exigencia: 'BLOQUEIA', p_texto: '# Termo\n\nQuem atende: **{{profissional.nome}}**.\n\n[[assinatura]]',
    p_arquivo_path: null, p_arquivo_sha256: null, p_arquivo_nome: null, p_arquivo_tamanho: null, p_arquivo_paginas: null,
    p_variaveis: ['profissional.nome'], p_usa_pagamento: false, p_ator: null,
  })
  expect(m.error, m.error?.message).toBeNull()
  modelo = (m.data as { id: string }).id
  expect((await db().from('procedures').update({ consent_template_id: modelo }).eq('id', rede.procedureId)).error).toBeNull()
  cliente = await rede.criarCliente(`cli ${marca}`)
})

test.afterAll(async () => {
  const { data: cs } = await db().from('clients').select('id').eq('tenant_id', rede.tenantId)
  const ids = (cs ?? []).map(c => c.id as string)
  if (ids.length) {
    const { data: ds } = await db().from('issued_documents').select('id').in('client_id', ids)
    if (ds?.length) await apagarDocumentosEmitidos(ds.map(d => d.id as string))
    const { data: ps } = await db().from('treatment_plans').select('id').in('client_id', ids)
    const pl = (ps ?? []).map(p => p.id as string)
    if (pl.length) { await db().from('domain_events').delete().in('entidade_id', pl); await db().from('treatment_plans').delete().in('id', pl) }
  }
  await atende?.limpar(); await naoAtende?.limpar(); await rede?.limpar()
})

test('quem monta e atende já vem escolhida; quem monta sem atender vê o pedido, e a lista é de quem atende', async ({ browser }) => {
  await como(browser, atende, async p => {
    const id = await montarUm(p, await rede.criarCliente('De quem atende'))
    await expect(campo(p)).toHaveValue(atende.userId)
    expect(await doPlano(id)).toEqual({ professional_id: atende.userId, montado_por: atende.userId })
  })
  await como(browser, naoAtende, async p => {
    const id = await montarUm(p, await rede.criarCliente('De quem não atende'))
    await expect(campo(p)).toHaveValue('')
    await expect(p.locator('[data-profissional-do-plano]')).toContainText('Escolha quem atende')
    expect(await doPlano(id)).toEqual({ professional_id: null, montado_por: naoAtende.userId })
    // Só quem atende na unidade: ela mesma não está na lista.
    await expect(campo(p).locator('option')).toHaveText(['Selecione…', nomes.get(atende.userId)!])
    await campo(p).selectOption(atende.userId)
    await expect.poll(async () => (await doPlano(id)).professional_id).toBe(atende.userId)
    await expect(p.locator('[data-profissional-do-plano]')).not.toContainText('Escolha quem atende')
    // A gravação automática de depois não desfaz a escolha.
    await p.getByRole('button', { name: 'Nova sessão' }).click()
    await p.getByRole('button', { name: 'Adicionar procedimento' }).last().click()
    await p.locator('select').filter({ hasText: 'Selecionar procedimento…' }).last().selectOption({ label: PROC })
    await expect.poll(async () => (await db().from('treatment_plan_sessions').select('id').eq('plan_id', id)).data?.length, { timeout: 15_000 }).toBe(2)
    expect(await doPlano(id)).toEqual({ professional_id: atende.userId, montado_por: naoAtende.userId })
  })
})

test('o termo do plano espera a escolha, e trocar a profissional troca o nome no termo aberto', async ({ browser }) => {
  const id = await planoNovo(cliente, null)
  expect((await db().rpc('documentos_emitir_do_plano', { p_plano: id, p_com_contrato: false })).error).toBeNull()
  const termo = async () => (await db().from('issued_documents').select('status, content').eq('treatment_plan_id', id).single<{ status: string; content: string | null }>()).data!
  await como(browser, naoAtende, async p => {
    await p.goto(`/${slug}/planejamentos/${id}`)
    await expect(campo(p)).toHaveValue('')
    await campo(p).selectOption(atende.userId)
    await expect.poll(async () => (await termo()).status).toBe('PENDENTE')
    expect((await termo()).content).toContain(nomes.get(atende.userId)!)
  })
})

test('o plano que já existia fica como está, e o contrato assinado fecha a troca', async ({ browser }) => {
  // Montado antes da R109 por quem não atende: o nome dela continua, e ela está na lista.
  const id = await planoNovo(cliente, naoAtende.userId, 'ACCEPTED')
  await como(browser, naoAtende, async p => {
    await p.goto(`/${slug}/planejamentos/${id}`)
    await expect(campo(p)).toHaveValue(naoAtende.userId)
    // Aceito e sem contrato assinado, ainda se troca.
    await expect(campo(p)).toBeEnabled()
    const versao = (await db().from('document_template_versions').select('id').eq('template_id', modelo).single<{ id: string }>()).data!.id
    const { error } = await db().from('issued_documents').insert({
      tenant_id: rede.tenantId, branch_id: rede.branchId, client_id: cliente, template_id: modelo, template_version_id: versao,
      treatment_plan_id: id, kind: 'CONTRATO_PLANO', source: 'EDITOR', title: `Contrato ${marca}`, moment: 'FECHAMENTO_PLANO', enforcement: 'BLOQUEIA',
      status: 'ASSINADO', content: '{}', content_sha256: 'b'.repeat(64), signed_at: new Date().toISOString(),
    })
    expect(error, error?.message).toBeNull()
    // Com a tela aberta de antes, o servidor recusa e o nome volta.
    await campo(p).selectOption(atende.userId)
    await expect(p.locator('[data-profissional-do-plano]')).toContainText('O contrato deste plano já foi assinado')
    expect((await doPlano(id)).professional_id).toBe(naoAtende.userId)
    await p.reload()
    await expect(p.locator('[data-profissional-do-plano]')).toContainText(nomes.get(naoAtende.userId)!)
    await expect(p.locator('[data-profissional-do-plano] select')).toHaveCount(0)
  })
})

test('na avaliação, o cartão mostra a profissional, e gerar o plano não desfaz a escolha', async ({ browser }) => {
  const c = await rede.criarCliente('Avaliação')
  await responderAnamnese(c, rede.tenantId)
  const a = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: c, procedure_id: rede.procedureId, professional_id: atende.userId,
    scheduled_at: new Date().toISOString(), duration_min: 30, price: 0, status: 'COMPLETED', completed_at: new Date().toISOString(), source: 'INTERNAL',
  }).select('id').single<{ id: string }>()
  expect(a.error, a.error?.message).toBeNull()
  const r = await db().rpc('plano_gravar_sessoes', {
    p_tenant: rede.tenantId, p_plano: null,
    p_sessoes: [{ procedimentos: [{ procedure_id: rede.procedureId, price: 100, sort_order: 0, products: [] }] }],
    p_cabecalho: { avaliacao: a.data!.id, profissional: null, montado_por: naoAtende.userId },
  })
  expect(r.error, r.error?.message).toBeNull()
  const id = r.data as string
  expect(await doPlano(id)).toEqual({ professional_id: null, montado_por: naoAtende.userId })
  expect((await db().from('treatment_plans').update({ professional_id: atende.userId }).eq('id', id)).error).toBeNull()
  // Regravar o rascunho e gerar o plano, por quem não atende: a escolhida fica.
  const de = { p_tenant: rede.tenantId, p_plano: null, p_sessoes: [{ procedimentos: [{ procedure_id: rede.procedureId, price: 120, sort_order: 0, products: [] }] }] }
  expect((await db().rpc('plano_gravar_sessoes', { ...de, p_cabecalho: { avaliacao: a.data!.id, profissional: null, montado_por: naoAtende.userId } })).error).toBeNull()
  expect((await doPlano(id)).professional_id).toBe(atende.userId)
  const g = await db().rpc('gerar_plano_da_avaliacao', {
    p_agendamento: a.data!.id, p_tenant: rede.tenantId, p_ator: naoAtende.userId, p_ator_nome: 'e2e',
    p_dados: { profissional: null, montado_por: naoAtende.userId, sem_injetaveis: true, sessoes: de.p_sessoes },
  })
  expect(g.error, g.error?.message).toBeNull()
  expect(await doPlano(id)).toEqual({ professional_id: atende.userId, montado_por: naoAtende.userId })
  await como(browser, naoAtende, async p => {
    await p.goto(`/${slug}/agenda/${a.data!.id}`)
    await expect(campo(p)).toHaveValue(atende.userId)
  })
})
