import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Item 2 da montagem da Clínica Aurora (01/12): o recebimento do plano
 * (`checkoutTreatmentPlan` → `plano_checkout`) agendava a sessão num horário
 * que já passou, sem recusar nem avisar.
 *
 * A regra (docs/regras/atendimento.md, "Remarcar para um horário que já passou
 * RECUSA"; o Heitor, 25/11, sobre o Agendar: "recusa, não dá pra agendar no
 * passado"): vale no SERVIDOR, em todo caminho que agenda. O horário que já
 * passou é o impossível do princípio 2 (o atendimento não pode mais acontecer
 * nele), então recusa. A grade do checkout já começa em agora (A24 da 6ª); o
 * servidor não conferia. A conferência entra com as outras do horário, ANTES
 * do dinheiro, e pula a sessão já agendada (D3 da 15ª), que não se agenda de novo.
 */
const fonte = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')

describe('o recebimento do plano recusa a sessão no horário que já passou', () => {
  const planos = fonte('actions/treatment-plans.ts')
  const conferencia = planos.slice(planos.indexOf('// Cada horário escolhido é conferido ANTES'), planos.indexOf('// 1. Dinheiro.'))

  it('confere com a regra única (recusaDoHorarioPassado), no relógio da unidade, antes do dinheiro', () => {
    expect(conferencia).toMatch(/recusaDoHorarioPassado\(sched\.scheduledAt, new Date\(\), await fusoDaUnidade\(ctx\.tenantId, sched\.branchId\)\)/)
    expect(conferencia).toMatch(/if \(passou\) return \{ error: passou \}/)
  })

  it('a sessão já agendada antes do recebimento é pulada antes da conferência', () => {
    expect(conferencia.indexOf('?.agendada) continue')).toBeGreaterThan(-1)
    expect(conferencia.indexOf('?.agendada) continue')).toBeLessThan(conferencia.indexOf('recusaDoHorarioPassado('))
  })
})
