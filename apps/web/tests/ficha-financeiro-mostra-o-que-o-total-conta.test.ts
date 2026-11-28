import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A aba Financeiro da ficha (FN-07: "o a receber (os lançamentos em aberto mais
 * os atendimentos concluídos ainda sem lançamento)"; princípio 3).
 *
 * A12 da 44ª (CR-11: a remarcação aparece "na lista dos dois Financeiros e na
 * parcela em aberto da aba Financeiro da ficha"): a ficha não dizia
 * "Vencimento remarcado: era …", que o A receber diz.
 *
 * A15 da 44ª: a ficha da D11 dizia R$ 215,00 a receber e as linhas somavam
 * R$ 190,00 — os R$ 25,00 do atendimento concluído sem pagamento (a cobrança do
 * avulso reaberta pelo estorno, EX-09) entravam no total sem linha própria. O
 * total segue o de `metrics_financeiro_do_cliente`; a linha que faltava é a do
 * atendimento que ele conta (`atendimentos_a_receber` sem lançamento vivo em
 * aberto do atendimento — a mesma régua do banco).
 */

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/db', () => ({ lerTodas: async () => [], ler: async () => null }))

const WEB = join(__dirname, '..')
const ler = (caminho: string) => readFileSync(join(WEB, caminho), 'utf8')

const item = (id: string, price: number) => ({
  appointmentId: id, branchId: 'b1', branchSlug: 'u', clientId: 'c1', clientName: 'Lucivane', procedureId: 'p1',
  procedureName: 'Limpeza', professionalName: 'Ana', price, scheduledAt: '2026-11-20T13:00:00Z', completedAt: '2026-11-20T14:00:00Z', comandaId: 'k1',
})
const lanc = (appointment_id: string, o: Partial<{ type: string; is_paid: boolean; notes: string | null; estorno_de: string | null }> = {}) =>
  ({ appointment_id, type: 'INCOME', is_paid: false, notes: null, estorno_de: null, ...o })

describe('A15: os atendimentos a receber que o total da ficha conta', () => {
  it('fica o atendimento sem lançamento vivo em aberto (o reaberto pelo estorno, o pago em parte)', async () => {
    const { atendimentosNoEmAbertoDaCliente } = await import('@/lib/metrics/a-receber')
    const itens = [item('a1', 25), item('a2', 135), item('a3', 60)]
    const lancamentos = [
      lanc('a1', { is_paid: true }),                              // pago: não carrega o resto
      lanc('a1', { is_paid: true, notes: 'Estornada' }),          // o estornado
      lanc('a2'),                                                 // a parcela em aberto já carrega o valor
      lanc('a3', { notes: 'Reaberta pelo estorno' }),             // com nota: não é o lançamento vivo da régua
      lanc(null as unknown as string),                            // sem atendimento
    ]
    expect(atendimentosNoEmAbertoDaCliente(itens, lancamentos).map(a => a.appointmentId)).toEqual(['a1', 'a3'])
  })

  it('a ficha lê os atendimentos por essa régua e os põe na lista, como linha própria', () => {
    const f = ler('lib/clientes/financeiro-da-ficha.ts')
    expect(f).toMatch(/atendimentosNoEmAbertoDaCliente\(/)
    expect(f).toMatch(/concluidoSemPagamento:\s*true/)
    expect(f).toMatch(/select\(`[^`]*\bestorno_de\b/)
    const t = ler('components/branch/client-profile.tsx')
    expect(t).toMatch(/data-concluido-sem-pagamento/)
  })
})

describe('A12: a parcela em aberto da ficha diz a remarcação do vencimento', () => {
  it('a ficha lê o histórico e a linha mostra o mesmo texto do A receber (VencimentoRemarcado)', () => {
    const f = ler('lib/clientes/financeiro-da-ficha.ts')
    expect(f).toMatch(/select\(`[^`]*\bvencimentos_anteriores\b/)
    expect(f).toMatch(/vencimentosAnteriores:/)
    const t = ler('components/branch/client-profile.tsx')
    expect(t).toMatch(/<VencimentoRemarcado historico=\{t\.vencimentosAnteriores\}/)
  })
})
