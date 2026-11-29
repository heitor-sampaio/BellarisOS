import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { custoDoInsumoNaCalculadora, custoDoInsumoEhOUltimo } from '@/lib/estoque/custo-do-insumo'

/**
 * Depois do "Corrigir custo" do LOTE B (a entrada mais recente: R$ 120 → R$ 102
 * o frasco de 30 ml), a calculadora do Peeling seguia com R$ 4,00/ml, R$ 28,90 e
 * 89,7% — o esperado era R$ 3,40/ml. O formulário lia o `procedure_products.unit_cost`
 * gravado quando o insumo foi ligado (`pp.unit_cost ?? cost_price`), um retrato
 * que não acompanha a correção nem a entrada nova. PC-13: a calculadora usa o
 * último custo de compra; ES-18: a margem do catálogo usa o custo atual. A conta
 * é a de `metrics_custo_dos_procedimentos` (a margem do catálogo):
 * `coalesce(nullif(custo_de_consumo(p), 0), pp.unit_cost, 0)` — o custo de agora
 * do produto e, só sem ele, o que a rede digitou no insumo.
 */
const ler = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

const peeling = { cost_price: 102, units_per_package: 30, consumption_unit: 'ml' }

describe('a calculadora do procedimento usa o custo de agora do insumo', () => {
  it('o custo de consumo do produto vence o gravado no vínculo (R$ 3,40/ml, não R$ 4,00)', () => {
    expect(custoDoInsumoNaCalculadora(peeling, 4)).toBeCloseTo(3.4, 6)
  })
  it('sem unidade de consumo, o custo da embalagem', () => {
    expect(custoDoInsumoNaCalculadora({ cost_price: 0.5, units_per_package: null, consumption_unit: null }, 9)).toBe(0.5)
  })
  it('sem custo no produto, o que a rede digitou no insumo (o mesmo que a margem do catálogo usa)', () => {
    expect(custoDoInsumoNaCalculadora({ cost_price: 0, units_per_package: 30, consumption_unit: 'ml' }, 2.5)).toBe(2.5)
    expect(custoDoInsumoNaCalculadora({ cost_price: null, units_per_package: null, consumption_unit: null }, null)).toBe(0)
    expect(custoDoInsumoNaCalculadora(undefined, 1.25)).toBe(1.25)
  })
  it('o campo só se digita quando o produto não tem custo: com custo, a conta usa o dele', () => {
    expect(custoDoInsumoEhOUltimo(peeling)).toBe(true)
    expect(custoDoInsumoEhOUltimo({ cost_price: 0, units_per_package: 30, consumption_unit: 'ml' })).toBe(false)
    expect(custoDoInsumoEhOUltimo(undefined)).toBe(false)
  })
  it('o formulário abre e troca o insumo por essa conta, e trava o campo do custo de agora', () => {
    const f = ler('components/admin/procedure-form.tsx')
    expect(f).not.toContain('pp.unit_cost ?? products.find')
    expect(f).toMatch(/unit_cost: custoDoInsumoNaCalculadora\(products\.find\(p => p\.id === pp\.product_id\), pp\.unit_cost\)/)
    expect(f).toMatch(/travado=\{custoDoInsumoEhOUltimo\(prod\)\}/)
  })
})
