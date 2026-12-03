import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { quandoNoAviso } from '@/lib/appointments/texto-do-aviso'

/**
 * A revisão das correções da 66ª (indicadores FU-04, "Vale em toda tela que
 * mostra hora", e a FU-02). O checkout do plano avisa a sessão que vai sem sala:
 * "A Sala 1 está ocupada em 04/12 às 10:00: essa sessão vai sem sala." A hora
 * sai no relógio da unidade da sessão, mas sem dizer qual fora de Brasília. O
 * aviso é montado no servidor: o mesmo `quandoNoAviso` dos outros avisos
 * ("04/12 às 10:00 (horário de Boa Vista)").
 */
const fonte = readFileSync(join(__dirname, '..', 'actions', 'treatment-plans.ts'), 'utf8')

describe('o aviso da sala ocupada no checkout do plano diz o relógio', () => {
  it('a hora do aviso sai por quandoNoAviso, no fuso da unidade da sessão', () => {
    const trecho = fonte.slice(fonte.indexOf('if (sala.ocupada) {'), fonte.indexOf('essa sessão vai sem sala.'))
    expect(trecho).toMatch(/quandoNoAviso\(sched\.scheduledAt, await fusoDaUnidade\(ctx\.tenantId, sched\.branchId\)\)/)
    expect(trecho).not.toContain('toLocaleString(')
  })
  it('fora de Brasília, a hora com o relógio; em Brasília, só a hora', () => {
    // 14:00Z = 10:00 em Boa Vista (UTC−4) = 11:00 em Brasília.
    expect(quandoNoAviso('2026-12-04T14:00:00.000Z', 'America/Boa_Vista')).toBe('04/12 às 10:00 (horário de Boa Vista)')
    expect(quandoNoAviso('2026-12-04T14:00:00.000Z', 'America/Sao_Paulo')).toBe('04/12 às 11:00')
  })
})
