import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

type Taxa = 'CARTAO' | 'PIX' | null
type Pago = { valor: number; taxa: Taxa }
type Tocado = { taxa: 'CARTAO' | 'PIX'; emParte: boolean }

async function modulo() {
  const m = await import('@/lib/financeiro/taxa-da-devolucao').catch(() => ({})) as Record<string, unknown>
  return {
    taxaDoPagamento: m.taxaDoPagamento as ((p: { metodo: string | null; retrato: number | null }, pixDaRede: number) => Taxa) | undefined,
    tocados: m.pagamentosTocados as ((pagos: Pago[], devolver: number) => Tocado[]) | undefined,
    texto: m.textoDaTaxaDaDevolucao as ((t: Tocado[], destino: 'ESTORNO' | 'CREDITO' | null, como: 'PARCIAL' | 'INTEIRO' | null) => string | null) | undefined,
  }
}

/**
 * Extensão da D5 da 67ª (vendas-financeiro EX-05: "a janela do estorno, do
 * cancelamento e da devolução … avisa … que a taxa da maquininha daquele
 * pagamento sai da conta"; MQ-08: o Pix tem taxa própria). As janelas de
 * cancelar (pacote, plano, sessão do pré-pago) e de "Devolver parte da venda"
 * não falavam da taxa. Elas devolvem o pago além do usado: por ESTORNO, os
 * pagamentos do mais novo ao mais antigo (os inteiros e um em parte, como o
 * banco faz em `private.cancelamento_dinheiro`), ou por crédito interno, que
 * não devolve dinheiro nenhum. O texto é o da `textoDaTaxaDoEstorno`.
 */
describe('a taxa nas janelas de cancelar e de devolver parte da venda', () => {
  it('a taxa de cada pagamento: a do cartão; a do Pix pelo retrato, sem ele a da rede', async () => {
    const { taxaDoPagamento } = await modulo()
    expect(taxaDoPagamento, 'taxaDoPagamento em lib/financeiro/taxa-da-devolucao').toBeTypeOf('function')
    expect(taxaDoPagamento!({ metodo: 'CREDIT_CARD', retrato: 3 }, 0)).toBe('CARTAO')
    expect(taxaDoPagamento!({ metodo: 'DEBIT_CARD', retrato: null }, 0)).toBe('CARTAO')
    expect(taxaDoPagamento!({ metodo: 'PIX', retrato: 1 }, 0)).toBe('PIX')
    expect(taxaDoPagamento!({ metodo: 'PIX', retrato: 0 }, 1)).toBeNull()
    expect(taxaDoPagamento!({ metodo: 'PIX', retrato: null }, 1)).toBe('PIX')
    expect(taxaDoPagamento!({ metodo: 'CASH', retrato: null }, 1)).toBeNull()
  })

  it('o que o estorno pega: do mais novo ao mais antigo, os inteiros e o pego em parte', async () => {
    const { tocados } = await modulo()
    expect(tocados, 'pagamentosTocados').toBeTypeOf('function')
    // O mais novo primeiro: Pix 100 (inteiro) e cartão 200 (em parte: voltam 50 dele).
    expect(tocados!([{ valor: 100, taxa: 'PIX' }, { valor: 200, taxa: 'CARTAO' }, { valor: 80, taxa: 'PIX' }], 150))
      .toEqual([{ taxa: 'PIX', emParte: false }, { taxa: 'CARTAO', emParte: true }])
    // O dinheiro e o Pix sem taxa entram na conta do que volta, sem frase.
    expect(tocados!([{ valor: 100, taxa: null }, { valor: 200, taxa: 'PIX' }], 150)).toEqual([{ taxa: 'PIX', emParte: true }])
    expect(tocados!([{ valor: 100, taxa: 'PIX' }], 0)).toEqual([])
  })

  it('a frase: deste pagamento no que volta inteiro, da parte que volta no estorno parcial, nada no crédito interno', async () => {
    const { texto } = await modulo()
    expect(texto, 'textoDaTaxaDaDevolucao').toBeTypeOf('function')
    const pixEmParte: Tocado[] = [{ taxa: 'PIX', emParte: true }]
    expect(texto!(pixEmParte, 'ESTORNO', 'PARCIAL')).toBe('A taxa do Pix da parte que volta sai da conta.')
    expect(texto!(pixEmParte, 'ESTORNO', 'INTEIRO')).toBe('A taxa do Pix deste pagamento sai da conta.')
    expect(texto!([{ taxa: 'PIX', emParte: false }], 'ESTORNO', null)).toBe('A taxa do Pix deste pagamento sai da conta.')
    expect(texto!([{ taxa: 'CARTAO', emParte: true }], 'ESTORNO', 'INTEIRO')).toBe('A taxa da maquininha deste pagamento sai da conta.')
    expect(texto!(pixEmParte, 'CREDITO', null), 'o crédito interno não devolve dinheiro').toBeNull()
    expect(texto!(pixEmParte, null, null), 'antes de escolher como devolver').toBeNull()
    expect(texto!([], 'ESTORNO', null)).toBeNull()
    // Dois pagamentos inteiros no Pix; o Pix inteiro e o cartão.
    expect(texto!([{ taxa: 'PIX', emParte: false }, { taxa: 'PIX', emParte: false }], 'ESTORNO', null))
      .toBe('A taxa do Pix destes pagamentos sai da conta.')
    expect(texto!([{ taxa: 'PIX', emParte: false }, { taxa: 'PIX', emParte: true }], 'ESTORNO', 'PARCIAL'))
      .toBe('A taxa do Pix do que volta sai da conta.')
    expect(texto!([{ taxa: 'PIX', emParte: false }, { taxa: 'CARTAO', emParte: true }], 'ESTORNO', 'INTEIRO'))
      .toBe('A taxa do Pix deste pagamento sai da conta. A taxa da maquininha deste pagamento sai da conta.')
  })

  it('o servidor lê os pagamentos da venda (quem estorna, com a unidade ao alcance), e as janelas dizem a frase', () => {
    const acao = ler('actions/financial.ts')
    const corpo = acao.slice(acao.indexOf('export async function pagosDaDevolucao'))
    expect(corpo.length, 'pagosDaDevolucao em actions/financial.ts').toBeGreaterThan(0)
    const fn = corpo.slice(0, corpo.indexOf('\n}\n'))
    expect(fn).toContain('podeEstornar(ctx)')
    expect(fn).toContain('alcancaUnidade')
    expect(fn).toMatch(/order\('paid_at', \{ ascending: false/)

    const escolha = ler('components/shared/escolha-da-devolucao.tsx')
    expect(escolha).toContain('data-taxa-da-devolucao')
    expect(escolha).toMatch(/textoDaTaxaDaDevolucao\(pagamentosTocados\(pagos, devolver\), estado\.destino, estado\.comoEstornar\)/)

    expect(ler('components/shared/cancelar-pacote.tsx')).toMatch(/usePagosDaDevolucao\(doPlano \? \{ tipo: 'PLANO', id \} : \{ tipo: 'PACOTE', id \}\)/)
    expect(ler('components/shared/cancelar-unidade-pre-paga.tsx')).toMatch(/usePagosDaDevolucao\(\{ tipo: 'PRE_PAGO', id: unidadeId \}\)/)
    expect(ler('components/shared/devolver-parte-da-venda.tsx')).toMatch(/usePagosDaDevolucao\(venda \? \{ tipo: 'PRODUTO', id: venda\.id \} : null\)/)
    for (const arq of ['cancelar-pacote', 'cancelar-unidade-pre-paga', 'devolver-parte-da-venda']) {
      expect(ler(`components/shared/${arq}.tsx`), arq).toMatch(/<EscolhaDaDevolucao [^>]*pagos=\{pagos\}/)
    }
  })
})
