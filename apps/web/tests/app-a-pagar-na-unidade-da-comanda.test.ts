import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D7 da 54ª simulação (AC-01): a comanda do atendimento fechada em "A receber",
 * sem vencimento, aparecia no app como "Pendente · Sem vencimento". "A pagar na
 * unidade" só saía para o atendimento concluído SEM lançamento
 * (`atendimentos_a_receber`). O lançamento em aberto, sem data, que nasceu da
 * comanda do atendimento é a mesma dívida: "A pagar na unidade" (decisão do
 * Claude, 01/12, pela AC-01 e pelo princípio 3). O a receber sem data que não é
 * de atendimento segue "Pendente · Sem vencimento" (A4 da 36ª).
 */
const ler = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8').replace(/\r/g, '')

describe('o lançamento a pagar na unidade', () => {
  it('é a receita do atendimento em aberto, sem vencimento e não estornada', async () => {
    const { lancamentoAPagarNaUnidade } = await import('@/lib/financeiro/a-pagar-na-unidade')
    const base = { pago: false, vencimento: null, estornado: false, atendimentoId: 'ap-1', tipo: 'INCOME', categoria: 'Serviços' }
    expect(lancamentoAPagarNaUnidade(base)).toBe(true)
    expect(lancamentoAPagarNaUnidade({ ...base, atendimentoId: null }), 'o a receber sem atendimento segue "Sem vencimento"').toBe(false)
    expect(lancamentoAPagarNaUnidade({ ...base, vencimento: '2026-12-10T15:00:00.000Z' }), 'com vencimento, "Vence dd/mm"').toBe(false)
    expect(lancamentoAPagarNaUnidade({ ...base, pago: true })).toBe(false)
    expect(lancamentoAPagarNaUnidade({ ...base, estornado: true })).toBe(false)
    expect(lancamentoAPagarNaUnidade({ ...base, tipo: 'EXPENSE', categoria: 'Estorno' })).toBe(false)
  })

  it('o Financeiro do app diz "A pagar na unidade" nesse lançamento', () => {
    const f = ler('app/[slug]/cliente/financeiro/page.tsx')
    expect(f).toMatch(/appointment_id/)
    expect(f).toMatch(/lancamentoAPagarNaUnidade\(/)
    expect(f).toMatch(/r\.aPagarNaUnidade\s*\?\s*'A pagar na unidade'/)
  })

  it('o Histórico → Pagamentos também (a linha fica como a do atendimento sem lançamento)', () => {
    const f = ler('app/[slug]/cliente/historico/page.tsx')
    expect(f).toMatch(/appointment_id/)
    expect(f).toMatch(/aPagarNaUnidade:\s*lancamentoAPagarNaUnidade\(/)
  })
})

/**
 * O lançamento a receber SEM nota (o do "Concluir" antigo) não cobre o
 * atendimento em `atendimentos_a_receber`, que segue listando o atendimento:
 * a mesma dívida apareceria duas vezes. O atendimento da lista do "a receber"
 * já diz "A pagar na unidade"; o lançamento dele sai da lista (54ª, a revisão do D7).
 */
describe('a mesma dívida aparece uma vez só', () => {
  it('o lançamento "A pagar na unidade" do atendimento que já está no a receber sai da lista', async () => {
    const { semADividaRepetida } = await import('@/lib/financeiro/a-pagar-na-unidade')
    const linhas = [
      { id: 'tx-1', aPagarNaUnidade: true, atendimentoId: 'ap-1' },
      { id: 'tx-2', aPagarNaUnidade: true, atendimentoId: 'ap-2' },
      { id: 'tx-3', aPagarNaUnidade: false, atendimentoId: 'ap-1' },
    ]
    expect(semADividaRepetida(linhas, ['ap-1']).map(l => l.id)).toEqual(['tx-2', 'tx-3'])
  })

  it('o Financeiro e o Histórico do app usam a regra', () => {
    expect(ler('app/[slug]/cliente/financeiro/page.tsx')).toMatch(/semADividaRepetida\(/)
    expect(ler('app/[slug]/cliente/historico/page.tsx')).toMatch(/semADividaRepetida\(/)
  })
})
