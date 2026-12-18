import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { recusaDoPrePagoDeGraca, RECUSA_DO_PRE_PAGO_DE_GRACA } from '@/lib/vendas/desconto'
import { contaDoDesconto } from '@/components/shared/campo-do-desconto'

/**
 * R127 (o Heitor, 18/12): "Dar presente é só pelo \"Conceder crédito\": o
 * pré-pago recusa 100% de desconto". O pré-pago que sairia de graça pelo
 * desconto é recusado na tela e na action; o desconto menor segue valendo.
 */
const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('o pré-pago recusa 100% de desconto (R127)', () => {
  it('o desconto que zera a venda é recusado, em % ou em R$', () => {
    expect(recusaDoPrePagoDeGraca(200, { tipo: 'PERCENTUAL', valor: 100 })).toBe(RECUSA_DO_PRE_PAGO_DE_GRACA)
    expect(recusaDoPrePagoDeGraca(200, { tipo: 'VALOR', valor: 200 })).toBe(RECUSA_DO_PRE_PAGO_DE_GRACA)
    expect(RECUSA_DO_PRE_PAGO_DE_GRACA).toMatch(/Conceder crédito/)
  })

  it('o desconto menor que a venda, sem desconto, e o procedimento de preço zero passam', () => {
    expect(recusaDoPrePagoDeGraca(200, { tipo: 'PERCENTUAL', valor: 99 })).toBeNull()
    expect(recusaDoPrePagoDeGraca(200, { tipo: 'VALOR', valor: 199.99 })).toBeNull()
    expect(recusaDoPrePagoDeGraca(200, null)).toBeNull()
    // Sem desconto não há presente pelo desconto: o preço zero é o da tabela.
    expect(recusaDoPrePagoDeGraca(0, null)).toBeNull()
  })

  it('a conta da tela recusa só quando pedido (o pré-pago); as outras vendas seguem aceitando 100%', () => {
    const cem = { tipo: 'PERCENTUAL' as const, texto: '100' }
    expect(contaDoDesconto(200, cem).recusa).toBeNull()
    expect(contaDoDesconto(200, cem, { semDescontoInteiro: true }).recusa).toBe(RECUSA_DO_PRE_PAGO_DE_GRACA)
  })

  it('a action e a tela do pré-pago usam a regra', () => {
    const action = ler('actions/pre-pago.ts')
    expect(action).toMatch(/recusaDoPrePagoDeGraca\(tabela, d\.data\)/)
    const tela = ler('components/shared/vender.tsx')
    expect(tela).toMatch(/contaDoDesconto\(tabela, desconto, \{ semDescontoInteiro: true \}\)/)
    expect(tela).toMatch(/<CampoDoDesconto [^>]*semDescontoInteiro/)
  })
})
