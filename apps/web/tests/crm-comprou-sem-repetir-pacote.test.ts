import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * crm-inbox:OP-29 e princípio 7 (o nome certo): o card e a linha do tempo da
 * oportunidade diziam "Comprou Pacote Pacote 3 limpezas" — o banco põe "Pacote "
 * na frente do nome, e o nome do pacote já começava por "Pacote". A palavra não
 * se repete quando o nome já começa por ela (sem diferença de maiúscula); o que
 * já foi gravado (o fato da oportunidade) fica como está — é o retrato.
 *
 * As quatro funções que escrevem o nome da compra (o sinal do quadro, o dos
 * clientes, os fatos da cliente e o gatilho que grava o fato) trocam o
 * `'Pacote ' || …` pelo `private.nome_de_pacote(…)`, no corpo vivo.
 */
const pasta = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
const migrations = readdirSync(pasta).filter(n => n.endsWith('.sql')).sort()
  .map(n => ({ nome: n, sql: readFileSync(join(pasta, n), 'utf8') }))
const daCorrecao = migrations.filter(m => /create\s+or\s+replace\s+function\s+private\.nome_de_pacote\s*\(/i.test(m.sql)).at(-1)

describe('"Comprou Pacote 3 limpezas", sem "Pacote Pacote" [OP-29, 7]', () => {
  it('a função do nome: a palavra só entra quando o nome não começa por ela', () => {
    expect(daCorrecao, 'a migration da correção').toBeDefined()
    const sql = daCorrecao!.sql
    expect(sql).toMatch(/returns text\s+language sql\s+immutable\s+strict/i)
    expect(sql).toMatch(/~\* '\^\\s\*pacote\(\\s\|\$\)'/)
    expect(sql).toMatch(/else p_palavra \|\| ' ' \|\| p_nome/)
    expect(sql).toMatch(/revoke execute on function private\.nome_de_pacote\(text, text\) from public, anon, authenticated/)
    expect(sql).toMatch(/grant execute on function private\.nome_de_pacote\(text, text\) to service_role/)
    expect(sql).toMatch(/notify pgrst, 'reload schema'/)
  })
  it('as quatro funções trocam o trecho no corpo vivo, com a contagem conferida', () => {
    const sql = daCorrecao!.sql
    const trocas: [string, number][] = [
      ['public.crm_sinais_do_quadro(uuid, uuid[])', 1],
      ['public.crm_sinais_dos_clientes(uuid, uuid[])', 1],
      ['public.crm_fatos_da_cliente(uuid, uuid, timestamptz)', 2],
      ['private.lead_cliente_comprou_pacote()', 1],
    ]
    for (const [fn, vezes] of trocas) {
      const i = sql.indexOf(`'${fn}'::regprocedure`)
      expect(i, fn).toBeGreaterThan(0)
      const chamada = sql.slice(i, sql.indexOf(');', i))
      expect(chamada, fn).toMatch(new RegExp(`array\\[${vezes}\\]`))
      expect(chamada, fn).toContain('private.nome_de_pacote(')
    }
  })
  it('a migration não redefine as funções por inteiro (o que valia nelas fica)', () => {
    const sql = daCorrecao!.sql
    expect(sql).not.toMatch(/function\s+public\.crm_/i)
    expect(sql).not.toMatch(/create\s+or\s+replace\s+function\s+private\.lead_cliente_comprou_pacote/i)
  })
})
