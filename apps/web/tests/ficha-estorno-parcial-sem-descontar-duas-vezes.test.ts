import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A5 da 66ª simulação (princípio 3; a razão da vendas-financeiro:EX-11, "quem
 * lê não desconta duas vezes"). Na ficha (aba Financeiro), a venda de crédito
 * interno de R$ 300,00 no Pix estornada em parte mostrava o Pix já em
 * R$ 180,00 e, embaixo, a linha do estorno de −R$ 120,00: quem lia somava as
 * duas e descontava duas vezes (entrou 300). Como as Movimentações (R69, o
 * Heitor, 30/11: "O valor de antes, com o estorno ligado (a proposta)"), a
 * linha do pagamento mostra o valor de ANTES do estorno, com "R$ 120,00
 * estornados em DD/MM", e a linha do estorno é a que tira. Só a tela: o valor
 * gravado e os totais (`metrics_financeiro_do_cliente`) não mudam, e as ações
 * da linha (estornar, receber) seguem com o valor que ficou.
 */

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/db', () => ({ lerTodas: async () => [], ler: async () => null }))

const WEB = join(__dirname, '..')
const ler = (caminho: string) => readFileSync(join(WEB, caminho), 'utf8')
const sp = (s: string | null | undefined) => (s ?? '').replace(/ /g, ' ')

const pix = (o: Record<string, unknown> = {}) => ({
  id: 't1', type: 'INCOME', amount: 180, is_paid: true, notes: null, payment_method: 'PIX', valor_antes_do_estorno: 300, ...o,
})

describe('A5 da 66ª: o pagamento estornado em parte, na ficha, não desconta duas vezes', () => {
  it('a linha mostra o valor de antes e o estornado com o dia', async () => {
    const { valorDaLinhaDaFicha } = await import('@/lib/clientes/financeiro-da-ficha')
    const l = valorDaLinhaDaFicha(pix(), 0, [{ valor: 120, dia: '03/12', quando: '2026-12-03T15:00:00Z' }])
    expect(l.valorNaLista).toBe(300)
    expect(sp(l.estornoParcial)).toBe('R$ 120,00 estornados em 03/12')
  })
  it('sem estorno, o valor e nada embaixo', async () => {
    const { valorDaLinhaDaFicha } = await import('@/lib/clientes/financeiro-da-ficha')
    const l = valorDaLinhaDaFicha(pix({ amount: 300, valor_antes_do_estorno: null }), 0, [])
    expect(l.valorNaLista).toBe(300)
    expect(l.estornoParcial).toBeNull()
  })
  it('o estornado inteiro segue como era (riscado, sem nota)', async () => {
    const { valorDaLinhaDaFicha } = await import('@/lib/clientes/financeiro-da-ficha')
    const l = valorDaLinhaDaFicha(pix({ amount: 300, notes: 'Estornada', valor_antes_do_estorno: null }), 0, [])
    expect(l.valorNaLista).toBe(300)
    expect(l.estornoParcial).toBeNull()
  })
  it('a ficha lê o valor de antes e os estornos ligados, e a aba mostra a linha como as Movimentações', () => {
    const f = ler('lib/clientes/financeiro-da-ficha.ts')
    expect(f).toMatch(/select\(`[^`]*\bvalor_antes_do_estorno\b/)
    expect(f).toMatch(/estornosDosLancamentos\(/)
    expect(f).toMatch(/linhaDaMovimentacao\(/)
    const t = ler('components/branch/client-profile.tsx')
    expect(t).toMatch(/fmtBRL\(t\.valorNaLista \?\? t\.amount\)/)
    expect(t).toMatch(/data-estorno-parcial-do-lancamento/)
  })
})
