import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Conferência 2, etapa 9 (16/12/2026), XS-03 ("o endereço com um id que não existe ou
 * não é válido dá a página “não encontrado”"): o endereço com um "%" que não se
 * decodifica (um link cortado no meio: "/admin/clients/%E0%A4%A") respondia HTTP 500
 * com "Internal Server Error", sem tela nenhuma.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let dona: MembroDeTeste
let slug = ''

test.beforeAll(async () => {
  rede = await criarOutraRede(`rnd${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  dona = await criarMembro(`rndd${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
})
test.afterAll(async () => { await dona?.limpar(); await rede?.limpar() })

test('o endereço que não se decodifica dá "Página não encontrada", com e sem sessão', async ({ browser }) => {
  for (const [estado, caminhos] of [
    [dona.estado, ['/admin/clients/%E0%A4%A', `/${slug}/clients/1a2b3c4d%`, `/${slug}/%E0%A4%A`]],
    [{ cookies: [], origins: [] }, ['/verificar/%E0%A4%A']],
  ] as const) {
    const ctx = await browser.newContext({ storageState: estado as never })
    try {
      const p = await ctx.newPage()
      for (const caminho of caminhos) {
        const r = await p.goto(caminho)
        expect(r!.status(), caminho).toBe(404)
        await expect(p.getByText('Página não encontrada').first(), caminho).toBeVisible()
      }
    } finally { await ctx.close() }
  }
})
