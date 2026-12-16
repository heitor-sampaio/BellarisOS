import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { apagarDocumentosEmitidos } from './apoio/limpeza'

/**
 * Conferência 2, Documentos (16/12).
 * - DQ-07: "A lista aparece para quem vê a agenda, ou para quem atende, na Minha
 *   agenda, no próprio agendamento". A página do agendamento DELA (sem módulo
 *   nenhum) não dizia documento nenhum.
 * - DT-01: "a linha mostra o envio mais recente, se o link vale ou venceu e se a
 *   cliente abriu". O "aberto em" do link revogado ficava ao lado do link novo.
 * - DE-07: os documentos do plano saem ao sair do editor; fechar ou trocar a
 *   página pelo endereço não os atualizava.
 */

const marca = `dc${Date.now().toString(36)}`
const db = () => banco()
let rede: OutraRede
let slug = ''
let dona: MembroDeTeste
let atende: MembroDeTeste
let versao = ''
let modelo = ''
let cliente = ''
let agendamento = ''
const docs: string[] = []

async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.use({ storageState: { cookies: [], origins: [] } })

async function emitir(titulo: string, extra: Record<string, unknown>) {
  const { data, error } = await db().from('issued_documents').insert({
    tenant_id: rede.tenantId, branch_id: rede.branchId, client_id: cliente, template_id: modelo, template_version_id: versao,
    kind: 'TERMO', source: 'EDITOR', title: titulo, moment: 'AGENDAMENTO', enforcement: 'BLOQUEIA',
    status: 'PENDENTE', content: '{}', content_sha256: 'a'.repeat(64), ...extra,
  }).select('id').single<{ id: string }>()
  expect(error, error?.message).toBeNull()
  docs.push(data!.id)
  return data!.id
}

test.beforeAll(async () => {
  rede = await criarOutraRede(marca)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const base = { tenant: rede.tenantId, branchId: rede.branchId }
  dona = await criarMembro(`d${marca}`, { ...base, rotulo: 'Admin da rede', donoDaRede: true, permissoes: [] })
  atende = await criarMembro(`a${marca}`, {
    ...base, rotulo: 'Atende, sem módulo', atendeEm: [rede.branchId],
    permissoes: [{ modulo: 'agenda', nivel: 'NONE' }, { modulo: 'atendimento', nivel: 'NONE' }],
  })
  cliente = await rede.criarCliente(`cli ${marca}`)
  const m = await db().rpc('documento_modelo_salvar', {
    p_tenant: rede.tenantId, p_modelo: null, p_nome: `Termo ${marca}`, p_tipo: 'TERMO', p_origem: 'EDITOR',
    p_momento: 'AGENDAMENTO', p_exigencia: 'BLOQUEIA', p_texto: '# Termo\n\nEu, **{{cliente.nome}}**, autorizo.\n\n[[assinatura]]',
    p_arquivo_path: null, p_arquivo_sha256: null, p_arquivo_nome: null, p_arquivo_tamanho: null, p_arquivo_paginas: null,
    p_variaveis: ['cliente.nome'], p_usa_pagamento: false, p_ator: null,
  })
  expect(m.error, m.error?.message).toBeNull()
  modelo = (m.data as { id: string }).id
  versao = (await db().from('document_template_versions').select('id').eq('template_id', modelo).single<{ id: string }>()).data!.id
  const a = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: atende.userId,
    scheduled_at: new Date(Date.now() + 3 * 3_600_000).toISOString(), duration_min: 30, price: 0, status: 'SCHEDULED', source: 'INTERNAL',
  }).select('id').single<{ id: string }>()
  expect(a.error, a.error?.message).toBeNull()
  agendamento = a.data!.id
})

test.afterAll(async () => {
  if (cliente) {
    const { data } = await db().from('issued_documents').select('id').eq('client_id', cliente)
    const ids = [...new Set([...docs, ...((data ?? []) as { id: string }[]).map(d => d.id)])]
    if (ids.length) {
      await db().from('document_sign_links').delete().in('issued_document_id', ids)
      await apagarDocumentosEmitidos(ids)
    }
  }
  if (cliente) {
    const { data } = await db().from('treatment_plans').select('id').eq('client_id', cliente)
    const ids = ((data ?? []) as { id: string }[]).map(p => p.id)
    if (ids.length) {
      await db().from('domain_events').delete().in('entidade_id', ids)
      await db().from('treatment_plans').delete().in('id', ids)
    }
  }
  await dona?.limpar()
  await atende?.limpar()
  await rede?.limpar()
})

test('DQ-07: quem atende, sem módulo nenhum, vê os documentos do agendamento dela, só para ler', async ({ browser }) => {
  await emitir(`Termo da sessão ${marca}`, { appointment_id: agendamento })
  await como(browser, atende.estado, async p => {
    await p.goto(`/${slug}/agenda/${agendamento}`)
    const lista = p.locator('[data-documentos-do-agendamento]')
    await expect(lista).toContainText(`Termo da sessão ${marca}`)
    await expect(lista).toContainText('Falta assinar · bloqueia o início')
    // A vista só mostra: nada de colher nem de mandar link.
    await expect(p.locator('[data-colher-assinatura]')).toHaveCount(0)
    await expect(p.getByRole('button', { name: /Enviar link/ })).toHaveCount(0)
  })
  // Controle: quem tem o Atendimento segue com o bloco de colher, uma vez só.
  await como(browser, dona.estado, async p => {
    await p.goto(`/${slug}/agenda/${agendamento}`)
    await expect(p.locator('#documentos-do-atendimento')).toContainText(`Termo da sessão ${marca}`)
    await expect(p.locator('[data-documentos-do-agendamento]')).toHaveCount(0)
  })
})

test('DT-01: gerado outro link, o "aberto em" do link revogado não fica na linha', async ({ browser }) => {
  const id = await emitir(`Termo do link ${marca}`, {})
  const gerar = async (c: string) => {
    const { error } = await db().rpc('documento_link_criar', {
      p_doc: id, p_tenant: rede.tenantId, p_token_hash: c.repeat(64), p_expira: new Date(Date.now() + 7 * 86_400_000).toISOString(), p_ator: null,
    })
    expect(error, error?.message).toBeNull()
  }
  const abrir = async () => {
    const { error } = await db().from('issued_document_events').insert({
      issued_document_id: id, tenant_id: rede.tenantId, kind: 'IDENTIDADE_OK', actor_is_client: true, channel: 'LINK',
    })
    expect(error, error?.message).toBeNull()
  }
  await como(browser, dona.estado, async p => {
    const linha = p.locator(`[data-documento="${id}"]`)
    await gerar('1'); await abrir()
    await p.goto('/admin/documentos')
    await expect(linha).toContainText('aberto em')
    await gerar('2')
    await p.goto('/admin/documentos')
    await expect(linha).toContainText('link válido até')
    await expect(linha).not.toContainText('aberto em')
    await abrir()
    await p.goto('/admin/documentos')
    await expect(linha, 'aberto o novo, a linha volta a dizer').toContainText('aberto em')
  })
})

test('DE-07: trocar de página pelo endereço, logo depois de editar o plano, emite os documentos dele', async ({ browser }) => {
  expect((await db().from('procedures').update({ consent_template_id: modelo }).eq('id', rede.procedureId)).error).toBeNull()
  const doPlano = async () => ((await db().from('issued_documents').select('id').eq('client_id', cliente).not('treatment_plan_id', 'is', null)).data ?? []).length
  await como(browser, dona.estado, async p => {
    await p.goto(`/admin/clients/${cliente}?aba=planejamento`)
    await p.getByRole('button', { name: 'Novo plano' }).click()
    await p.getByRole('button', { name: 'Nova sessão' }).click()
    await p.getByRole('button', { name: 'Adicionar procedimento' }).click()
    await p.locator('select').filter({ hasText: 'Selecionar procedimento…' }).selectOption({ label: `${PREFIXO} Proc ${marca}` })
    await expect(p.locator('[data-gravacao-do-plano="salvo"]')).toBeVisible({ timeout: 15_000 })
    expect(await doPlano(), 'gravar sozinho não emite').toBe(0)
    await p.goto('/admin/clients')
    await expect.poll(doPlano, { timeout: 15_000 }).toBe(1)
  })
})

test('DE-07: a rota recusa quem vem de outra origem, com e sem sessão', async ({ browser, request }) => {
  const corpo = { planos: ['00000000-0000-4000-8000-000000000000'] }
  expect((await request.post('/api/planos/encerrar-edicao', { data: corpo, headers: { origin: 'https://outro.exemplo' } })).status()).toBe(403)
  await como(browser, dona.estado, async p => {
    expect((await p.request.post('/api/planos/encerrar-edicao', { data: corpo, headers: { origin: 'https://outro.exemplo' } })).status()).toBe(403)
  })
})

/**
 * As três regras que a conferência não alcançou pela tela (não há botão de
 * reabrir, desfazer a falta nem desligar a sessão): a prova é no banco, que é
 * quem emite e cancela.
 */
const docsDoAgendamento = async (id: string) =>
  ((await db().from('issued_documents').select('template_id, status').eq('appointment_id', id)).data ?? []) as { template_id: string; status: string }[]
const abertos = async (id: string) => (await docsDoAgendamento(id)).filter(d => ['A_GERAR', 'PENDENTE', 'INCOMPLETO'].includes(d.status)).map(d => d.template_id)

async function agendarAvulso(horas: number) {
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: atende.userId,
    scheduled_at: new Date(Date.now() + horas * 3_600_000).toISOString(), duration_min: 30, price: 0, status: 'SCHEDULED', source: 'INTERNAL',
  }).select('id').single<{ id: string }>()
  expect(error, error?.message).toBeNull()
  return data!.id
}
const mudar = async (id: string, campos: Record<string, unknown>) => {
  const { error } = await db().from('appointments').update(campos).eq('id', id)
  expect(error, error?.message).toBeNull()
}

test('DE-10: reabrir o cancelado e desfazer a falta emitem de novo; trocar o procedimento troca os documentos', async () => {
  expect((await db().from('procedures').update({ consent_template_id: modelo }).eq('id', rede.procedureId)).error).toBeNull()
  for (const [horas, fim] of [[30, 'CANCELLED'], [40, 'NO_SHOW']] as const) {
    const ag = await agendarAvulso(horas)
    expect(await abertos(ag), 'nasce ao agendar').toEqual([modelo])
    await mudar(ag, { status: fim })
    expect(await abertos(ag), `${fim}: nenhum aberto`).toEqual([])
    await mudar(ag, { status: 'SCHEDULED' })
    expect(await abertos(ag), `de ${fim} para agendado: emitido de novo`).toEqual([modelo])
    expect((await docsDoAgendamento(ag)).map(d => d.status), 'o cancelado fica').toContain('CANCELADO')
  }

  const m = await db().rpc('documento_modelo_salvar', {
    p_tenant: rede.tenantId, p_modelo: null, p_nome: `Termo dois ${marca}`, p_tipo: 'TERMO', p_origem: 'EDITOR',
    p_momento: 'AGENDAMENTO', p_exigencia: 'BLOQUEIA', p_texto: '# Termo dois\n\n[[assinatura]]',
    p_arquivo_path: null, p_arquivo_sha256: null, p_arquivo_nome: null, p_arquivo_tamanho: null, p_arquivo_paginas: null,
    p_variaveis: [], p_usa_pagamento: false, p_ator: null,
  })
  expect(m.error, m.error?.message).toBeNull()
  const outroModelo = (m.data as { id: string }).id
  const outro = await db().from('procedures').insert({
    tenant_id: rede.tenantId, name: `${PREFIXO} Outro ${marca}`, category: 'e2e', duration_min: 30, price: 0, consent_template_id: outroModelo,
  }).select('id').single<{ id: string }>()
  expect(outro.error, outro.error?.message).toBeNull()
  const ag = await agendarAvulso(50)
  await mudar(ag, { procedure_id: outro.data!.id })
  expect(await abertos(ag), 'só o do procedimento novo').toEqual([outroModelo])
})

test('DE-11: ligar ao pacote cancela os abertos; desligar a sessão não os emite de novo', async () => {
  const sp = await db().from('service_packages').insert({
    tenant_id: rede.tenantId, procedure_id: rede.procedureId, name: `${PREFIXO} Pacote ${marca}`, total_sessions: 1, price: 100,
  }).select('id').single<{ id: string }>()
  expect(sp.error, sp.error?.message).toBeNull()
  const cp = await db().from('client_packages').insert({
    client_id: cliente, package_id: sp.data!.id, branch_id: rede.branchId, total_sessions: 1, used_sessions: 0,
  }).select('id').single<{ id: string }>()
  expect(cp.error, cp.error?.message).toBeNull()
  expect((await db().from('package_sessions').insert({ client_package_id: cp.data!.id, appointment_id: null, status: 'AVAILABLE', session_number: 1 })).error).toBeNull()
  const ag = await agendarAvulso(60)
  expect(await abertos(ag)).toEqual([modelo])
  const ligar = async (para: string | null) =>
    expect((await db().from('package_sessions').update({ appointment_id: para }).eq('client_package_id', cp.data!.id)).error).toBeNull()
  await ligar(ag)
  expect(await abertos(ag)).toEqual([])
  await ligar(null)
  expect(await abertos(ag), 'desligar não emite de novo').toEqual([])
})
