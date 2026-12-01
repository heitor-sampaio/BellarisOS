import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { creditoDesligaOBotao } from '@/lib/creditos/saldo-na-tela'

/**
 * A6 da 54ª simulação (R68, o Heitor, 30/11: "Botão desligado, frase 'Crédito
 * insuficiente'"): escolhido o crédito interno, o "Receber" ficava LIGADO de 1 a
 * 3 segundos, até o saldo chegar, e só então desligava (C12). Enquanto o saldo
 * carrega, o botão nasce desligado, sem frase nova; se a leitura falha, não
 * trava (o banco recusa de qualquer jeito).
 */
const fonte = readFileSync(join(__dirname, '..', 'components', 'shared', 'saldo-do-credito.tsx'), 'utf8')

describe('o botão com o crédito interno', () => {
  it('desliga enquanto o saldo carrega, se há algo no crédito', () => {
    expect(creditoDesligaOBotao({ carregando: true, saldo: null }, 180)).toBe(true)
    expect(creditoDesligaOBotao({ carregando: true, saldo: null }, 0)).toBe(false)
  })
  it('desliga com o saldo que não cobre, e liga com o que cobre', () => {
    expect(creditoDesligaOBotao({ carregando: false, saldo: 100 }, 180)).toBe(true)
    expect(creditoDesligaOBotao({ carregando: false, saldo: 180 }, 180)).toBe(false)
  })
  it('a leitura que falhou não trava (o banco é a defesa)', () => {
    expect(creditoDesligaOBotao({ carregando: false, saldo: null }, 180)).toBe(false)
  })
  it('o hook de todos os botões (useCreditoInsuficiente) usa a mesma regra, e a falha da leitura termina o carregando', () => {
    expect(fonte).toMatch(/creditoDesligaOBotao\(/)
    expect(fonte).toMatch(/\.catch\(/)
  })
})
