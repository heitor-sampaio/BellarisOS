import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A7 da 54ª simulação: a variação dos cartões dizia só "vs anterior" (ou "vs.
 * mês anterior" no dia 1º às 02:30, quando a comparação é com 01/11 até 02:30).
 * Cada tela recebe o rótulo curto de `rotuloDoAnterior` (lib/metrics/period),
 * calculado no servidor no fuso da janela, e o mostra ao lado da variação.
 */
const ler = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

const TELAS: { pagina: string; componente: string; semRotulo: RegExp }[] = [
  { pagina: 'app/admin/dashboard/page.tsx',        componente: 'components/admin/admin-dashboard-view.tsx', semRotulo: /vs\. mês anterior/ },
  { pagina: 'components/admin/reports-bi-section.tsx', componente: 'components/admin/reports-bi-view.tsx',  semRotulo: /\}\s*vs anterior/ },
  { pagina: 'app/[slug]/financeiro/page.tsx',       componente: 'components/branch/financial-hub.tsx',      semRotulo: />vs anterior</ },
  { pagina: 'app/admin/financeiro/page.tsx',        componente: 'components/admin/admin-financial-view.tsx', semRotulo: /% vs\. período anterior/ },
]

describe('A7: a variação diz com o que compara', () => {
  for (const t of TELAS) {
    it(`${t.componente} recebe o rótulo do anterior da página`, () => {
      expect(ler(t.pagina)).toMatch(/comparadoCom=\{rotuloDoAnterior\(/)
      const fonte = ler(t.componente)
      expect(fonte).toMatch(/comparadoCom/)
      expect(fonte).not.toMatch(t.semRotulo)
    })
  }

  it('o dashboard da unidade diz o pedaço do mês anterior, não "mês anterior"', () => {
    const fonte = ler('app/[slug]/dashboard/page.tsx')
    expect(fonte).toMatch(/vs\. \{rotuloDoAnterior\(period, fuso, now\)/)
    expect(fonte).not.toMatch(/>vs\. mês anterior</)
  })
})
