import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * O layout lê o estado do tour em toda tela: é acessório, como o sino. A falha
 * da leitura não derruba o portal (vale "concluído": o tour não abre sozinho),
 * e a leitura filtra pela rede (CLAUDE.md §4, a regra de ouro).
 */
vi.mock('server-only', () => ({}))
const eqs: [string, unknown][] = []
let resposta: { data: unknown; error: unknown } = { data: null, error: null }
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => { eqs.push([k, v]); return q },
        maybeSingle: async () => resposta,
      }
      return q
    },
  }),
}))

beforeEach(() => { eqs.length = 0 })

describe('ler o estado do tour', () => {
  it('filtra pela pessoa e pela rede', async () => {
    resposta = { data: { tour_estado: 'em_andamento', tour_parada: 'agenda' }, error: null }
    const { lerEstadoDoTour } = await import('@/lib/tour/ler-estado')
    expect(await lerEstadoDoTour('u1', 't1')).toEqual({ estado: 'em_andamento', parada: 'agenda' })
    expect(eqs).toEqual(expect.arrayContaining([['id', 'u1'], ['tenant_id', 't1']]))
  })
  it('a falha do banco não lança: vale concluído', async () => {
    resposta = { data: null, error: { message: 'caiu' } }
    const { lerEstadoDoTour } = await import('@/lib/tour/ler-estado')
    await expect(lerEstadoDoTour('u1', 't1')).resolves.toEqual({ estado: 'concluido', parada: null })
  })
})
