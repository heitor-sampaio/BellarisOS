import { describe, it, expect } from 'vitest'
import { linhasDaConferencia } from '@/lib/financeiro/conferencia-do-fechamento'
import { rotuloDaFormaDoFechamento } from '@/lib/financeiro/formas'

/**
 * FC-03, da conferência das regras sem teste (17/12): os pontos ("Sem forma
 * (pontos)") e o "Sem forma de pagamento" não se conferem no Fechamento do dia,
 * nem com entrada no dia nem com um conferido gravado no último fechamento.
 */
describe('FC-03: as linhas sem forma não se conferem', () => {
  it('FC-03: os rótulos das duas linhas são os da tela', () => {
    expect(rotuloDaFormaDoFechamento('PONTOS')).toBe('Sem forma (pontos)')
    expect(rotuloDaFormaDoFechamento('SEM_FORMA')).toBe('Sem forma de pagamento')
  })

  it('FC-03: PONTOS e SEM_FORMA com movimento no dia ficam sem o campo; o Pix ao lado tem', () => {
    const linhas = linhasDaConferencia({
      formas: [
        { forma: 'PONTOS', entradas: 0, saidas: 0, saldo: 0 },
        { forma: 'SEM_FORMA', entradas: 50, saidas: 300, saldo: -250 },
        { forma: 'PIX', entradas: 200, saidas: 0, saldo: 200 },
      ],
      esperadoDinheiro: 0, ultimo: null,
    })
    const pontos = linhas.find(l => l.forma === 'PONTOS')!
    const semForma = linhas.find(l => l.forma === 'SEM_FORMA')!
    expect(pontos.conferivel).toBe(false)
    expect(pontos.conferido).toBeNull()
    expect(semForma.conferivel).toBe(false)
    expect(semForma.conferido).toBeNull()
    expect(linhas.find(l => l.forma === 'PIX')!.conferivel).toBe(true)
  })

  it('FC-03: nem um conferido gravado no último fechamento faz a linha sem forma pedir conferência', () => {
    const linhas = linhasDaConferencia({
      formas: [
        { forma: 'PONTOS', entradas: 0, saidas: 0, saldo: 0 },
        { forma: 'SEM_FORMA', entradas: 0, saidas: 80, saldo: -80 },
      ],
      esperadoDinheiro: 0,
      ultimo: {
        contado: 0, diferenca: 0,
        conferido: { PONTOS: 0, SEM_FORMA: -80 },
        resumo: [
          { forma: 'PONTOS', entradas: 0, saidas: 0, saldo: 0 },
          { forma: 'SEM_FORMA', entradas: 0, saidas: 80, saldo: -80 },
        ],
      },
    })
    for (const forma of ['PONTOS', 'SEM_FORMA']) {
      const l = linhas.find(x => x.forma === forma)!
      expect(l.conferivel, forma).toBe(false)
      expect(l.conferido, forma).toBeNull()
      expect(l.diferenca, forma).toBeNull()
    }
  })
})
