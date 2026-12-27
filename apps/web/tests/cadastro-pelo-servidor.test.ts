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
 * Agora o login nasce pela API de administração (a chave de serviço). Desde
 * 23/12 nenhum e-mail sai no cadastro: a pessoa entra direto, e a confirmação
 * é pedida ao assinar um plano. Com o cadastro aberto desligado no Supabase, só o servidor cria
 * login.
 */

const chamadas: string[] = []
const depois: (() => unknown)[] = []
let muitos = false
let liberou = true
let redeNasce = true
const redes: Record<string, unknown>[] = []
let criar: { error: { code?: string; message: string } | null } = { error: null }
const criados: Record<string, unknown>[] = []
const apagados: string[] = []

vi.mock('next/server', () => ({ after: (f: () => unknown) => { depois.push(f) } }))
vi.mock('@/lib/emails-do-teste/enviar', () => ({
  enviarEmailsDoTeste: async (o: { tenantId?: string }) => { chamadas.push(`e-mail ${o.tenantId}`); throw new Error('o Resend caiu') },
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirect') } }))
vi.mock('@/lib/origem', () => ({ origemPublicaDe: () => 'https://app.test' }))
vi.mock('@/lib/suporte/sessao', () => ({ emSessaoDeSuporte: async () => false }))
vi.mock('@/lib/destino-da-sessao', () => ({ destinoPelosClaims: async () => '/x', contaSemVinculo: async () => false }))
vi.mock('@/lib/fidelidade/bonus', () => ({ bonusDePrimeiroAcesso: async () => {} }))
vi.mock('@/lib/auditoria/entrada', () => ({ registrarEntradaNaAuditoria: async () => {} }))
vi.mock('@/lib/clientes/entrada-na-auditoria', () => ({ registrarEntradaDaClienteNaAuditoria: async () => {} }))
vi.mock('@/lib/redes/criar', () => ({
  semearRede: async (n: Record<string, unknown>) => { chamadas.push('rede'); redes.push(n); return { ok: redeNasce, tenantId: 'rede-nova' } },
  fimDoTesteParaHoje: async () => null,
}))
vi.mock('@/lib/cadastro/email-a-confirmar', () => ({
  muitosCadastrosDaqui: async () => muitos,
  liberarEntrada: async () => { chamadas.push('liberar entrada'); return liberou },
}))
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
      resend: async (o: { type: string; email: string }) => { chamadas.push(`reenviar ${o.type}`); return { data: {}, error: null } },
      signInWithPassword: async () => { chamadas.push('entrar'); return { data: {}, error: null } },
    },
  }),
}))

const { registerAction } = await import('@/actions/auth')

function form(extra: Record<string, string> = {}) {
  const f = new FormData()
  const dados = { nome: 'Helena Prado', email: 'dona@clinica.com.br', whatsapp: '(41) 99876-5432', password: 'Senha123', confirmPassword: 'Senha123', ...extra }
  for (const [k, v] of Object.entries(dados)) f.set(k, v)
  return f
}

beforeEach(() => {
  chamadas.length = 0; depois.length = 0; criados.length = 0; apagados.length = 0; redes.length = 0
  criar = { error: null }; muitos = false; liberou = true
})

// O Heitor, 2026-12-23: "pode deixar entrar direto, e coloca o whatsapp no
// cadastro, a gente pede para confirmar o email quando for assinar um plano".
describe('o cadastro cria o login pelo servidor e deixa entrar direto', () => {
  it('nunca usa o signUp público nem manda e-mail: cria, faz a rede, libera a entrada e abre a sessão', async () => {
    const r = await registerAction(undefined, form())
    expect(r).toEqual({ concluido: true })
    expect(chamadas).toEqual(['criar login', 'rede', 'liberar entrada', 'entrar'])
  })

  it('o login só fica confirmado depois de ter a rede: antes disso, o app do sistema promoveria o e-mail do primeiro admin', async () => {
    await registerAction(undefined, form())
    expect(criados[0]).toMatchObject({ email: 'dona@clinica.com.br', password: 'Senha123', email_confirm: false })
  })

  it('o WhatsApp vai para quem criou e para a rede, no formato do cadastro', async () => {
    await registerAction(undefined, form({ whatsapp: '5541998765432' }))
    expect(redes[0]).toMatchObject({ telefone: '(41) 99876-5432', telefoneDoResponsavel: '(41) 99876-5432' })
  })

  it.each(['', '99876', 'abc'])('WhatsApp "%s": recusa e não cria nada', async whatsapp => {
    const r = await registerAction(undefined, form({ whatsapp }))
    expect(r).toEqual({ error: 'Informe o WhatsApp com DDD.' })
    expect(chamadas).toEqual([])
  })

  // O Heitor, 27/12: "altere para começar a pedir nome no cadastro tambem".
  it('o nome vai para quem criou, sem os espaços a mais', async () => {
    await registerAction(undefined, form({ nome: '  Helena   Prado ' }))
    expect(redes[0]).toMatchObject({ nomeDoResponsavel: 'Helena Prado' })
  })

  it.each(['', '   ', 'dona@clinica.com.br', '123', 'H'.repeat(101)])('nome "%s": recusa e não cria nada', async nome => {
    const r = await registerAction(undefined, form({ nome }))
    expect(r).toEqual({ error: 'Informe o seu nome.' })
    expect(chamadas).toEqual([])
  })

  it('e-mail que já tem conta: diz que já está cadastrado e não cria nada', async () => {
    criar = { error: { code: 'email_exists', message: 'A user with this email address has already been registered' } }
    const r = await registerAction(undefined, form())
    expect(r).toEqual({ error: 'Este e-mail já está cadastrado.' })
    expect(chamadas).toEqual(['criar login'])
  })

  it('muitos cadastros do mesmo endereço de internet: recusa antes de criar', async () => {
    muitos = true
    const r = await registerAction(undefined, form())
    expect(r).toEqual({ error: 'Muitos cadastros seguidos. Tente de novo em uma hora.' })
    expect(chamadas).toEqual([])
  })

  it('o primeiro e-mail do teste sai depois da resposta, e a falha dele não aparece no cadastro', async () => {
    expect(await registerAction(undefined, form())).toEqual({ concluido: true })
    expect(chamadas).not.toContain('e-mail rede-nova')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(Promise.all(depois.map(f => f()))).resolves.toBeDefined()
    expect(chamadas).toContain('e-mail rede-nova')
  })

  it('a rede não nasceu: o login novo some', async () => {
    redeNasce = false
    const r = await registerAction(undefined, form())
    redeNasce = true
    expect(r).toHaveProperty('error')
    expect(apagados).toEqual(['auth-novo'])
  })

  it('a entrada não se liberou: a conta fica, e o login a libera depois', async () => {
    liberou = false
    const r = await registerAction(undefined, form())
    expect(r).toEqual({ error: 'Conta criada, mas não deu para entrar. Entre pelo login.' })
    expect(apagados).toEqual([])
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
