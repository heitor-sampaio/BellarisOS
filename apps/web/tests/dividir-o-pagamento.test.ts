import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * R54 (o Heitor, 29/11: '"Dividir o pagamento", depois "Mais uma forma"'): o
 * botão que divide o pagamento à vista diz o que faz. "+ Outra forma" parecia
 * uma forma a mais (como o cheque), não o jeito de dividir. Só o nome muda: sem
 * teto de formas, e a primeira fica com o que falta.
 */
describe('o botão que divide o pagamento', () => {
  it('"Dividir o pagamento" antes da primeira divisão, "Mais uma forma" depois', async () => {
    const { rotuloDoDividir } = await import('@/lib/checkout/varias-formas')
    expect(rotuloDoDividir(0)).toBe('Dividir o pagamento')
    expect(rotuloDoDividir(1)).toBe('Mais uma forma')
    expect(rotuloDoDividir(5)).toBe('Mais uma forma')
  })
  it('a tela usa o rótulo (e não escreve "Outra forma")', () => {
    const tela = readFileSync(join(__dirname, '..', 'components/shared/outras-formas.tsx'), 'utf8')
    expect(tela).toContain('rotuloDoDividir(outras.length)')
    expect(tela).not.toMatch(/>\s*Outra forma\s*</)
  })
})
