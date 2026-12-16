import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as teste from '@estetica-os/nucleo/lib/redes/dias-do-teste'

/** O fim do teste é 23:59:59 de Brasília: em UTC, já o dia seguinte. Prova na tela: e2e/sistema-fim-do-teste-no-relogio-de-brasilia.spec.ts. */
const FIM = '2027-01-16T02:59:59+00:00' // 15/01/2027 23:59:59 em Brasília
const vencimentoSugerido = (teste as Record<string, unknown>).vencimentoSugerido as (fim: string | null, agora: Date) => string

describe('o primeiro vencimento sugerido da cobrança', () => {
  it('em teste: o último dia do teste em Brasília', () => {
    expect(vencimentoSugerido(FIM, new Date('2026-12-16T15:00:00Z'))).toBe('2027-01-15')
  })
  it('teste vencido ou sem teste: daqui a 3 dias, em Brasília', () => {
    expect(vencimentoSugerido(FIM, new Date('2027-01-17T02:00:00Z'))).toBe('2027-01-19')
    expect(vencimentoSugerido(null, new Date('2026-12-16T15:00:00Z'))).toBe('2026-12-19')
  })
})

describe('a tela da rede no sistema', () => {
  const fonte = readFileSync(join(__dirname, '../../sistema/components/sistema/blocos-da-rede.tsx'), 'utf8')
  it('não corta o instante do fim do teste em UTC', () => {
    expect(fonte).not.toMatch(/(trialEndsAt|fimDoTeste)\.slice\(0, 10\)/)
    expect(fonte).not.toContain('dia(rede.trialEndsAt)')
  })
})
