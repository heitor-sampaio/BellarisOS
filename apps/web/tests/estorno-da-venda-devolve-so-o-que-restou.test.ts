import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { vendaDoEstornoEmTexto } from '@/lib/financeiro/reabertura-do-estorno'

/**
 * PR-08 (catálogo): o que ainda está com a cliente se devolve "pelo estorno da venda, que devolve só o que
 * restou". Visto em produção (Conferência 1, 10/12): 2 Protetor + 1 Sérum, R$ 280 no Pix; 1 Protetor
 * devolvido em estorno parcial (R$ 90 no Pix) e 1 Sérum em crédito interno (R$ 100, o pagamento fica). O
 * "Estornar a venda" disse "A venda inteira: R$ 190,00 (Pix R$ 190,00)" e gravou R$ 190 no Pix: a cliente
 * recebeu R$ 380 contra R$ 280 pagos. O crédito interno que já voltou numa devolução de parte não volta de
 * novo em dinheiro, e o dinheiro devolvido nunca passa do pago.
 */
const sp = (s: string) => s.replace(/[  ]/g, ' ')

describe('PR-08: a janela do estorno da venda diz só o que restou', () => {
  it('o Pix de R$ 190 com R$ 100 já devolvidos em crédito interno: volta R$ 90', () => {
    const v = vendaDoEstornoEmTexto([
      { id: 'a', valor: 190, pago: true, metodo: 'PIX', vezes: null, pagoEm: '2026-12-10T12:00:00.000Z', criadoEm: '2026-12-10T12:00:00.000Z' },
    ], 100)
    expect(v.total).toBe(90)
    expect(sp(v.texto)).toBe('A venda inteira: R$ 90,00 (Pix R$ 90,00).')
  })

  it('volta do pagamento mais recente para trás (a ordem da devolução por estorno); o que fica é o crédito', () => {
    const v = vendaDoEstornoEmTexto([
      { id: 'a', valor: 100, pago: true, metodo: 'PIX', vezes: null, pagoEm: '2026-12-10T10:00:00.000Z', criadoEm: '2026-12-10T10:00:00.000Z' },
      { id: 'b', valor: 180, pago: true, metodo: 'CASH', vezes: null, pagoEm: '2026-12-10T11:00:00.000Z', criadoEm: '2026-12-10T11:00:00.000Z' },
    ], 100)
    expect(v.total).toBe(180)
    expect(sp(v.texto)).toBe('A venda inteira: R$ 180,00 (Dinheiro R$ 180,00).')
  })

  it('tudo o que foi pago já voltou em crédito: nada volta em dinheiro', () => {
    const v = vendaDoEstornoEmTexto([
      { id: 'a', valor: 100, pago: true, metodo: 'PIX', vezes: null, pagoEm: '2026-12-10T10:00:00.000Z', criadoEm: '2026-12-10T10:00:00.000Z' },
    ], 100)
    expect(v.total).toBe(0)
    expect(sp(v.texto)).toBe('A venda inteira: R$ 0,00.')
  })
})

describe('PR-08: o banco devolve só o que restou (produto_estornar_venda e produto_devolver_itens)', () => {
  const pasta = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
  const nome = readdirSync(pasta).find(f => /^2027012930\d{4}_estorno_da_venda_sem_o_credito_ja_devolvido\.sql$/.test(f))
  const sql = nome ? readFileSync(join(pasta, nome), 'utf8').replace(/\r/g, '') : ''

  it('a migration existe, na faixa da área', () => {
    expect(nome, 'supabase/migrations/2027012930…_estorno_da_venda_sem_o_credito_ja_devolvido.sql').toBeTruthy()
  })

  it('o crédito já devolvido da venda é uma conta só, fechada à sessão', () => {
    expect(sql).toMatch(/create or replace function private\.produto_credito_da_venda\(p_venda uuid\)/)
    expect(sql).toContain("r.retrato ->> 'destino' = 'CREDITO'")
    expect(sql).toContain('distinct on (r.created_at)')
    expect(sql).toContain('revoke all on function private.produto_credito_da_venda(uuid) from public, anon, authenticated;')
    expect(sql).toContain('grant execute on function private.produto_credito_da_venda(uuid) to service_role;')
  })

  it('o estorno da venda leva o pago menos o crédito já devolvido, e o resto fica no pagamento', () => {
    expect(sql).toMatch(/trocar_no_corpo\(\s*'public\.produto_estornar_venda\(uuid, uuid, text, text, boolean\)'::regprocedure/)
    expect(sql).toContain('private.produto_credito_da_venda(p_venda)')
    expect(sql).toContain("'Estorno parcial: ' || v_tx.description")
    expect(sql).toContain('No cartão, o estorno é do pagamento inteiro:')
  })

  it('a devolução de parte seguinte não conta de novo o que já virou crédito', () => {
    expect(sql).toMatch(/trocar_no_corpo\(\s*'public\.produto_devolver_itens\(uuid, uuid, uuid, text, text, jsonb, boolean, text, numeric, boolean, text, jsonb\)'::regprocedure/)
    expect(sql).toContain('v_pago := greatest(0, round(v_pago - private.produto_credito_da_venda(v_v.id), 2));')
  })

  it('sem política nova, e o PostgREST recarrega', () => {
    expect(sql).not.toMatch(/create policy/i)
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})
