import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D10 da 48ª (princípio 3, decisão do Claude, 29/11): "1 pontos" sai também da
 * Auditoria e do pacote da LGPD — o mesmo singular da ficha e da configuração.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('um ponto é "1 ponto"', () => {
  it('a Auditoria diz "Creditou 1 ponto" e "1 ponto" no resumo do pagamento', () => {
    const f = fonte('lib/auditoria/frase.ts')
    expect(f).not.toMatch(/Creditou \$\{n\} pontos/)
    expect(f).not.toMatch(/Debitou \$\{n\} pontos/)
    expect(f).not.toMatch(/\$\{pontosDebitados\.toLocaleString\('pt-BR'\)\} pontos/)
  })
  it('a exportação da LGPD diz "1 ponto"', () => {
    expect(fonte('lib/lgpd/export.ts')).not.toMatch(/\$\{t\.points\} pontos/)
  })
})
