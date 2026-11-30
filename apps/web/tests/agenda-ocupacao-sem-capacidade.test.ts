import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as ocupacao from '@/lib/metrics/ocupacao'

/**
 * D5 da 50ª simulação (DI-06 e OC-04: sem capacidade — ninguém atende no dia —
 * a ocupação é "—", não 0%; princípio 4, não chutar número): o D+2 tinha 110
 * min agendados e 0 de capacidade, e o topo da agenda dizia "0% de ocupação".
 * `ocupacaoEmPct` devolve nulo sem capacidade, e a agenda o trocava por 0
 * (`?? 0`). A Minha agenda já dizia "—".
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
type Texto = (pct: number | null) => string
const texto = () => (ocupacao as Record<string, unknown>).textoDaOcupacao as Texto | undefined

describe('a ocupação sem capacidade é "—"', () => {
  it('o texto da ocupação, num lugar só', () => {
    expect(texto(), 'textoDaOcupacao em lib/metrics/ocupacao').toBeTypeOf('function')
    expect(texto()!(null)).toBe('—')
    expect(texto()!(0)).toBe('0%')
    expect(texto()!(13)).toBe('13%')
  })

  it('a agenda da unidade não troca o nulo por zero, e escreve pelo texto da ocupação', () => {
    const f = fonte('components/branch/agenda-calendar.tsx')
    expect(f).not.toMatch(/ocupacaoEmPct\([^)]*\)\s*\?\?\s*0/)
    expect(f).not.toMatch(/\{occupancy\}%/)
    expect(f.match(/textoDaOcupacao\(occupancy\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2)
  })
})
