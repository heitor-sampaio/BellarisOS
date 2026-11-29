import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * D4 da 49ª simulação (vendas-financeiro:FC-03, "o que os pontos pagaram inteiro é um lançamento de R$ 0, mostrado
 * como 'Sem forma (pontos)'"; fidelidade:PD-03): a C10 pagou a limpeza toda com o voucher (lançamento de R$ 0,00, sem
 * forma), e o Fechamento do dia não tinha a linha. `metrics_fechamento_do_dia` classificava PONTOS, mas o
 * `where r.amount <> 0` descartava antes o lançamento de R$ 0. Passa só o R$ 0 sem forma e com pontos ou voucher
 * (o PONTOS da classificação); nenhum outro R$ 0 entra.
 */
const MIGRATIONS = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')

function ultimaMigrationQueMexeEm(funcao: string): string {
  const com = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
    .map(f => readFileSync(path.join(MIGRATIONS, f), 'utf8').replace(/\r/g, ''))
    .filter(s => s.includes(`public.${funcao}(`))
  return com[com.length - 1] ?? ''
}

describe('D4 da 49ª: o pago todo com pontos ou voucher no Fechamento do dia', () => {
  it('o lançamento de R$ 0 sem forma e com pontos ou voucher entra (a linha "Sem forma (pontos)")', () => {
    const sql = ultimaMigrationQueMexeEm('metrics_fechamento_do_dia')
    expect(sql).toContain(
      "where r.amount <> 0 or (r.payment_method is null and coalesce(r.loyalty_discount, 0) > 0 and r.estorno_de is null)")
  })
})
