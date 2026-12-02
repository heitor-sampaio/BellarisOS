import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Adendo da D2 da 62ª simulação: `private.telefone_casa` custa ~0,4 ms por
 * chamada (tem SET search_path e não se expande na consulta), e as funções
 * que procuram a ficha pelo telefone a chamavam em TODA ficha (ou contato, ou
 * conversa) da rede. Medido na produção, numa rede de 1.062 fichas:
 * `cliente_por_telefone` 394 ms por chamada (a importação a chama a cada
 * linha), `fichas_do_telefone` 391 ms, `buscar_clientes` 465 ms,
 * `busca_universal` 454 ms. Numa rede de 10 mil fichas, perto do limite de
 * 8 s do PostgREST.
 *
 * Antes de cada `telefone_casa(X, Y)`, um filtro barato (só funções nativas):
 * os dígitos de X contêm os `least(8, nacional(Y) - 2)` dígitos finais de Y.
 * É condição NECESSÁRIA dos três casos de `telefone_casa` (a prova está na
 * migration), então o resultado não muda: conferido na produção em 69.840
 * pares de telefones reais × termos (o número, com 55, sem o nono, pedaços),
 * nenhuma diferença.
 */
const MIGRATIONS = join(__dirname, '..', '..', '..', 'supabase', 'migrations')
const migrations = () => readdirSync(MIGRATIONS).filter(n => n.endsWith('.sql')).sort()
  .map(n => ({ nome: n, sql: readFileSync(join(MIGRATIONS, n), 'utf8') }))

/** A última migration que troca a chamada de telefone_casa no corpo desta função. */
function remendoDe(funcao: string) {
  const todas = migrations()
  for (let i = todas.length - 1; i >= 0; i--) {
    const m = todas[i]!
    if (new RegExp(`'(public\\.|private\\.)?${funcao}\\(`).test(m.sql) && m.sql.includes('trocar_no_corpo')) return m
  }
  throw new Error(`nenhum remendo em ${funcao}`)
}

const guardado = (x: string, y: string) => {
  const e = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(
    `\\(strpos\\(regexp_replace\\(coalesce\\(${e(x)}, ''\\), '\\\\D', '', 'g'\\), right\\(${e(y)}, least\\(8, case when length\\(${e(y)}\\) in \\(12, 13\\) and ${e(y)} like '55%' then length\\(${e(y)}\\) - 2 else length\\(${e(y)}\\) end - 2\\)\\)\\) > 0\\s+and private\\.telefone_casa\\(${e(x)}, ${e(y)}\\)\\)`,
  )
}

const CHAMADAS: [string, string, string][] = [
  ['cliente_por_telefone', 'c.phone', "regexp_replace(p_digitos, '\\D', '', 'g')"],
  ['fichas_do_telefone', 'c.phone', "regexp_replace(p_digitos, '\\D', '', 'g')"],
  ['buscar_clientes', 'c.phone', 'q.v_dig'],
  ['busca_clientes_arquivados', 'c.phone', 'q.v_dig'],
  ['busca_pessoas_sem_oportunidade', 'k.phone', 'q.v_dig'],
  ['busca_universal', 'c.phone', 'q.v_dig'],
  ['busca_universal', 'l.phone', 'q.v_dig'],
  ['busca_universal', 'cl.phone', 'q.v_dig'],
  ['inbox_filtradas', 'c.contact_phone', 'f.v_digitos'],
]

describe('telefone_casa só roda depois do filtro dos dígitos finais', () => {
  for (const [funcao, x, y] of CHAMADAS) {
    it(`${funcao}: telefone_casa(${x}, …) vem guardada`, () => {
      const m = remendoDe(funcao)
      expect(m.sql, m.nome).toMatch(guardado(x, y))
    })
  }

  it('o remendo confere a contagem e recarrega o esquema', () => {
    const m = remendoDe('cliente_por_telefone')
    expect(m.sql, m.nome).toMatch(/raise exception 'trecho % de %: achado % vez\(es\), esperado %'/)
    expect(m.sql.trimEnd().endsWith(`notify pgrst, 'reload schema';`), m.nome).toBe(true)
  })
})
