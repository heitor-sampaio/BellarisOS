import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * As unidades das Comissões (MC-01, MC-03 e UN-13; CLAUDE.md §6 e §11).
 *
 * - D1: as Minhas comissões são "só as próprias comissões" (MC-01), em
 *   qualquer unidade da rede em que elas estejam, inclusive a desativada
 *   (UN-13: a desativada com comissão a pagar continua contada e alcançável
 *   nas Comissões). A Pierina saiu de Xaxim (desativada) para Xanxerê e via só
 *   R$ 68: a página listava a unidade do endereço e as do "Atende", e a
 *   comissão gravada em Xaxim sumia.
 * - D6: a desativada aparece com o selo também nas Minhas comissões (UN-13):
 *   os nomes vinham de uma leitura simples de `branches`, sem o `ativa`.
 * - D7: o drill-down da rede é `?unidade=<id|slug>` (CLAUDE.md §6): as
 *   Comissões da rede só filtravam com o id.
 */

const contagens = vi.hoisted(() => ({ porUnidade: {} as Record<string, number>, consultas: [] as Record<string, unknown>[] }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(tabela: string) {
      const filtros: Record<string, unknown> = { tabela }
      const b: Record<string, unknown> = {}
      b.select = () => b
      b.eq = (col: string, v: unknown) => { filtros[col] = v; return b }
      b.then = (ok: (r: unknown) => unknown, erro: (e: unknown) => unknown) => {
        contagens.consultas.push(filtros)
        return Promise.resolve({ count: contagens.porUnidade[String(filtros.branch_id)] ?? 0, error: null }).then(ok, erro)
      }
      return b
    },
  }),
}))

const RAIZ = join(__dirname, '..')
const fonte = (rel: string) => readFileSync(join(RAIZ, rel), 'utf8')

const XANXERE = { id: 'xanxere', name: 'Xanxerê', slug: 'xanxere', ativa: true }
const XAXIM = { id: 'xaxim', name: 'Xaxim', slug: 'xaxim', ativa: false }
const CONCORDIA = { id: 'concordia', name: 'Concórdia', slug: 'concordia', ativa: true }

beforeEach(() => { contagens.porUnidade = {}; contagens.consultas = [] })

describe('D1: as Minhas comissões vêm de toda unidade da rede em que há comissão dela', () => {
  it('a desativada de onde ela saiu entra, com o selo (ativa: false); a do endereço vem primeiro', async () => {
    const { unidadesDasMinhasComissoes } = await import('@/lib/comissoes/unidades-das-minhas')
    contagens.porUnidade = { xaxim: 3 }
    const r = await unidadesDasMinhasComissoes({
      tenantId: 't1', profissionalId: 'pierina', lidas: [CONCORDIA, XANXERE, XAXIM],
      primeira: 'xanxere', jaDela: id => id === 'xanxere',
    })
    expect(r.map(u => u.id)).toEqual(['xanxere', 'xaxim'])
    expect(r.find(u => u.id === 'xaxim')?.ativa).toBe(false)
  })

  it('só pergunta ao banco pelas que ainda não são dela, e pela comissão DELA, na rede', async () => {
    const { unidadesDasMinhasComissoes } = await import('@/lib/comissoes/unidades-das-minhas')
    await unidadesDasMinhasComissoes({
      tenantId: 't1', profissionalId: 'pierina', lidas: [CONCORDIA, XANXERE, XAXIM],
      primeira: 'xanxere', jaDela: id => id === 'xanxere' || id === 'concordia',
    })
    expect(contagens.consultas).toEqual([
      { tabela: 'commission_lines', tenant_id: 't1', branch_id: 'xaxim', professional_id: 'pierina' },
    ])
  })

  it('a unidade do "Atende" entra sem comissão; a outra sem comissão dela, não', async () => {
    const { unidadesDasMinhasComissoes } = await import('@/lib/comissoes/unidades-das-minhas')
    const r = await unidadesDasMinhasComissoes({
      tenantId: 't1', profissionalId: 'talita', lidas: [CONCORDIA, XANXERE, XAXIM],
      primeira: 'xanxere', jaDela: id => id === 'xanxere' || id === 'concordia',
    })
    expect(r.map(u => u.id)).toEqual(['xanxere', 'concordia'])
  })

  it('a página da unidade usa as unidades de LEITURA e a comissão dela, não só o "Atende"', () => {
    const p = fonte('app/[slug]/financeiro/comissoes/page.tsx')
    expect(p).toMatch(/unidadesDasMinhasComissoes\(/)
    expect(p).toMatch(/unidadesParaLer\(/)
    expect(p).not.toMatch(/\.in\('id', outras\)/)
  })

  it('o Copilot (minhas_comissoes) usa as mesmas unidades', () => {
    const c = fonte('lib/copilot/ferramentas/comissoes.ts')
    expect(c).toMatch(/unidadesDasMinhasComissoes\(/)
  })

  it('o destaque "Minhas comissões · a pagar" do dashboard soma e conta as mesmas unidades', () => {
    const d = fonte('app/[slug]/dashboard/page.tsx')
    expect(d).toMatch(/unidadesDasMinhasComissoes\(/)
    expect(d).toMatch(/resumoDasComissoes\(\{\s*tenantId: ctx\.tenantId!, branchIds: unidadesDasComissoes,/)
    expect(d).toMatch(/nasUnidades\(minhasComissoes\.unidades\)/)
  })
})

describe('D6: nas Minhas comissões a desativada tem o selo', () => {
  it('a página da unidade manda o `ativa` e o nome da tela de cada unidade', () => {
    const p = fonte('app/[slug]/financeiro/comissoes/page.tsx')
    expect(p).toMatch(/nomeNaTela\(u\)/)
    expect(p).toMatch(/ativa: u\.ativa/)
  })
})

// D3 da 56ª (MC-03: as Minhas comissões "somam todas essas unidades, têm um
// filtro de unidade e dizem “nas 2 unidades”"): a Dra. Gisele via o filtro e
// um cartão por unidade, e a tela não dizia que os totais eram das duas.
describe('MC-03: as Minhas comissões em mais de uma unidade dizem "nas 2 unidades"', () => {
  const DUAS = [XANXERE, XAXIM]
  it('na vista pessoal, com "Todas as unidades", diz quantas unidades os totais somam', async () => {
    const { nasUnidadesDasMinhas } = await import('@/lib/comissoes/nas-unidades')
    expect(nasUnidadesDasMinhas({ soAsProprias: true, unidades: DUAS })).toBe('nas 2 unidades')
    expect(nasUnidadesDasMinhas({ soAsProprias: true, unidades: [...DUAS, CONCORDIA], unidadeAtual: '' })).toBe('nas 3 unidades')
  })
  it('com uma unidade escolhida no filtro, com uma só, ou fora da vista pessoal, nada', async () => {
    const { nasUnidadesDasMinhas } = await import('@/lib/comissoes/nas-unidades')
    expect(nasUnidadesDasMinhas({ soAsProprias: true, unidades: DUAS, unidadeAtual: 'xaxim' })).toBe('')
    expect(nasUnidadesDasMinhas({ soAsProprias: true, unidades: [XANXERE] })).toBe('')
    expect(nasUnidadesDasMinhas({ soAsProprias: true })).toBe('')
    expect(nasUnidadesDasMinhas({ soAsProprias: false, unidades: DUAS })).toBe('')
  })
  it('a tela das comissões escreve a frase junto do título', () => {
    const t = fonte('components/shared/financeiro-comissoes.tsx')
    expect(t).toMatch(/nasUnidadesDasMinhas\(\{ soAsProprias: p\.soAsProprias, unidades: p\.unidades, unidadeAtual: p\.unidadeAtual \}\)/)
    expect(t).toContain('data-nas-unidades')
  })
})

describe('D7: as Comissões da rede filtram por `?unidade=<id|slug>`', () => {
  it('o portal da rede resolve o endereço para o id, como as outras telas da rede', () => {
    const p = fonte('app/admin/financeiro/comissoes/page.tsx')
    expect(p).toMatch(/\.find\(u => u\.id === sp\.unidade \|\| u\.slug === sp\.unidade\)\?\.id/)
    expect(p).not.toMatch(/unidadeAtual=\{sp\.unidade\}/)
  })
  it('as Minhas comissões no portal da unidade também', () => {
    const p = fonte('app/[slug]/financeiro/comissoes/page.tsx')
    expect(p).toMatch(/\.find\(u => u\.id === sp\.unidade \|\| u\.slug === sp\.unidade\)\?\.id/)
  })
})
