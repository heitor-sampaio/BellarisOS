import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MODELOS_DE_AUTOMACAO } from '@/lib/automacoes/modelos'

/**
 * Conferência das regras sem teste (17/12): QM-06 (na sessão de suporte, o
 * ensaio continua liberado) e GT-06, a parte da plataforma (o fato que a
 * plataforma grava pelo núcleo não despacha automação; o da rede, sim).
 */

const grafo = MODELOS_DE_AUTOMACAO.find(m => m.chave === 'lembrete-antes-do-agendamento')!.grafo()
const inseridos: { tabela: string; linha: unknown }[] = []

/** O banco do app (actions/automacoes). */
function construtor(tabela: string) {
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'in', 'order', 'limit', 'update', 'delete']) b[op] = () => b
  b.insert = (linha: unknown) => { inseridos.push({ tabela, linha }); return b }
  b.maybeSingle = () => b
  b.single = () => b
  b.then = (ok: (r: unknown) => unknown) => {
    const data =
      tabela === 'automations' ? { id: 'a1', tenant_id: 't1', grafo, gatilhos: ['agendamento.criado'] }
      : tabela === 'domain_events' ? {
          id: 'ev1', nome: 'agendamento.criado', entidade: 'agendamento', entidade_id: 'ag1', dados: { agendamentoId: 'ag1' },
          ator_nome: 'Renan', ator_tipo: 'membro', origem: 'app', ocorrido_em: '2026-12-01T12:00:00.000Z', branch_id: 'b1',
        }
      : tabela === 'automation_runs' ? { id: 'run-ensaio' }
      : null
    return Promise.resolve({ data, error: null }).then(ok)
  }
  return b
}

/** O insert do NÚCLEO (`lib/events/gravar`), que a plataforma usa. */
const insertDoNucleo = vi.fn(() => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'ev-plataforma' }, error: null }) }) }))

vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))
vi.mock('next/server', () => ({ after: () => { throw new Error('fora de requisição') } }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: construtor, rpc: async () => ({ data: null, error: null }) }) }))
vi.mock('@estetica-os/nucleo/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ insert: insertDoNucleo }) }) }))
vi.mock('@estetica-os/nucleo/lib/suporte/requisicao', () => ({
  sessaoDeSuporteAtual: async () => null, sessaoDeSuporteDaRequisicao: () => null, marcarSessaoDeSuporte: () => {},
}))
vi.mock('@/lib/auth', () => ({
  getTenantContext: async () => ({
    tenantId: 't1', branchId: null, internalUserId: 'u1', isNetworkAdmin: true,
    suporte: { sessaoId: 's1', atendente: 'Atendente' }, permissions: { automations: 'MANAGE' },
  }),
  assertPermission: () => {},
}))
const executarRun = vi.fn(async () => 'ok')
const despacharEvento = vi.fn(async () => {})
vi.mock('@/lib/automacoes/executar', () => ({ executarRun, despacharEvento }))

beforeEach(() => {
  inseridos.length = 0
  executarRun.mockClear()
  despacharEvento.mockClear()
  insertDoNucleo.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('QM-06: o ensaio na sessão de suporte', () => {
  it('QM-06: ensaiarAutomacao não é recusado pelo modo suporte e roda o ensaio', async () => {
    const { ensaiarAutomacao } = await import('@/actions/automacoes')
    const r = await ensaiarAutomacao('a1')
    expect(r.error ?? '').not.toMatch(/modo suporte/)
    expect(r.error).toBeUndefined()
    expect(r.runId).toBe('run-ensaio')
    expect(inseridos).toEqual([expect.objectContaining({ tabela: 'automation_runs', linha: expect.objectContaining({ simulacao: true }) })])
    expect(executarRun).toHaveBeenCalledWith('run-ensaio', { ignorarStatus: true })
  })
})

describe('GT-06: o fato que a plataforma grava', () => {
  it('GT-06: gravarEvento (o caminho da plataforma) grava o fato e não despacha automação', async () => {
    const { gravarEvento } = await import('@estetica-os/nucleo/lib/events/gravar')
    const r = await gravarEvento('membro.criado', { tenantId: 't1', entidadeId: 'u9', ator: { id: 'p1', nome: 'Plataforma', tipo: 'sistema' } })
    expect(r).toEqual({ id: 'ev-plataforma', suporteSessaoId: null })
    expect(insertDoNucleo).toHaveBeenCalledTimes(1)
    expect(despacharEvento).not.toHaveBeenCalled()
    expect(executarRun).not.toHaveBeenCalled()
  })

  it('GT-06: controle, o mesmo fato emitido pela rede (emitirEvento) despacha', async () => {
    const { emitirEvento } = await import('@/lib/events/emitir')
    await emitirEvento('membro.criado', { tenantId: 't1', entidadeId: 'u9' })
    expect(insertDoNucleo).toHaveBeenCalledTimes(1)
    expect(despacharEvento).toHaveBeenCalledTimes(1)
  })
})
