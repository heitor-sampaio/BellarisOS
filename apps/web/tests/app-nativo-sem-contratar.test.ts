import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Pelo app, nada de contratar adicional nem mudar de plano (o Heitor,
 * 2026-12-03: "pelo app, não dá pra contrar adicional e nem mudar plano,
 * apenas pela versão desktop"). Serviço digital comprado dentro do app exige o
 * faturamento da loja (Play, App Store), e a cobrança do BellarisOS é pelo
 * Asaas. O pedido do app se reconhece pela marca `BellarisOSApp`, que a casca
 * Capacitor põe no FIM do user-agent (`appendUserAgent`); a versão que já está
 * na Play não a manda, e por isso a tela também confere
 * `Capacitor.isNativePlatform()`.
 */
const UA_DO_APP = 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 BellarisOSApp'
const UA_DO_COMPUTADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

let userAgent: string | null = null
const rpcs: string[] = []
const pedidos: unknown[][] = []

vi.mock('next/headers', () => ({
  headers: async () => new Headers(userAgent === null ? {} : { 'user-agent': userAgent }),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {}, revalidateTag: () => {} }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (nome: string) => { rpcs.push(nome); return { data: { antes: null, depois: null, pendente_no_asaas: false }, error: null } },
  }),
}))
vi.mock('@/lib/auth', () => ({
  getTenantContext: async () => ({
    tenantId: 't1', branchId: null, internalUserId: 'u1', userName: 'Admin', isNetworkAdmin: true, suporte: null,
    permissions: { settings: 'MANAGE' },
  }),
  assertPermission: () => {},
}))
vi.mock('@estetica-os/nucleo/lib/redes/cache', () => ({
  getCachedRede: async () => ({ planStatus: 'active' }),
  tagDaRede: (id: string) => `rede:${id}`,
}))
// Desde 2026-12-09 o adicional vai ao sistema (`pedirAoSistema`), que grava pelo banco:
// o app da rede não chama mais a função do banco.
vi.mock('@/lib/assinatura/pedir-ao-sistema', () => ({
  pedirAoSistema: async (...args: unknown[]) => { pedidos.push(args); return { ok: true } },
}))

beforeEach(() => { userAgent = null; rpcs.length = 0; pedidos.length = 0 })

const raiz = path.join(__dirname, '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8')

describe('a marca do app no user-agent', () => {
  it('o user-agent com a marca no fim é do app', async () => {
    const { ehUserAgentDoApp } = await import('@/lib/app-nativo/marca-do-app')
    expect(ehUserAgentDoApp(UA_DO_APP)).toBe(true)
    expect(ehUserAgentDoApp(`${UA_DO_APP} outra/1.0`)).toBe(true)
  })

  it('o navegador do computador e o pedido sem user-agent não são do app', async () => {
    const { ehUserAgentDoApp } = await import('@/lib/app-nativo/marca-do-app')
    expect(ehUserAgentDoApp(UA_DO_COMPUTADOR)).toBe(false)
    expect(ehUserAgentDoApp('')).toBe(false)
    expect(ehUserAgentDoApp(null)).toBe(false)
    expect(ehUserAgentDoApp(undefined)).toBe(false)
  })

  it('no servidor, o pedido do app se lê do cabeçalho', async () => {
    const { pedidoVemDoApp } = await import('@/lib/app-nativo/pedido-do-app')
    userAgent = UA_DO_APP
    expect(await pedidoVemDoApp()).toBe(true)
    userAgent = UA_DO_COMPUTADOR
    expect(await pedidoVemDoApp()).toBe(false)
    userAgent = null
    expect(await pedidoVemDoApp()).toBe(false)
  })
})

describe('contratarAdicional pelo app', () => {
  it('recusa com { error } e não grava', async () => {
    userAgent = UA_DO_APP
    const { contratarAdicional } = await import('@/actions/assinatura')
    const r = await contratarAdicional('whatsapp', 1)
    expect('error' in r && r.error).toBeTruthy()
    expect(rpcs).toEqual([])
    expect(pedidos).toEqual([])
  })

  it('pelo computador, segue contratando', async () => {
    userAgent = UA_DO_COMPUTADOR
    const { contratarAdicional } = await import('@/actions/assinatura')
    const r = await contratarAdicional('whatsapp', 1)
    expect(r).toEqual({ ok: true })
    expect(pedidos).toEqual([['t1', { acao: 'adicional', chave: 'whatsapp', quantidade: 1 }, { id: 'u1', nome: 'Admin' }]])
  })
})

describe('no app, o adicional aparece só se a rede o tem', () => {
  const base = { rotulo: 'X', maximo: null, emBreve: false, especial: false, totalSeMais: null, totalSeMenos: null }
  const adicionais = [
    { ...base, chave: 'whatsapp' as const, precoCentavos: 4900, quantidade: 2 },
    { ...base, chave: 'copilot' as const, precoCentavos: 9900, quantidade: 0 },
  ]
  it('fora do app: o contratado e o que o plano oferece', async () => {
    const { adicionaisNaTela } = await import('@/lib/assinatura/adicionais-na-tela')
    expect(adicionaisNaTela(adicionais, false).map(a => a.chave)).toEqual(['whatsapp', 'copilot'])
  })
  it('no app: só o contratado (a oferta com preço seria uma venda)', async () => {
    const { adicionaisNaTela } = await import('@/lib/assinatura/adicionais-na-tela')
    expect(adicionaisNaTela(adicionais, true).map(a => a.chave)).toEqual(['whatsapp'])
  })
})

describe('as telas sabem que estão no app', () => {
  it('o navegador confere a marca E o Capacitor (a versão da Play não manda a marca)', () => {
    const f = fonte('lib/app-nativo/no-app.ts')
    expect(f).toMatch(/isNativePlatform/)
    expect(f).toMatch(/ehUserAgentDoApp\(navigator\.userAgent\)/)
  })

  it('os adicionais: sem contratar, cancelar nem a dica de contratar no app', () => {
    const f = fonte('components/admin/adicionais-da-rede.tsx')
    expect(f).toMatch(/useNoApp\(/)
    expect(f).toMatch(/podeContratar = semContratar === null && !noApp/)
    expect(f).toMatch(/adicionaisNaTela\(adicionais, noApp\)/)
  })

  it('a aba Assinatura: as frases do Asaas e do "mudar de plano" ficam fora do app', () => {
    const f = fonte('components/admin/settings-assinatura.tsx')
    // Desde o desenho de 2026-12-09 a rede muda de plano pela própria aba (sem a frase da Ajuda): a tabela, o
    // cancelar e o desfazer recebem o noApp e somem no app.
    expect(f).not.toMatch(/Para mudar de plano, fale com o BellarisOS pela Ajuda/)
    expect(f).toMatch(/<EscolherPlano[^>]*noApp=\{noApp\}/)
    expect(f).toMatch(/<BotaoCancelarAssinatura[^>]*noApp=\{noApp\}/)
    expect(f).toMatch(/<BotaoDesfazer noApp=\{noApp\}/)
    expect(f).toMatch(/<ForaDoApp noApp=\{noApp\}>\s*(<p[^>]*>)?\s*A cobrança é feita pelo Asaas/)
    expect(f).toMatch(/<AdicionaisDaRede[^>]*noApp=\{noApp\}/)
    expect(f).toMatch(/<PlanoDaRede[^>]*noApp=\{noApp\}/)
  })

  it('o plano: a dica de ampliar fica fora do app', () => {
    const f = fonte('components/admin/plano-da-rede.tsx')
    expect(f).toMatch(/<ForaDoApp noApp=\{noApp\}>\s*<Dica rotulo="Como ampliar o plano">/)
  })

  it('o Copilot fora do plano: no app, sem o caminho para contratar', () => {
    const f = fonte('components/copilot/copilot-fora-do-plano.tsx')
    expect(f).toMatch(/useNoApp\(noApp\)/)
    expect(f).toMatch(/\{!naCasca && \(/)
  })

  it('o servidor diz às telas se o pedido vem do app', () => {
    expect(fonte('app/_shared/configuracoes.tsx')).toMatch(/<SettingsAssinatura[\s\S]*?noApp=\{await pedidoVemDoApp\(\)\}/)
    for (const l of ['app/admin/layout.tsx', 'app/[slug]/layout.tsx']) {
      expect(fonte(l)).toMatch(/<CopilotForaDoPlano[^>]*noApp=\{await pedidoVemDoApp\(\)\}/)
    }
  })
})
