import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D12 da 48ª (CLAUDE.md §14, "Botão que a pessoa não pode usar: a tela
 * esconde"; AG-32: agendar é da Agenda em Gerenciar): o cartão do tratamento na
 * ficha dizia "Abrir para ver e agendar as sessões" a quem não agenda. Quem não
 * tem a Agenda em Gerenciar (ou a ficha arquivada) lê "Abrir para ver as sessões".
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('D12: o cartão do tratamento só promete agendar a quem agenda', () => {
  it('o texto depende de podeAgendar', () => {
    const f = fonte('components/branch/client-profile.tsx')
    expect(f).toMatch(/\{!podeAgendar \|\| arquivada \? 'Abrir para ver as sessões' : pacote\.sessoesPresas \? 'Abrir para ver as sessões' : 'Abrir para ver e agendar as sessões'\}/)
  })
})
