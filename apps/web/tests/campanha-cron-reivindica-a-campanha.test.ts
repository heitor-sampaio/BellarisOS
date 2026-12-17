import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * A campanha agendada é trabalho de fila: a passagem do cron que a manda
 * REIVINDICA a linha antes (CLAUDE.md §14, "Pegar trabalho de uma fila sem
 * reivindicar a linha"). Achado na conferência das regras sem teste (17/12,
 * CP-05): duas passagens ao mesmo tempo liam a campanha ainda sem
 * last_run_at; o envio por cliente já era reivindicado (nada saía duas
 * vezes), mas a que chegava depois gravava "enviadas" com a conta dela, e a
 * campanha que mandou 3 ficava com 0.
 *
 * O banco falso entrega às duas passagens a mesma leitura (a campanha ainda
 * não rodou), como acontece quando elas começam juntas.
 */

type Linha = Record<string, unknown>
const estado: { campanha: Linha } = { campanha: {} }
const LEITURA = (): Linha => ({
  id: 'camp1', tenant_id: 't1', type: 'SCHEDULED', status: 'ACTIVE', trigger_type: null,
  trigger_config: null, scheduled_at: '2026-12-17T12:00:00Z', last_run_at: null, total_sent: 0,
})

function consulta(tabela: string) {
  const f: { op: 'select' | 'update'; dados?: Linha; filtros: [string, string, unknown][]; devolve: boolean } =
    { op: 'select', filtros: [], devolve: false }
  const q: Record<string, unknown> = {}
  const cadeia = (fn: (...a: unknown[]) => void) => (...a: unknown[]) => { fn(...a); return q }
  q.select = cadeia(() => { if (f.op === 'update') f.devolve = true })
  q.update = cadeia((d) => { f.op = 'update'; f.dados = d as Linha })
  for (const op of ['eq', 'is', 'lt', 'or', 'neq', 'in']) q[op] = cadeia((c, v) => { f.filtros.push([op, String(c), v]) })
  q.then = (ok: (r: unknown) => unknown) => {
    if (tabela !== 'notification_campaigns') return Promise.resolve({ data: [], error: null }).then(ok)
    if (f.op === 'select') return Promise.resolve({ data: [LEITURA()], error: null }).then(ok)
    const c = estado.campanha
    const casa = f.filtros.every(([op, col, v]) => {
      if (op === 'eq') return c[col] === v
      if (op === 'is') return c[col] === v
      if (op === 'or') {
        // or('last_run_at.is.null,last_run_at.lt.<iso>')
        return String(v).split(',').some(p => {
          const [col2, o, ...resto] = p.split('.'); const val = resto.join('.')
          return o === 'is' ? c[col2!] == null : (c[col2!] != null && String(c[col2!]) < val)
        })
      }
      if (op === 'lt') return c[col] != null && String(c[col]) < String(v)
      return true
    })
    if (casa) Object.assign(c, f.dados)
    return Promise.resolve({ data: f.devolve ? (casa ? [{ id: c.id }] : []) : null, error: null, count: casa ? 1 : 0 }).then(ok)
  }
  return q
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => consulta(t) }) }))
const enviados: number[] = []
vi.mock('@/lib/notifications/disparo-de-campanha', () => ({
  dispatchCampaignInline: vi.fn(async () => ({ sent: enviados.shift() ?? 0, error: null })),
}))
vi.mock('@/lib/unidades/fuso-da-unidade', () => ({ fusoDaRede: async () => 'America/Sao_Paulo' }))
vi.mock('@/lib/redes/bloqueio', () => ({ redeEstaBloqueada: async () => false }))
vi.mock('@estetica-os/nucleo/lib/planos/da-rede', () => ({ redeTemRecurso: async () => true }))

const pedido = () => new NextRequest('http://x/api/cron/notification-campaigns', { headers: { authorization: 'Bearer s' } })

describe('o cron das campanhas reivindica a campanha agendada antes de mandar', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 's'
    estado.campanha = LEITURA()
    enviados.length = 0
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-17T15:00:00Z'))
  })

  it('duas passagens que leram a campanha juntas: uma manda, e "enviadas" fica com o que saiu', async () => {
    enviados.push(3, 0)
    const { GET } = await import('@/app/api/cron/notification-campaigns/route')
    await GET(pedido())
    await GET(pedido())
    expect(estado.campanha.total_sent).toBe(3)
    expect(estado.campanha.status).toBe('COMPLETED')
  })

  it('a segunda passagem nem chega a mandar', async () => {
    enviados.push(3, 5)
    const { dispatchCampaignInline } = await import('@/lib/notifications/disparo-de-campanha')
    vi.mocked(dispatchCampaignInline).mockClear()
    const { GET } = await import('@/app/api/cron/notification-campaigns/route')
    await GET(pedido())
    await GET(pedido())
    expect(dispatchCampaignInline).toHaveBeenCalledTimes(1)
    expect(estado.campanha.total_sent).toBe(3)
  })
})
