import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * OP-26 (Conferência 2, etapa 5): a oportunidade que a AUTOMAÇÃO leva à etapa
 * perdida entra no relatório de motivos de perda como "Sem motivo", como a que
 * o Copilot move. A ação gravava só a etapa: sem `perdido_em`, a perda não
 * aparecia no relatório. E a que sai da etapa perdida fica sem motivo e sem
 * data, como pela tela.
 */
const ABERTA = 'etapa-aberta', GANHO = 'etapa-ganho', PERDIDA = 'etapa-perdida'
const DESFECHO: Record<string, string> = { [ABERTA]: 'OPEN', [GANHO]: 'WON', [PERDIDA]: 'LOST' }
const banco = vi.hoisted(() => ({ etapaDoLead: '', gravado: [] as Record<string, unknown>[] }))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (tabela: string) => {
      const filtros: Record<string, unknown> = {}
      const resposta = () => tabela === 'leads'
        ? { data: { crm_stage_id: banco.etapaDoLead }, error: null }
        : { data: filtros.outcome ? [{ id: filtros.outcome === 'WON' ? 'etapa-ganho' : 'etapa-perdida' }] : { funnel_id: 'funil' }, error: null }
      const q = {
        select: () => q, limit: () => q,
        eq: (c: string, v: unknown) => { filtros[c] = v; return q },
        update: (patch: Record<string, unknown>) => { banco.gravado.push(patch); return q },
        maybeSingle: () => Promise.resolve(resposta()),
        then: (ok: (r: unknown) => unknown) => Promise.resolve(resposta()).then(ok),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/lead-events', () => ({ registrarEventoLead: vi.fn() }))
vi.mock('@/lib/events/cliente', () => ({ emitirEventoDeCliente: vi.fn() }))
vi.mock('@/lib/events/lead', () => ({
  emitirEventoDeLead: vi.fn(), eventoDoDesfecho: () => null,
  etapaDeCrm: async (_t: string, id: string | null) => ({ nome: id, desfecho: id ? DESFECHO[id] : null }),
}))

const { moverDeEtapa, marcarDesfecho } = await import('@/lib/automacoes/acoes-crm')
const ator = { tenantId: 't', automacaoId: 'a', nome: 'Teste', profundidade: 0 }
const contexto = { lead: { id: 'l' }, cliente: null } as unknown as Parameters<typeof moverDeEtapa>[1]

describe('a perda marcada pela automação', () => {
  beforeEach(() => { banco.gravado = []; banco.etapaDoLead = ABERTA })

  it('"Mover de etapa" para a etapa perdida grava a data da perda, sem motivo', async () => {
    await moverDeEtapa(ator, contexto, PERDIDA)
    expect(banco.gravado).toEqual([{ crm_stage_id: PERDIDA, motivo_perda_id: null, motivo_perda_obs: null, perdido_em: expect.any(String) }])
  })

  it('"Marcar como perdido" também', async () => {
    await marcarDesfecho(ator, contexto, 'perdido')
    expect(banco.gravado).toEqual([expect.objectContaining({ crm_stage_id: PERDIDA, perdido_em: expect.any(String) })])
  })

  it('a que sai da etapa perdida fica sem o motivo e sem a data', async () => {
    banco.etapaDoLead = PERDIDA
    await moverDeEtapa(ator, contexto, ABERTA)
    expect(banco.gravado).toEqual([{ crm_stage_id: ABERTA, motivo_perda_id: null, motivo_perda_obs: null, perdido_em: null }])
  })
})
