import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { consumoDoLote } from '@/lib/estoque/situacao'

/**
 * A2 da 54ª simulação (ES-19: o saldo na unidade de consumo, com o equivalente
 * em embalagens): o lote TX-C1 aparecia "0,36 frasco" na lista do Estoque, e o
 * saldo do produto, "36 UI". A linha do lote diz "36 UI · 0,36 frasco".
 */
const toxina = { unit: 'frasco', consumption_unit: 'UI', units_per_package: 100 }

describe('o lote na lista do Estoque diz o consumo (A2 da 54ª)', () => {
  it('o consumo do lote: "36 UI"; sem unidade de consumo, nada', () => {
    expect(consumoDoLote(0.36, toxina)).toBe('36 UI')
    expect(consumoDoLote(2, { unit: 'frasco', consumption_unit: null, units_per_package: null })).toBeNull()
  })
  it('a linha do lote leva o consumo antes da embalagem', () => {
    const v = readFileSync(path.resolve(__dirname, '../components/admin/admin-stock-view.tsx'), 'utf8')
    expect(v).toMatch(/\[consumoDoLote\(l\.quantidade, medidas\(p\)\), quantidadeComMedida\(l\.quantidade, p\.unit, 2\)\]\.filter\(Boolean\)\.join\(' · '\)/)
  })
})
