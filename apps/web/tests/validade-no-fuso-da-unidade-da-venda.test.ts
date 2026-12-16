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
import { pacoteDaFicha } from '@/lib/clientes/pacotes-da-ficha'

/**
 * Conferência 2, Indicadores (FU-02; PP-05): a validade é um DIA no fuso da
 * unidade da venda. A ficha aberta no portal da rede (ou no de outra unidade)
 * escrevia o dia no fuso DELE: o pacote de Manaus que vale até 31/12 saía
 * "vale até 01/01", enquanto o agendar recusava em 01/01.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
// O fim de 31/12 em Manaus; em Brasília já é 01/01.
const FIM_DO_DIA_EM_MANAUS = '2027-01-01T03:59:59.999Z'

const venda = (fuso: string | null) => ({
  id: 'v1', procedimento: 'Peeling', procedureId: 'p1', branchId: 'b1', quantidade: 1, price: 150, desconto: 0,
  // Vendido às 23h30 de 01/12 em Manaus (00h30 de 02/12 em Brasília).
  vendidoEm: '2026-12-02T03:30:00Z', venceEm: FIM_DO_DIA_EM_MANAUS, vencida: false, disponiveis: 1, agendadas: 0,
  unidades: [{ id: 'u1', numero: 1, preco: 150, status: 'DISPONIVEL', agendamentoId: null, agendamentoEm: null, canceladaPor: null }],
  fuso,
}) as PrePagoDoCliente

describe('a validade do pré-pago e do pacote na ficha, no fuso da unidade da venda', () => {
  it('o pré-pago de Manaus vale até 31/12 e foi vendido em 01/12, em qualquer portal', () => {
    const html = renderToStaticMarkup(createElement(ProcedimentosPagos, { vendas: [venda('America/Manaus')], podeCancelar: false }))
    expect(html).toContain('vale até 31/12/2026')
    expect(html).toContain('01/12/2026')
    expect(html).not.toContain('01/01/2027')
  })

  it('a leitura do pré-pago leva o fuso da unidade da venda', () => {
    expect(fonte('lib/pre-pago/leitura.ts')).toMatch(/fuso:\s+v\.branches\?\.fuso \?\? null/)
  })

  it('o cartão do pacote leva o fuso da unidade dele, e a ficha escreve a validade nele', () => {
    const p = pacoteDaFicha({ id: 'k1', total_sessions: 5, used_sessions: 1, expires_at: FIM_DO_DIA_EM_MANAUS, branches: { fuso: 'America/Manaus' } })
    expect((p as { fuso?: string | null }).fuso).toBe('America/Manaus')
    expect(fonte('components/branch/client-profile.tsx')).toMatch(/pacotesNaFicha\.map\(pacote => \{[\s\S]{0,400}const fuso = pacote\.fuso \?\? fusoDaTela/)
  })
})
