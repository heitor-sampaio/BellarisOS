import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * D1 da 68ª simulação: a conta excluída seguia com o Realtime pelo token que
 * já estava no navegador (o JWT vale até vencer, até 1 h). A rota do token
 * deixa de entregar um novo (`conta-excluida-o-token-recusa.test.ts`); o que
 * sobra é o token que a aba já tem.
 *
 * O Realtime aplica a RLS das tabelas da publicação com as claims do token.
 * Cada uma delas (só sinais: `e2e_leituras_pela_sessao`) ganha uma política
 * RESTRITIVA de leitura que exige o LOGIN vivo em `auth.users`: o token do
 * login apagado não recebe mais nenhum sinal, e a leitura pelo PostgREST com
 * ele devolve zero linhas.
 */
const DIR = path.resolve(__dirname, '../../../supabase/migrations')

function aMigration(): { nome: string; sql: string } | null {
  const nome = fs.readdirSync(DIR)
    .filter(n => n.endsWith('.sql') && n >= '20270117100001')
    .sort()
    .find(n => /private\.login_existe\s*\(/i.test(fs.readFileSync(path.join(DIR, n), 'utf8')))
  return nome ? { nome, sql: fs.readFileSync(path.join(DIR, nome), 'utf8') } : null
}

describe('D1 da 68ª: o token do login excluído não lê sinal nenhum', () => {
  it('existe a função que confere o login vivo, fechada a quem não é authenticated', () => {
    const m = aMigration()
    expect(m, 'nenhuma migration cria private.login_existe()').not.toBeNull()
    const sql = m!.sql
    expect(sql).toMatch(/create\s+or\s+replace\s+function\s+private\.login_existe\s*\(\s*\)/i)
    expect(sql).toMatch(/security\s+definer/i)
    expect(sql).toMatch(/set\s+search_path\s*=\s*''/i)
    expect(sql).toMatch(/from\s+auth\.users\s+\w+\s+where\s+\w+\.id\s*=\s*auth\.uid\(\)/i)
    expect(sql).toMatch(/revoke\s+execute\s+on\s+function\s+private\.login_existe\(\)\s+from\s+public\s*,\s*anon/i)
    expect(sql).toMatch(/grant\s+execute\s+on\s+function\s+private\.login_existe\(\)\s+to\s+authenticated/i)
  })

  it('toda tabela da publicação do Realtime ganha a restritiva de leitura, to authenticated', () => {
    const sql = aMigration()?.sql ?? ''
    expect(sql).toMatch(/from\s+pg_catalog\.pg_publication_tables[\s\S]*pubname\s*=\s*'supabase_realtime'/i)
    expect(sql).toMatch(/as\s+restrictive\s+for\s+select\s+to\s+authenticated\s+using\s*\(\s*\(\s*select\s+private\.login_existe\(\)\s*\)\s*\)/i)
  })

  it('termina recarregando o schema do PostgREST', () => {
    expect(aMigration()?.sql ?? '').toMatch(/notify\s+pgrst\s*,\s*'reload schema'\s*;\s*$/i)
  })
})

/**
 * A revisão da 68ª: a migration percorre a publicação só quando é aplicada.
 * A tabela que entrar no Realtime depois ficaria sem a `login_vivo`, calada. A
 * trava é uma função `e2e_…` que lista as tabelas da publicação sem a
 * restritiva, e o E2E exige a lista vazia
 * (`e2e/conta-exclusao-sessao-aberta.spec.ts`).
 */
describe('a trava: toda tabela do Realtime tem a login_vivo', () => {
  function aTrava(): string {
    const nome = fs.readdirSync(DIR)
      .filter(n => n.endsWith('.sql') && n >= '20270117100001')
      .sort()
      .find(n => /function\s+public\.e2e_realtime_sem_login_vivo\s*\(/i.test(fs.readFileSync(path.join(DIR, n), 'utf8')))
    return nome ? fs.readFileSync(path.join(DIR, nome), 'utf8') : ''
  }

  it('a função lista a tabela da publicação sem a restritiva de leitura login_vivo', () => {
    const sql = aTrava()
    expect(sql, 'nenhuma migration cria public.e2e_realtime_sem_login_vivo()').not.toBe('')
    expect(sql).toMatch(/from\s+pg_catalog\.pg_publication_tables[\s\S]*pubname\s*=\s*'supabase_realtime'/i)
    expect(sql).toMatch(/pg_catalog\.pg_policies[\s\S]*policyname\s*=\s*'login_vivo'[\s\S]*permissive\s*=\s*'RESTRICTIVE'[\s\S]*cmd\s*=\s*'SELECT'/i)
    expect(sql).toMatch(/revoke\s+execute\s+on\s+function\s+public\.e2e_realtime_sem_login_vivo\(\)\s+from\s+public\s*,\s*anon\s*,\s*authenticated/i)
    expect(sql).toMatch(/grant\s+execute\s+on\s+function\s+public\.e2e_realtime_sem_login_vivo\(\)\s+to\s+service_role/i)
    expect(sql.trim()).toMatch(/notify\s+pgrst\s*,\s*'reload schema'\s*;$/i)
  })

  it('o E2E exige a lista vazia', () => {
    const spec = fs.readFileSync(path.resolve(__dirname, '../e2e/conta-exclusao-sessao-aberta.spec.ts'), 'utf8')
    expect(spec).toMatch(/rpc\('e2e_realtime_sem_login_vivo'\)/)
  })
})
