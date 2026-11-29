import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as deFora from '@/lib/pacotes/de-fora'

/**
 * A2 da 47ª simulação (princípio 7): o cartão do pacote de antes na ficha dizia
 * o mesmo número duas (três) vezes, de jeitos diferentes — "3 / 8 sessões",
 * "5 de 8 restantes · 3 usadas antes do sistema" e "5 sessões restantes". Fica
 * um número só, "5 de 8 restantes" (o que o app e o E2E do pacote de fora já
 * dizem), e embaixo o que ele não diz: as usadas antes do sistema e as
 * agendadas. Decisão do Claude, 29/11.
 */
type Contagem = (p: { total: number; usadas: number; usadasAntes: number; agendadas: number }) => { restantes: string; detalhe: string | null }

describe('o cartão do pacote de antes, com um número só', () => {
  const contagem = (deFora as Record<string, unknown>).contagemDoPacoteDeFora as Contagem | undefined
  it('a contagem e o detalhe', () => {
    expect(typeof contagem, 'contagemDoPacoteDeFora existe').toBe('function')
    expect(contagem!({ total: 8, usadas: 3, usadasAntes: 3, agendadas: 0 })).toEqual({ restantes: '5 de 8 restantes', detalhe: '3 usadas antes do sistema' })
    expect(contagem!({ total: 8, usadas: 4, usadasAntes: 3, agendadas: 1 })).toEqual({ restantes: '4 de 8 restantes', detalhe: '3 usadas antes do sistema · 1 agendada' })
    expect(contagem!({ total: 6, usadas: 0, usadasAntes: 0, agendadas: 2 })).toEqual({ restantes: '6 de 6 restantes', detalhe: '2 agendadas' })
    expect(contagem!({ total: 6, usadas: 6, usadasAntes: 0, agendadas: 0 })).toEqual({ restantes: '0 de 6 restantes', detalhe: null })
  })
  it('a ficha usa a contagem no cartão de antes, e não repete as restantes', () => {
    const ficha = readFileSync(join(__dirname, '..', 'components/branch/client-profile.tsx'), 'utf8')
    const cartao = ficha.slice(ficha.indexOf('pacotesNaFicha.map(pacote =>'), ficha.indexOf('data-tratamento-que-abre'))
    expect(cartao).toMatch(/contagemDoPacoteDeFora\(/)
    expect(cartao).toMatch(/pacote\.deFora \? [^:]*\.restantes : `\$\{pacote\.usedSessions\} \/ \$\{pacote\.totalSessions\} sessões`/)
    expect(cartao).toMatch(/!pacote\.deFora && pacote\.totalSessions - pacote\.usedSessions > 0 &&/)
  })
})
