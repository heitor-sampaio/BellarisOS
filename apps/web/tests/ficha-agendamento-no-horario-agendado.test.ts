import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { horarioQueFoiAgendado, profissionalQueFoiAgendado, unidadeQueFoiAgendada, subtituloDoAgendamento, nomeDeQuemAtendia } from '@/lib/clients/historico-do-agendamento'

/**
 * D5 da 52ª (princípio 3: o histórico registra o fato como ocorreu): o evento
 * "Agendamento" da linha do tempo da ficha mostrava o horário ATUAL do
 * agendamento — depois de remarcado, o "Agendamento" dizia o horário novo, e a
 * remarcação ao lado dizia "de 10:00 para 14:00". O horário que foi agendado é
 * o "de" da PRIMEIRA remarcação (`metadata.de_scheduled_at`, gravado desde a A2
 * da 31ª); sem remarcação, o de agora. A remarcação antiga, sem o "de"
 * gravado, não deixa saber: nada de chutar (princípio 4). Decisão do Claude, 30/11.
 */
const fonte = (r: string) => readFileSync(join(__dirname, '..', r), 'utf8')
const ID = '11111111-2222-3333-4444-555555555555'
const OUTRO = '99999999-8888-7777-6666-555555555555'

describe('o horário que foi agendado', () => {
  it('sem remarcação, o horário de agora', () => {
    expect(horarioQueFoiAgendado(ID, '2026-12-03T17:00:00Z', [])).toBe('2026-12-03T17:00:00Z')
  })
  it('remarcado, o "de" da primeira remarcação — não o horário novo', () => {
    const remarcacoes = [
      { appointment_id: ID, created_at: '2026-11-28T12:00:00Z', metadata: { scheduled_at: '2026-12-05T13:00:00Z', de_scheduled_at: '2026-12-04T13:00:00Z' } },
      { appointment_id: ID, created_at: '2026-11-26T12:00:00Z', metadata: { scheduled_at: '2026-12-04T13:00:00Z', de_scheduled_at: '2026-12-03T13:00:00Z' } },
      { appointment_id: OUTRO, created_at: '2026-11-20T12:00:00Z', metadata: { scheduled_at: '2026-12-01T13:00:00Z', de_scheduled_at: '2026-11-30T13:00:00Z' } },
    ]
    expect(horarioQueFoiAgendado(ID, '2026-12-05T13:00:00Z', remarcacoes)).toBe('2026-12-03T13:00:00Z')
  })
  it('a remarcação sem o "de" gravado não deixa saber: nulo, não o horário novo', () => {
    const remarcacoes = [{ appointment_id: ID, created_at: '2026-11-20T12:00:00Z', metadata: { scheduled_at: '2026-12-05T13:00:00Z' } }]
    expect(horarioQueFoiAgendado(ID, '2026-12-05T13:00:00Z', remarcacoes)).toBeNull()
    expect(horarioQueFoiAgendado(ID, '2026-12-05T13:00:00Z', [{ appointment_id: ID, created_at: '2026-11-20T12:00:00Z', metadata: null }])).toBeNull()
  })
})

describe('as duas fichas usam o horário que foi agendado no evento "Agendamento"', () => {
  for (const pagina of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
    it(pagina, () => {
      const t = fonte(pagina)
      expect(t).toMatch(/horarioQueFoiAgendado\(a\.id, a\.scheduled_at, /)
      // O subtítulo do "Agendamento" não formata mais o horário atual.
      expect(t).not.toMatch(/title: `Agendamento: \$\{label\}`,\s*subtitle: `\$\{formatarNoFuso\(a\.scheduled_at/)
    })
  }
  it('as remarcações se leem com o "de" gravado', () => {
    expect(fonte('lib/clients/autores-do-historico.ts')).toMatch(/select\('appointment_id, created_at, metadata'\)/)
  })
})

/**
 * O mesmo defeito do D5 nas outras peças do "Agendamento" (princípio 3): quem
 * atendia e o relógio da unidade da época. A troca de profissional grava quem
 * era (`old_professional_id`; o repasse da desativação, `de`); a troca de
 * unidade grava a de antes (`old_branch_id`). Sem o dado, o nome não aparece
 * (princípio 4); o relógio fica o da unidade de agora. Decisão do Claude, 30/11.
 */
describe('quem atendia quando foi agendado', () => {
  const trocas = [
    { appointment_id: ID, action: 'REASSIGNED', created_at: '2026-11-28T12:00:00Z', metadata: { old_professional_id: 'P1', new_professional_id: 'P2' } },
    { appointment_id: ID, action: 'BRANCH_CHANGED', created_at: '2026-11-25T12:00:00Z', metadata: { old_branch_id: 'U0', new_branch_id: 'U1' } },
    { appointment_id: ID, action: 'REASSIGNED', created_at: '2026-11-26T12:00:00Z', metadata: { old_professional_id: 'P0', new_professional_id: 'P1' } },
    { appointment_id: OUTRO, action: 'REASSIGNED', created_at: '2026-11-20T12:00:00Z', metadata: { old_professional_id: 'PX', new_professional_id: 'PY' } },
  ]
  it('sem troca, quem atende agora', () => {
    expect(profissionalQueFoiAgendado(ID, 'P2', [])).toEqual({ id: 'P2' })
  })
  it('trocado, o "de" da primeira troca', () => {
    expect(profissionalQueFoiAgendado(ID, 'P2', trocas)).toEqual({ id: 'P0' })
  })
  it('agendado sem profissional (o "de" gravado é nulo): sem profissional', () => {
    expect(profissionalQueFoiAgendado(ID, 'P2', [{ appointment_id: ID, action: 'REASSIGNED', created_at: '2026-11-26T12:00:00Z', metadata: { old_professional_id: null, new_professional_id: 'P2' } }]))
      .toEqual({ id: null })
  })
  it('o repasse da desativação grava o "de"', () => {
    expect(profissionalQueFoiAgendado(ID, 'P2', [{ appointment_id: ID, action: 'REASSIGNED', created_at: '2026-11-26T12:00:00Z', metadata: { de: 'P0', new_professional_id: 'P2' } }]))
      .toEqual({ id: 'P0' })
  })
  it('a troca sem o "de" gravado não deixa saber: nulo, não quem atende agora', () => {
    expect(profissionalQueFoiAgendado(ID, 'P2', [{ appointment_id: ID, action: 'REASSIGNED', created_at: '2026-11-26T12:00:00Z', metadata: null }])).toBeNull()
  })
})

describe('a unidade de quando foi agendado (o relógio do horário)', () => {
  it('sem troca, a de agora', () => {
    expect(unidadeQueFoiAgendada(ID, 'U1', [])).toBe('U1')
  })
  it('trocada, a de antes da primeira troca', () => {
    const trocas = [
      { appointment_id: ID, action: 'BRANCH_CHANGED', created_at: '2026-11-28T12:00:00Z', metadata: { old_branch_id: 'U1', new_branch_id: 'U2' } },
      { appointment_id: ID, action: 'BRANCH_CHANGED', created_at: '2026-11-25T12:00:00Z', metadata: { old_branch_id: 'U0', new_branch_id: 'U1' } },
      { appointment_id: ID, action: 'REASSIGNED', created_at: '2026-11-20T12:00:00Z', metadata: { old_professional_id: 'P0' } },
    ]
    expect(unidadeQueFoiAgendada(ID, 'U2', trocas)).toBe('U0')
  })
  it('a troca sem a unidade de antes gravada: fica a de agora', () => {
    expect(unidadeQueFoiAgendada(ID, 'U2', [{ appointment_id: ID, action: 'BRANCH_CHANGED', created_at: '2026-11-25T12:00:00Z', metadata: null }])).toBe('U2')
  })
})

describe('o subtítulo do "Agendamento"', () => {
  it('o horário e quem atendia', () => {
    expect(subtituloDoAgendamento('03/12/2026 às 10:00', 'Ana')).toBe('03/12/2026 às 10:00 · Ana')
  })
  it('sem o horário, só quem atendia; sem quem atendia, só o horário', () => {
    expect(subtituloDoAgendamento(null, 'Ana')).toBe('Ana')
    expect(subtituloDoAgendamento('03/12/2026 às 10:00', null)).toBe('03/12/2026 às 10:00')
    expect(subtituloDoAgendamento(null, null)).toBeNull()
  })
})

describe('as duas fichas usam quem atendia e o relógio da unidade da época', () => {
  for (const pagina of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
    it(pagina, () => {
      const t = fonte(pagina)
      expect(t).toMatch(/profissionalQueFoiAgendado\(a\.id, /)
      expect(t).toMatch(/unidadeQueFoiAgendada\(a\.id, /)
      expect(t).toMatch(/subtitle: subtituloDoAgendamento\(/)
    })
  }
  it('as trocas de profissional e de unidade se leem com o "de" gravado', () => {
    const t = fonte('lib/clients/autores-do-historico.ts')
    expect(t).toMatch(/select\('appointment_id, action, created_at, metadata'\)/)
    expect(t).toMatch(/\.in\('action', \['REASSIGNED', 'BRANCH_CHANGED'\]\)/)
  })
})

describe('o nome de quem atendia', () => {
  const nomes = new Map([['P0', 'Bia']])
  it('a mesma pessoa de agora: o nome de agora', () => {
    expect(nomeDeQuemAtendia({ id: 'P2' }, 'P2', 'Ana', nomes)).toBe('Ana')
  })
  it('outra pessoa: o nome dela', () => {
    expect(nomeDeQuemAtendia({ id: 'P0' }, 'P2', 'Ana', nomes)).toBe('Bia')
  })
  it('agendado sem profissional: "—", como a linha sempre disse', () => {
    expect(nomeDeQuemAtendia({ id: null }, 'P2', 'Ana', nomes)).toBe('—')
  })
  it('sem saber quem era, ou sem o nome: nulo', () => {
    expect(nomeDeQuemAtendia(null, 'P2', 'Ana', nomes)).toBeNull()
    expect(nomeDeQuemAtendia({ id: 'PZ' }, 'P2', 'Ana', nomes)).toBeNull()
  })
})
