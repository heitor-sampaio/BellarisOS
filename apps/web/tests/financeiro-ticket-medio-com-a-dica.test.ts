import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D9 da 48ª simulação (TM-02: o ticket médio tem o mesmo nome e o mesmo número
 * em toda tela, "o Financeiro da unidade" entre elas, e a conta — "Pago pelas
 * clientes ÷ 2 clientes que pagaram" — está na dica "Como o ticket médio é
 * contado"). O cartão "Ticket médio" do Financeiro da unidade não tinha dica.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('o Ticket médio do Financeiro da unidade tem a dica da conta', () => {
  it('o cartão usa a dica do ticket (o mesmo rótulo das outras telas) e diz quantas clientes pagaram', () => {
    const hub = fonte('components/branch/financial-hub.tsx')
    const cartao = hub.slice(hub.indexOf('label="Ticket médio"') - 400, hub.indexOf('label="Ticket médio"') + 900)
    expect(cartao).toMatch(/rotuloDaDica=\{DEFINICOES\.ticket\.rotulo\}/)
    expect(cartao).toContain('data-conta-do-ticket')
    expect(cartao).toMatch(/clientesQuePagaram === 1 \? 'cliente que pagou' : 'clientes que pagaram'/)
  })
  it('a página manda as clientes que pagaram', () => {
    expect(fonte('app/[slug]/financeiro/page.tsx')).toMatch(/clientesQuePagaram=\{ticket\.total\.clientesQuePagaram\}/)
  })
})
