import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D8 da 47ª (comissoes:MC-01; CLAUDE.md §11, "quem atende ou tem comissão no
 * nome dela (o percentual próprio ou uma comissão gravada, 23/11) e não tem o
 * Financeiro vê as Minhas comissões"): a Sandra e a Lucélia (o PDV, sem o
 * Financeiro, sem o "Atende") ganharam a primeira comissão de venda e as
 * Minhas comissões diziam "Você não tem acesso a esta área", com R$ 20,00 e
 * R$ 13,50 gravados. O "tem comissão gravada" era lido DENTRO do cache do
 * membro (1 h, tag `user:<auth>`), e nenhum dos caminhos que gravam comissão
 * (a conclusão, o pagamento, a venda do plano, a devolução, o estorno, os
 * cancelamentos — todos no banco) expira essa tag.
 *
 * A comissão gravada sai do cache e se lê na hora, quando decide alguma coisa
 * (sem o percentual próprio, sem o "Atende" e sem o Financeiro): nenhum
 * caminho de gravação precisa lembrar de nada.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

const consultas: { tabela: string; filtros: [string, unknown][] }[] = []
let linhas: unknown[] = []
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(tabela: string) {
      const c = { tabela, filtros: [] as [string, unknown][] }
      consultas.push(c)
      const q = {
        select: () => q,
        eq: (col: string, v: unknown) => { c.filtros.push([col, v]); return q },
        limit: () => q,
        then: (ok: (r: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok),
      }
      return q
    },
  }),
}))

beforeEach(() => { consultas.length = 0; linhas = [] })

const membro = (extra: Partial<{ pctDeVendaProprio: boolean; providesServices: boolean }> = {}) =>
  ({ id: 'sandra', pctDeVendaProprio: false, providesServices: false, ...extra })

describe('a comissão no nome dela, lida na hora', () => {
  it('a primeira comissão gravada abre as Minhas comissões na mesma hora (sem o percentual, sem atender, sem o Financeiro)', async () => {
    const { temComissaoNoNome } = await import('@/lib/comissoes/comissao-no-nome')
    linhas = [{ id: 'c1' }]
    expect(await temComissaoNoNome(membro(), 'NONE')).toBe(true)
    expect(consultas).toEqual([{ tabela: 'commissions', filtros: [['professional_id', 'sandra']] }])
  })

  it('sem comissão gravada nem percentual próprio, não', async () => {
    const { temComissaoNoNome } = await import('@/lib/comissoes/comissao-no-nome')
    expect(await temComissaoNoNome(membro(), 'NONE')).toBe(false)
  })

  it('o percentual próprio basta, sem consulta', async () => {
    const { temComissaoNoNome } = await import('@/lib/comissoes/comissao-no-nome')
    expect(await temComissaoNoNome(membro({ pctDeVendaProprio: true }), 'NONE')).toBe(true)
    expect(consultas).toHaveLength(0)
  })

  it('quem atende ou tem o Financeiro não consulta: o "Atende" e o módulo já abrem tudo o que ela abriria', async () => {
    const { temComissaoNoNome } = await import('@/lib/comissoes/comissao-no-nome')
    linhas = [{ id: 'c1' }]
    await temComissaoNoNome(membro({ providesServices: true }), 'NONE')
    await temComissaoNoNome(membro(), 'VIEW')
    expect(consultas).toHaveLength(0)
  })
})

describe('o cache do membro não guarda a comissão gravada', () => {
  it('getCachedMember não lê commissions; o contexto lê pela temComissaoNoNome, depois das permissões', () => {
    const cache = fonte('lib/cached-queries.ts')
    const membroEmCache = cache.slice(cache.indexOf('export function getCachedMember'), cache.indexOf('export type FichaDoLoginCacheada'))
    expect(membroEmCache).not.toMatch(/from\('commissions'\)/)
    const auth = fonte('lib/auth.ts')
    expect(auth).toMatch(/comissaoDeVenda: await temComissaoNoNome\(member, permissions\.financial\)|comissaoDeVenda = member \? await temComissaoNoNome\(member, permissions\.financial\)/)
  })
})
