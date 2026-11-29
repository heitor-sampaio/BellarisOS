import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Arremate do D4 da 47ª simulação (FU-02: "Todo dia e toda hora de uma unidade
 * saem no fuso dela"): o pagamento da "Linha do tempo" saía no relógio do portal
 * de quem olhava, como os agendamentos antes do D4. O lançamento leva o fuso da
 * unidade dele (`branch_id` → `fusoDaUnidade`), e o evento de pagamento sai
 * nele; o lançamento sem unidade fica no fuso da tela. Decisão do Claude, 29/11.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8').replace(/\r/g, '')

describe('o pagamento da linha do tempo, no relógio da unidade do lançamento', () => {
  it('o lançamento da ficha traz o fuso da unidade dele (sem unidade, nenhum)', () => {
    const ficha = fonte('components/branch/client-profile.tsx')
    const tipo = ficha.slice(ficha.indexOf('export interface ProfileTransaction'), ficha.indexOf('\n}', ficha.indexOf('export interface ProfileTransaction')))
    expect(tipo).toMatch(/\bfuso\?:\s+string \| null/)
    const fin = fonte('lib/clientes/financeiro-da-ficha.ts')
    expect(fin).toMatch(/fuso:\s+l\.branch_id \? \(fusos\.get\(l\.branch_id\) \?\? null\) : null/)
  })
  it('as duas fichas põem o fuso do lançamento no evento de pagamento', () => {
    for (const p of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
      const pagina = fonte(p)
      const pagamento = pagina.slice(pagina.indexOf('for (const tx of transactions)'), pagina.indexOf('for (const plan of'))
      expect(pagamento, p).toMatch(/type: 'PAYMENT'/)
      expect(pagamento, p).toMatch(/fuso: tx\.fuso \?\? null/)
    }
  })
})
