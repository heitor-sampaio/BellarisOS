import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// O primeiro import() de uma action carrega o Supabase.
vi.setConfig({ testTimeout: 30_000 })

/**
 * A15 da 45ª (CLAUDE.md §1, Tags — o Heitor, 13/11: "onde tiver for passível
 * de filtro, um dos filtros que ela pode usar são as tags"; decisão do Claude,
 * 28/11: a tela que filtra PESSOAS ganha o filtro): Tratamentos e a lista do
 * PDV tinham busca e filtros fixos, sem o de Tags.
 *
 * A régua é a das outras telas: entra o plano / a comanda cuja CLIENTE tem
 * TODAS as tags marcadas; sem cliente, sai enquanto houver tag. Na CONSULTA
 * (CLAUDE.md §14), com o filtro `FiltroDeTags` (`?tags=`), que só aparece
 * quando a rede tem tag.
 */

const chamadas = vi.hoisted(() => ({
  rpc: [] as unknown[][], select: [] as string[], filtros: [] as unknown[][],
  comandas: [] as Record<string, unknown>[], comTags: [] as string[],
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    const builder = (linhas: unknown[]) => {
      const b: Record<string, unknown> = {}
      for (const op of ['eq', 'in', 'is', 'order', 'range', 'limit', 'not', 'or']) b[op] = () => b
      b.select = (s: string) => { chamadas.select.push(s); return b }
      b.filter = (...a: unknown[]) => { chamadas.filtros.push(a); return b }
      b.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok)
      return b
    }
    return {
      rpc: (...a: unknown[]) => {
        chamadas.rpc.push(a)
        if (a[0] === 'pdv_comandas') return builder(chamadas.comandas)
        if (a[0] === 'clientes_com_as_tags') return builder(chamadas.comTags.map(client_id => ({ client_id })))
        return builder([])
      },
      from: (tabela: string) => builder(tabela === 'branches' ? [{ id: 'b1', name: 'Centro' }] : []),
    }
  },
}))
vi.mock('@/lib/auth', async orig => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  getTenantContext: async () => ({
    userId: 'auth', internalUserId: 'u1', userName: 'Marinez', tenantId: 't1', branchId: null, unidades: null,
    role: 'RECEPTIONIST', roleId: 'r1', clientId: null, reportTabs: [], providesServices: false, isNetworkAdmin: false, isClient: false,
    permissions: { atendimento: 'VIEW' },
  }),
}))
vi.mock('@/lib/plano-de-tratamento/andamento-do-plano', async orig => ({
  ...(await orig<typeof import('@/lib/plano-de-tratamento/andamento-do-plano')>()),
  situacoesDosPlanos: async () => new Map(),
}))

const raiz = join(__dirname, '..')
const fonte = (arquivo: string) => readFileSync(join(raiz, arquivo), 'utf8')

beforeEach(() => { chamadas.rpc = []; chamadas.select = []; chamadas.filtros = []; chamadas.comandas = []; chamadas.comTags = [] })

describe('Tratamentos: o filtro de Tags', () => {
  it('com tag, a cliente do plano entra pelo embed INNER e o `cs` pede todas; sem tag, a consulta de antes', async () => {
    const { listarPlanejamentos } = await import('@/actions/treatment-plans')
    await listarPlanejamentos({ tags: ['Parceria', 'Formatura 2026'] })
    expect(chamadas.select.some(s => /clients!treatment_plans_client_id_fkey!inner\(id, name, phone, document\)/.test(s))).toBe(true)
    expect(chamadas.filtros).toContainEqual(['clients.tags', 'cs', '{"Parceria","Formatura 2026"}'])

    chamadas.select = []; chamadas.filtros = []
    await listarPlanejamentos({})
    expect(chamadas.select.some(s => /!inner/.test(s))).toBe(false)
    expect(chamadas.filtros).toEqual([])
  })

  it('a tela tem o filtro, e a página lê `?tags=` nos dois portais', () => {
    const tela = fonte('components/branch/planejamentos-client.tsx')
    expect(tela).toMatch(/<FiltroDeTags tagsDaRede=\{tagsDaRede\} escolhidas=\{tagsEscolhidas\}/)
    expect(tela).toMatch(/const chaveDasTags = tagsEscolhidas\.join/)
    expect(tela).toMatch(/listarPlanejamentos\(\{[^}]*branchId: branchId \|\| null, tags \}\)/)
    expect(fonte('app/_shared/lista-de-planejamentos.tsx')).toMatch(/comAsArquivadasEmUso\(ctx\.tenantId!, tagsAtivasDaRede\(ctx\.tenantId!\)\)/)
    for (const pagina of ['app/admin/planejamentos/page.tsx', 'app/[slug]/planejamentos/page.tsx']) {
      expect(fonte(pagina), pagina).toMatch(/tags=\{tagsDaUrl\(\w+\.tags\)\}/)
    }
  })
})

describe('PDV: o filtro de Tags na lista das comandas', () => {
  it('com tag, a lista de sempre recortada pelas clientes que o banco diz ter TODAS as tags; sem tag, nada a mais', async () => {
    const { comandasDoPdv } = await import('@/lib/pdv/comandas')
    const de = new Date('2026-11-28T03:00:00Z'), ate = new Date('2026-11-29T02:59:59Z')
    const comanda = (id: string, client_id: string | null) => ({ id, numero: 1, origem: 'VENDA', aberta_em: '2026-11-28T12:00:00Z', client_id, valor: 10, paga: false })
    chamadas.comandas = [comanda('c1', 'ana'), comanda('c2', 'bia'), comanda('c3', 'ana'), comanda('c4', null)]
    chamadas.comTags = ['ana']
    const com = await comandasDoPdv({ tenantId: 't1', branchId: 'b1', situacao: 'ABERTAS', de, ate, tags: ['Parceria'] })
    expect(chamadas.rpc[0]).toEqual(['pdv_comandas', {
      p_tenant: 't1', p_branch: 'b1', p_situacao: 'ABERTAS', p_de: de.toISOString(), p_ate: ate.toISOString(),
    }])
    expect(chamadas.rpc[1]).toEqual(['clientes_com_as_tags', { p_tenant: 't1', p_clientes: ['ana', 'bia'], p_tags: ['Parceria'] }])
    expect(com.map(c => c.id)).toEqual(['c1', 'c3'])

    chamadas.rpc = []
    const sem = await comandasDoPdv({ tenantId: 't1', branchId: 'b1', situacao: 'ABERTAS', de, ate })
    expect(chamadas.rpc.map(r => r[0])).toEqual(['pdv_comandas'])
    expect(sem.map(c => c.id)).toEqual(['c1', 'c2', 'c3', 'c4'])
  })

  it('a função do banco devolve, das clientes pedidas, as da rede com todas as tags (a régua das outras telas)', () => {
    const pasta = join(raiz, '../../supabase/migrations')
    const migration = readdirSync(pasta).filter(f => f >= '20261224300001' && f < '20261224400000')
      .map(f => readFileSync(join(pasta, f), 'utf8')).find(t => t.includes('function public.clientes_com_as_tags'))
    expect(migration, 'a migration da área G do PDV').toBeTruthy()
    expect(migration).toMatch(/c\.tenant_id = p_tenant\s+and c\.id = any \(p_clientes\)/)
    expect(migration).toMatch(/metrics_tem_as_tags\(c\.tags, p_tags\)/)
    expect(migration).toMatch(/grant execute on function public\.clientes_com_as_tags\(uuid, uuid\[\], text\[\]\) to service_role/)
    expect(migration).toMatch(/notify pgrst, 'reload schema';\s*$/)
    // Os testes do PDV leem a ÚLTIMA migration que cita a função das comandas.
    expect(migration).not.toContain('pdv_comandas')
  })

  it('a tela tem o filtro e o leva nos endereços da lista; o corpo só filtra a LISTA', () => {
    const tela = fonte('components/shared/pdv/pdv-tela.tsx')
    expect(tela).toMatch(/<FiltroDeTags tagsDaRede=\{tagsDaRede\} escolhidas=\{tags\}/)
    // Abrir uma comanda, trocar a aba e tirar o "só as a receber" não perde a tag.
    expect(tela).toMatch(/if \(tags\.length\) q\.set\('tags', tagsParaAUrl\(tags\)\)/)
    expect(tela).toMatch(/const daLista = \{.*tags: tagsParaAUrl\(tags\)/)
    expect(tela).toMatch(/extraParams=\{daLista\}/)
    const corpo = fonte('app/_shared/pdv.tsx')
    expect(corpo).toMatch(/comandasDoPdv\(\{ tenantId: ctx\.tenantId!, branchId: unidadeId, situacao, de: janela\.from, ate: janela\.to, tags \}\)/)
    for (const pagina of ['app/admin/pdv/page.tsx', 'app/[slug]/pdv/page.tsx']) {
      expect(fonte(pagina), pagina).toMatch(/tags=\{tagsDaUrl\(sp\.tags\)\}/)
    }
  })
})
