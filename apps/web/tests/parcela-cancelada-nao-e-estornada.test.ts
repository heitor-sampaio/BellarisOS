import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { caiuSemPagamento } from '@/lib/financeiro/conta-a-pagar-cancelada'

/**
 * A7 da 46ª (princípio 3; vendas-financeiro:DP-10, o cancelamento do plano cancela as parcelas em aberto): as
 * parcelas de um plano cancelado apareciam como "Estornado" na ficha e no Financeiro, sem nunca terem sido pagas.
 * A situação gravada é a de sempre (`notes = 'Estornada'` num lançamento NÃO pago: o a receber que caiu, que todo
 * número já tira); o que muda é o rótulo — estorno é de dinheiro que entrou, e a parcela que caiu sem pagamento
 * diz "Cancelada".
 */

const WEB = join(__dirname, '..')
const ler = (c: string) => readFileSync(join(WEB, c), 'utf8').replace(/\r/g, '')

describe('o lançamento que caiu sem pagamento', () => {
  it('é o não pago com a marca de estornado; o pago estornado não', () => {
    expect(caiuSemPagamento({ is_paid: false, notes: 'Estornada' })).toBe(true)
    expect(caiuSemPagamento({ is_paid: true, notes: 'Estornada' })).toBe(false)
    expect(caiuSemPagamento({ is_paid: false, notes: null })).toBe(false)
  })
})

describe('as telas dizem "Cancelada" no que caiu sem pagamento', () => {
  it('a aba Financeiro da ficha', () => {
    const t = ler('components/branch/client-profile.tsx')
    expect(t).toMatch(/t\.estornada \? \(t\.isPaid \? 'Estornado' : 'Cancelada'\)/)
  })
  it('as listas do Financeiro (da unidade e da rede)', () => {
    expect(ler('components/branch/financial-table.tsx')).toMatch(/contaCancelada\(tx\) \|\| caiuSemPagamento\(tx\) \? 'Cancelada' : 'Estornada'/)
    expect(ler('components/admin/admin-financial-view.tsx')).toMatch(/contaCancelada\(t\) \|\| caiuSemPagamento\(t\) \? 'Cancelada' : 'Estornada'/)
  })
  it('o resumo do plano na ficha', () => {
    const t = ler('components/branch/planejamento-tratamento.tsx')
    const ini = t.indexOf('function situacaoDoLancamento(')
    const corpo = t.slice(ini, t.indexOf('\n}\n', ini))
    expect(corpo).toMatch(/if \(l\.estornado && !l\.pago\) return \{ texto: 'Cancelada'/)
  })
  it('o app da cliente (o Financeiro e o histórico)', () => {
    expect(ler('app/[slug]/cliente/financeiro/page.tsx')).toMatch(/r\.estornado \? \(r\.is_paid \? 'Estornado' : 'Cancelada'\)/)
    expect(ler('components/client-portal/historico-tabs.tsx')).toMatch(/p\.estornado \? \(p\.is_paid \? 'Estornado' : 'Cancelada'\)/)
  })
})
