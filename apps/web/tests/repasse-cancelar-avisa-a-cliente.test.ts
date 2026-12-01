import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { TenantContext } from '@estetica-os/types'

// D2 da 53ª (atendimento:AG-37, "O motivo vai no aviso à cliente"; AG-66): o
// cancelamento feito pelo repasse, ao desativar alguém, não avisava a cliente —
// nada no sino. O "Cancelar" da agenda (actions/appointments.ts) e o do Copilot
// chamam `notifyCancelledAppointment` com o motivo; o repasse chamava só o
// `cancelarCore`. A troca de quem atende pelo repasse segue sem aviso à cliente
// (AG-39, como o "Trocar profissional" da agenda).

const AG = '11111111-1111-4111-8111-111111111111'
const avisos = vi.hoisted(() => ({ cancelado: vi.fn(), cancelar: vi.fn() }))

vi.mock('next/server', () => ({ after: (f: () => unknown) => { void f } }))
vi.mock('@/lib/auth', () => ({ alcancaUnidade: () => true, can: () => true }))
vi.mock('@/lib/db', () => ({
  gravar: vi.fn(), ler: vi.fn(async () => []),
  lerTodas: vi.fn(async () => [{ id: AG, scheduled_at: '2026-12-02T13:00:00Z', duration_min: 60, branch_id: 'b1', procedure_id: 'p1', clients: { name: 'E05' }, procedures: { name: 'Limpeza' }, branches: { name: 'Chapada', tenant_id: 't1' } }]),
}))
vi.mock('@/lib/appointments/alteracoes', () => ({ cancelarCore: avisos.cancelar }))
vi.mock('@/lib/appointments/avisos', () => ({
  logHistory: vi.fn(), loadApptCtx: vi.fn(), fmtDateTime: vi.fn(() => ''),
  notifyCancelledAppointment: avisos.cancelado,
}))

const ctx = { tenantId: 't1', internalUserId: 'u-admin', userName: 'Admin', unidades: null, branchId: null } as unknown as TenantContext

describe('o cancelamento pelo repasse avisa a cliente, com o motivo', () => {
  beforeEach(() => { avisos.cancelado.mockReset(); avisos.cancelar.mockReset() })

  it('ao desativar: o motivo "Profissional desativada (Zoraide)" vai no aviso', async () => {
    avisos.cancelar.mockResolvedValue({ ok: true })
    const { aplicarRepasse } = await import('@/lib/equipe/repasse')
    const falhas = await aplicarRepasse({} as never, ctx, { id: 'm1', nome: 'Zoraide' },
      { agendamentos: [], cancelar: [AG], oportunidades: [] })
    expect(falhas).toEqual([])
    expect(avisos.cancelar).toHaveBeenCalledWith(expect.anything(), ctx, { appointmentId: AG, motivo: 'Profissional desativada (Zoraide)' })
    expect(avisos.cancelado).toHaveBeenCalledWith(AG, 'Profissional desativada (Zoraide)', 'u-admin')
  })

  it('o cancelamento recusado pelo núcleo não avisa', async () => {
    avisos.cancelar.mockResolvedValue({ error: 'Agendamento já finalizado.' })
    const { aplicarRepasse } = await import('@/lib/equipe/repasse')
    const falhas = await aplicarRepasse({} as never, ctx, { id: 'm1', nome: 'Zoraide' },
      { agendamentos: [], cancelar: [AG], oportunidades: [] })
    expect(falhas).toEqual(['Um agendamento não foi cancelado: Agendamento já finalizado.'])
    expect(avisos.cancelado).not.toHaveBeenCalled()
  })
})
