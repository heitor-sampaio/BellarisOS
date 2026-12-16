import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * O teste grátis acaba às 23:59:59 de Brasília, que em UTC já é o dia seguinte.
 * A tela da rede cortava o instante em UTC: dizia um dia a mais que a lista, o
 * "Estender teste" abria nesse dia (salvar sem mexer dava um dia) e o primeiro
 * vencimento sugerido era um dia depois do fim do teste (16/12/2026).
 */
test.skip(!plataformaNoAr(), 'o sistema é um app próprio: só contra o build')

const marca = Date.now().toString(36)
const fim = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + 20 * 86_400_000))
const naTela = fim.split('-').reverse().join('/')
let admin: AtendenteDeTeste, outra: OutraRede

test.beforeAll(async () => {
  test.setTimeout(240_000)
  admin = await criarAtendente(`ftb${marca}`, { papel: 'ADMIN' })
  outra = await criarOutraRede(`ftb${marca}`)
  const r = await banco().from('tenants').update({ plan_status: 'trial', trial_ends_at: `${fim}T23:59:59-03:00` }).eq('id', outra.tenantId)
  expect(r.error).toBeNull()
})
test.afterAll(async () => {
  if (outra) {
    await banco().from('platform_audit_log').delete().eq('tenant_id', outra.tenantId)
    await outra.limpar()
  }
  await admin?.limpar()
})

test('a tela da rede, o "Estender teste" e a lista dizem o mesmo último dia', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: admin.estado })
  try {
    const p = await ctx.newPage()
    await p.goto(`${urlDaPlataforma('sistema')}/redes/${outra.tenantId}`, { waitUntil: 'networkidle' })
    await expect(p.getByText(/Em teste até/)).toContainText(naTela)
    await p.getByRole('button', { name: 'Estender teste' }).click()
    await expect(p.getByLabel('Teste até')).toHaveValue(fim)
  } finally { await ctx.close() }
})
