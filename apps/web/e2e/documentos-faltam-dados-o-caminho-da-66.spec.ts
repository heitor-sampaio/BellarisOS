import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { apagarDocumentosEmitidos } from './apoio/limpeza'

/**
 * D2 da 66ª simulação (documentos:DD-02). Onde um documento está em "faltam
 * dados", "Completar o cadastro" (a aba Dados) aparece a quem tem os Clientes
 * em Gerenciar; quem não edita lê "Quem tem os Clientes em Gerenciar completa o
 * cadastro (…)". A janela do agendamento já cumpria; a ficha (aba Documentos)
 * não dava o caminho a ninguém, e a tela Documentos não dizia a quem só lê
 * quem completa.
 */

const marca = `df${Date.now().toString(36)}`
const db = () => banco()
let rede: OutraRede
let edita: MembroDeTeste
let soVe: MembroDeTeste
let cliente = ''
let doc = ''
test.describe.configure({ timeout: 180_000 })

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(240_000)
  rede = await criarOutraRede(marca)
  edita = await criarMembro(`e${marca}`, {
    tenant: rede.tenantId, rotulo: 'Edita clientes',
    permissoes: [{ modulo: 'clients', nivel: 'MANAGE' }],
  })
  soVe = await criarMembro(`v${marca}`, {
    tenant: rede.tenantId, rotulo: 'Só vê clientes',
    permissoes: [{ modulo: 'clients', nivel: 'VIEW' }],
  })
  const { data: m, error } = await db().rpc('documento_modelo_salvar', {
    p_tenant: rede.tenantId, p_modelo: null, p_nome: `${PREFIXO} Modelo ${marca}`, p_tipo: 'TERMO', p_origem: 'EDITOR',
    p_momento: 'AGENDAMENTO', p_exigencia: 'BLOQUEIA', p_texto: '# Termo\n\nEu, **{{cliente.nome}}**, CPF {{cliente.cpf}}.\n\n[[assinatura]]',
    p_arquivo_path: null, p_arquivo_sha256: null, p_arquivo_nome: null, p_arquivo_tamanho: null, p_arquivo_paginas: null,
    p_variaveis: [], p_usa_pagamento: false, p_ator: null,
  })
  expect(error).toBeNull()
  const modelo = (m as { id: string }).id
  const { data: versao } = await db().from('document_template_versions').select('id').eq('template_id', modelo).single<{ id: string }>()
  cliente = await rede.criarCliente('Bia')
  const r = await db().from('issued_documents').insert({
    tenant_id: rede.tenantId, branch_id: rede.branchId, client_id: cliente, template_id: modelo, template_version_id: versao!.id,
    kind: 'TERMO', source: 'EDITOR', title: `${PREFIXO} Termo ${marca}`, moment: 'AGENDAMENTO', enforcement: 'BLOQUEIA',
    status: 'INCOMPLETO', content: null, content_sha256: null, missing_fields: ['cliente.cpf'],
  }).select('id').single<{ id: string }>()
  expect(r.error).toBeNull()
  doc = r.data!.id
})

test.afterAll(async () => {
  if (doc) await apagarDocumentosEmitidos([doc])
  await edita?.limpar()
  await soVe?.limpar()
  await rede?.limpar()
})

test('D2 da 66ª: na ficha (aba Documentos), quem tem os Clientes em Gerenciar tem "Completar o cadastro"', async ({ browser }) => {
  await como(browser, edita, async p => {
    await p.goto(`/admin/clients/${cliente}?aba=documentos`)
    const item = p.locator(`[data-documento="${doc}"]`)
    await expect(item).toContainText('Falta no cadastro: CPF.')
    const completar = item.locator('[data-completar-cadastro]')
    await expect(completar).toHaveText('Completar o cadastro')
    await expect(item.locator('[data-quem-completa]')).toHaveCount(0)
    await completar.click()
    await expect(p).toHaveURL(new RegExp(`/clients/${cliente}\\?aba=dados`))
  })
})

test('D2 da 66ª: quem só vê lê quem completa o cadastro, na ficha e na tela Documentos', async ({ browser }) => {
  await como(browser, soVe, async p => {
    await p.goto(`/admin/clients/${cliente}?aba=documentos`)
    const item = p.locator(`[data-documento="${doc}"]`)
    await expect(item).toContainText('Falta no cadastro: CPF.')
    await expect(item.locator('[data-completar-cadastro]')).toHaveCount(0)
    await expect(item.locator('[data-quem-completa]')).toContainText('Quem tem os Clientes em Gerenciar completa o cadastro (')
    await expect(item.locator('[data-quem-completa]')).toContainText('Edita clientes')

    await p.goto('/admin/documentos')
    const linha = p.locator(`[data-documento="${doc}"]`)
    await expect(linha).toHaveAttribute('data-situacao', 'FALTAM_DADOS')
    await expect(linha).toContainText('Falta:')
    await expect(linha.locator('[data-completar-cadastro]')).toHaveCount(0)
    await expect(linha.locator('[data-quem-completa]').first()).toContainText('Quem tem os Clientes em Gerenciar completa o cadastro (')
  })
})
