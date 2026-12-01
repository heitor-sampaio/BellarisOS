import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * D2 da 55ª simulação (vendas-financeiro: PV-15, "Com desconto, o item aparece cheio e o desconto numa linha
 * própria"; princípio 3): a comanda mista paga (o atendimento e dois produtos, desconto de R$ 40,50 repartido)
 * mostrava "Desconto −R$ 61,00". Os lançamentos somavam 40,50 (atendimento 20,00 + produtos 20,50); a soma do
 * `pdv_comandas` lia os lançamentos da venda dos produtos UMA VEZ POR ITEM da comanda (`comanda_itens` join
 * `financial_transactions` pela venda): dois produtos na mesma venda, o desconto dos produtos entrava duas vezes
 * (20,00 + 2 × 20,50 = 61,00). O mesmo valia para os pontos. Os lançamentos da venda entram uma vez só.
 */
const MIGRATIONS = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')

function ultimaMigrationQueMexeEm(funcao: string): string {
  const com = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
    .map(f => readFileSync(path.join(MIGRATIONS, f), 'utf8').replace(/\r/g, ''))
    .filter(s => s.includes(`public.${funcao}(`))
  return com[com.length - 1] ?? ''
}

describe('D2 da 55ª: o desconto e os pontos dos produtos da comanda contam uma vez', () => {
  const sql = ultimaMigrationQueMexeEm('pdv_comandas')

  it('os lançamentos da venda dos produtos se leem pela venda, sem repetir por item', () => {
    // O trecho que troca (o de antes, uma linha por item) e o que entra (a venda, uma vez).
    expect(sql).toContain(`$t$from public.comanda_itens i
            join public.financial_transactions t on t.product_sale_id = i.product_sale_id
           where i.comanda_id = s.id and t.type::text = 'INCOME' and t.estorno_de is null and t.is_paid$t$`)
    expect(sql).toContain(`$t$from public.financial_transactions t
           where t.product_sale_id in (select i.product_sale_id from public.comanda_itens i where i.comanda_id = s.id)
             and t.type::text = 'INCOME' and t.estorno_de is null and t.is_paid$t$`)
  })

  it('troca de trecho no corpo vivo, conferida, e termina recarregando o esquema', () => {
    expect(sql).toContain('create or replace function pg_temp.trocar_no_corpo')
    expect(sql).toContain("'public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure")
    expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })
})
