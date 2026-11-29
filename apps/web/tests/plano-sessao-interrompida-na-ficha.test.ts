import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sessaoDoPlanoInterrompida, sessaoFeitaDoPlano } from '@/lib/plano-de-tratamento/sessoes-feitas'

/**
 * D1 da 48ª (AT-20/AT-21 — o Heitor, 2026-11-18: "Não existe isso de desistir
 * no meio do atendimento. Se isso por ventura acontecer, problema de quem
 * desistir."; princípio 3): a sessão do PLANO iniciada e interrompida aparecia
 * na ficha da cliente como "Cancelada", e o plano ficava 0/3. O banco já conta
 * certo (`pre_pago_libera` e `metrics_financeiro_do_plano`, migration
 * 20261123900004); a ficha contava só os COMPLETED. A ficha lê a conta da fonte
 * única (`getFinanceiroDoPlano`) e diz "Usada em … (atendimento interrompido)".
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

/** O corpo de uma função exportada (até a próxima declaração do topo). */
function corpo(arquivo: string, nome: string): string {
  const t = fonte(arquivo)
  const i = t.indexOf(`export async function ${nome}`)
  expect(i, `${nome} em ${arquivo}`).toBeGreaterThan(-1)
  const resto = t.slice(i + 10)
  const fim = resto.search(/\n(export |\/\*\* |interface |function |const )/)
  return fim === -1 ? resto : resto.slice(0, fim)
}

describe('D1: a sessão do plano interrompida na ficha da cliente', () => {
  it('é a ligada a um agendamento cancelado DEPOIS de iniciado — e conta como feita', () => {
    expect(sessaoDoPlanoInterrompida({ status: 'CANCELLED', started_at: '2026-11-29T12:00:00Z' })).toBe(true)
    expect(sessaoDoPlanoInterrompida({ status: 'CANCELLED', started_at: null })).toBe(false)
    expect(sessaoDoPlanoInterrompida({ status: 'COMPLETED', started_at: '2026-11-29T12:00:00Z' })).toBe(false)
    expect(sessaoDoPlanoInterrompida(null)).toBe(false)
    // A interrompida é uma das feitas (a régua do banco).
    expect(sessaoFeitaDoPlano({ status: 'CANCELLED', started_at: '2026-11-29T12:00:00Z' })).toBe(true)
  })

  it.each(['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx'])(
    '%s conta as sessões do plano pela fonte única, não pelos concluídos', pagina => {
      const t = fonte(pagina)
      expect(t).toMatch(/getFinanceiroDoPlano\(ctx\.tenantId!, plan\.id\)/)
      expect(t).toMatch(/usedSessions:\s+sessoesDoPlano\.feitas/)
      expect(t).toMatch(/scheduledSessions: sessoesDoPlano\.agendadas/)
      expect(t).not.toMatch(/a\.status === 'COMPLETED' && a\.treatment_plan_id === plan\.id/)
    })

  it('a ficha de tratamento lê a sessão pelo agendamento DELA (appointment_id), com o início', () => {
    const c = corpo('actions/treatment-plans.ts', 'getTreatmentPlanDetails')
    expect(c).toMatch(/appointments:appointment_id\([^)]*started_at/)
    expect(c).not.toMatch(/sortedAppts\[i\]/)
    expect(fonte('actions/treatment-plans.ts')).toMatch(/startedAt:\s+string \| null/)
  })

  it('a ficha de tratamento diz "Usada em … (atendimento interrompido)", não "Cancelada"', () => {
    const m = fonte('components/branch/treatment-file-modal.tsx')
    expect(m).toMatch(/const interrompida = sessaoDoPlanoInterrompida\(appt \? \{ status: appt\.status, started_at: appt\.startedAt \} : null\)/)
    expect(m).toMatch(/interrompida \? textoDaSessaoInterrompida\(appt!\.scheduledAt, fuso\)/)
  })

  it('"Gerenciar sessões" do plano trata a interrompida como usada (sem "Agendar")', () => {
    const c = corpo('actions/appointments.ts', 'getPlannedSessionAppointments')
    expect(c).toMatch(/appointments:appointment_id\([^)]*started_at/)
    expect(c).toMatch(/sessaoDoPlanoInterrompida\(appt\) \? 'USED'/)
  })
})
