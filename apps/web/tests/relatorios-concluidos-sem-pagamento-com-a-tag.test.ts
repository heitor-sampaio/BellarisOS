import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D3 da 45ª (indicadores:TF-05, princípio 3): Relatórios → Financeiro com a tag
 * "Parceria academia" mostrava no "A receber em aberto" a nota "Concluídos sem
 * pagamento: R$ 160,00" — a B12, que não tem a tag. As parcelas do card já
 * seguiam a tag; a nota vinha de `getTotalDosAtendimentosAReceber` sem ela.
 *
 * Agora a mesma conta do banco, recortada pela tag
 * (`atendimentos_a_receber_com_as_tags`, a régua dos Relatórios,
 * `metrics_cliente_tem_as_tags`: a cliente com TODAS as tags marcadas), e os
 * Relatórios a passam. Sem tag, a chamada é a de antes.
 */
const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: (...a: unknown[]) => {
      rpc(...a)
      const b: Record<string, unknown> = {}
      b.order = () => b
      b.range = () => b
      b.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: [{ total_n: 1, total_valor: 160 }], error: null }).then(ok)
      return b
    },
  }),
}))

const raiz = join(__dirname, '..')
const fonte = (arquivo: string) => readFileSync(join(raiz, arquivo), 'utf8')

beforeEach(() => rpc.mockReset())

describe('os concluídos sem pagamento com a tag marcada', () => {
  it('a conta leva as tags ao banco; sem tag, a chamada é a de antes', async () => {
    const { getTotalDosAtendimentosAReceber } = await import('@/lib/metrics/a-receber')
    await getTotalDosAtendimentosAReceber({ tenantId: 't1', unidadeId: 'b1', tags: ['Parceria academia'] })
    expect(rpc).toHaveBeenCalledWith('atendimentos_a_receber_com_as_tags', { p_tenant: 't1', p_unidade: 'b1', p_profissional: null, p_tags: ['Parceria academia'] })
    rpc.mockReset()
    await getTotalDosAtendimentosAReceber({ tenantId: 't1', unidadeId: 'b1' })
    expect(rpc.mock.calls[0]![0]).toBe('atendimentos_a_receber')
    expect(rpc.mock.calls[0]![1]).not.toHaveProperty('p_tags')
  })

  it('os Relatórios passam a tag da aba às duas chamadas da nota', () => {
    const secao = fonte('components/admin/reports-bi-section.tsx')
    const chamadas = secao.match(/getTotalDosAtendimentosAReceber\(\{[^}]*\}\)/g) ?? []
    expect(chamadas.length).toBe(2)
    for (const c of chamadas) expect(c).toMatch(/\btags\b/)
  })

  it('a função do banco recorta pela régua das tags dos Relatórios', () => {
    const pasta = join(raiz, '../../supabase/migrations')
    const migration = readdirSync(pasta).filter(f => f >= '20261224300001' && f < '20261224400000')
      .map(f => readFileSync(join(pasta, f), 'utf8')).find(t => t.includes('atendimentos_a_receber'))
    expect(migration, 'a migration da área G que muda atendimentos_a_receber').toBeTruthy()
    expect(migration).toMatch(/from public\.atendimentos_a_receber\(p_tenant, p_unidade, null, null, p_profissional\) r/)
    expect(migration).toMatch(/metrics_cliente_tem_as_tags\(r\.client_id, p_tags\)/)
    expect(migration).toMatch(/grant execute on function public\.atendimentos_a_receber_com_as_tags\(uuid, uuid, uuid, text\[\]\) to service_role/)
    expect(migration).toMatch(/notify pgrst, 'reload schema';\s*$/)
  })
})
