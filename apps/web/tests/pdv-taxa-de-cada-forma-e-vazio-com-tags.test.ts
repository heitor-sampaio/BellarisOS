import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as situacoes from '@/lib/pdv/situacoes'

/**
 * PDV (decisões do Claude, 29/11):
 *
 * D7 — no pagamento dividido, a 2ª forma no Crédito (a D10, Crédito 1x) não
 * dizia a taxa da maquininha, e a 1ª dizia. MQ-17: junto de TODO campo de
 * vezes no cartão, a taxa e o líquido (a quem tem o Financeiro em Ver — o
 * `AvisoDaTaxa` já decide quem vê). O combinado do contrato (só texto) segue
 * sem taxa (MQ-15), como na 1ª forma, também no débito.
 *
 * A2 — com uma tag, a lista abre em "Abertas" e dizia "Nenhuma comanda com
 * essas tags", e as pagas estavam em "Todas" (PV-02; princípio 7). O vazio diz
 * a aba, sem frase de explicação.
 */

const WEB = join(__dirname, '..')

describe('D7: a taxa da maquininha em cada forma do pagamento dividido', () => {
  const tela = readFileSync(join(WEB, 'components', 'shared', 'outras-formas.tsx'), 'utf8')
  it('a outra forma no crédito tem o aviso da taxa, como a 1ª', () => {
    expect(tela).toMatch(/import \{ AvisoDaTaxa \} from '@\/components\/shared\/aviso-da-taxa'/)
    expect(tela).toMatch(/\{!semMaquininha && <AvisoDaTaxa vezes=\{parte\.vezes\} bandeira=\{parte\.bandeira\} maquininha=\{parte\.maquininha\} total=\{valor\} \/>\}/)
  })
  it('o débito da outra forma segue o contrato sem taxa (semTaxa), como a 1ª', () => {
    expect(tela).toMatch(/<CampoDaBandeira metodo=\{parte\.metodo\}[^\n]*\n\s*semTaxa=\{semMaquininha\} \/>/)
  })
})

describe('A2: o vazio da lista com tags diz a aba', () => {
  const vazioComTags = (situacoes as Record<string, unknown>).vazioComTags as ((s: situacoes.SituacaoDoPdv) => string) | undefined
  it('existe', () => { expect(typeof vazioComTags).toBe('function') })
  it('Abertas, Fechadas hoje e Todas', () => {
    expect(vazioComTags?.('ABERTAS')).toBe('Nenhuma comanda aberta com essas tags.')
    expect(vazioComTags?.('PAGAS')).toBe('Nenhuma comanda fechada hoje com essas tags.')
    expect(vazioComTags?.('TODAS')).toBe('Nenhuma comanda hoje com essas tags.')
  })
  it('a tela usa o vazio da aba', () => {
    const pdv = readFileSync(join(WEB, 'components', 'shared', 'pdv', 'pdv-tela.tsx'), 'utf8')
    expect(pdv).not.toContain(`'Nenhuma comanda com essas tags.'`)
    expect(pdv).toContain('vazioComTags(situacao)')
  })
})
