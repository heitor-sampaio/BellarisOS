import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * O estado do tour do sistema, por pessoa (o Heitor, 14/12: "o resto é um tour
 * pelo sistema, mostrando e explicando as funcionalides, mas sem configurar
 * nada"). Desenho: docs/superpowers/specs/2026-12-14-tour-do-sistema-design.md.
 *
 * Abre sozinho só para quem não viu; daí em diante, só pela Ajuda. Nunca na
 * sessão de suporte nem para a cliente final, e a sessão de suporte não grava.
 */

vi.setConfig({ testTimeout: 30_000 })

const updates: unknown[] = []
let ctxDaVez: Record<string, unknown> = {}

vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }))
vi.mock('@/lib/auth', () => ({ getTenantContext: async () => ctxDaVez }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const q = {
        update: (v: unknown) => { updates.push(v); return q },
        eq: () => q,
        select: () => q,
        single: async () => ({ data: { id: 'u1' }, error: null }),
        then: (r: (x: unknown) => unknown) => Promise.resolve({ data: [{ id: 'u1' }], error: null }).then(r),
      }
      return q
    },
  }),
}))

const daEquipe = { isClient: false, internalUserId: 'u1', tenantId: 't1', suporte: null }

describe('quando o tour abre sozinho', () => {
  it('só para quem não viu, e nunca no suporte nem para a cliente', async () => {
    const { abreSozinho } = await import('@/lib/tour/estado')
    expect(abreSozinho('nao_visto', { suporte: false, cliente: false })).toBe(true)
    for (const e of ['em_andamento', 'concluido', 'pulado'] as const)
      expect(abreSozinho(e, { suporte: false, cliente: false }), e).toBe(false)
    expect(abreSozinho('nao_visto', { suporte: true, cliente: false })).toBe(false)
    expect(abreSozinho('nao_visto', { suporte: false, cliente: true })).toBe(false)
  })
})

describe('de onde a Ajuda retoma', () => {
  const chaves = ['boas-vindas', 'dashboard', 'agenda', 'topo']
  it('em andamento, da parada guardada', async () => {
    const { indiceParaRetomar } = await import('@/lib/tour/estado')
    expect(indiceParaRetomar('em_andamento', 'agenda', chaves)).toBe(2)
  })
  it('uma parada que ela não tem mais recomeça', async () => {
    const { indiceParaRetomar } = await import('@/lib/tour/estado')
    expect(indiceParaRetomar('em_andamento', 'financial', chaves)).toBe(0)
  })
  it('concluído e pulado recomeçam do início', async () => {
    const { indiceParaRetomar } = await import('@/lib/tour/estado')
    expect(indiceParaRetomar('concluido', 'topo', chaves)).toBe(0)
    expect(indiceParaRetomar('pulado', null, chaves)).toBe(0)
  })
})

describe('gravar o tour', () => {
  beforeEach(() => { updates.length = 0 })

  it('a pessoa da equipe grava o próprio estado', async () => {
    ctxDaVez = daEquipe
    const { gravarTour } = await import('@/actions/tour')
    expect(await gravarTour('em_andamento', 'agenda')).toEqual({})
    expect(updates).toEqual([{ tour_estado: 'em_andamento', tour_parada: 'agenda' }])
  })

  it('a sessão de suporte não grava', async () => {
    ctxDaVez = { ...daEquipe, suporte: { sessionId: 's1' } }
    const { gravarTour } = await import('@/actions/tour')
    expect((await gravarTour('concluido', null)).error).toBeTruthy()
    expect(updates).toEqual([])
  })

  it('a cliente final não grava', async () => {
    ctxDaVez = { ...daEquipe, isClient: true, internalUserId: null }
    const { gravarTour } = await import('@/actions/tour')
    expect((await gravarTour('concluido', null)).error).toBeTruthy()
    expect(updates).toEqual([])
  })

  it('estado fora da lista é recusado', async () => {
    ctxDaVez = daEquipe
    const { gravarTour } = await import('@/actions/tour')
    expect((await gravarTour('nao_visto' as never, null)).error).toBeTruthy()
    expect(updates).toEqual([])
  })
})
