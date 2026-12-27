import { describe, expect, it, vi } from 'vitest'
import type { TenantContext } from '@estetica-os/types'
import { comOCopilotDoTeste, cotaDoCopilotNoTeste, COTA_DO_COPILOT_NO_TESTE } from '@estetica-os/nucleo/lib/planos/copilot-no-teste'
import { lerRecursos, modulosForaDoPlano, TUDO_LIBERADO } from '@estetica-os/nucleo/lib/planos/recursos'
import { usoDoCopilot } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { copilotForaDoPlanoNaTela, copilotNoPlano } from '@/lib/copilot/disponivel'
import { avisoDaCota } from '@/lib/copilot/cota'
import { modulosForaDoPlanoNosCargos } from '@/lib/cargos/fora-do-plano'

/**
 * O teste grátis libera o Copilot (o Heitor, 27/12/2026: "o teste gratis é pra
 * liberar o copilot tb"), com 5 milhões de tokens no teste inteiro ("pode
 * liberar o copilot com esse limite").
 */
vi.mock('server-only', () => ({}))
const semCopilot = lerRecursos({ ...TUDO_LIBERADO, funcionalidades: TUDO_LIBERADO.funcionalidades.filter(c => c !== 'copilot') })!
const ctx = (x: Partial<TenantContext>) => ({ tenantId: 't', internalUserId: 'u', isClient: false, isNetworkAdmin: true, plano: null, ...x }) as TenantContext

describe('o Copilot no teste grátis', () => {
  it('a rede em teste o tem, sem plano ou com um plano que não o inclui; fora do teste, segue o plano', () => {
    expect(copilotNoPlano(ctx({ emTeste: true }))).toBe(true)
    expect(copilotNoPlano(ctx({ emTeste: true, plano: semCopilot }))).toBe(true)
    expect(copilotNoPlano(ctx({}))).toBe(false)
    expect(copilotNoPlano(ctx({ plano: semCopilot }))).toBe(false)
    expect(copilotForaDoPlanoNaTela(ctx({ emTeste: true }))).toBe(false)
  })
  it('o plano escolhido antes do fim do teste não tira o módulo do cargo', () => {
    const noTeste = comOCopilotDoTeste(semCopilot, 'trial')
    expect(modulosForaDoPlano(noTeste)).toEqual([])
    expect(modulosForaDoPlano(comOCopilotDoTeste(semCopilot, 'active'))).toEqual(['copilot'])
    expect(comOCopilotDoTeste(null, 'trial')).toBeNull()
    expect(modulosForaDoPlanoNosCargos(null, copilotNoPlano(ctx({ emTeste: true })))).toEqual([])
  })
})

describe('o limite do teste', () => {
  it('são 5 milhões; a cota menor de um plano continua menor', () => {
    expect(COTA_DO_COPILOT_NO_TESTE).toBe(5_000_000)
    expect(cotaDoCopilotNoTeste(null)).toBe(5_000_000)
    expect(cotaDoCopilotNoTeste(30_000_000)).toBe(5_000_000)
    expect(cotaDoCopilotNoTeste(500)).toBe(500)
  })
  it('conta o teste inteiro, também quando ele vira o mês; fora do teste, só o mês', async () => {
    const linhas = [{ mes: '2000-01-01', tokens: 3_000_000 }, { mes: 'atual', tokens: 2_000_000 }]
    const admin = { from: () => ({ select: () => ({ eq: () => Object.assign(Promise.resolve({ data: linhas, error: null }), {
      eq: () => ({ maybeSingle: async () => ({ data: linhas[1], error: null }) }),
    }) }) }) } as never
    expect(await usoDoCopilot(admin, 't', null, true)).toEqual({ tokens: 5_000_000, cota: 5_000_000, percentual: 100 })
    expect(await usoDoCopilot(admin, 't', { cotas: { copilot: 4_000_000 } })).toEqual({ tokens: 2_000_000, cota: 4_000_000, percentual: 50 })
  })
  it('o aviso do teste não promete o próximo mês, e no app não fala de plano', () => {
    expect(avisoDaCota(true, false)).toBe('O limite do Copilot no teste grátis acabou. Ele volta com um plano que o inclua.')
    expect(avisoDaCota(true, true)).toBe('O limite do Copilot no teste grátis acabou.')
    expect(avisoDaCota(false, false)).toContain('A cota do Copilot deste mês acabou')
  })
})
