import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, clienteComSessao, type MembroDeTeste, type ClienteDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { apagarDocumentosEmitidos } from './apoio/limpeza'

/**
 * Documentos, o que os agentes viram fora da lista na Conferência 2 (o Heitor,
 * 17/12, fora da lista: "Corrigir").
 * - O cartão "documentos para assinar" do Início do app conta o de "faltam dados".
 * - No app, a cliente completa a data de nascimento que falta para o documento,
 *   e ele fica pronto para assinar.
 * - O motivo da dispensa só aparece a quem vê os documentos da cliente (os
 *   Clientes em Ver): quem só tem a Agenda e o Atendimento lê "Dispensado".
 */

const marca = `dfl${Date.now().toString(36)}`
const db = () => banco()
const TITULO = `${PREFIXO} Termo nascimento ${marca}`
const MOTIVO = `Assinou no papel ${marca}`
let rede: OutraRede
let slug = ''
let cliente: ClienteDeTeste
let soAgenda: MembroDeTeste
let veCliente: MembroDeTeste
let termo = ''
let dispensado = ''
let agendamentoDaDispensa = ''

async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function agendar(horas: number): Promise<string> {
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente.clientId, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    scheduled_at: new Date(Date.now() + horas * 3_600_000).toISOString(), duration_min: 30, price: 100, status: 'SCHEDULED',
  }).select('id').single<{ id: string }>()
  expect(error, error?.message).toBeNull()
  return data!.id
}

test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  rede = await criarOutraRede(marca)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  cliente = await clienteComSessao(`c${marca}`, { id: rede.branchId, slug }, { tenant: rede.tenantId })
  // A ficha sem a data de nascimento: o termo a pede.
  expect((await db().from('clients').update({ birth_date: null, document: '52998224725' }).eq('id', cliente.clientId)).error).toBeNull()
  const base = { tenant: rede.tenantId, branchId: rede.branchId }
  soAgenda = await criarMembro(`a${marca}`, {
    ...base, rotulo: 'Agenda e atendimento',
    permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }, { modulo: 'atendimento', nivel: 'VIEW' }, { modulo: 'clients', nivel: 'NONE' }],
  })
  veCliente = await criarMembro(`v${marca}`, {
    ...base, rotulo: 'Agenda, atendimento e clientes',
    permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }, { modulo: 'atendimento', nivel: 'VIEW' }, { modulo: 'clients', nivel: 'VIEW' }],
  })
  const m = await db().rpc('documento_modelo_salvar', {
    p_tenant: rede.tenantId, p_modelo: null, p_nome: TITULO, p_tipo: 'TERMO', p_origem: 'EDITOR',
    p_momento: 'AGENDAMENTO', p_exigencia: 'AVISA', p_texto: '# Termo\n\nEu, {{cliente.nome}}, nascida em {{cliente.nascimento}}, autorizo.',
    p_arquivo_path: null, p_arquivo_sha256: null, p_arquivo_nome: null, p_arquivo_tamanho: null, p_arquivo_paginas: null,
    p_variaveis: ['cliente.nome', 'cliente.nascimento'], p_usa_pagamento: false, p_ator: null,
  })
  expect(m.error, m.error?.message).toBeNull()
  expect((await db().from('procedures').update({ consent_template_id: (m.data as { id: string }).id }).eq('id', rede.procedureId)).error).toBeNull()
  const ag = await agendar(24)
  termo = (await db().from('issued_documents').select('id').eq('appointment_id', ag).single<{ id: string }>()).data!.id
})

test.afterAll(async () => {
  if (rede) {
    const { data } = await db().from('issued_documents').select('id').eq('tenant_id', rede.tenantId)
    expect(await apagarDocumentosEmitidos((data ?? []).map(d => d.id as string))).toEqual([])
  }
  await cliente?.limpar()
  await soAgenda?.limpar()
  await veCliente?.limpar()
  await rede?.limpar()
})

test.describe.serial('o documento que espera a data de nascimento, no app', () => {
  test('o cartão do Início conta o documento com "faltam dados"', async ({ browser }) => {
    await como(browser, cliente.estado, async p => {
      // Abrir monta o documento: sem a data, "faltam dados", e o campo dela.
      await p.goto(`/${slug}/cliente/documentos/${termo}`)
      await expect(p.locator('[data-completar-nascimento]')).toBeVisible()
      await expect.poll(async () => (await db().from('issued_documents').select('status').eq('id', termo).single<{ status: string }>()).data?.status)
        .toBe('INCOMPLETO')
      await p.goto(`/${slug}/cliente/home`)
      await expect(p.getByTestId('documentos-para-assinar')).toContainText('1 documento para assinar')
      await p.goto(`/${slug}/cliente/documentos`)
      await expect(p.locator(`[data-documento="${termo}"]`)).toContainText('Falta a sua data de nascimento')
    })
  })

  test('ela completa a data no documento, e ele fica pronto para assinar', async ({ browser }) => {
    await como(browser, cliente.estado, async p => {
      await p.goto(`/${slug}/cliente/documentos/${termo}`)
      const campo = p.locator('[data-completar-nascimento]')
      await campo.getByLabel('Sua data de nascimento').fill('1990-03-14')
      await campo.getByRole('button', { name: 'Salvar' }).click()
      await expect(p.getByRole('button', { name: 'Assinar documento' })).toBeVisible()
    })
    const { data: ficha } = await db().from('clients').select('birth_date').eq('id', cliente.clientId).single<{ birth_date: string | null }>()
    expect(String(ficha!.birth_date).slice(0, 10)).toBe('1990-03-14')
    const { data: doc } = await db().from('issued_documents').select('status').eq('id', termo).single<{ status: string }>()
    expect(doc!.status).toBe('PENDENTE')
  })
})

test('o motivo da dispensa só a quem vê os documentos da cliente', async ({ browser }) => {
  agendamentoDaDispensa = await agendar(48)
  const { data: emitido } = await db().from('issued_documents').select('id').eq('appointment_id', agendamentoDaDispensa).single<{ id: string }>()
  dispensado = emitido!.id
  expect((await db().from('issued_documents').update({ status: 'DISPENSADO', closed_reason: MOTIVO }).eq('id', dispensado)).error).toBeNull()

  await como(browser, soAgenda.estado, async p => {
    await p.goto(`/${slug}/agenda/${agendamentoDaDispensa}`)
    await expect(p.locator('#documentos-do-atendimento')).toContainText(TITULO)
    await expect(p.locator('body')).not.toContainText(MOTIVO)
  })
  // Controle: com os Clientes em Ver, o motivo aparece.
  await como(browser, veCliente.estado, async p => {
    await p.goto(`/${slug}/agenda/${agendamentoDaDispensa}`)
    await expect(p.locator('#documentos-do-atendimento')).toContainText(MOTIVO)
  })
})
