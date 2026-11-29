import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textoDoPagoSemDinheiro, valorDoResgateNaDescricao } from '@/lib/financeiro/texto-do-pago-sem-dinheiro'
import { descontosDaComanda, pagoSoComFidelidadeEmTexto, type ComandaDoPdv } from '@/lib/pdv/situacoes'

/**
 * D3 da 49ª simulação (fidelidade:PD-03, "Pago com o voucher “X”: R$ …" ou "Pago com pontos: …" à parte;
 * princípio 3): a C05 pagou R$ 20 com o voucher “Desconto de R$ 20” e R$ 30 com 300 pontos, e a comanda e as
 * Movimentações diziam "Pago com o voucher “Desconto de R$ 20”: R$ 50,00" — os dois numa linha só, com o nome do
 * voucher. O lançamento guarda os dois juntos (`loyalty_discount`); a parte dos pontos é a do resgate gravado no
 * mesmo pagamento (`loyalty_transactions` RESGATE, "Desconto no pagamento: R$ 30,00"), e o voucher, o resto.
 */
const WEB = join(__dirname, '..')
const ler = (...p: string[]) => readFileSync(join(WEB, ...p), 'utf8')
const sp = (s: string | null | undefined) => s?.replace(/\s/g, ' ')

const comanda = (mais: Partial<ComandaDoPdv>): ComandaDoPdv => ({
  id: 'c', numero: 1, origem: 'ATENDIMENTO', abertaEm: '2026-11-29T09:00:00Z', canceladaEm: null, canceladaMotivo: null,
  clienteId: 'cl', cliente: 'Elcy', agendamentoId: 'ag', procedimento: 'Limpeza', profissional: 'Teodolina', agendadoPara: null,
  atendimento: 'COMPLETED', valor: 180, paga: true, pagaEm: '2026-11-29T15:10:00Z', recebido: 112, forma: 'PIX', estornada: false,
  planoId: null, emAberto: 0, parcelasEmAberto: 0, proximaParcela: null, produtos: 0, jaPago: 0,
  formas: [{ forma: 'PIX', vezes: 1, valor: 112 }], desconto: 18, fidelidade: 50, pontos: 30, voucher: 'Desconto de R$ 20', estornoAnterior: null,
  ...mais,
} as ComandaDoPdv)

describe('D3 da 49ª: o voucher e os pontos do mesmo pagamento, cada um na sua linha', () => {
  it('o texto do lançamento diz o voucher e os pontos à parte', () => {
    expect(sp(textoDoPagoSemDinheiro(50, 'Desconto de R$ 20', 30)))
      .toBe('Pago com o voucher “Desconto de R$ 20”: R$ 20,00 · Pago com pontos: R$ 30,00')
  })
  it('só o voucher ou só os pontos, como antes', () => {
    expect(sp(textoDoPagoSemDinheiro(20, 'Desconto de R$ 20', 0))).toBe('Pago com o voucher “Desconto de R$ 20”: R$ 20,00')
    expect(sp(textoDoPagoSemDinheiro(20, 'Desconto de R$ 20'))).toBe('Pago com o voucher “Desconto de R$ 20”: R$ 20,00')
    expect(sp(textoDoPagoSemDinheiro(30, null, 30))).toBe('Pago com pontos: R$ 30,00')
  })
  it('a parte dos pontos sai do resgate gravado no pagamento', () => {
    expect(valorDoResgateNaDescricao('Desconto no pagamento: R$ 30,00')).toBe(30)
    expect(valorDoResgateNaDescricao('Desconto no pagamento: R$ 1234,56')).toBe(1234.56)
    expect(valorDoResgateNaDescricao('Desconto no pagamento: R$ 1,78')).toBe(1.78)
    expect(valorDoResgateNaDescricao('Ajuste manual')).toBeNull()
    expect(valorDoResgateNaDescricao(null)).toBeNull()
  })
  it('a comanda fechada separa o voucher dos pontos', () => {
    expect(descontosDaComanda(comanda({}))).toEqual([
      { chave: 'desconto', rotulo: 'Desconto', valor: 18 },
      { chave: 'voucher', rotulo: 'Voucher “Desconto de R$ 20”', valor: 20 },
      { chave: 'pontos', rotulo: 'Pontos', valor: 30 },
    ])
    expect(descontosDaComanda(comanda({ pontos: 0, fidelidade: 20 }))).toEqual([
      { chave: 'desconto', rotulo: 'Desconto', valor: 18 },
      { chave: 'voucher', rotulo: 'Voucher “Desconto de R$ 20”', valor: 20 },
    ])
  })
  it('a comanda paga só com o voucher e os pontos diz os dois', () => {
    const c = comanda({ recebido: 0, forma: null, formas: [], desconto: 0, fidelidade: 150, pontos: 40, voucher: 'Limpeza grátis' })
    expect(sp(pagoSoComFidelidadeEmTexto(c))).toBe('Pago com o voucher “Limpeza grátis”: R$ 110,00 · Pago com pontos: R$ 40,00')
  })
  it('as Movimentações e o PDV leem a parte dos pontos do resgate', () => {
    expect(ler('lib', 'financeiro', 'pago-sem-dinheiro.ts')).toMatch(/\.eq\('kind', 'RESGATE'\)/)
    expect(ler('lib', 'pdv', 'comandas.ts')).toMatch(/\.eq\('kind', 'RESGATE'\)/)
  })
})
