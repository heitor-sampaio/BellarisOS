import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TenantContext } from '@estetica-os/types'

// O primeiro import() de actions/appointments carrega o núcleo e o Supabase.
vi.setConfig({ testTimeout: 60_000 })

/**
 * R104 (o Heitor, 10/12, na página de perguntas): "Essa troca não precisa
 * existir, nem o aviso, a agenda sempre só mostra os horários disponíveis, se
 * não tiver pra hoje, não mostra nada, a pessoa que mude para outro dia."
 *
 * O Agendar abria no dia da tela e, sem horário livre nele, ia sozinho para o
 * dia seguinte com o aviso "Hoje não há mais horário livre… O próximo é
 * amanhã". Agora a abertura procura só no dia aberto: achou, o campo mostra o
 * horário livre; não achou, o campo fica vazio e a pessoa escolhe outro dia.
 * O "Usar o próximo livre" do choque, do bloqueio e da sala segue (é a pessoa
 * que clica).
 */

vi.mock('@/lib/appointments/core', async orig => ({
  ...(await orig<typeof import('@/lib/appointments/core')>()),
  conferirPecasDoAgendamento: async () => null,
  // Hoje (10/12) não tem nada livre; amanhã, 08:00.
  computeAvailableSlots: async (_a: unknown, _b: string, _p: string, data: string) => (data === '2026-12-11' ? ['08:00'] : []),
}))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({
  fusoDaUnidade: async () => 'America/Sao_Paulo',
  fusoDaRede: async () => 'America/Sao_Paulo',
  lerFusoDaUnidade: async () => 'America/Sao_Paulo',
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/auth', async orig => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  getTenantContext: async () => ({ tenantId: 't1', branchId: null, unidades: null, isNetworkAdmin: true } as unknown as TenantContext),
  assertPermission: () => {},
  alcancaUnidade: () => true,
}))

const modal = () => readFileSync(join(__dirname, '..', 'components/branch/appointment-modal.tsx'), 'utf8')

describe('R104: o Agendar não troca de dia sozinho', () => {
  it('só no dia: sem livre hoje, a busca devolve nulo (não vai para amanhã)', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-10T12:00:00-03:00'), toFake: ['Date'] })
    try {
      const { proximoHorarioLivre } = await import('@/actions/appointments')
      expect(await proximoHorarioLivre('b1', 'u1', 30, null, null, true)).toBeNull()
      // O "Usar o próximo livre" (sem o só no dia) segue achando o de amanhã.
      expect(await proximoHorarioLivre('b1', 'u1', 30)).toBe('2026-12-11T08:00')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a abertura do modal procura só no dia aberto e, sem livre, deixa o campo vazio', () => {
    const m = modal()
    expect(m).toMatch(/proximoHorarioLivre\(unidadeId, profId, duracaoMin, desde, null, true\)/)
    expect(m).toMatch(/setLocalDT\(r \?\? ''\)/)
  })

  it('sem o aviso da troca', () => {
    const m = modal()
    expect(m).not.toContain('textoDoProximoLivre')
    expect(m).not.toContain('data-proximo-livre ')
    expect(m).not.toContain('avisoDaTroca')
  })
})
