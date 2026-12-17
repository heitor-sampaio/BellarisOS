import { AsyncLocalStorage } from 'node:async_hooks'
import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * Fora da lista da Conferência 2, etapa 7 (o Heitor, 17/12: "Corrigir"): o
 * portal de uma unidade recém-criada levava até 5 minutos para abrir às
 * clientes. As unidades da rede de cada ficha (`slugsDaRede`, que decide a
 * ficha pelo endereço) moravam no cache do LOGIN, com `revalidate: 300` e só a
 * tag do login: criar, reativar ou desativar a unidade expira
 * `branches:<rede>`, e esse cache não ouvia. A leitura das unidades fica num
 * cache com a tag da rede, que o `revalidateTag(…, { expire: 0 })` da unidade
 * expira na hora (CLAUDE.md §14).
 */

const leituras: { tabela: string; tags: string[] }[] = []
// As tags dos caches em volta de cada leitura, também depois de um await.
const tagsEmVolta = vi.hoisted(() => ({ als: null as null | { getStore(): string[] | undefined; run<T>(s: string[], f: () => T): T } }))

vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...a: unknown[]) => unknown, _chave: string[], opcoes: { tags?: string[] }) =>
    (...a: unknown[]) => tagsEmVolta.als!.run([...(tagsEmVolta.als!.getStore() ?? []), ...(opcoes.tags ?? [])], () => fn(...a)),
  revalidateTag: vi.fn(),
}))

const DADOS: Record<string, unknown[]> = {
  clients:  [{ id: 'ficha-1', tenant_id: 'rede-1', portal_ultima_unidade: null }],
  branches: [
    { id: 'u-1', slug: 'moinhos', name: 'Moinhos', tenant_id: 'rede-1' },
    { id: 'u-2', slug: 'zona-sul', name: 'Zona Sul', tenant_id: 'rede-1' },
  ],
  tenants:  [{ id: 'rede-1', name: 'Rede' }],
}

function consulta(tabela: string) {
  leituras.push({ tabela, tags: tagsEmVolta.als!.getStore() ?? [] })
  const q: Record<string, unknown> = { __dados: DADOS[tabela] ?? [] }
  for (const m of ['select', 'eq', 'in', 'order', 'range', 'limit', 'is']) q[m] = () => q
  return q
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: consulta }) }))
vi.mock('@/lib/db', () => ({
  ler: async (q: { __dados: unknown }) => q.__dados,
  lerTodas: async (q: { __dados: unknown }) => q.__dados,
}))

tagsEmVolta.als = new AsyncLocalStorage<string[]>()
beforeEach(() => { leituras.length = 0 })

describe('o portal da unidade nova abre na hora', () => {
  it('as unidades das fichas do login se leem no cache da rede (branches:<rede>)', async () => {
    const { getCachedFichasDoLogin } = await import('@/lib/cached-queries')
    const fichas = await getCachedFichasDoLogin('auth-1')
    expect(fichas[0]?.slugsDaRede).toEqual(['moinhos', 'zona-sul'])
    const unidades = leituras.filter(l => l.tabela === 'branches')
    expect(unidades.length).toBeGreaterThan(0)
    for (const l of unidades) expect(l.tags).toContain('branches:rede-1')
  })
})
