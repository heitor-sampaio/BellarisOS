import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textosDaDevolucaoDoConjunto, type PagamentoQueVolta } from '@/lib/fidelidade/pontos-da-devolucao'

/**
 * ES-02 (fidelidade) no "Cancelar pacote" e no "Cancelar plano" (D4 da 46ª): a janela dizia os pontos que os
 * pagamentos deram (400) e o saldo de hoje (430), mas não quantos saíam no estorno — saíram 267. A conta é a de
 * `private.cancelamento_dinheiro`: os pagamentos vivos do conjunto, do mais novo ao mais velho; o que cabe no que
 * volta sai inteiro (`estornar_transacao`: os pontos que ele deu saem, os usados nele voltam); o que passa vai em
 * parte, e no estorno parcial saem round(pontos × volta ÷ valor). No "estornar inteiro e lançar o usado de novo",
 * o pagamento novo pontua pela conta cumulativa do conjunto (`fidelidade_pontos_do_pagamento`): a janela não
 * inventa esse número.
 */

const WEB = join(__dirname, '..')
const ler = (c: string) => readFileSync(join(WEB, c), 'utf8').replace(/\r/g, '')

const pix = (extra: Partial<PagamentoQueVolta> = {}): PagamentoQueVolta => ({
  id: 'p1', valor: 400, pagoEm: '2026-11-29T10:00:00Z', criadoEm: '2026-11-29T10:00:00Z', ganhos: 400, usados: 0, ...extra,
})

describe('os pontos que saem no estorno do cancelamento do pacote', () => {
  it('o pagamento pego em parte: no estorno parcial saem os da proporção, arredondados como o banco (C08)', () => {
    const t = textosDaDevolucaoDoConjunto({ ligada: true, cliente: 'Hermínia', saldo: 430, pagamentos: [pix()], devolver: 266.67 })
    expect(t.PARCIAL).toBe('Saem 267 pontos de Hermínia: o saldo dela vai de 430 a 163 pontos.')
    // O pagamento novo do usado pontua pela conta cumulativa do conjunto: sem número inventado.
    expect(t.INTEIRO).toBeNull()
  })

  it('o que volta cobre o pagamento: sai inteiro, nos dois jeitos, com os usados e a frase do estorno inteiro', () => {
    const t = textosDaDevolucaoDoConjunto({
      ligada: true, cliente: 'Dagmar', saldo: 200, devolver: 400,
      pagamentos: [pix({ ganhos: 170, usados: 0 })],
      doInteiro: id => id === 'p1' ? 'O voucher “Limpeza”, usado neste pagamento, volta a valer para Dagmar.' : null,
    })
    expect(t.PARCIAL).toBe('Saem 170 pontos de Dagmar: o saldo dela vai de 200 a 30 pontos. O voucher “Limpeza”, usado neste pagamento, volta a valer para Dagmar.')
    expect(t.INTEIRO).toBe(t.PARCIAL)
  })

  it('com a fidelidade desligada, nada', () => {
    const t = textosDaDevolucaoDoConjunto({ ligada: false, cliente: 'Hermínia', saldo: 430, pagamentos: [pix()], devolver: 266.67 })
    expect(t).toEqual({ PARCIAL: null, INTEIRO: null })
  })
})

describe('a janela do cancelamento mostra o número', () => {
  it('a prévia do pacote e a do plano trazem os pontos da devolução, pela conta do estorno', () => {
    const lib = ler('lib/pacotes/pontos-do-cancelamento.ts')
    expect(lib).toContain("'fidelidade_pontos_do_estorno'")
    expect(lib).toContain('textosDaDevolucaoDoConjunto(')
    for (const [arquivo, funcao] of [['actions/pacotes.ts', 'previaDoCancelamentoDoPacote'], ['actions/treatment-plans.ts', 'previaDoCancelamentoDoPlano']] as const) {
      const a = ler(arquivo)
      const corpo = a.slice(a.indexOf(`export async function ${funcao}`))
      expect(corpo.slice(0, corpo.indexOf('\n}\n'))).toContain('pontosDaDevolucaoDoConjunto(')
    }
  })
  it('a janela passa o texto à escolha da devolução', () => {
    const j = ler('components/shared/cancelar-pacote.tsx')
    expect(j).toMatch(/<EscolhaDaDevolucao[^>]*pontosDaDevolucao=\{previa\.pontosDaDevolucao/)
  })
})
