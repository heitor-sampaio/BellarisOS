import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * R101, item 5 (o Heitor, 10/12: "Os oito entram: reproduz e corrige o que se
 * confirmar"). Reproduzido em produção: o campo "Prazo da operadora (dias)"
 * descartava o "-" e o "." na digitação, sem dizer nada: "-5" virava 5 e
 * "30.5" virava 305, e a tela gravava com "Salvo.". Princípio 2: o impossível
 * (prazo negativo, dia quebrado) se recusa; nada muda o número em silêncio.
 */

const WEB = path.resolve(__dirname, '..')
const fonte = (...p: string[]) => fs.readFileSync(path.join(WEB, ...p), 'utf8')

describe('o prazo da operadora fica como foi digitado', () => {
  it('o campo guarda o sinal, o ponto e a vírgula', async () => {
    const { prazoDoCampo } = await import('@/lib/financeiro/vezes-do-cartao')
    expect(prazoDoCampo('-5')).toBe('-5')
    expect(prazoDoCampo('30.5')).toBe('30.5')
    expect(prazoDoCampo('30,5')).toBe('30,5')
    expect(prazoDoCampo('45')).toBe('45')
  })

  it('o negativo e o dia quebrado são recusados, não trocados', async () => {
    const { diasDoPrazo, recusaDoPrazoDaOperadora } = await import('@/lib/financeiro/vezes-do-cartao')
    expect(diasDoPrazo('-5')).toBe(-5)
    expect(diasDoPrazo('30,5')).toBe(30.5)
    expect(recusaDoPrazoDaOperadora(diasDoPrazo('-5'))).toBe('O prazo da operadora é de pelo menos 1 dia.')
    expect(recusaDoPrazoDaOperadora(diasDoPrazo('30.5'))).toBe('O prazo da operadora é em dias inteiros.')
    expect(recusaDoPrazoDaOperadora(diasDoPrazo('30,5'))).toBe('O prazo da operadora é em dias inteiros.')
    expect(recusaDoPrazoDaOperadora(diasDoPrazo('45'))).toBeNull()
  })

  it('a tela não apaga o que não é dígito', () => {
    const tela = fonte('components', 'admin', 'settings-comissoes.tsx')
    expect(tela).not.toMatch(/prazo: e\.target\.value\.replace\(\/\\D\/g/)
    expect(tela).not.toMatch(/const v = e\.target\.value\.replace\(\/\\D\/g, ''\)\.slice\(0, DIGITOS_DO_PRAZO\)/)
    expect(tela.match(/prazoDoCampo\(e\.target\.value\)/g)?.length).toBe(2)
    expect(tela.match(/diasDoPrazo\(/g)?.length).toBeGreaterThanOrEqual(2)
  })
})
