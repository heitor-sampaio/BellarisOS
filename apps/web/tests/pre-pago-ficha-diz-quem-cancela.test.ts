import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => '/unidade/clients/c1' }))
vi.mock('@/actions/pre-pago', () => ({ agendarUnidadePrePaga: async () => ({}) }))
vi.mock('@/components/shared/cancelar-unidade-pre-paga', () => ({ CancelarUnidadePrePaga: () => null }))
vi.mock('@/components/branch/treatment-sessions-modal', () => ({ SessionScheduler: () => null }))

import { ProcedimentosPagos } from '@/components/shared/procedimentos-pagos'
import type { PrePagoDoCliente } from '@/lib/pre-pago/leitura'

/**
 * A7 da 62ª (vendas-financeiro EX-02: "A quem não pode desfazer, a comanda, a
 * ficha (aba Financeiro), o cartão do pacote e o atendimento pago dizem quem
 * pode, pelo nome"; PP-03: o cancelar da sessão do pré-pago segue o do pacote).
 * Quem não tem o Financeiro em Gerenciar via o cartão "Procedimentos pagos" sem
 * o "Cancelar", o que está certo, mas sem saber a quem pedir. O cartão do
 * pacote diz (`quemCancelaDoCartao`, client-profile.tsx).
 */
const venda = (unidades: PrePagoDoCliente['unidades']): PrePagoDoCliente => ({
  id: 'v1', procedimento: 'Peeling', procedureId: 'p1', branchId: 'b1',
  quantidade: unidades.length, price: 300, desconto: 0, vendidoEm: '2026-12-01T15:00:00Z',
  venceEm: null, vencida: false,
  disponiveis: unidades.filter(u => u.status === 'DISPONIVEL' && !u.agendamentoEm).length,
  agendadas: unidades.filter(u => u.status === 'DISPONIVEL' && !!u.agendamentoEm).length,
  unidades,
})
const sessao = (numero: number, status: 'DISPONIVEL' | 'USADA' | 'CANCELADA', agendamentoEm: string | null = null) =>
  ({ id: `u${numero}`, numero, preco: 150, status, agendamentoId: agendamentoEm ? `a${numero}` : null, agendamentoEm, canceladaPor: null })

const render = (props: Partial<Parameters<typeof ProcedimentosPagos>[0]>) =>
  renderToStaticMarkup(createElement(ProcedimentosPagos, {
    vendas: [venda([sessao(1, 'USADA'), sessao(2, 'DISPONIVEL')])],
    podeCancelar: false,
    ...props,
  }))

describe('o cartão do pré-pago diz quem cancela a sessão (A7 da 62ª, EX-02 × PP-03)', () => {
  it('a quem não cancela: o nome de quem tem o Financeiro em Gerenciar', () => {
    const html = render({ quemCancela: ['Josefa', 'Marinalva Pitomba'] })
    expect(html).toContain('data-quem-cancela-a-sessao')
    expect(html).toContain('Cancelar uma sessão é de quem tem o Financeiro em Gerenciar: Josefa, Marinalva Pitomba.')
    expect(html).not.toContain('>Cancelar<')
  })
  it('a quem cancela: o botão, sem a frase', () => {
    const html = render({ podeCancelar: true, quemCancela: null })
    expect(html).toContain('>Cancelar<')
    expect(html).not.toContain('data-quem-cancela-a-sessao')
  })
  it('sem sessão livre (nada a cancelar): sem a frase', () => {
    const html = render({ vendas: [venda([sessao(1, 'USADA'), sessao(2, 'DISPONIVEL', '2026-12-10T13:00:00Z')])], quemCancela: ['Josefa'] })
    expect(html).not.toContain('data-quem-cancela-a-sessao')
  })
  it('sem ninguém na lista: sem a frase (como o cartão do pacote)', () => {
    expect(render({ quemCancela: [] })).not.toContain('data-quem-cancela-a-sessao')
  })
  it('cada venda usa quem alcança a unidade DELA; a lista do portal é só a reserva (D5 da 42ª)', () => {
    const html = render({ quemCancela: ['Do portal'], quemCancelaPorVenda: { v1: ['Josefa'] } })
    expect(html).toContain('Financeiro em Gerenciar: Josefa.')
    expect(html).not.toContain('Do portal')
  })
  it('a venda cuja unidade ninguém alcança não cai na lista do portal', () => {
    expect(render({ quemCancela: ['Do portal'], quemCancelaPorVenda: { v1: [] } })).not.toContain('data-quem-cancela-a-sessao')
  })
  it('sem a lista da venda, a do portal', () => {
    expect(render({ quemCancela: ['Do portal'], quemCancelaPorVenda: {} })).toContain('Financeiro em Gerenciar: Do portal.')
  })
  it('as duas páginas da ficha leem quem cancela pela unidade da venda e a ficha passa ao cartão', () => {
    for (const pagina of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
      const fonte = readFileSync(join(__dirname, '..', pagina), 'utf8')
      expect(fonte, pagina).toMatch(/prePagos\.map\(v => \(\{ id: v\.id, unidadeId: v\.branchId \}\)\)/)
      expect(fonte, pagina).toMatch(/quemCancelaOPrePago=\{quemCancelaOPrePago\}/)
    }
    const ficha = readFileSync(join(__dirname, '..', 'components/branch/client-profile.tsx'), 'utf8')
    expect(ficha).toMatch(/<ProcedimentosPagos[^>]*quemCancelaPorVenda=\{quemCancelaOPrePago/)
  })
  it('a ficha passa ao cartão a mesma lista do cartão do pacote', () => {
    const fonte = readFileSync(join(__dirname, '..', 'components/branch/client-profile.tsx'), 'utf8')
    expect(fonte).toMatch(/<ProcedimentosPagos[^>]*quemCancela=\{quemDesfaz\}/)
  })
})
