import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * O login do cadastro nasce pelo SERVIDOR (o Heitor, 2026-11-19: "Qualquer
 * gravação que não passa pela validação do backend ta errada e é uma brecha
 * de segurança"; e 2026-12-14: "tudo que envolve registro no banco tem que
 * ser feito pelo servidor"). Até 14/12 o `registerAction` chamava o `signUp`
 * público do Supabase, e para isso o "permitir novos cadastros" do Auth tinha
 * de ficar ligado: qualquer um criava login direto no Supabase com a chave
 * pública, sem passar por validação nenhuma do sistema.
 *
 * Agora o login nasce pela API de administração (a chave de serviço) e o
 * e-mail de confirmação sai pelo reenvio do Auth, que não depende do cadastro
 * aberto. Com o cadastro aberto desligado no Supabase, só o servidor cria
 * login.
 */

const chamadas: string[] = []
let confirmacaoLigada = true
let criar: { error: { code?: string; message: string } | null } = { error: null }
let reenvio: { error: { message: string } | null } = { error: null }
const criados: Record<string, unknown>[] = []
const apagados: string[] = []

vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirect') } }))
vi.mock('@/lib/origem', () => ({ origemPublicaDe: () => 'https://app.test' }))
vi.mock('@/lib/suporte/sessao', () => ({ emSessaoDeSuporte: async () => false }))
vi.mock('@/lib/destino-da-sessao', () => ({ destinoPelosClaims: async () => '/x', contaSemVinculo: async () => false }))
vi.mock('@/lib/fidelidade/bonus', () => ({ bonusDePrimeiroAcesso: async () => {} }))
vi.mock('@/lib/auditoria/entrada', () => ({ registrarEntradaNaAuditoria: async () => {} }))
vi.mock('@/lib/clientes/entrada-na-auditoria', () => ({ registrarEntradaDaClienteNaAuditoria: async () => {} }))
vi.mock('@/lib/redes/criar', () => ({
  semearRede: async () => { chamadas.push('rede'); return { ok: true } },
  fimDoTesteParaHoje: async () => null,
}))
vi.mock('@/lib/cadastro/confirmacao-de-email', () => ({ confirmacaoDeEmailLigada: async () => confirmacaoLigada }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: { admin: {
      createUser: async (dados: Record<string, unknown>) => {
        chamadas.push('criar login')
        criados.push(dados)
        return criar.error ? { data: { user: null }, error: criar.error } : { data: { user: { id: 'auth-novo' } }, error: null }
      },
      deleteUser: async (id: string) => { apagados.push(id); return { error: null } },
    } },
  }),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      signUp: async () => { chamadas.push('signUp público'); return { data: { user: null, session: null }, error: null } },
      resend: async (o: { type: string; email: string }) => { chamadas.push(`reenviar ${o.type}`); return { data: {}, error: reenvio.error } },
      signInWithPassword: async () => { chamadas.push('entrar'); return { data: {}, error: null } },
    },
  }),
}))

const { registerAction } = await import('@/actions/auth')

function form(email = 'dona@clinica.com.br', senha = 'Senha123') {
  const f = new FormData()
  f.set('email', email); f.set('password', senha); f.set('confirmPassword', senha)
  return f
}

beforeEach(() => {
  chamadas.length = 0; criados.length = 0; apagados.length = 0
  confirmacaoLigada = true; criar = { error: null }; reenvio = { error: null }
})

describe('o cadastro cria o login pelo servidor', () => {
  it('nunca usa o signUp público: cria pela administração e manda a confirmação', async () => {
    const r = await registerAction(undefined, form())
    expect(r).toEqual({ needsConfirmation: true })
    expect(chamadas).not.toContain('signUp público')
    expect(chamadas).toEqual(['criar login', 'reenviar signup', 'rede'])
    expect(criados[0]).toMatchObject({ email: 'dona@clinica.com.br', password: 'Senha123', email_confirm: false })
  })

  it('sem confirmação de e-mail no Auth: o login nasce confirmado e a sessão abre', async () => {
    confirmacaoLigada = false
    const r = await registerAction(undefined, form())
    expect(r).toEqual({ concluido: true })
    expect(chamadas).toEqual(['criar login', 'rede', 'entrar'])
    expect(criados[0]).toMatchObject({ email_confirm: true })
  })

  it('e-mail que já tem conta: diz que já está cadastrado e não cria nada', async () => {
    criar = { error: { code: 'email_exists', message: 'A user with this email address has already been registered' } }
    const r = await registerAction(undefined, form())
    expect(r).toEqual({ error: 'Este e-mail já está cadastrado.' })
    expect(chamadas).toEqual(['criar login'])
  })

  it('o e-mail de confirmação não saiu: o login novo some e a rede não nasce', async () => {
    reenvio = { error: { message: 'email rate limit exceeded' } }
    const r = await registerAction(undefined, form())
    expect(r).toHaveProperty('error')
    expect(chamadas).not.toContain('rede')
    expect(apagados).toEqual(['auth-novo'])
  })
})

describe('nenhum código cria login pelo cadastro público do Supabase', () => {
  const RAIZ = path.resolve(__dirname, '..', '..', '..')
  function arquivos(dir: string): string[] {
    if (!fs.existsSync(dir)) return []
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
      if (['node_modules', '.next', 'tests', 'e2e', 'android', 'ios', '.sim', 'public', 'dist'].includes(e.name)) return []
      const p = path.join(dir, e.name)
      return e.isDirectory() ? arquivos(p) : /\.(ts|tsx|mjs|js)$/.test(e.name) ? [p] : []
    })
  }
  it('auth.signUp não aparece nos apps nem no núcleo', () => {
    const achados = [...arquivos(path.join(RAIZ, 'apps')), ...arquivos(path.join(RAIZ, 'packages'))]
      .filter(f => /\.auth\.signUp\(/.test(fs.readFileSync(f, 'utf8')))
      .map(f => path.relative(RAIZ, f))
    expect(achados).toEqual([])
  })
})
