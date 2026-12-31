import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/** A rede com o WhatsApp oficial parado aparece no Início do Sistema (o Heitor, 28/12/2026). */
test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
const marca = Date.now().toString(36)
const db = () => banco()
let admin: AtendenteDeTeste, rede: OutraRede
test.beforeAll(async () => {
  test.setTimeout(180_000)
  admin = await criarAtendente(`siw${marca}`, { papel: 'ADMIN' })
  rede = await criarOutraRede(`siw${marca}`)
  expect((await db().from('tenants').update({ plan_status: 'active' }).eq('id', rede.tenantId)).error).toBeNull()
})
test.afterAll(async () => { await rede?.limpar(); await admin?.limpar() })

test('aparece com o motivo curto, e some com o número desligado', async ({ browser }) => {
  const { data: n, error } = await db().from('whatsapp_numbers').insert({ tenant_id: rede.tenantId, provider: 'official', label: `${PREFIXO} parado`, is_active: true,
    is_default: false, phone_number_id: `8${Date.now()}`, waba_id: 'W', config: {} }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  expect((await db().from('whatsapp_saude').insert({ numero_id: n!.id, tenant_id: rede.tenantId, situacao: 'parado', avisada: 'parado',
    motivos: [{ tipo: 'sem_pagamento', curto: 'sem forma de pagamento', texto: 'x', lugar: 'pagamento' }] })).error).toBeNull()
  const c = await browser.newContext({ storageState: admin.estado })
  try {
    const p = await c.newPage()
    const grupo = p.locator('[data-motivo="whatsapp"]')
    await p.goto(`${urlDaPlataforma('sistema')}/?teste=1&grupo=siw${marca}`)
    await expect(grupo.locator('summary')).toContainText('1 com o WhatsApp parado')
    await grupo.locator('summary').click()
    await expect(grupo).toContainText('WhatsApp oficial parado: sem forma de pagamento')
    await db().from('whatsapp_numbers').update({ is_active: false }).eq('id', n!.id)
    await p.reload()
    await expect(p.getByText('Nada pendente.')).toBeVisible()
  } finally { await c.close() }
})
