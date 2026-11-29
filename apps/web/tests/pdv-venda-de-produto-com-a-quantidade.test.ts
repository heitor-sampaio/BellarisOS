import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * A3 da 49ª simulação (vendas-financeiro:PR-04, a descrição "2× Sérum …"; indicadores:VE-07, "a venda de produto
 * mostra a quantidade em embalagens ('3× Sérum')"): na lista das vendas do PDV, a de 2 Sérum aparecia só como
 * "Sérum hidratante" — a descrição se grava só no kit, e a venda de um produto caía no nome. A de um produto diz a
 * quantidade como a do pré-pago ("3× Limpeza", na mesma função) e a do kit ("1× … + 1× …").
 */
const MIGRATIONS = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')

function ultimaMigrationQueMexeEm(funcao: string): string {
  const com = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
    .map(f => readFileSync(path.join(MIGRATIONS, f), 'utf8').replace(/\r/g, ''))
    .filter(s => s.includes(`public.${funcao}(`))
  return com[com.length - 1] ?? ''
}

describe('A3 da 49ª: a venda de um produto na lista do PDV com o "N×"', () => {
  it('sem descrição gravada, "2× Sérum hidratante"', () => {
    const sql = ultimaMigrationQueMexeEm('pdv_comandas')
    expect(sql).toContain("coalesce(nullif(s.descricao, ''), s.quantity || '× ' || p.name)")
  })
})
