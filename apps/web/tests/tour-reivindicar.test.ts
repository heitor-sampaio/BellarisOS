import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * O tour abre sozinho uma vez só, e só depois de o servidor reivindicar o
 * "não visto" (revisão do branch do tour, 14/12): o estado que o layout passou
 * pode ser velho (o layout do outro portal vindo de um prefetch, ou duas abas),
 * e as boas-vindas apareciam de novo. E a action devolve { error } em vez de
 * lançar (CLAUDE.md §14): o setup chama e segue para o painel.
 */
vi.setConfig({ testTimeout: 30_000 })

const chamadas: { update?: unknown; eqs: [string, unknown][] }[] = []
let resposta: { data: unknown; error: unknown } = { data: [{ id: 'u1' }], error: null }
let ctxDaVez: Record<string, unknown> = {}

vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }))
vi.mock('@/lib/auth', () => ({ getTenantContext: async () => ctxDaVez }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const c: { update?: unknown; eqs: [string, unknown][] } = { eqs: [] }
      chamadas.push(c)
      const q = {
        update: (v: unknown) => { c.update = v; return q },
        eq: (k: string, v: unknown) => { c.eqs.push([k, v]); return q },
        select: () => q,
        then: (r: (x: unknown) => unknown) => Promise.resolve(resposta).then(r),
      }
      return q
    },
  }),
}))

const daEquipe = { isClient: false, internalUserId: 'u1', tenantId: 't1', suporte: null }

beforeEach(() => { chamadas.length = 0; resposta = { data: [{ id: 'u1' }], error: null }; ctxDaVez = daEquipe })

describe('reivindicar o tour', () => {
  it('quem não viu: grava em andamento, só se ainda estava "não visto", e abre', async () => {
    const { reivindicarTour } = await import('@/actions/tour')
    expect(await reivindicarTour()).toEqual({ abrir: true })
    expect(chamadas[0]!.update).toEqual({ tour_estado: 'em_andamento', tour_parada: 'boas-vindas' })
    expect(chamadas[0]!.eqs).toEqual(expect.arrayContaining([['id', 'u1'], ['tenant_id', 't1'], ['tour_estado', 'nao_visto']]))
  })
  it('outro portal ou outra aba já reivindicou: nenhuma linha, não abre', async () => {
    resposta = { data: [], error: null }
    const { reivindicarTour } = await import('@/actions/tour')
    expect(await reivindicarTour()).toEqual({ abrir: false })
  })
  it('na sessão de suporte, nem tenta', async () => {
    ctxDaVez = { ...daEquipe, suporte: { sessionId: 's1' } }
    const { reivindicarTour } = await import('@/actions/tour')
    expect(await reivindicarTour()).toEqual({ abrir: false })
    expect(chamadas).toEqual([])
  })
  it('a falha do banco não abre e não lança', async () => {
    resposta = { data: null, error: { message: 'caiu' } }
    const { reivindicarTour } = await import('@/actions/tour')
    expect(await reivindicarTour()).toEqual({ abrir: false })
  })
})

describe('gravar o tour sem lançar', () => {
  it('a falha do banco volta como { error }', async () => {
    resposta = { data: null, error: { message: 'caiu' } }
    const { gravarTour } = await import('@/actions/tour')
    expect((await gravarTour('pulado', null)).error).toBeTruthy()
  })
  it('nenhuma linha gravada volta como { error }', async () => {
    resposta = { data: [], error: null }
    const { gravarTour } = await import('@/actions/tour')
    expect((await gravarTour('pulado', null)).error).toBeTruthy()
  })
})
