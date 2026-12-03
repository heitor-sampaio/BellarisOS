import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

/**
 * D5 da 67ª (vendas-financeiro EX-05: "em qualquer recebimento … que a taxa da
 * maquininha daquele pagamento sai da conta"; MQ-08; DC10 da 66ª). A janela do
 * estorno da venda de crédito interno paga no Pix com taxa não dizia que a
 * taxa sai da conta: ela não chamava o que a janela de sempre chama
 * (`comissaoETaxaDoEstorno`). No estorno parcial (CI-06, PA-18) sai só a taxa
 * da parte que volta: a conta da taxa é proporcional ao valor
 * (`private.taxa_gravada_do_cartao`), e a janela diz isso (decisão do Claude,
 * 03/12, pelo princípio 3).
 */
describe('D5 da 67ª: o estorno da venda de crédito diz a taxa', () => {
  it('a frase da taxa sai de um lugar só, com a da parte que volta', async () => {
    const m = await import('@/lib/financeiro/reabertura-do-estorno') as Record<string, unknown>
    const taxa = m.textoDaTaxaDoEstorno as ((f: 'CARTAO' | 'PIX' | null, parte?: boolean) => string | null) | undefined
    expect(taxa, 'textoDaTaxaDoEstorno em lib/financeiro/reabertura-do-estorno').toBeTypeOf('function')
    expect(taxa!('PIX')).toBe('A taxa do Pix deste pagamento sai da conta.')
    expect(taxa!('PIX', true)).toBe('A taxa do Pix da parte que volta sai da conta.')
    expect(taxa!('CARTAO')).toBe('A taxa da maquininha deste pagamento sai da conta.')
    expect(taxa!(null)).toBeNull()
  })

  it('o servidor diz qual taxa o pagamento teve, e a janela do crédito a mostra', () => {
    const acao = ler('actions/financial.ts')
    const corpo = acao.slice(acao.indexOf('export async function comissaoETaxaDoEstorno'))
    expect(corpo.slice(0, corpo.indexOf('\n}\n'))).toMatch(/taxa: cartao \? 'CARTAO' : pix \? 'PIX' : null/)
    const janela = ler('components/shared/estornar-venda-de-credito.tsx')
    expect(janela).toContain('comissaoETaxaDoEstorno(transacaoId)')
    expect(janela).toContain('data-comissao-e-taxa-do-estorno')
    expect(janela).toMatch(/textoDaTaxaDoEstorno\(taxa, [^)]*'PARCIAL'\)/)
  })
})

/**
 * D6 da 67ª (vendas-financeiro EX-09: "o histórico do agendamento ganha
 * Pagamento estornado — <motivo>"). O motivo estava gravado
 * (`actions/financial.ts`), e o rótulo fixo de PAYMENT_REVERSED vencia a
 * descrição na janela do agendamento.
 */
describe('D6 da 67ª: o histórico do agendamento diz o motivo do estorno', () => {
  it('a descrição gravada vence o rótulo fixo', async () => {
    const { rotuloDaAcao } = await import('@/lib/clients/historico-do-agendamento')
    expect(rotuloDaAcao('PAYMENT_REVERSED', 'Pagamento estornado — Pix devolvido à cliente'))
      .toBe('Pagamento estornado — Pix devolvido à cliente')
    expect(rotuloDaAcao('PAYMENT_REVERSED', null)).toBe('Pagamento estornado')
  })
})

/**
 * D9 da 67ª (comissoes CF-16: o negativo entra no PRÓXIMO fechamento daquela
 * pessoa e unidade; princípio 3). O topo "A pagar" somava as linhas do resumo
 * com o sinal: R$ 75,00 a pagar em Tarauacá e −R$ 75,00 a descontar em Sousa
 * davam R$ 0,00. O negativo de uma linha (pessoa e unidade) não anula o a
 * pagar de outra.
 */
describe('D9 da 67ª: o topo "A pagar" não desconta o negativo de outra linha', () => {
  it('Tarauacá a pagar 75, Sousa a descontar −75: o topo diz 75', async () => {
    const { totaisDoResumoDasComissoes } = await import('@/lib/metrics/comissoes')
    expect(totaisDoResumoDasComissoes([
      { aPagar: 75, liberado: 75, pago: 0, aguardando: 120 },
      { aPagar: -75, liberado: 0, pago: 75, aguardando: 0 },
    ])).toEqual({ aPagar: 75, liberado: 75, pago: 75, aguardando: 120 })
  })
})

// A11 da 67ª: em tests/lgpd-baixar-pelo-endereco-do-sistema.test.ts (o Heitor, 03/12, à R89).

/**
 * A12 da 67ª (princípio 7). A janela "Pagar despesa" partia a linha no meio do
 * fornecedor: "R$ 120,00 — [sim]" numa linha e o resto do nome embaixo. O
 * valor e o fornecedor quebram cada um inteiro.
 */
describe('A12 da 67ª: a janela Pagar despesa não parte o valor nem o fornecedor', () => {
  it('o valor não quebra, e o fornecedor desce inteiro', () => {
    const c = ler('components/shared/pagar-despesa.tsx')
    expect(c).toMatch(/data-valor-da-despesa[^>]*whiteSpace: 'nowrap'/)
    expect(c).toMatch(/data-fornecedor-da-despesa[^>]*display: 'inline-block'/)
  })
})
