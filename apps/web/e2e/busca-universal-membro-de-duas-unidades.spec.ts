import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Conferência 2, etapa 3 (Busca), 15/12/2026.
 *
 * AL-03: no portal da unidade, a busca acha os membros daquela unidade. Quem
 * tem mais de uma é membro de cada uma, também da que não é a principal
 * (EQ-02; EQ1, "Concord."). A `busca_universal` olhava só `users.branch_id`: a
 * pessoa estava na lista da Equipe da segunda unidade e a busca não a achava.
 *
 * AO-10: "Esc limpa e fecha", e o rodapé do painel diz "Esc para fechar". Com
 * texto digitado, o primeiro Esc só esvaziava o campo.
 *
 * Numa rede `[e2e]` própria, com as unidades A, B e C.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null
let duas: MembroDeTeste | null = null
let soA: MembroDeTeste | null = null
const un = { A: { id: '', slug: '', nome: '' }, B: { id: '', slug: '', nome: '' }, C: { id: '', slug: '', nome: '' } }

test.describe.configure({ timeout: 180_000 })
test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  test.setTimeout(240_000)
  rede = await criarOutraRede(`bmdu${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  const a = (await db().from('branches').select('id, slug, name').eq('id', rede.branchId).single<{ id: string; slug: string; name: string }>()).data!
  un.A = { id: a.id, slug: a.slug, nome: a.name }
  for (const letra of ['B', 'C'] as const) {
    const { data, error } = await db().from('branches')
      .insert({ tenant_id: rede.tenantId, name: `${PREFIXO} Unidade ${letra} ${marca}`, slug: `e2e-bmdu${letra.toLowerCase()}-${marca}` })
      .select('id, slug, name').single<{ id: string; slug: string; name: string }>()
    expect(error, `criar a unidade ${letra}`).toBeNull()
    un[letra] = { id: data!.id, slug: data!.slug, nome: data!.name }
  }
  dona = await criarMembro(`bmdud${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  duas = await criarMembro(`bmduab${marca}`, {
    tenant: rede.tenantId, branchId: un.A.id, outrasUnidades: [un.B.id], rotulo: 'Duas', permissoes: [{ modulo: 'clients', nivel: 'VIEW' }],
  })
  soA = await criarMembro(`bmdua${marca}`, {
    tenant: rede.tenantId, branchId: un.A.id, rotulo: 'Uma', permissoes: [{ modulo: 'clients', nivel: 'VIEW' }],
  })
  for (const [m, nome] of [[duas, 'Dulce'], [soA, 'Cora']] as const) {
    expect((await db().from('users').update({ name: `${nome} ${marca}` }).eq('id', m.userId)).error).toBeNull()
  }
})

test.afterAll(async () => {
  await duas?.limpar(); await soA?.limpar(); await dona?.limpar(); await rede?.limpar()
})

async function comoDona<T>(browser: Browser, fn: (p: Page) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ storageState: dona!.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

const membros = async (unidade: string | null) => {
  const { data, error } = await db().rpc('busca_universal', {
    p_tenant: rede!.tenantId, p_termo: marca, p_tipos: ['membro'], p_unidade: unidade, p_limite: 20,
  })
  expect(error).toBeNull()
  return (data ?? []) as { id: string; extra: { unidade: string | null } }[]
}

test('AL-03: a busca da unidade acha quem a tem como a segunda, e só quem a tem', async () => {
  const ids = async (u: string | null) => (await membros(u)).map(m => m.id)
  const naA = await ids(un.A.id), naB = await ids(un.B.id), naC = await ids(un.C.id), naRede = await ids(null)

  expect(naB).toContain(duas!.userId)
  expect(naB).not.toContain(soA!.userId)
  expect(naA).toEqual(expect.arrayContaining([duas!.userId, soA!.userId]))
  expect(naC).not.toContain(duas!.userId)
  expect(naRede).toEqual(expect.arrayContaining([duas!.userId, soA!.userId]))
})

test('AL-03: a linha diz as unidades da pessoa, a principal primeiro', async () => {
  const achados = await membros(un.B.id)
  expect(achados.find(m => m.id === duas!.userId)?.extra.unidade).toBe(`${un.A.nome}, ${un.B.nome}`)
  const daRede = await membros(null)
  expect(daRede.find(m => m.id === soA!.userId)?.extra.unidade).toBe(un.A.nome)
  expect(daRede.find(m => m.id === dona!.userId)?.extra.unidade ?? null).toBeNull()
})

test('na tela: a pessoa é achada no portal da segunda unidade, e um Esc limpa e fecha', async ({ browser }) => {
  await comoDona(browser, async p => {
    await p.goto(`/${un.B.slug}/dashboard`)
    const campo = p.getByRole('combobox', { name: 'Busca universal' }).first()
    await campo.click()
    await campo.fill(`dulce ${marca}`)
    await expect(p.getByRole('option', { name: new RegExp(`Dulce ${marca}`) }).first()).toBeVisible({ timeout: 20_000 })

    await campo.press('Escape')
    await expect(campo).toHaveValue('')
    await expect(campo).toHaveAttribute('aria-expanded', 'false')
    await expect(p.getByRole('option')).toHaveCount(0)

    // Sem texto, um Esc também fecha.
    await p.keyboard.press('Control+k')
    await expect(campo).toHaveAttribute('aria-expanded', 'true')
    await campo.press('Escape')
    await expect(campo).toHaveAttribute('aria-expanded', 'false')
  })
})
