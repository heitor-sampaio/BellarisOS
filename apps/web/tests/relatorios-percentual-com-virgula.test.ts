import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { formatPercent } from '@estetica-os/utils'
import { percent } from '@/lib/metrics/period'

/**
 * D10 da 44ª: os percentuais dos gráficos de Relatórios → Clientes (faixa
 * etária, gênero) saíam com ponto ("33.3%"). `docs/regras/design.md`: "percentuais
 * com vírgula (`12,4%`)". O padrão do `DonutChart` era `toFixed(1)`; passa pelo
 * `formatPercent` do sistema, com o percentual de `lib/metrics` (§13.1: a tela
 * não divide). O "% do Total" da tabela por procedimento fica com o ponto até o
 * Heitor responder a R52 (e2e/indicadores-uma-conta-so.spec.ts:272 exige "100.0%").
 */
const ler = (f: string) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8')

describe('os percentuais dos Relatórios com vírgula', () => {
  it('um terço é "33,3%"', () => {
    expect(formatPercent(percent(1, 3) ?? 0)).toBe('33,3%')
  })

  it('o padrão do DonutChart formata com o formatPercent, sem dividir na tela', () => {
    const f = ler('components/admin/reports-charts.tsx')
    expect(f).not.toMatch(/toFixed\(1\)\}%/)
    expect(f).toMatch(/formatPercent\(percent\(v, tot\) \?\? 0\)/)
  })

})
