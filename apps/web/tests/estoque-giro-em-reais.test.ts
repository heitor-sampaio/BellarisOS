import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as situacao from '@/lib/estoque/situacao'
import * as resultado from '@/lib/metrics/resultado'

/**
 * R58 (o Heitor, 2026-11-29: "o objetivo é saber quanto R$ foi
 * gasto/consumigo/girado/movimentado, não é uma métrica de comparação. Faz
 * tudo em reais."). O Giro é o consumo dos insumos dos atendimentos em R$, em
 * todo lugar: o cartão do Estoque (unidade e rede) volta aos reais (a D6 da
 * 49ª o tinha passado ao %), o dashboard da rede segue em reais, e o "Giro (%)"
 * dos Relatórios → Estoque sai — o consumo em R$ já está ali ("Consumo no
 * Período"). Sem o %, a função dele (`giroDoEstoque`) sai de lib/metrics.
 */
const ler = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

describe('o Giro é em reais em todo lugar (R58)', () => {
  it('o cartão do Estoque mostra o consumo em R$, nas duas telas', () => {
    for (const pagina of ['app/[slug]/estoque/page.tsx', 'app/admin/estoque/page.tsx']) {
      const src = ler(pagina)
      expect(src, pagina).toMatch(/value:\s+fmtBRL\(valorGiro\)/)
      expect(src, pagina).not.toMatch(/giroNaTela/)
    }
    expect('giroNaTela' in situacao).toBe(false)
  })
  it('a dica do Giro não fala em %', () => {
    expect(situacao.DICA_DO_GIRO).not.toMatch(/%/)
    expect(situacao.DICA_DO_GIRO).toMatch(/insumos usados nos atendimentos deste mês/)
  })
  it('os Relatórios não têm o "Giro (%)", e lib/metrics não tem a conta dele', () => {
    const tela = ler('components/admin/reports-bi-view.tsx')
    expect(tela).not.toMatch(/Giro \(%\)/)
    expect(tela).not.toMatch(/giroDoEstoque/)
    expect('giroDoEstoque' in resultado).toBe(false)
  })
})
