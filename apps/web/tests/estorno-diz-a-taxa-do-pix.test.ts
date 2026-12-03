import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textoDaComissaoETaxaDoEstorno } from '@/lib/financeiro/reabertura-do-estorno'

const sp = (s: string | null) => (s ?? '').replace(/ /g, ' ')
const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

/**
 * D3 da 66ª simulação (vendas-financeiro EX-05: "em qualquer recebimento … e
 * que a taxa da maquininha daquele pagamento sai da conta, sem dizer o valor da
 * taxa"; MQ-08: o Pix tem taxa própria; princípios 3 e 4). A janela do estorno
 * do Pix com taxa de 1% não dizia que a taxa sai da conta (a do cartão diz), e
 * a taxa de R$ 1,80 do Pix estornado saía do líquido de Crateús.
 * Decisão do Claude (DC10 da 66ª): a janela avisa a taxa de qualquer forma que
 * a teve, sem o valor, como faz com o cartão. O Pix sem taxa (0%, o padrão)
 * não fala em taxa.
 */
describe('D3 da 66ª: o estorno do Pix com taxa diz que a taxa sai da conta', () => {
  it('o Pix com taxa, sem comissão: só a taxa', () => {
    expect(sp(textoDaComissaoETaxaDoEstorno({ cartao: false, pix: true, comissoes: [], produto: false })))
      .toBe('A taxa do Pix deste pagamento sai da conta.')
  })
  it('o Pix com taxa e a comissão liberada', () => {
    expect(sp(textoDaComissaoETaxaDoEstorno({ cartao: false, pix: true, comissoes: [{ nome: 'Edilene', valor: 54 }], produto: false })))
      .toBe('A comissão de Edilene (R$ 54,00) volta a aguardar o pagamento. A taxa do Pix deste pagamento sai da conta.')
  })
  it('o Pix sem taxa: nada sobre taxa', () => {
    expect(textoDaComissaoETaxaDoEstorno({ cartao: false, pix: false, comissoes: [], produto: false })).toBeNull()
  })
  it('o servidor lê a taxa gravada do Pix (o retrato; sem ele, a da rede, como a conta) e a passa à janela', () => {
    const fonte = ler('actions/financial.ts')
    const corpo = fonte.slice(fonte.indexOf('export async function comissaoETaxaDoEstorno'), fonte.indexOf('export async function', fonte.indexOf('export async function comissaoETaxaDoEstorno') + 10))
    expect(corpo).toContain('taxa_pct_retrato')
    expect(corpo).toContain('pix_taxa_pct')
    expect(corpo).toMatch(/textoDaComissaoETaxaDoEstorno\(\{ cartao, comissoes, pagas, produto: [^}]*, pix \}\)/)
  })
})
