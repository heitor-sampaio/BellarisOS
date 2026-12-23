import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * A agendada que não conseguiu montar a lista não saiu (revisão da campanha por
 * WhatsApp, 23/12): não pode aparecer como Concluída, e a próxima passagem do
 * cron tenta de novo.
 */
type Linha = Record<string, unknown>
let campanha: Linha
let resultado: Linha

function consulta(tabela: string) {
  const f: { dados?: Linha; filtros: [string, string, unknown][] } = { filtros: [] }
  const q: Record<string, unknown> = {}
  q.select = () => q
  q.update = (d: Linha) => { f.dados = d; return q }
  for (const op of ['eq', 'is', 'or', 'in']) q[op] = (c: string, v: unknown) => { f.filtros.push([op, c, v]); return q }
  q.then = (ok: (r: unknown) => unknown) => {
    if (tabela !== 'notification_campaigns') return Promise.resolve({ data: [], error: null }).then(ok)
    const casa = f.filtros.every(([op, c, v]) => op === 'or' || campanha[c] === v)
    if (f.dados && casa) Object.assign(campanha, f.dados)
    return Promise.resolve({ data: casa ? [{ ...campanha }] : [], error: null }).then(ok)
  }
  return q
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => consulta(t) }) }))
vi.mock('@/lib/notifications/disparo-de-campanha', () => ({ dispatchCampaignInline: vi.fn(async () => resultado) }))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ fusoDaRede: async () => 'America/Sao_Paulo' }))
vi.mock('@/lib/redes/bloqueio', () => ({ redeEstaBloqueada: async () => false }))
vi.mock('@estetica-os/nucleo/lib/planos/da-rede', () => ({ redeTemRecurso: async () => true }))
vi.mock('@/lib/campanhas/motor', () => ({ retomarCampanhas: async () => 0 }))

const passar = async () => {
  const { GET } = await import('@/app/api/cron/notification-campaigns/route')
  await GET(new NextRequest('http://x/api/cron/notification-campaigns', { headers: { authorization: 'Bearer s' } }))
}

describe('a campanha agendada que não montou a lista', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 's'
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-23T15:00:00Z'))
    campanha = { id: 'c1', tenant_id: 't1', type: 'SCHEDULED', status: 'ACTIVE', trigger_type: null, trigger_config: null, scheduled_at: '2026-12-23T12:00:00Z', last_run_at: null, total_sent: 0 }
  })

  it('a de uma vez segue ativa, e a passagem seguinte a manda', async () => {
    resultado = { sent: 0, error: 'Não consegui montar a lista', naoMontou: true }
    await passar()
    expect(campanha).toMatchObject({ status: 'ACTIVE', last_run_at: null })
    resultado = { sent: 3 }
    await passar()
    expect(campanha).toMatchObject({ status: 'COMPLETED', total_sent: 3 })
  })

  it('a de todo ano não perde o ano', async () => {
    Object.assign(campanha, { scheduled_at: null, trigger_type: 'ANNUAL_DATE', trigger_config: { month: 12, day: 23 }, last_run_at: '2025-12-23T12:00:00Z' })
    resultado = { sent: 0, error: 'Não consegui montar a lista', naoMontou: true }
    await passar()
    expect(campanha.last_run_at).toBe('2025-12-23T12:00:00Z')
  })
})
