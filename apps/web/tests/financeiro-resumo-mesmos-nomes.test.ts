import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"): o Resumo do Financeiro tem os
 * mesmos nomes na unidade e na rede. A unidade dizia "Receita Bruta" e "Lucro
 * Líquido"; a rede, "Receita total" e "Resultado líquido" — o mesmo número com
 * dois nomes. Os dois portais leem os nomes de um lugar só
 * (`lib/financeiro/nomes-do-resumo.ts`).
 */

const WEB = join(__dirname, '..')
const ler = (caminho: string) => readFileSync(join(WEB, caminho), 'utf8')
const UNIDADE = 'components/branch/financial-hub.tsx'
const REDE = 'components/admin/admin-financial-view.tsx'

describe('o Resumo do Financeiro: os mesmos nomes na unidade e na rede', () => {
  it('os nomes são "Receita bruta" e "Lucro líquido"', async () => {
    const { NOMES_DO_RESUMO } = await import('@/lib/financeiro/nomes-do-resumo')
    expect(NOMES_DO_RESUMO.receita).toBe('Receita bruta')
    expect(NOMES_DO_RESUMO.lucro).toBe('Lucro líquido')
    expect(NOMES_DO_RESUMO.despesas).toBe('Despesas pagas (caixa)')
  })

  it('os dois portais usam os nomes de um lugar só, e nenhum dos velhos sobra', () => {
    for (const arquivo of [UNIDADE, REDE]) {
      const t = ler(arquivo)
      expect(t, arquivo).toContain('NOMES_DO_RESUMO.receita')
      expect(t, arquivo).toContain('NOMES_DO_RESUMO.lucro')
      for (const velho of ['"Receita Bruta"', '"Lucro Líquido"', "'Receita total'", '"Resultado líquido"', "'Receita da unidade'"]) {
        expect(t, `${arquivo}: ${velho}`).not.toContain(velho)
      }
    }
  })
})
