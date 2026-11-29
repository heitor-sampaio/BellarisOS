import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { giroNaTela, DICA_DO_GIRO } from '@/lib/estoque/situacao'

/**
 * O cartão "Giro" do Estoque mostrava R$ 160,20 — o consumo — enquanto os
 * Relatórios → Estoque davam o giro em % (19,6% = 160,20 ÷ 816): o mesmo nome,
 * dois números (ES-21: "O giro é o consumo do período dividido pelo valor em
 * estoque de agora, em %"; princípio 3). O cartão mostra o % da MESMA função
 * dos Relatórios (`giroDoEstoque`, lib/metrics), e o consumo em R$ fica no
 * detalhe, embaixo do número. Sem valor em estoque, "—" (DI-06).
 */
const ler = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')

describe('o Giro do Estoque é o % dos Relatórios', () => {
  it('19,6% = R$ 160,20 ÷ R$ 816,00; sem valor em estoque, "—"', () => {
    expect(giroNaTela({ consumo: 160.2, valorEmEstoque: 816 })).toBe('19,6%')
    expect(giroNaTela({ consumo: 10, valorEmEstoque: 0 })).toBe('—')
  })

  it('as duas páginas do Estoque mostram o %, com o consumo em R$ no detalhe', () => {
    for (const pagina of ['app/admin/estoque/page.tsx', 'app/[slug]/estoque/page.tsx']) {
      const src = ler(pagina)
      expect(src, pagina).not.toMatch(/value:\s+fmtBRL\(valorGiro\)/)
      expect(src, pagina).toMatch(/value:\s+giroNaTela\(\{ consumo: valorGiro, valorEmEstoque: valorEstoque \}\)/)
      expect(src, pagina).toMatch(/detalhe:\s+`\$\{fmtBRL\(valorGiro\)\} de \$\{DETALHE_DO_GIRO\}`/)
    }
  })

  it('a conta do giro sai de lib/metrics (giroDoEstoque), não da tela', () => {
    expect(ler('lib/estoque/situacao.ts')).toMatch(/giroDoEstoque\(/)
  })

  it('a dica diz a conta do número que o cartão mostra', () => {
    expect(DICA_DO_GIRO).toMatch(/valor em estoque de agora/)
    expect(DICA_DO_GIRO).toMatch(/insumos usados nos atendimentos deste mês/)
  })
})
