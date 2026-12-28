import { test, expect, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * A Auditoria com busca e filtro por rede (o Heitor, 28/12/2026: "seguir com o
 * plano"): acha também o que não cabe nos 200 mais recentes da tela.
 */
test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
const SIS = () => urlDaPlataforma('sistema')
const marca = Date.now().toString(36)
let admin: AtendenteDeTeste
let outra: OutraRede
let nome = ''

test.beforeAll(async () => {
  test.setTimeout(300_000)
  admin = await criarAtendente(`aud${marca}`, { papel: 'ADMIN' })
  outra = await criarOutraRede(`au${marca}`)
  nome = (await banco().from('tenants').select('name').eq('id', outra.tenantId).single<{ name: string }>()).data!.name
  // Um registro antigo, atrás de 200 mais novos da mesma rede.
  const linhas = [{ tenant_id: outra.tenantId, staff_id: admin.staffId, kind: 'rede.desligada', at: '2026-01-05T12:00:00Z' },
    ...Array.from({ length: 200 }, (_, i) => ({
      tenant_id: outra.tenantId, staff_id: admin.staffId, kind: 'rede.editada', at: new Date(Date.UTC(2026, 1, 1, 0, i)).toISOString(),
    }))]
  expect((await banco().from('platform_audit_log').insert(linhas)).error).toBeNull()
})
test.afterAll(async () => {
  if (outra) {
    await banco().from('platform_audit_log').delete().eq('tenant_id', outra.tenantId)
    await outra.limpar()
  }
  await admin?.limpar()
})

const linhas = (p: Page) => p.getByRole('table', { name: 'Auditoria' }).locator('tbody tr')

test('filtra pela rede e acha pela busca o registro que não cabia na tela', async ({ browser }) => {
  const c = await browser.newContext({ storageState: admin.estado })
  try {
    const p = await c.newPage()
    await p.goto(`${SIS()}/auditoria?rede=${outra.tenantId}`)
    await expect(linhas(p)).toHaveCount(200)
    await expect(linhas(p).filter({ hasNotText: nome })).toHaveCount(0)
    await expect(p.getByText('Desligou a rede')).toHaveCount(0)

    await p.getByLabel('Buscar na auditoria').fill('desligou')
    await expect(linhas(p)).toHaveCount(1)
    await expect(linhas(p)).toContainText('Desligou a rede')
    // O filtro da rede continua, e a busca que não acha diz isso.
    expect(p.url()).toContain(outra.tenantId)
    await expect(p.getByLabel('Rede', { exact: true })).toHaveValue(outra.tenantId)
    await p.getByLabel('Buscar na auditoria').fill('nada com este nome')
    await expect(p.getByText('Nenhum registro encontrado.')).toBeVisible()
  } finally { await c.close() }
})
