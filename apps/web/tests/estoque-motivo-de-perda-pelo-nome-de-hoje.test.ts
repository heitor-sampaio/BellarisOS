import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { motivoDaPerdaDeHoje } from '@/lib/estoque/perda'

/**
 * O Heitor, 17/12, fora da lista ("Corrigir"): o motivo de perda renomeado
 * ("Quebrou no transporte") aparecia com o nome antigo no Histórico do produto
 * e nas Movimentações. O movimento guarda o id do motivo
 * (`stock_movements.motivo_da_perda_id`): vale o nome de hoje; o motivo
 * excluído (id nulo) continua com o nome gravado.
 */
const WEB = join(__dirname, '..')
const RAIZ = join(WEB, '..', '..')

describe('o motivo da perda pelo nome de hoje', () => {
  it('com o motivo vivo, o nome dele; excluído, o nome gravado', () => {
    expect(motivoDaPerdaDeHoje('Quebrou', 'Quebrou no transporte')).toBe('Quebrou no transporte')
    expect(motivoDaPerdaDeHoje('Quebrou', null)).toBe('Quebrou')
    expect(motivoDaPerdaDeHoje(null, null)).toBeNull()
  })

  it('o Histórico do produto lê o motivo pelo id', () => {
    const a = readFileSync(join(WEB, 'actions/stock.ts'), 'utf8')
    expect(a).toMatch(/estoque_motivos_de_perda\(nome\)/)
    expect(a).toMatch(/motivoDaPerdaDeHoje\(/)
  })

  it('as Movimentações (metrics_movimentos_de_estoque) também', () => {
    const pasta = join(RAIZ, 'supabase', 'migrations')
    const migration = readdirSync(pasta).filter(f => f.startsWith('202702071')).map(f => readFileSync(join(pasta, f), 'utf8')).join('\n')
    expect(migration).toMatch(/metrics_movimentos_de_estoque/)
    expect(migration).toMatch(/estoque_motivos_de_perda mp where mp\.id = m\.motivo_da_perda_id/)
  })
})
