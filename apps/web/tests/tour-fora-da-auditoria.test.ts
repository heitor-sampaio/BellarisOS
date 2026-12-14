import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * O andamento do tour não entra na Auditoria (plataforma:AD-04: "O que só
 * registra andamento (filas, sinais, cache, logs) não entra"; a auditoria é
 * imutável, AD-09). Sem isto, o backfill da migration gravava uma linha por
 * membro de cada rede, e cada "Próximo" do tour gravava outra (revisão do
 * branch do tour, 14/12).
 */
describe('o tour fora da Auditoria', () => {
  const sql = readFileSync(path.resolve(__dirname, '../../../supabase/migrations/20270130100001_tour_do_sistema.sql'), 'utf8')

  it('a migration põe tour_estado e tour_parada na lista que o gatilho ignora', () => {
    expect(sql).toMatch(/pg_temp\.trocar_no_corpo\(\s*'private\.auditar\(\)'::regprocedure/)
    expect(sql).toMatch(/'portal_ultima_unidade',\s*'tour_estado', 'tour_parada'\];/)
    expect(sql).toMatch(/alter function private\.auditar\(\) set plan_cache_mode = force_generic_plan;/)
  })

  it('antes do backfill: o update dos membros já não gera linha', () => {
    expect(sql.indexOf('trocar_no_corpo(')).toBeGreaterThan(-1)
    expect(sql.indexOf('trocar_no_corpo(')).toBeLessThan(sql.indexOf('update public.users'))
  })
})
