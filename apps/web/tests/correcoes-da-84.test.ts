import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import * as linha from '@/lib/pdv/linha-da-comanda'
import { recusaDoPagamento, montarPagamento, type EstadoDoPagamento } from '@/components/shared/campos-do-pagamento'
import { EntradaDoPagamento } from '@/lib/checkout/lancamentos'

/**
 * As correções da 84ª simulação (2026-12-10).
 */
const raiz = path.resolve(__dirname, '..')
const ler = (rel: string) => readFileSync(path.join(raiz, rel), 'utf8')

// ── D1: a comanda da venda de produto paga com voucher ou pontos não dobra o item (fidelidade:PD-03) ──
// O valor da comanda da venda de produto (`pdv_comandas`) é o vendido, com o que a
// fidelidade pagou dentro; o do pré-pago, do crédito e do pacote sem nada desfeito
// é o cobrado (os lançamentos). A tela somava a fidelidade de novo no produto.
describe('D1: a comanda da venda de produto com o voucher e os pontos', () => {
  const cobrado = (linha as Record<string, unknown>).cobradoDaComanda as
    ((valor: number, l: linha.LinhaDaComanda, pagoComFidelidade: number) => number) | undefined

  it('a marca diz quando o valor da comanda é o vendido', () => {
    expect(linha.valeOVendido({ tipo: 'PRODUTO', quantidade: 1, precoUnitario: 120, total: 120, itens: 1 })).toBe(true)
    expect(linha.valeOVendido({ tipo: 'PRODUTO', quantidade: 1, precoUnitario: null, total: 200, itens: 2 })).toBe(true)
    expect(linha.valeOVendido({ tipo: 'PRE_PAGO', quantidade: 3, precoUnitario: 150, total: 450 })).toBe(false)
    // Com sessão cancelada, a comanda do pré-pago vale o vendido menos o cancelado.
    expect(linha.valeOVendido({ tipo: 'PRE_PAGO', quantidade: 3, precoUnitario: 150, total: 450, devolvido: { valor: 150, itens: '1 sessão', rotulo: 'Cancelado' } })).toBe(true)
    expect(linha.valeOVendido({ tipo: 'PACOTE', desconto: 0 })).toBe(false)
    expect(linha.valeOVendido({ tipo: 'PLANO', sessoes: [] })).toBe(false)
    expect(ler('lib/pdv/linha-da-comanda-leitura.ts')).toMatch(/valeOVendido\(venda\) \? \{ \.\.\.linhaDaComanda\(venda\), valeOVendido: true as const \}/)
  })

  it('o cobrado tira a fidelidade só de quem vale o vendido', () => {
    expect(cobrado, 'cobradoDaComanda').toBeTypeOf('function')
    const produto: linha.LinhaDaComanda = { quantidade: 1, detalhe: null, valeOVendido: true }
    // B03 da 84ª: R$ 120,00, voucher R$ 20,00 e pontos R$ 100,00 → R$ 0,00 cobrado.
    expect(cobrado!(120, produto, 120)).toBe(0)
    // B08 da 84ª: R$ 120,00 e pontos R$ 20,00 → R$ 100,00.
    expect(cobrado!(120, produto, 20)).toBe(100)
    // B01 da 84ª (pré-pago): a comanda já é o cobrado, R$ 370,00.
    const prePago: linha.LinhaDaComanda = { quantidade: 3, detalhe: '3 × R$ 150,00' }
    expect(cobrado!(370, prePago, 80)).toBe(370)
  })

  it('a tela não soma a fidelidade de novo no item que vale o vendido, e o total é o cobrado', () => {
    const src = ler('components/shared/pdv/pdv-tela.tsx')
    expect(src).toMatch(/const pagoComFidelidade = e\.linha\?\.valeOVendido \? 0 : somaDaFidelidade/)
    expect(src).toMatch(/const cobrado = cobradoDaComanda\(c\.valor, e\.linha \?\? \{ quantidade: 1, detalhe: null \}, somaDaFidelidade\)/)
    expect(src).toMatch(/saiNoReceber \? saiNoReceber\.total : cobrado\)/)
  })
})

// ── D2: a venda paga toda com o voucher e os pontos sai sem forma (fidelidade:PD-03) ──
describe('D2: nada a cobrar, nenhuma forma a escolher', () => {
  const vazio: EstadoDoPagamento = { forma: 'AVISTA', metodo: '', vezes: 1, entrada: '', parcelas: 1, data: '', vencimento: '', bandeira: '', maquininha: '' }

  it('o à vista sem forma passa quando não há o que cobrar', () => {
    expect(recusaDoPagamento(vazio, 0)).toBeNull()
    expect(recusaDoPagamento(vazio, 50)).toBe('Escolha a forma de pagamento.')
    expect(recusaDoPagamento(vazio)).toBe('Escolha a forma de pagamento.')
  })

  it('o pagamento montado passa na conferência do servidor, e o banco tira a forma do lançamento zerado', () => {
    expect(EntradaDoPagamento.safeParse(montarPagamento(vazio, 0)).success).toBe(true)
    const sql = ler('../../supabase/migrations/20270128100001_venda_paga_toda_com_fidelidade_sem_forma.sql')
    expect(sql).toMatch(/set payment_method = null, cartao_vezes = null, cartao_bandeira = null, maquininha_id = null\s+where id = v_tx and round\(amount, 2\) = 0/)
  })
})
