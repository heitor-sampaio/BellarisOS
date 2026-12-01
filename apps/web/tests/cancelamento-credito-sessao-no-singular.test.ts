import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * PA-17 e DP-10 (o texto do cancelamento), princípio 3: o crédito interno do
 * plano cancelado com uma sessão que sobrou dizia "Cancelamento do plano
 * “Peelings Gertrud” (1 sessões)", e o Histórico da mesma ficha, "1 sessão
 * cancelada". A descrição é montada no banco, com `' sessões)'` fixo, no plano
 * e no pacote: com uma, "1 sessão"; com mais, "2 sessões".
 */
const DIR = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
const VELHO = `'” (' || v_restantes || ' sessões)'`

describe('o crédito do cancelamento diz "1 sessão" no singular', () => {
  const arquivos = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort()
    .filter(f => readFileSync(join(DIR, f), 'utf8').includes(`$t$${VELHO}$t$`))
  const sql = arquivos.length ? readFileSync(join(DIR, arquivos.at(-1)!), 'utf8') : ''

  it('uma migration troca o plural fixo no corpo vivo do plano e do pacote', () => {
    expect(arquivos.length, 'nenhuma migration troca o " sessões)" fixo').toBeGreaterThan(0)
    for (const fn of ['public.plano_cancelar_devolvendo(', 'public.pacote_cancelar_devolvendo(']) {
      const i = sql.indexOf(`'${fn}`)
      expect(i, fn).toBeGreaterThan(0)
      const chamada = sql.slice(i, sql.indexOf('\n);', i))
      expect(chamada, fn).toContain(`$t$${VELHO}$t$`)
      expect(chamada, fn).toContain(`case when v_restantes = 1 then ' sessão)' else ' sessões)' end`)
      expect(chamada, fn).toMatch(/array\[1\]/)
    }
    expect(sql).toContain('create or replace function pg_temp.trocar_no_corpo')
    expect(sql.trimEnd().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })
})
