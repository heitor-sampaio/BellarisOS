import { test, expect } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Conferência 2, etapa 3 (15/12/2026), visto por fora da lista e reproduzido:
 * a recusa do "Criar membro" apagava o e-mail, o registro e a senha, e o
 * seletor de cargo voltava ao PRIMEIRO da lista. Quem corrigia o e-mail e
 * enviava de novo dava à pessoa um cargo que não escolheu, até o de Admin da
 * rede. O React 19 limpa o formulário enviado por `<form action>`; a janela de
 * editar já não passava por ele (D9 da 13ª), a de criar passava.
 *
 * CLAUDE.md §11: o seletor de cargo nunca fica no primeiro da lista sozinho.
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let dona: MembroDeTeste
let simples: MembroDeTeste
let slug = ''
const novos = [`e2e-rgd-rede-${marca}@bellaris.invalid`, `e2e-rgd-un-${marca}@bellaris.invalid`]

test.describe.configure({ timeout: 180_000 })
test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`rgd${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  dona = await criarMembro(`rgdd${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  simples = await criarMembro(`rgds${marca}`, { tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Zz simples', permissoes: [{ modulo: 'clients', nivel: 'VIEW' }] })
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
})

test.afterAll(async () => {
  for (const email of novos) {
    const { data: u } = await db().from('users').select('id, auth_id').eq('email', email).maybeSingle<{ id: string; auth_id: string | null }>()
    if (!u) continue
    await db().from('domain_events').delete().eq('entidade_id', u.id)
    await db().from('users').delete().eq('id', u.id)
    if (u.auth_id) await db().auth.admin.deleteUser(u.auth_id)
  }
  await simples?.limpar(); await dona?.limpar(); await rede?.limpar()
})

for (const [portal, i] of [['da rede', 0], ['da unidade', 1]] as const) {
  test(`no portal ${portal}, a recusa guarda o digitado e o cargo escolhido`, async ({ browser }) => {
    const repetido = (await db().from('users').select('email').eq('id', simples.userId).single<{ email: string }>()).data!.email
    const ctx = await browser.newContext({ storageState: dona.estado })
    try {
      const p = await ctx.newPage()
      await p.goto(i === 0 ? '/admin/team' : `/${slug}/team`)
      await p.getByRole('button', { name: 'Adicionar membro' }).click()
      const modal = p.getByRole('dialog', { name: /Novo membro/ })
      await modal.locator('#tm-name').fill(`${PREFIXO} Recusada ${marca}`)
      await modal.locator('#tm-email').fill(repetido)
      await modal.locator('#tm-registro').fill('CRM-SC 12345')
      await modal.locator('#tm-role').selectOption(simples.roleId)
      await modal.locator('#tm-password').fill('Senha-e2e-123')
      await modal.getByRole('button', { name: 'Criar membro' }).click()
      await expect(modal.getByText('Este e-mail já está em uso por outra conta.')).toBeVisible({ timeout: 20_000 })

      await expect(modal.locator('#tm-role'), 'o cargo escolhido').toHaveValue(simples.roleId)
      await expect(modal.locator('#tm-name')).toHaveValue(`${PREFIXO} Recusada ${marca}`)
      await expect(modal.locator('#tm-email')).toHaveValue(repetido)
      await expect(modal.locator('#tm-registro')).toHaveValue('CRM-SC 12345')
      await expect(modal.locator('#tm-password')).toHaveValue('Senha-e2e-123')

      // Corrige só o e-mail: entra com o cargo escolhido.
      await modal.locator('#tm-email').fill(novos[i]!)
      await modal.getByRole('button', { name: 'Criar membro' }).click()
      await expect(modal).toBeHidden({ timeout: 20_000 })
      const { data: u } = await db().from('users').select('role_id, registro_conselho').eq('email', novos[i]!).single()
      expect(u).toEqual({ role_id: simples.roleId, registro_conselho: 'CRM-SC 12345' })
    } finally { await ctx.close() }
  })
}
