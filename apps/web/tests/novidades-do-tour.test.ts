import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import type { ParadaDoTour } from '@/lib/tour/paradas'

/**
 * O aviso das novidades (o Heitor, 23/12: "seria bom", à pergunta se o sistema
 * também avisa das novidades quem já concluiu ou pulou o tour). Aparece uma vez
 * por pessoa, numa janela, só com as telas que estão no menu dela.
 */
vi.setConfig({ testTimeout: 30_000 })
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }))

const chamadas: { update?: unknown; eqs: [string, unknown][]; or?: string }[] = []
let resposta: { data: unknown; error: unknown } = { data: [{ id: 'u1' }], error: null }
let ctxDaVez: Record<string, unknown> = {}
vi.mock('@/lib/auth', () => ({ getTenantContext: async () => ctxDaVez }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const c: (typeof chamadas)[number] = { eqs: [] }
      chamadas.push(c)
      const q = {
        update: (v: unknown) => { c.update = v; return q },
        eq: (k: string, v: unknown) => { c.eqs.push([k, v]); return q },
        or: (v: string) => { c.or = v; return q },
        select: () => q,
        maybeSingle: async () => resposta,
        then: (r: (x: unknown) => unknown) => Promise.resolve(resposta).then(r),
      }
      return q
    },
  }),
}))

const p = (chave: string): ParadaDoTour =>
  ({ chave, titulo: chave, texto: '', caminho: null, href: `/admin/${chave}`, marcas: [], imagem: `/tour/${chave}.png` })
const menu = ['boas-vindas', 'agenda', 'notificacoes', 'publicos', 'templates', 'topo'].map(p)
const daEquipe = { isClient: false, internalUserId: 'u1', tenantId: 't1', suporte: null }
beforeEach(() => { chamadas.length = 0; resposta = { data: [{ id: 'u1' }], error: null }; ctxDaVez = daEquipe })

describe('as novidades que a pessoa ainda não viu', () => {
  it('as telas que mudaram, com a frase da novidade e a foto da tela', async () => {
    const { novidadesDaPessoa } = await import('@/lib/tour/novidades')
    const r = novidadesDaPessoa(menu, '2026-01-01', 'concluido')!
    expect(r.titulo).toBe('Campanhas por WhatsApp e públicos')
    expect(r.itens.map(x => x.chave)).toEqual(['notificacoes', 'publicos', 'templates'])
    expect(r.itens[1]).toEqual({
      chave: 'publicos', titulo: 'publicos', href: '/admin/publicos', imagem: '/novidades/publicos.png',
      texto: 'Monte grupos de clientes com as suas regras e use em várias campanhas.',
    })
  })
  it('só as telas do menu dela; sem nenhuma, nada', async () => {
    const { novidadesDaPessoa } = await import('@/lib/tour/novidades')
    expect(novidadesDaPessoa([p('agenda'), p('templates')], '2026-01-01', 'pulado')!.itens.map(x => x.chave)).toEqual(['templates'])
    expect(novidadesDaPessoa([p('agenda')], '2026-01-01', 'concluido')).toBeNull()
  })
  it('já vista, sem a data (a leitura falhou) ou com o tour por ver: nada', async () => {
    const { novidadesDaPessoa, NOVIDADES } = await import('@/lib/tour/novidades')
    expect(novidadesDaPessoa(menu, NOVIDADES.at(-1)!.data, 'concluido')).toBeNull()
    expect(novidadesDaPessoa(menu, undefined, 'concluido')).toBeNull()
    expect(novidadesDaPessoa(menu, '2026-01-01', 'nao_visto')).toBeNull()
    expect(novidadesDaPessoa(menu, '2026-01-01', 'em_andamento')).toBeNull()
  })
  it('a lista vai em ordem de data, e cada tela dela é uma parada do tour', async () => {
    const { NOVIDADES } = await import('@/lib/tour/novidades')
    const { PARADAS } = await import('@/lib/tour/paradas')
    const datas = NOVIDADES.map(n => n.data)
    expect(datas).toEqual([...new Set(datas)].sort())
    for (const n of NOVIDADES) for (const i of n.itens) {
      expect(PARADAS[i.tela], i.tela).toBeTruthy()
      // A foto existe, e não pesa.
      expect(statSync(path.resolve(__dirname, `../public/novidades/${i.tela}.png`)).size, i.tela).toBeLessThan(400 * 1024)
    }
  })
})

describe('desde quando valem as novidades da pessoa', () => {
  it('a última vista, ou o dia em que ela entrou no sistema, o que for depois', async () => {
    const { lerEstadoDoTour } = await import('@/lib/tour/ler-estado')
    resposta = { data: { tour_estado: 'concluido', tour_parada: null, created_at: '2026-12-01T10:00:00Z', novidades_vistas_ate: null }, error: null }
    expect((await lerEstadoDoTour('u1', 't1')).novidadesDesde).toBe('2026-12-01')
    resposta = { data: { tour_estado: 'concluido', tour_parada: null, created_at: '2026-12-01T10:00:00Z', novidades_vistas_ate: '2026-12-23' }, error: null }
    expect((await lerEstadoDoTour('u1', 't1')).novidadesDesde).toBe('2026-12-23')
  })
})

describe('mostrar as novidades uma vez só', () => {
  it('grava a última e só abre se ainda não tinha visto', async () => {
    const { reivindicarNovidades } = await import('@/actions/tour')
    const { NOVIDADES } = await import('@/lib/tour/novidades')
    const ultima = NOVIDADES.at(-1)!.data
    expect(await reivindicarNovidades()).toEqual({ abrir: true })
    expect(chamadas[0]!.update).toEqual({ novidades_vistas_ate: ultima })
    expect(chamadas[0]!.eqs).toEqual(expect.arrayContaining([['id', 'u1'], ['tenant_id', 't1']]))
    expect(chamadas[0]!.or).toBe(`novidades_vistas_ate.is.null,novidades_vistas_ate.lt.${ultima}`)
    resposta = { data: [], error: null }
    expect(await reivindicarNovidades()).toEqual({ abrir: false })
  })
  it('no suporte e para a cliente, nem tenta', async () => {
    const { reivindicarNovidades } = await import('@/actions/tour')
    ctxDaVez = { ...daEquipe, suporte: { sessionId: 's1' } }
    expect(await reivindicarNovidades()).toEqual({ abrir: false })
    ctxDaVez = { ...daEquipe, isClient: true }
    expect(await reivindicarNovidades()).toEqual({ abrir: false })
    expect(chamadas).toEqual([])
  })
  it('quem conclui ou pula o tour de hoje já viu as novidades de hoje', async () => {
    const { gravarTour } = await import('@/actions/tour')
    const { NOVIDADES } = await import('@/lib/tour/novidades')
    await gravarTour('concluido', null)
    await gravarTour('pulado', null)
    await gravarTour('em_andamento', 'agenda')
    expect(chamadas[0]!.update).toMatchObject({ tour_estado: 'concluido', novidades_vistas_ate: NOVIDADES.at(-1)!.data })
    expect(chamadas[1]!.update).toMatchObject({ tour_estado: 'pulado', novidades_vistas_ate: NOVIDADES.at(-1)!.data })
    expect(chamadas[2]!.update).toEqual({ tour_estado: 'em_andamento', tour_parada: 'agenda' })
  })
})

it('a novidade vista fica fora da Auditoria, como o andamento do tour', () => {
  const sql = readFileSync(path.resolve(__dirname, '../../../supabase/migrations/20270211100001_novidades_vistas.sql'), 'utf8')
  expect(sql).toMatch(/'tour_estado', 'tour_parada', 'novidades_vistas_ate'\];/)
  expect(sql).toMatch(/alter function private\.auditar\(\) set plan_cache_mode = force_generic_plan;/)
})
