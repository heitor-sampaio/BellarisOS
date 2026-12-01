import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A5 da 54ª simulação (DG-03: "a tela pergunta antes …, com 'Substituir o
 * contrato' ou 'Manter o pagamento combinado'"; `docs/regras/documentos.md`:
 * "Manter o pagamento combinado" volta ao pagamento): no Receber do plano, com
 * o contrato assinado no Pix, trocar para Dinheiro abria a pergunta; "Manter"
 * só fechava a pergunta, e o seletor seguia em Dinheiro. "Manter" devolve a
 * forma, as vezes, o crediário e o desconto assinados — o que o Receber da
 * comanda já fazia (`manterOCombinado`, `receber-atendimento.tsx`).
 */
const ler = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8').replace(/\r/g, '')
const dia = (iso: string) => iso.slice(0, 10)

describe('o pagamento assinado de volta na tela do plano', () => {
  it('à vista no cartão em 3x', async () => {
    const { pagamentoDoPlanoNaTela } = await import('@/lib/checkout/combinado-na-tela')
    expect(pagamentoDoPlanoNaTela({ forma: 'AVISTA', metodo: 'CREDIT_CARD', vezes: 3 }, dia)).toEqual({
      formaPgto: 'AVISTA', paymentMethod: 'CREDIT_CARD', vezesCartao: 3, entrada: '', outras: [],
    })
  })
  it('à vista dividido: as outras formas voltam com o valor de cada uma', async () => {
    const { pagamentoDoPlanoNaTela } = await import('@/lib/checkout/combinado-na-tela')
    expect(pagamentoDoPlanoNaTela({ forma: 'AVISTA', metodo: 'PIX', valor: 900, outras: [{ metodo: 'CASH', valor: 300 }] }, dia).outras)
      .toEqual([{ metodo: 'CASH', valor: '300,00', vezes: 1, bandeira: '', maquininha: '' }])
  })
  it('o crediário: a entrada, as parcelas e o 1º vencimento', async () => {
    const { pagamentoDoPlanoNaTela } = await import('@/lib/checkout/combinado-na-tela')
    expect(pagamentoDoPlanoNaTela({ forma: 'PARCELADO', metodo: 'PIX', entrada: 100, parcelas: 4, primeiroVencimento: '2027-01-10T15:00:00.000Z' }, dia)).toEqual({
      formaPgto: 'PARCELADO', paymentMethod: 'PIX', vezesCartao: 1, entrada: '100,00', parcelas: 4, primeiroVenc: '2027-01-10', outras: [],
    })
  })
  it('o a receber com o vencimento', async () => {
    const { pagamentoDoPlanoNaTela } = await import('@/lib/checkout/combinado-na-tela')
    expect(pagamentoDoPlanoNaTela({ forma: 'A_RECEBER', vencimento: '2027-02-05T15:00:00.000Z' }, dia)).toEqual({
      formaPgto: 'A_RECEBER', paymentMethod: '', vezesCartao: 1, entrada: '', primeiroVenc: '2027-02-05', outras: [],
    })
  })
})

describe('"Manter o pagamento combinado" no Receber do plano', () => {
  it('o servidor devolve, com a pergunta, o combinado assinado', () => {
    const f = ler('lib/documentos/plano.ts')
    const corpo = f.slice(f.indexOf('export async function contratoQueSeriaSubstituido('), f.indexOf('export async function contratoAssinadoDoPlano('))
    expect(corpo).toMatch(/combinado:\s*\{\s*pagamento:/)
  })
  it('o botão volta a tela ao combinado, não só fecha a pergunta', () => {
    const tela = ler('components/branch/checkout-wizard.tsx')
    expect(tela).not.toMatch(/onClick=\{\(\) => setSubstitui\(null\)\}>Manter o pagamento combinado/)
    expect(tela).toMatch(/onClick=\{manterOCombinado\}>Manter o pagamento combinado/)
    const fn = tela.slice(tela.indexOf('function manterOCombinado('), tela.indexOf('function manterOCombinado(') + 600)
    expect(fn).toMatch(/aplicarOPagamentoAssinado\(/)
    expect(fn).toMatch(/setSubstitui\(null\)/)
    // A mesma conta que abre o checkout com o contrato assinado (A36 da 9ª).
    expect(tela.match(/pagamentoDoPlanoNaTela\(/g)?.length).toBeGreaterThanOrEqual(1)
  })
})
