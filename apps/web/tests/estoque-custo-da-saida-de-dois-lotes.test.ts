import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A6 da 49ª (ES-18, princípio 3): o peeling da E13 tirou 2 ml do LOTE A
 * (R$ 3,00/ml) e 5 ml do LOTE B (R$ 3,40/ml) — R$ 23,00, R$ 3,2857/ml —, e o
 * Histórico disse "R$ 3,2855/ml" (R$ 22,9985). O arredondamento não era do custo
 * por embalagem: o lote guarda o saldo em EMBALAGENS com 4 casas
 * (`product_batches.quantity`), e cada saída de 7 ml (0,23333 frasco) gravou
 * 0,2333 — depois de quatro, o LOTE A tinha 0,0668 frasco (2,004 ml) para os
 * 2 ml que havia. `private.custo_da_saida_do_movimento` pesava os lotes por
 * essas embalagens × o rendimento: (2,004 × 3,00 + 4,996 × 3,40) ÷ 7.
 * Agora a conta é na unidade de CONSUMO, com 2 casas — o que o Histórico mostra
 * de cada lote ("Lote A: 2 ml · Lote B: 5 ml") —: (2 × 3,00 + 5 × 3,40) ÷ 7.
 * Troca de trechos no corpo VIVO, com a conferência da contagem.
 */
const DIR = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
const migration = (nome: RegExp) => {
  const f = readdirSync(DIR).filter(n => n.endsWith('.sql')).find(n => nome.test(n))
  return f ? readFileSync(join(DIR, f), 'utf8') : ''
}

describe('o custo da saída que pega dois lotes é o das partes em consumo', () => {
  const m = () => migration(/^202612283\d{5}_estoque_custo_da_saida_em_consumo\.sql$/)
  it('troca no corpo vivo de custo_da_saida_do_movimento, conferindo a contagem', () => {
    const s = m()
    expect(s, 'a migration existe').not.toBe('')
    expect(s).toContain("'private.custo_da_saida_do_movimento(uuid,uuid,numeric,uuid,numeric)'::regprocedure")
    expect(s).toMatch(/raise exception 'trecho % de %: achado % vez\(es\), esperado %'/)
  })
  it('o pedido e cada lote em consumo, com 2 casas; o peso é a parte em consumo, não a embalagem × o rendimento', () => {
    const s = m()
    expect(s).toContain('v_pedido_c := round(p_embalagens * v_fator, 2);')
    expect(s).toContain('v_tira_c := least(round(v_lote.v_qtd * v_fator, 2), v_pedido_c);')
    expect(s).toContain('v_tira_c := least(round(v_do_alvo * v_fator, 2), v_pedido_c);')
    expect(s).toContain('v_soma := v_soma + v_tira_c * v_custo;')
    expect(s).toContain('v_resto := greatest(round(p_embalagens * v_fator, 2) - v_coberto, 0);')
  })
  it('termina recarregando o esquema', () => {
    expect(m().trim().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })
})
