import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as daEquipe from '@/lib/agenda/em-andamento-da-equipe'
import * as minhaAgenda from '@/lib/agenda/minha-agenda'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"): o aviso "Em andamento" da
 * agenda contava quem estava em check-in e o agendamento que passou da hora
 * sem iniciar. Nas telas da equipe ele conta só o atendimento INICIADO e não
 * concluído — também o que passou do horário previsto (ainda não concluiu).
 */
const AGORA = new Date('2026-12-10T14:30:00-03:00')
const FUSO = 'America/Sao_Paulo'
type Linha = daEquipe.LinhaDoEmAndamento
const linha = (id: string, inicio: string, duration_min: number | null, status: string): Linha => ({
  id, status, scheduled_at: new Date(`${inicio}-03:00`).toISOString(), duration_min,
  clients: { name: `Cliente ${id}` }, procedures: { name: 'Limpeza' }, users: { name: 'Ana' }, rooms: null,
  branches: { name: 'Centro', fuso: FUSO },
})

const LINHAS: Linha[] = [
  linha('iniciado', '2026-12-10T14:00:00', 60, 'IN_PROGRESS'),
  linha('passou-e-segue', '2026-12-10T12:00:00', 60, 'IN_PROGRESS'),
  linha('check-in', '2026-12-10T14:00:00', 60, 'ARRIVED'),
  linha('passou-sem-iniciar', '2026-12-10T14:00:00', 60, 'CONFIRMED'),
  linha('agendado-na-hora', '2026-12-10T14:15:00', 60, 'SCHEDULED'),
  linha('concluido', '2026-12-10T14:00:00', 60, 'COMPLETED'),
]

describe('o "Em andamento" das telas da equipe: só o iniciado e não concluído', () => {
  it('fica o iniciado, mesmo depois do horário previsto; saem o check-in, o atrasado sem iniciar e o concluído', () => {
    expect(daEquipe.paraOEmAndamento(LINHAS, AGORA).map(i => i.id)).toEqual(['passou-e-segue', 'iniciado'])
  })

  it('com o relógio andando, o iniciado não sai da lista sozinho', () => {
    const itens = daEquipe.paraOEmAndamento(LINHAS, AGORA)
    expect(daEquipe.osEmAndamento(itens, new Date('2026-12-10T18:00:00-03:00')).map(i => i.id)).toEqual(['passou-e-segue', 'iniciado'])
  })

  it('na Minha agenda, o "também em andamento" segue a mesma régua', () => {
    const ev = (id: string, start: string, status: string) =>
      ({ id, start, end: start, durationMin: 60, status, clientName: id, procedureName: 'P', professionalId: 'ela', professionalName: '' })
    const d = minhaAgenda.destaqueDaMinhaAgenda([
      ev('a', '2026-12-10T14:00:00', 'IN_PROGRESS'),
      ev('b', '2026-12-10T14:15:00', 'ARRIVED'),
      ev('c', '2026-12-10T14:10:00', 'IN_PROGRESS'),
    ], new Date('2026-12-10T14:30:00'))
    expect(d?.tambemEmAndamento.map(e => e.id)).toEqual(['c'])
  })
})

const chamadas: { metodo: string; args: unknown[] }[] = []
vi.mock('@/lib/supabase/admin', () => {
  const consulta: Record<string, unknown> = {}
  for (const metodo of ['from', 'select', 'in', 'eq', 'or', 'lte', 'gte', 'order']) {
    consulta[metodo] = (...args: unknown[]) => { chamadas.push({ metodo, args }); return consulta }
  }
  consulta.range = () => Promise.resolve({ data: LINHAS, error: null })
  return { createAdminClient: () => consulta }
})

describe('lerEmAndamento lê só os iniciados', () => {
  beforeEach(() => { chamadas.length = 0 })
  it('o status é só IN_PROGRESS, de qualquer horário', async () => {
    const { lerEmAndamento } = await import('@/lib/agenda/ler-em-andamento')
    const itens = await lerEmAndamento({ tenantId: 'rede-1', unidades: ['u1'], agora: AGORA })
    const ins = chamadas.filter(c => c.metodo === 'in').map(c => c.args)
    expect(ins).toContainEqual(['status', ['IN_PROGRESS']])
    expect(chamadas.some(c => c.metodo === 'lte'), 'o iniciado antes da hora também está em andamento').toBe(false)
    expect(itens.map(i => i.id)).toEqual(['passou-e-segue', 'iniciado'])
  })
})
