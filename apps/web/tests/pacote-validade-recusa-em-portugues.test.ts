import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * R101, item 2 (o Heitor, 10/12: "Os oito entram: reproduz e corrige o que se
 * confirmar"). Reproduzido em produção: o pacote com validade 0 ou -5 voltava
 * com a frase em inglês "Number must be greater than or equal to 1". Recusar o
 * impossível está certo (princípio 2); a frase é que tem de dizer o que fazer.
 */
describe('a validade do pacote recusa em português', () => {
  it('0 e negativo dizem a validade mínima; vazio é sem validade', async () => {
    const { recusaDaValidadeDoPacote } = await import('@/lib/pacotes/tamanho-e-valor')
    for (const v of [0, -5]) {
      expect(recusaDaValidadeDoPacote(v)).toBe('A validade é de pelo menos 1 dia. Deixe vazio para o pacote não vencer.')
    }
    expect(recusaDaValidadeDoPacote(1.5)).toBe('A validade é em dias inteiros.')
    expect(recusaDaValidadeDoPacote(null)).toBeNull()
    expect(recusaDaValidadeDoPacote(30)).toBeNull()
  })

  it('a action confere a validade antes do schema', () => {
    const acao = fs.readFileSync(path.resolve(__dirname, '..', 'actions', 'pacotes.ts'), 'utf8')
    const i = acao.indexOf('recusaDaValidadeDoPacote((entrada')
    expect(i).toBeGreaterThan(-1)
    expect(i).toBeLessThan(acao.indexOf('EntradaDoPacote.safeParse(entrada)'))
  })
})
