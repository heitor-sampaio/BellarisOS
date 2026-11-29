import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TEXTO_DO_PAGO_QUE_VOLTA } from '@/lib/atendimento/desistencia'

/**
 * D7 da 48ª (AT-21 — o Heitor, 2026-11-18; "Cancelar ANTES de iniciar, ou
 * marcar a falta, devolve o que estava pago. A janela de cancelar avisa isso."):
 * a janela da falta dizia que o pago volta; a de cancelar antes de iniciar só
 * dizia "Vai também no aviso à cliente.". Agora as duas janelas de cancelar
 * (a da agenda e a da tela do atendimento) dizem o retorno, no formato curto da
 * falta, quando o agendamento usa algo já pago (pacote, plano, pré-pago).
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('D7: cancelar antes de iniciar avisa que o pago volta', () => {
  it('o texto é o da falta', () => {
    expect(TEXTO_DO_PAGO_QUE_VOLTA).toBe('O que estava pago (pacote, plano, pré-pago) volta para ela.')
  })

  it('a janela da agenda o diz no cancelado antes de iniciar que usa algo pago', () => {
    const f = fonte('components/branch/appointment-sheet.tsx')
    expect(f).toMatch(/\{!emAtendimento && appointment\.pagoAntes && \(\s*<p data-pago-volta[^>]*>\s*\{TEXTO_DO_PAGO_QUE_VOLTA\}/)
  })

  it('a janela da tela do atendimento o diz no cancelado antes de iniciar (a desistência diz o contrário)', () => {
    const f = fonte('components/branch/appointment-session.tsx')
    expect(f).toMatch(/pagoVolta=\{status !== 'IN_PROGRESS' && \(isPartOfPlan \|\| isPackageSession \|\| isPrePago\)\}/)
    expect(f).toMatch(/\{pagoVolta && !desistencia && \(\s*<p data-pago-volta[^>]*>\s*\{TEXTO_DO_PAGO_QUE_VOLTA\}/)
  })
})
