import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D2 da 62ª simulação (IM-12: a prévia mostra o destino de cada linha "pela
 * mesma conta do botão"; princípio 3; CLAUDE.md §14, erro descartado). A
 * prévia de uma planilha já importada dizia "ficha nova" nas 11 linhas que já
 * existiam, e o botão contava tudo como novo:
 * - a tela pedia o cruzamento com um `.catch(() => {})` e ignorava o
 *   `{ error }`; enquanto ele não chegava (ou se falhava), cada linha caía em
 *   "ficha nova" e o botão ficava liberado;
 * - o cruzamento levava ~5 s para 12 linhas numa rede de 1.062 fichas (medido
 *   na produção): `private.telefone_casa` (0,4 ms por chamada) rodava em CADA
 *   ficha sem CPF da rede, para cada linha. Com a planilha um pouco maior, o
 *   limite de 8 s do PostgREST derrubava o pedido;
 * - e o PostgREST corta a resposta em 1.000 linhas: reimportar o volume de
 *   1.050 perderia as 50 últimas.
 * Agora a tela espera o cruzamento (sem destino e sem botão antes dele), diz o
 * erro e tenta de novo; o servidor cruza em lotes de até 500 linhas; e a
 * função só chama `telefone_casa` nas fichas cujos dígitos contêm os 8 finais
 * da linha (condição necessária: os três casos de `telefone_casa` exigem isso).
 */
const RAIZ = join(__dirname, '..')
const fonte = (rel: string) => readFileSync(join(RAIZ, rel), 'utf8')
const MIGRATIONS = join(RAIZ, '..', '..', 'supabase', 'migrations')
const ultimaQueCita = (trecho: string) => {
  const nomes = readdirSync(MIGRATIONS).filter(n => n.endsWith('.sql')).sort()
  for (let i = nomes.length - 1; i >= 0; i--) {
    const sql = readFileSync(join(MIGRATIONS, nomes[i]!), 'utf8')
    if (sql.includes(trecho)) return { nome: nomes[i]!, sql }
  }
  throw new Error(`nenhuma migration cita ${trecho}`)
}

vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))
vi.mock('@/lib/importacao/processar', () => ({ processarImportacao: vi.fn(), manterImportacoes: vi.fn() }))
vi.mock('@/lib/auth', () => ({
  getTenantContext: async () => ({ tenantId: 't', permissions: {} }),
  can: () => true,
  assertPermission: vi.fn(), assertRecurso: vi.fn(), alcancaUnidade: () => true,
}))
const lotes: number[] = []
let falhar = false
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: (_nome: string, args: { p_linhas: { numero: number }[] }) => {
      lotes.push(args.p_linhas.length)
      if (falhar) return Promise.resolve({ data: null, error: { message: 'canceling statement due to statement timeout', code: '57014' } })
      // Cada linha acha a ficha dela; o PostgREST devolveria no máximo 1.000.
      const data = args.p_linhas.slice(0, 1000).map(l => ({ numero: l.numero, id: `f${l.numero}`, nome: `Ficha ${l.numero}`, como: 'cpf' }))
      return Promise.resolve({ data, error: null })
    },
  }),
}))

describe('o servidor da prévia cruza a planilha em lotes', () => {
  beforeEach(() => { lotes.length = 0; falhar = false })

  it('1.050 linhas: cada pedido leva até 500, e todas as achadas voltam', async () => {
    const { cruzamentoDaImportacao } = await import('@/actions/importacao')
    const linhas = Array.from({ length: 1050 }, (_, i) => ({ numero: i + 2, document: String(10000000000 + i), name: `P${i}` }))
    const r = await cruzamentoDaImportacao({ destino: 'clientes', linhas, etapaId: null })
    expect(lotes.every(n => n <= 500), `lotes: ${lotes.join(', ')}`).toBe(true)
    expect('itens' in r && r.itens.length).toBe(1050)
  })

  it('o erro do banco volta em { error }', async () => {
    falhar = true
    const { cruzamentoDaImportacao } = await import('@/actions/importacao')
    const r = await cruzamentoDaImportacao({ destino: 'clientes', linhas: [{ numero: 2, phone: '5584999990001', name: 'Ana' }], etapaId: null })
    expect('error' in r).toBe(true)
  })
})

describe('a função do cruzamento não chama telefone_casa em toda ficha', () => {
  it('lê as fichas sem CPF uma vez e só confere o telefone das que têm os 8 dígitos finais da linha', () => {
    const { nome, sql } = ultimaQueCita('public.importacao_cruzamento(uuid,text,jsonb)')
    expect(sql, nome).toMatch(/sem_cpf as materialized \(/)
    expect(sql, nome).toMatch(/from sem_cpf c/)
    expect(sql, nome).toMatch(/strpos\(c\.digitos, right\(regexp_replace\(l\.fone, '\\D', '', 'g'\), 8\)\) > 0/)
    // A regra do telefone continua a única (F70): o filtro só a antecede.
    expect(sql, nome).toMatch(/private\.telefone_casa\(c\.phone, regexp_replace\(l\.fone, '\\D', '', 'g'\)\)/)
    expect(sql.trimEnd().endsWith(`notify pgrst, 'reload schema';`), nome).toBe(true)
  })
})

describe('a tela espera o cruzamento', () => {
  const tela = fonte('components/branch/importador-de-contatos.tsx')

  it('nada de erro descartado: o { error } e a falha do pedido aparecem, com "Tentar de novo"', () => {
    expect(tela).not.toMatch(/\.catch\(\(\) => \{ \/\* sem o cruzamento/)
    expect(tela).toMatch(/'error' in r/)
    expect(tela).toMatch(/data-cruzamento-falhou/)
    expect(tela).toMatch(/Tentar de novo/)
  })

  it('sem o cruzamento, nenhuma linha tem destino e o botão não libera', () => {
    expect(tela).toMatch(/const destinos = cruzados === null \? new Map<number, string>\(\) : destinoDeCadaLinha\(/)
    expect(tela).toMatch(/disabled=\{!prontas \|\| isPending \|\| cruzados === null\}/)
  })
})
