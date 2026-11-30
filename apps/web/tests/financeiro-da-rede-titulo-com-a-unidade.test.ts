import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A3 da 50ª simulação (princípio 3: o que a tela mostra é o que vale; DB-04 —
 * no dashboard da rede com ?unidade=, o título é a unidade; Decisão do Claude
 * nº 8 da 50ª, 29/11: o Financeiro e as Comissões seguem o mesmo critério).
 * Com uma unidade filtrada, o título continuava "Financeiro da Rede".
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const ARQUIVO = 'lib/financeiro/titulo-do-financeiro.ts'

describe('o título do Financeiro da rede diz a unidade filtrada', () => {
  it('a régua, num lugar só', async () => {
    expect(existsSync(join(__dirname, '..', ARQUIVO)), ARQUIVO).toBe(true)
    const { tituloDoFinanceiroDaRede } = await import('@/lib/financeiro/titulo-do-financeiro')
    expect(tituloDoFinanceiroDaRede({ umaUnidade: false, unidade: null })).toBe('Financeiro da Rede')
    expect(tituloDoFinanceiroDaRede({ umaUnidade: false, unidade: 'Lichia São João del-Rei' })).toBe('Financeiro — Lichia São João del-Rei')
    // Na rede de uma unidade (D-19), "Financeiro", como sempre.
    expect(tituloDoFinanceiroDaRede({ umaUnidade: true, unidade: null })).toBe('Financeiro')
  })

  it('o Financeiro e as Comissões da rede a usam, com a unidade do filtro', () => {
    const fin = fonte('components/admin/admin-financial-view.tsx')
    expect(fin).toMatch(/tituloDoFinanceiroDaRede\(\{ umaUnidade, unidade: statDaUnidade\?\.name \?\? null \}\)/)
    expect(fin).not.toContain("umaUnidade ? 'Financeiro' : 'Financeiro da Rede'")
    const com = fonte('app/admin/financeiro/comissoes/page.tsx')
    expect(com).toMatch(/titulo: tituloDoFinanceiroDaRede\(\{/)
    expect(com).not.toContain("'Financeiro da Rede'")
  })
})
