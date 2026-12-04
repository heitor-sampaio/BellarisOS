import { describe, it, expect, vi, beforeEach } from 'vitest'
import { escritaDoSistema } from '@estetica-os/nucleo/lib/supabase/ator-da-escrita'
import { DEFAULT_FUNNEL_NAME, DEFAULT_STAGES } from '@/lib/crm'

/**
 * D2 da 69ª simulação (crm-inbox OP-12: "A rede nova nasce com um funil";
 * plataforma AD-05: "O que ninguém fez… aparece como 'O sistema'"). O funil
 * padrão nascia quando a Antônia abriu Configurações → Importações, e a
 * Auditoria dizia "Antônia Juá: Criou o funil Funil de vendas (8 mudanças)".
 * Abrir uma tela não grava em nome de quem abriu.
 *
 *  - a rede nasce com o funil (`semearRede`, o caminho único do cadastro e do
 *    "Nova rede" do sistema);
 *  - a rede que ainda não tem funil o ganha no primeiro acesso ao CRM, como
 *    antes, mas a gravação é do sistema (`comoOSistema`: sem o
 *    `x-bellaris-ator`, o banco grava "O sistema").
 */

type Chamada = { fn: string; args: Record<string, unknown>; doSistema: boolean }
const chamadas: Chamada[] = []
let funisDaRede: unknown[] = []
let falhaDoFunil = false
const apagadas: string[] = []

function construtor(tabela: string) {
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'order', 'insert', 'single', 'maybeSingle']) b[op] = () => b
  b.delete = () => { apagadas.push(tabela); return b }
  b.then = (ok: (r: unknown) => unknown, falhou?: (e: unknown) => unknown) => {
    let r: unknown = { data: null, error: null }
    if (tabela === 'crm_funnels') r = { data: funisDaRede, error: null }
    if (tabela === 'tenants') r = { data: { id: 'rede-nova' }, error: null }
    if (tabela === 'tenant_roles') r = { data: { id: 'cargo-admin' }, error: null }
    return Promise.resolve(r).then(ok, falhou)
  }
  return b
}

function rpc(fn: string, args: Record<string, unknown>) {
  const b: Record<string, unknown> = {}
  b.select = () => b
  // A escrita sai no `then` (é quando o fetch vai ao banco com ou sem o cabeçalho).
  b.then = (ok: (r: unknown) => unknown, falhou?: (e: unknown) => unknown) => {
    chamadas.push({ fn, args, doSistema: escritaDoSistema() })
    const data = fn === 'crm_funil_padrao' ? [{ id: 'f1', name: DEFAULT_FUNNEL_NAME, is_default: true, position: 0, archived_at: null }] : null
    const error = fn === 'crm_funil_padrao' && falhaDoFunil ? { message: 'falhou o funil' } : null
    return Promise.resolve({ data: error ? null : data, error }).then(ok, falhou)
  }
  return b
}

const cliente = () => ({ from: construtor, rpc })
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: cliente }))
vi.mock('@estetica-os/nucleo/lib/supabase/admin', () => ({ createAdminClient: cliente }))

beforeEach(() => { chamadas.length = 0; funisDaRede = []; falhaDoFunil = false; apagadas.length = 0 })

const etapasEsperadas = DEFAULT_STAGES.map((s, i) => ({ name: s.name, color: s.color, position: i, outcome: s.outcome }))

describe('D2 da 69ª: o funil padrão nasce com a rede, e o que sobra é do sistema', () => {
  it('a rede nova nasce com o funil padrão, gravado como "O sistema"', async () => {
    const { semearRede } = await import('@estetica-os/nucleo/lib/redes/criar')
    const r = await semearRede({
      authId: 'auth-da-antonia-123', email: 'antonia@jua.test', nomeDoResponsavel: 'Antônia',
      nomeDaRede: 'Rede Juá', slugBase: 'jua', planStatus: 'trial', trialEndsAt: null,
    })
    expect(r).toEqual({ ok: true, tenantId: 'rede-nova' })
    const funil = chamadas.find(c => c.fn === 'crm_funil_padrao')
    expect(funil, 'a rede nasceu sem o funil').toBeDefined()
    expect(funil!.args).toEqual({ p_tenant: 'rede-nova', p_nome: DEFAULT_FUNNEL_NAME, p_etapas: etapasEsperadas })
    expect(funil!.doSistema).toBe(true)
  })

  it('o primeiro acesso ao CRM de uma rede sem funil grava como "O sistema", não como quem abriu', async () => {
    const { seedDefaultFunnel } = await import('@/lib/crm/funis')
    await seedDefaultFunnel('rede-sem-funil')
    const funil = chamadas.find(c => c.fn === 'crm_funil_padrao')
    expect(funil).toBeDefined()
    expect(funil!.args.p_tenant).toBe('rede-sem-funil')
    expect(funil!.doSistema).toBe(true)
  })

  // Revisão da 69ª: o funil é acessório no cadastro. Se ele falha, a rede
  // nasce assim mesmo (o primeiro acesso ao CRM o semeia), e nada se apaga.
  it('a falha do funil não desfaz o cadastro da rede', async () => {
    falhaDoFunil = true
    const { semearRede } = await import('@estetica-os/nucleo/lib/redes/criar')
    const r = await semearRede({
      authId: 'auth-da-antonia-123', email: 'antonia@jua.test', nomeDoResponsavel: 'Antônia',
      nomeDaRede: 'Rede Juá', slugBase: 'jua', planStatus: 'trial', trialEndsAt: null,
    })
    expect(r).toEqual({ ok: true, tenantId: 'rede-nova' })
    expect(chamadas.some(c => c.fn === 'crm_funil_padrao')).toBe(true)
    expect(apagadas).toEqual([])
  })

  it('a rede que já tem funil só lê', async () => {
    funisDaRede = [{ id: 'f1', name: 'Meu funil', is_default: true, position: 0, archived_at: null }]
    const { seedDefaultFunnel } = await import('@/lib/crm/funis')
    expect(await seedDefaultFunnel('rede-com-funil')).toEqual(funisDaRede)
    expect(chamadas.filter(c => c.fn === 'crm_funil_padrao')).toHaveLength(0)
  })
})
