import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Adendo da D2 da 62ª simulação (CLAUDE.md §14: erro descartado). O
 * acompanhamento da importação lia o andamento a cada 2 s com um
 * `.catch(() => {})`: se a leitura falhava (ou não achava a importação), a tela
 * ficava em "Em andamento" para sempre, sem dizer nada. A falha passageira
 * segue tentando no próximo intervalo; a partir da terceira seguida, a tela diz
 * que não consegue acompanhar, e volta ao normal quando uma leitura dá certo.
 */
const tela = readFileSync(join(__dirname, '..', 'components/branch/importador-de-contatos.tsx'), 'utf8')

describe('o acompanhamento da importação não descarta o erro', () => {
  it('uma ou duas falhas seguidas são passageiras; a terceira se mostra', async () => {
    const { acompanhamentoFalhou } = await import('@/lib/importacao/o-que-entra')
    expect(acompanhamentoFalhou(0)).toBe(false)
    expect(acompanhamentoFalhou(2)).toBe(false)
    expect(acompanhamentoFalhou(3)).toBe(true)
  })

  it('a tela conta as falhas (o erro e a importação não achada), zera no acerto e mostra o aviso', () => {
    expect(tela).not.toMatch(/\.catch\(\(\) => \{\}\)/)
    expect(tela).toMatch(/acompanhamentoFalhou\(falhasDoAcompanhamento\)/)
    expect(tela).toMatch(/data-acompanhamento-falhou/)
    expect(tela).toMatch(/setFalhasDoAcompanhamento\(0\)/)
  })
})
