import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A9 da 54ª (princípio 3): enquanto uma troca de período, de recorte ou de aba
 * não chega, o `useSearchParams` ainda é o da URL de antes, e o seletor que
 * se usa nesse meio-tempo monta a URL sem a troca anterior (o recorte voltava
 * a "Rede inteira"; o inverso perdia o período). O `PeriodSelector` navega
 * numa transição e trava enquanto ela não termina; nos Relatórios, ele e o
 * recorte dividem a mesma transição.
 */
const ler = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('A9: os seletores esperam a troca terminar', () => {
  it('o PeriodSelector navega numa transição e trava enquanto ela corre', () => {
    const f = ler('components/admin/period-selector.tsx')
    expect(f).toMatch(/useTransition\(\)/)
    expect(f).toMatch(/iniciar\(\(\) => router\.push\(/)
    expect(f).not.toMatch(/^\s*router\.push\(/m)
    expect(f).toMatch(/pointerEvents: 'none'/)
  })

  it('nos Relatórios, o período e o recorte dividem a mesma transição', () => {
    const f = ler('components/admin/reports-bi-view.tsx')
    expect(f).toMatch(/<PeriodSelector[^>]*navegar=\{/)
  })
})
