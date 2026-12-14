import { describe, it, expect } from 'vitest'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { PARADAS } from '@/lib/tour/paradas'

/**
 * Cada cartão do tour leva a imagem da tela em uso (desenho do tour, 14/12),
 * capturada da rede de demonstração por `scripts/capturar-tour.mjs`. As
 * boas-vindas não têm imagem (o cartão de canto é curto).
 */
describe('as imagens do tour', () => {
  const chaves = Object.keys(PARADAS).filter(k => k !== 'boas-vindas')
  it.each(chaves)('a parada %s tem a imagem, com até 400 KB', chave => {
    const arq = join(__dirname, '..', 'public', 'tour', `${chave}.png`)
    expect(existsSync(arq), `falta public/tour/${chave}.png`).toBe(true)
    expect(statSync(arq).size, `${chave}.png passa de 400 KB`).toBeLessThanOrEqual(400 * 1024)
  })
})
