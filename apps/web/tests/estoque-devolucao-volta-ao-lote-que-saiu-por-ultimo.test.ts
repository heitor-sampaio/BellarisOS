import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { devolvidasNoLote } from '@/lib/estoque/devolucao-no-lote'

/**
 * Decisão A1 do Time A da 54ª simulação (decisão do Claude; ES-24, princípio
 * 4): a devolução de uma venda que saiu de dois lotes volta a cada lote o que
 * saiu dele, e a devolução de PARTE volta primeiro ao lote que saiu por último
 * (o inverso do FEFO: o vencido, que sai por último, volta primeiro). A tela
 * ("Aplicado em") diz o que voltou a ESTE lote, pela ligação da devolução.
 */
const raiz = path.resolve(__dirname, '..', '..', '..')

describe('a devolução de parte volta na ordem inversa do FEFO (Decisão A1 da 54ª)', () => {
  const pasta = path.join(raiz, 'supabase', 'migrations')
  const arquivo = readdirSync(pasta).find(f => /^20270102\d{6}_.*devolucao.*lote/.test(f))
  it('a migration recria private.devolver_aos_lotes com o vencido da venda primeiro', () => {
    expect(arquivo).toBeTruthy()
    const sql = readFileSync(path.join(pasta, arquivo!), 'utf8')
    expect(sql).toMatch(/create or replace function private\.devolver_aos_lotes/)
    expect(sql).toMatch(/order by coalesce\(\(b\.expires_at at time zone 'UTC'\)::date < \(m\.created_at at time zone public\.fuso_da_unidade\(b\.branch_id\)\)::date, false\) desc,\s*b\.expires_at desc nulls first, b\.received_at desc/)
    expect(sql).toMatch(/notify pgrst, 'reload schema';\s*$/)
  })
})

describe('o "Aplicado em" diz o que voltou a ESTE lote (Decisão A1 da 54ª)', () => {
  const linha = { devolvidas: 3, devolvidaEm: '2026-11-28T14:00:00Z' }
  it('com a devolução ligada aos lotes: só o que voltou a este', () => {
    expect(devolvidasNoLote(linha, [
      { quando: '2026-11-28T14:00:00Z', noLote: 1, ligada: true },
    ])).toEqual({ devolvidas: 1, devolvidaEm: '2026-11-28T14:00:00Z' })
  })
  it('a devolução foi toda ao outro lote: nada voltou a este', () => {
    expect(devolvidasNoLote(linha, [
      { quando: '2026-11-28T14:00:00Z', noLote: 0, ligada: true },
    ])).toEqual({ devolvidas: 0, devolvidaEm: null })
  })
  it('duas devoluções: soma o que voltou a este, no dia da última que voltou a ele', () => {
    expect(devolvidasNoLote(linha, [
      { quando: '2026-11-27T10:00:00Z', noLote: 1, ligada: true },
      { quando: '2026-11-28T14:00:00Z', noLote: 0, ligada: true },
    ])).toEqual({ devolvidas: 1, devolvidaEm: '2026-11-27T10:00:00Z' })
  })
  it('sem ligação de lote (a venda sem lote, ou a antiga): a devolução da linha, sem chutar o lote', () => {
    expect(devolvidasNoLote(linha, [])).toEqual(linha)
    expect(devolvidasNoLote(linha, [{ quando: '2026-11-28T14:00:00Z', noLote: 0, ligada: false }])).toEqual(linha)
  })
  it('a leitura do lote passa pela conta por lote', () => {
    const s = readFileSync(path.resolve(__dirname, '../lib/estoque/aplicacoes-do-lote.ts'), 'utf8')
    expect(s).toMatch(/devolvidasNoLote\(/)
    expect(s).toMatch(/from\('product_sale_returns'\)/)
  })
})
