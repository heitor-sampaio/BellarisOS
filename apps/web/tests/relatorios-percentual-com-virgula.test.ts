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
 * não divide). O "% do Total" da tabela por procedimento também (o Heitor, 28/11,
 * à R52: "Com vírgula, e o teste confere "100,0%" (a proposta)"):
 * e2e/indicadores-uma-conta-so.spec.ts confere "100,0%".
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

  it('o "% do Total" da tabela por procedimento formata com o formatPercent', () => {
    const f = ler('components/admin/reports-bi-view.tsx')
    expect(f).not.toMatch(/participacaoPct\(d\.receita, totalRev\) \?\? 0\)\.toFixed\(1\)/)
    expect(f).toMatch(/formatPercent\(participacaoPct\(d\.receita, totalRev\) \?\? 0\)/)
    expect(formatPercent(100)).toBe('100,0%')
  })

})
