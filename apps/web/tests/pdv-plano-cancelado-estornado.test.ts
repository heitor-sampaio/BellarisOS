import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * D4 da 51ª simulação (vendas-financeiro: FC-08, o aviso das comandas abertas diz quem deve; EX-10, a comanda do
 * plano diz o estorno; princípio 3): o plano cancelado com o pagamento estornado inteiro (o cartão estorna o
 * pagamento inteiro) seguia em Abertas no PDV e em "Há N comandas abertas" no Fechamento — no PLANO, "Paga" era só
 * ter um pagamento vivo, e o cancelamento muda a situação do plano ANTES de estornar (o gatilho que leva a comanda
 * do plano cancelado não a alcança). Decisão do Claude, 30/11: como a venda cancelada ("a comanda diz 'Estornada'"),
 * o plano cancelado com tudo estornado é a comanda Paga e Estornada, no dia do primeiro pagamento, fora das abertas.
 */
const MIGRATIONS = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')

function ultimaMigrationQueMexeEm(funcao: string): string {
  const com = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
    .map(f => readFileSync(path.join(MIGRATIONS, f), 'utf8').replace(/\r/g, ''))
    .filter(s => s.includes(`public.${funcao}(`))
  return com[com.length - 1] ?? ''
}

describe('D4 da 51ª: o plano cancelado e estornado inteiro não é comanda aberta', () => {
  const sql = ultimaMigrationQueMexeEm('pdv_comandas')

  it('o plano CANCELADO com todo pagamento estornado conta como pago, no dia do primeiro pagamento', () => {
    expect(sql).toContain('min(t.created_at) as primeiro_de_todos')
    expect(sql).toMatch(/case when coalesce\(v\.estornada, false\)\s+and exists \(select 1 from public\.treatment_plans tp\s+where tp\.id = c\.treatment_plan_id and tp\.status::text in \('CANCELLED', 'REJECTED'\)\)\s+then v\.primeiro_de_todos end as v_desfeito_em/)
    // "Paga" e "paga em" do plano: o pagamento vivo, ou o plano desfeito com tudo estornado.
    expect(sql).toContain("$t$when 'PLANO' then coalesce(c.v_primeiro, c.v_desfeito_em)$t$")
  })

  it('troca de trecho no corpo vivo, e a conferência do que as outras puseram', () => {
    expect(sql).toContain('create or replace function pg_temp.trocar_no_corpo')
    expect(sql).not.toMatch(/create function pg_temp\./)
    for (const t of [
      "'maquininha', x.maquininha",
      "where s.origem in ('VENDA', 'PLANO') and coalesce(s.v_forma, '') <> 'A_RECEBER'",
      'ps.price - coalesce(ps.valor_devolvido, 0)',
      "then 'Crédito interno'",
      "coalesce(nullif(s.descricao, ''), s.quantity || '× ' || p.name)",
    ]) expect(sql, t).toContain(t)
    expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })
})
