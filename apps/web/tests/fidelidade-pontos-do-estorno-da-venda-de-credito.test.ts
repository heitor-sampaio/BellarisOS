import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  textosDosPontosDoEstornoDoCredito, textoDosPontosDoEstornoDoCredito, type PontosDaVendaDeCredito,
} from '@/lib/fidelidade/pontos-do-estorno-do-credito'

/**
 * ES-02 (fidelidade) na venda de crédito interno (D1 da 60ª): a janela "Estornar a venda de crédito interno?"
 * não dizia os pontos que saem nem o saldo (a B08: 300 para 180), e a da devolução de atendimento diz.
 *
 * A conta é a de `credito_estornar_venda`: o crédito pontuou na venda, pelo dinheiro pago (o bônus nunca
 * pontuou). Volta tudo o que foi pago: `estornar_transacao` (saem os pontos que ele deu, voltam os usados).
 * Volta uma parte: no estorno parcial saem round(pontos × volta ÷ pago); no "estornar inteiro e lançar o usado
 * de novo" saem os dele, e o usado, lançado de novo, pontua floor(usado × pontos por real) (o primeiro ramo de
 * `fidelidade_pontos_do_pagamento`).
 */

const WEB = join(__dirname, '..')
const ler = (c: string) => readFileSync(join(WEB, c), 'utf8').replace(/\r/g, '')

const b08: PontosDaVendaDeCredito = {
  ligada: true, cliente: 'Iolanda', saldo: 300, ganhos: 300, usados: 0, pontosPorReal: 1, doInteiro: null,
}

describe('os pontos que saem no estorno da venda de crédito', () => {
  it('a B08: estorno parcial de R$ 120 de R$ 300 tira 120 pontos, e o saldo vai de 300 a 180', () => {
    const t = textosDosPontosDoEstornoDoCredito(b08, { pago: 300, volta: 120 })
    expect(t.PARCIAL).toBe('Saem 120 pontos de Iolanda: o saldo dela vai de 300 a 180 pontos.')
    // Inteiro: saem os 300, e os R$ 180 usados, lançados de novo, dão 180.
    expect(t.INTEIRO).toBe('Saem 300 pontos de Iolanda, e o que fica, lançado de novo, dá 180 pontos: o saldo dela vai de 300 a 180 pontos.')
  })

  it('volta tudo o que foi pago: os dois jeitos são o mesmo, com o que o estorno inteiro diz do prêmio e do voucher', () => {
    const t = textosDosPontosDoEstornoDoCredito({ ...b08, doInteiro: 'O voucher “Hidratação” de Ana, prêmio pela indicação de Iolanda, é cancelado.' },
      { pago: 300, volta: 300 })
    expect(t.PARCIAL).toBe('Saem 300 pontos de Iolanda: o saldo dela vai de 300 a 0 pontos. O voucher “Hidratação” de Ana, prêmio pela indicação de Iolanda, é cancelado.')
    expect(t.INTEIRO).toBe(t.PARCIAL)
  })

  it('estornar inteiro e lançar o usado de novo: o prêmio da indicação passa para o lançamento novo (revisão da 60ª)', () => {
    // O banco estorna o prêmio com o pagamento e o recria no lançamento do usado (o primeiro pagamento que vale):
    // a janela diz o "sai e volta", não "é cancelado".
    const t = textosDosPontosDoEstornoDoCredito({
      ...b08,
      doInteiro: 'O voucher “Hidratação” de Ana, prêmio pela indicação de Iolanda, é cancelado.',
      doInteiroComRelancamento: 'O prêmio de Ana pela indicação de Iolanda (o voucher “Hidratação”) passa para o outro pagamento de Iolanda: sai e volta, e fica um só.',
    }, { pago: 300, volta: 120 })
    expect(t.INTEIRO).toContain('passa para o outro pagamento de Iolanda')
    expect(t.INTEIRO).not.toContain('é cancelado')
    expect(t.PARCIAL).not.toContain('Hidratação')
  })
  it('a proporção arredonda como o banco (round)', () => {
    expect(textosDosPontosDoEstornoDoCredito({ ...b08, ganhos: 299, saldo: 299 }, { pago: 299, volta: 181.5 }).PARCIAL)
      .toBe('Saem 182 pontos de Iolanda: o saldo dela vai de 299 a 117 pontos.')
  })

  it('a janela mostra o texto do jeito escolhido; com o pagamento pego em parte e sem escolha, nada', () => {
    const conta = { pago: 300, volta: 120, parcial: {} }
    expect(textoDosPontosDoEstornoDoCredito(b08, conta, null)).toBeNull()
    expect(textoDosPontosDoEstornoDoCredito(b08, conta, 'PARCIAL')).toContain('vai de 300 a 180')
    expect(textoDosPontosDoEstornoDoCredito(b08, { pago: 300, volta: 300, parcial: null }, null)).toContain('vai de 300 a 0')
  })

  it('com a fidelidade desligada, sem os pontos lidos, ou sem ponto a mexer, nada', () => {
    expect(textoDosPontosDoEstornoDoCredito({ ...b08, ligada: false }, { pago: 300, volta: 300, parcial: null }, null)).toBeNull()
    expect(textoDosPontosDoEstornoDoCredito(null, { pago: 300, volta: 300, parcial: null }, null)).toBeNull()
    expect(textoDosPontosDoEstornoDoCredito({ ...b08, ganhos: 0 }, { pago: 300, volta: 300, parcial: null }, null)).toBeNull()
  })
})

describe('a janela do estorno da venda de crédito mostra o número', () => {
  it('a action lê os pontos pela conta do estorno inteiro do pagamento que o banco estorna', () => {
    const a = ler('actions/credito-interno.ts')
    const corpo = a.slice(a.indexOf('export async function pontosDoEstornoDoCredito'))
    expect(corpo).toContain("'fidelidade_pontos_do_estorno'")
    expect(corpo).toContain('vendaDoLancamento(')
  })
  it('a janela diz os pontos do jeito escolhido', () => {
    const j = ler('components/shared/estornar-venda-de-credito.tsx')
    expect(j).toContain('pontosDoEstornoDoCredito(')
    expect(j).toContain('textoDosPontosDoEstornoDoCredito(')
    expect(j).toContain('data-pontos-do-estorno-do-credito')
  })
})
