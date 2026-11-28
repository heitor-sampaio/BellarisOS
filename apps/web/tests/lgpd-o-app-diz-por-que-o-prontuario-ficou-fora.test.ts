import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { prontuarioNaSolicitacao, rotuloDoProntuarioNoApp } from '@/lib/lgpd/situacao-do-prontuario'

/**
 * crm-inbox:LG-07 ("o pacote e o resumo do pedido dizem por quê … não foi
 * liberado"): o PDF e o JSON do pedido negado diziam que a equipe não liberou
 * o prontuário; o app, só "Prontuário não incluído". O rótulo do app usa as
 * mesmas palavras do pacote, da mesma constante.
 */
describe('o pedido negado diz no app por que o prontuário ficou fora', () => {
  it('o rótulo do negado tem as palavras do pacote', () => {
    const doPacote = prontuarioNaSolicitacao('denied', false).replace(/^pedido — /, '')
    expect(doPacote).toBe('não liberado pela equipe')
    expect(rotuloDoProntuarioNoApp('denied')).toBe(`Prontuário ${doPacote}`)
  })

  it('o em análise e o incluído seguem como eram', () => {
    expect(rotuloDoProntuarioNoApp('pending')).toBe('Prontuário em análise')
    expect(rotuloDoProntuarioNoApp('approved')).toBe('Prontuário incluído')
    expect(rotuloDoProntuarioNoApp('not_requested')).toBeNull()
  })

  it('o cartão do app lê o rótulo daí', () => {
    const cartao = readFileSync(join(__dirname, '..', 'components/client-portal/data-request-card.tsx'), 'utf8')
    expect(cartao).not.toContain('Prontuário não incluído')
    expect(cartao).toMatch(/rotuloDoProntuarioNoApp\(/)
  })
})
