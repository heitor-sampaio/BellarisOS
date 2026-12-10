import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * As correções da 81ª simulação (2026-12-10).
 */
const raiz = path.resolve(__dirname, '..')
const ler = (rel: string) => readFileSync(path.join(raiz, rel), 'utf8')
const sp = (s: string) => s.replace(/[  ]/g, ' ')

// ── D1: a venda de crédito interno não fala de pontos com a fidelidade desligada (PG-02) ──
describe('D1: a conta do bônus na venda de crédito interno', () => {
  it('com a fidelidade ligada, diz que os pontos são sobre o pago', async () => {
    const { fraseDoCaixaDoBonus } = await import('@/lib/creditos/bonus')
    expect(sp(fraseDoCaixaDoBonus(300, true)))
      .toBe('O caixa recebe só os R$ 300,00 pagos, e os pontos são sobre eles. Se a venda for estornada, o bônus sai junto.')
  })

  it('com a fidelidade desligada, nenhum sinal de pontos', async () => {
    const { fraseDoCaixaDoBonus } = await import('@/lib/creditos/bonus')
    const frase = sp(fraseDoCaixaDoBonus(300, false))
    expect(frase).toBe('O caixa recebe só os R$ 300,00 pagos. Se a venda for estornada, o bônus sai junto.')
    expect(frase).not.toMatch(/ponto/i)
  })

  it('a janela usa a frase com a fidelidade da rede, que o PDV lê', () => {
    const vender = ler('components/shared/vender.tsx')
    expect(vender).not.toMatch(/e os pontos são sobre eles/)
    expect(vender).toMatch(/fraseDoCaixaDoBonus\(reais, fidelidadeLigada\)/)
    expect(vender).toMatch(/<FormularioDoCredito[^>]*fidelidadeLigada=\{fidelidadeLigada\}/)
    expect(ler('components/shared/pdv/nova-venda.tsx')).toMatch(/fidelidadeLigada=\{venda\.fidelidadeLigada\}/)
    expect(ler('app/_shared/pdv.tsx')).toMatch(/fidelidadeLigada/)
  })
})

// ── D2: o "Colar a tabela" com as vezes numa linha só lê todas, ou diz que não entendeu (MQ-13) ──
describe('D2: o colar com várias vezes na mesma linha', () => {
  it('"1x 3,00% 2x 4,50% 3x 5,00%" lê as três', async () => {
    const { taxasDaTabelaColada } = await import('@/lib/financeiro/bandeiras')
    const r = taxasDaTabelaColada('1x 3,00% 2x 4,50% 3x 5,00%')
    expect(r.erros).toEqual([])
    expect(r.taxas).toEqual([{ parcelas: 1, taxa: 3 }, { parcelas: 2, taxa: 4.5 }, { parcelas: 3, taxa: 5 }])
  })

  it('a linha de seis vezes da operadora, com dois-pontos e ponto e vírgula', async () => {
    const { taxasDaTabelaColada } = await import('@/lib/financeiro/bandeiras')
    const r = taxasDaTabelaColada('Crédito 1x: 3,00; 2x: 4,50; 3x: 5,00; 4x: 5,50; 5x: 6,00; 6x: 6,50')
    expect(r.erros).toEqual([])
    expect(r.taxas.map(t => t.parcelas)).toEqual([1, 2, 3, 4, 5, 6])
    expect(r.taxas.at(-1)).toEqual({ parcelas: 6, taxa: 6.5 })
  })

  it('número que sobra depois da taxa vira erro, nunca é ignorado', async () => {
    const { taxasDaTabelaColada } = await import('@/lib/financeiro/bandeiras')
    const r = taxasDaTabelaColada('1x 3,00% 4,50%')
    expect(r.erros.length).toBeGreaterThan(0)
    expect(r.erros.join(' ')).toMatch(/1x 3,00% 4,50%/)
  })

  it('uma vez por linha continua igual', async () => {
    const { taxasDaTabelaColada } = await import('@/lib/financeiro/bandeiras')
    const r = taxasDaTabelaColada('1x 3,00%\n2x 4,50%\nCrédito 6x: 6,50\n7 vezes 7.5')
    expect(r.erros).toEqual([])
    expect(r.taxas).toEqual([{ parcelas: 1, taxa: 3 }, { parcelas: 2, taxa: 4.5 }, { parcelas: 6, taxa: 6.5 }, { parcelas: 7, taxa: 7.5 }])
  })
})
