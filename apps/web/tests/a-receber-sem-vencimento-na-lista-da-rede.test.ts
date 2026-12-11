import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * R101, item 8 (o Heitor, 10/12: "Os oito entram: reproduz e corrige o que se
 * confirmar"). Na reprodução, a lista A receber do portal da REDE mostrava a
 * data de criação ("10/12/2026") no em aberto sem vencimento, e a da unidade,
 * "Sem vencimento". A regra (A4 da 36ª, princípio 3) pede "Sem vencimento" nas
 * duas listas do Financeiro.
 */
const ler = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('a lista do Financeiro da rede', () => {
  it('diz "Sem vencimento" no em aberto sem data, como a da unidade', () => {
    const tela = ler('components/admin/admin-financial-view.tsx')
    expect(tela).toContain("from '@/lib/financeiro/vencimentos'")
    const celula = tela.slice(tela.indexOf('<td data-label="Data"'), tela.indexOf('</td>', tela.indexOf('<td data-label="Data"')))
    expect(celula).toContain('emAbertoSemVencimento({ pago: t.is_paid, vencimento: t.due_date, estornado: estornada })')
    expect(celula).toContain('SEM_VENCIMENTO')
    expect(celula).toContain('data-sem-vencimento')
  })
})
