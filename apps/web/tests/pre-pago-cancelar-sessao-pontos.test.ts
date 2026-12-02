import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { textosDaDevolucaoDoConjunto, type PagamentoQueVolta } from '@/lib/fidelidade/pontos-da-devolucao'

/**
 * ES-02 (fidelidade) no "Cancelar sessão" do pré-pago (D1 da 61ª): a janela de cancelar UMA sessão não dizia os
 * pontos que saíam nem o saldo (a C06 pagou R$ 600 no Pix, 600 pontos; cancelada a sessão 2, de R$ 150, saíram
 * 150 e o saldo foi de 600 a 450, sem a janela dizer). O "Cancelar pacote" e o "Devolver parte da venda" já dizem.
 * A conta é a de `procedimento_cancelar_unidade_devolvendo`: os pagamentos vivos e pagos da venda, do mais novo
 * ao mais velho; o que cabe no que volta sai inteiro (`estornar_transacao`), o que passa vai em parte, e no
 * estorno parcial saem round(pontos do GANHO × volta ÷ valor) — a mesma de `pontosDaDevolucaoDoConjunto`.
 */

const WEB = join(__dirname, '..')
const ler = (c: string) => readFileSync(join(WEB, c), 'utf8').replace(/\r/g, '')

describe('os pontos que saem ao cancelar a sessão do pré-pago', () => {
  it('C06: R$ 600 no Pix (600 pontos), volta R$ 150: saem 150, o saldo vai de 600 a 450', () => {
    const pix: PagamentoQueVolta = { id: 'p1', valor: 600, pagoEm: '2026-12-02T10:00:00Z', criadoEm: '2026-12-02T10:00:00Z', ganhos: 600, usados: 0 }
    const t = textosDaDevolucaoDoConjunto({ ligada: true, cliente: 'Cecília', saldo: 600, pagamentos: [pix], devolver: 150 })
    expect(t.PARCIAL).toBe('Saem 150 pontos de Cecília: o saldo dela vai de 600 a 450 pontos.')
  })

  it('a leitura dos pagamentos aceita a venda do pré-pago (procedure_sale_id), como o pacote e o plano', () => {
    const lib = ler('lib/pacotes/pontos-do-cancelamento.ts')
    expect(lib).toMatch(/venda\?:\s*string/)
    expect(lib).toContain("'procedure_sale_id'")
  })

  it('a prévia do cancelamento da sessão traz os pontos da devolução, pela conta do estorno', () => {
    const a = ler('actions/pre-pago.ts')
    const corpo = a.slice(a.indexOf('export async function previaDoCancelamentoDaUnidade'))
    expect(corpo.slice(0, corpo.indexOf('\n}\n'))).toMatch(/pontosDaDevolucaoDoConjunto\([^)]*venda:/)
    expect(ler('lib/pre-pago/cancelamento.ts')).toMatch(/pontosDaDevolucao\?:\s*PontosDaDevolucaoNaTela \| null/)
  })

  it('a janela passa o texto à escolha da devolução', () => {
    const j = ler('components/shared/cancelar-unidade-pre-paga.tsx')
    expect(j).toMatch(/<EscolhaDaDevolucao[^>]*pontosDaDevolucao=\{previa\.pontosDaDevolucao/)
  })
})
