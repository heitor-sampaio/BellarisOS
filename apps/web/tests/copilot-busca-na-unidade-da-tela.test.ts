import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * CJ-13 (CF2, 16/12): a busca do Copilot recorta os agendamentos pela unidade
 * da TELA. A Duda, de Jardins e Manaus, na tela de Manaus, lia "agendamentos
 * só de Lume Manaus" e dois agendamentos de Jardins: a rota `/api/copilot` não
 * tem a unidade no endereço, o contexto vinha com a principal (Jardins), e ela
 * vencia o slug da tela.
 */
const rpcs: { nome: string; args: Record<string, unknown> }[] = []
let contexto: Record<string, unknown>

vi.mock('@/lib/auth', async (original) => ({
  ...(await original<typeof import('@/lib/auth')>()),
  getTenantContext: async () => contexto,
  can: () => true,
  temRecurso: () => true,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (nome: string, args: Record<string, unknown>) => { rpcs.push({ nome, args }); return { data: [], error: null } },
  }),
}))
vi.mock('@/lib/cached-queries', () => ({
  getCachedBranchBySlug: async (slug: string) => ({ manaus: { id: 'b-man' }, jardins: { id: 'b-jar' }, moema: { id: 'b-moe' } })[slug] ?? null,
}))
vi.mock('@/lib/busca/tipos', async (original) => ({
  ...(await original<typeof import('@/lib/busca/tipos')>()),
  tiposPermitidos: () => ['agendamento'],
}))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDaUnidade: async () => 'America/Sao_Paulo', fusoDoRecorte: async () => 'America/Sao_Paulo',
}))

const unidadeBuscada = () => rpcs.find(r => r.nome === 'busca_universal')?.args.p_unidade

describe('a busca, na unidade da tela', () => {
  beforeEach(() => {
    rpcs.length = 0
    contexto = { tenantId: 't1', branchId: 'b-jar', unidades: ['b-jar', 'b-man'], isClient: false, permissions: {} }
  })

  it('quem tem duas unidades, na tela da segunda: os agendamentos dela, não os da principal', async () => {
    const { buscarTudo } = await import('@/actions/busca')
    await buscarTudo('sabrina', 'manaus')
    expect(unidadeBuscada()).toBe('b-man')
  })

  it('sem unidade na tela, fica a da pessoa', async () => {
    const { buscarTudo } = await import('@/actions/busca')
    await buscarTudo('sabrina', null)
    expect(unidadeBuscada()).toBe('b-jar')
  })

  it('a unidade fora do alcance continua recusada', async () => {
    const { buscarTudo } = await import('@/actions/busca')
    await expect(buscarTudo('sabrina', 'moema')).rejects.toThrow()
    expect(unidadeBuscada()).toBeUndefined()
  })
})
