import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * O Heitor, 31/12/2026: "pode acelerar a consulta". `au.id::text = u.auth_id`
 * compara como texto, o índice de `auth.users` não serve, e a consulta varria os
 * logins e as sessões inteiros uma vez por rede (302 redes: 1,5 s).
 */
const dir = path.resolve(__dirname, '../../../supabase/migrations')
const migrations = readdirSync(dir).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n'))

/** O corpo vigente: o da última migration que cria a função. */
function vigente(nome: string): string {
  const cria = new RegExp(`create (?:or replace )?function ${nome.replace('.', '\\.')}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$`, 'g')
  const corpos = migrations.flatMap(sql => [...sql.matchAll(cria)].map(m => m[1]!))
  return corpos.at(-1) ?? ''
}

describe('as consultas da página Em teste acham o login pelo índice', () => {
  for (const nome of ['public.plataforma_redes_em_teste', 'private.criador_da_rede']) {
    it(nome, () => {
      const sql = vigente(nome)
      expect(sql).toContain('auth.users')
      expect(sql, 'id de auth.* comparado como texto').not.toMatch(/\.(id|user_id)::text\s*=/)
    })
  }
})
