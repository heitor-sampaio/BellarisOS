import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { banco } from './apoio/banco'
import { criarMembro, clienteComSessao, type MembroDeTeste, type ClienteDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * D1 da 68ª simulação: a sessão aberta ANTES da exclusão da conta seguia
 * funcionando (a cliente abriu Início, Perfil e Agendamentos; `/api/auth/token`
 * deu 200 para a cliente e para o membro cerca de 1 h depois). A regra (R85,
 * R86, o Heitor, 2026-12-03): excluir "apaga o login (e-mail e senha) na hora:
 * o acesso ao app acaba em todas as redes".
 *
 * Duas abas com a mesma sessão: a primeira exclui, a segunda cai na página,
 * na action, na rota do token e na leitura dos sinais com o token velho (o
 * que o Realtime usa).
 *
 * Escrito em 2026-12-03, não rodado (o Heitor roda).
 */

const marca = Date.now().toString(36)
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const db = () => banco()
const ACAO = 'actions/conta.ts'
const DEPOIS = '/excluir-conta?feito=1'

let rede: OutraRede | null = null
let membro: MembroDeTeste | null = null
let cliente: ClienteDeTeste | null = null
let slug = ''

async function comSenha(authId: string): Promise<string> {
  const senha = `E2e-aberta-${marca}-${authId.slice(0, 6)}`
  expect((await db().auth.admin.updateUserById(authId, { password: senha })).error).toBeNull()
  return senha
}

/** Os sinais que o token lê pelo PostgREST (é a mesma RLS que o Realtime aplica). */
async function sinaisPeloToken(token: string, topico: string): Promise<number> {
  const s = createClient(URL_, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data, error } = await s.from('sinais').select('topico').eq('topico', topico)
  expect(error).toBeNull()
  return data?.length ?? 0
}

async function duasAbas(browser: Browser, estado: string): Promise<[BrowserContext, Page, BrowserContext, Page]> {
  const a = await browser.newContext({ storageState: estado })
  const b = await browser.newContext({ storageState: estado })
  return [a, await a.newPage(), b, await b.newPage()]
}

const statusDoToken = (p: Page) => p.evaluate(async () => (await fetch('/api/auth/token', { cache: 'no-store' })).status)

test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  rede = await criarOutraRede(`ab${marca}`)
  slug = `e2e-un-ab${marca}`
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
})

test.afterAll(async () => {
  if (membro) {
    await db().from('user_notifications').delete().eq('user_id', membro.userId)
    await db().from('domain_events').delete().eq('entidade_id', membro.userId)
    await membro.limpar()
  }
  await cliente?.limpar()
  await rede?.limpar()
})

// A trava (revisão da 68ª): a migration da `login_vivo` percorre a publicação
// só quando é aplicada; a tabela que entrar no Realtime depois precisa dela.
test('a trava: toda tabela do Realtime tem a restritiva login_vivo', async () => {
  const { data, error } = await db().rpc('e2e_realtime_sem_login_vivo')
  expect(error, error?.message).toBeNull()
  expect(data ?? [], 'tabela do Realtime sem a política login_vivo (o token do login apagado a ouviria)').toEqual([])
})

test.describe.serial('a sessão aberta antes da exclusão da conta cai', () => {
  test('o membro: a outra aba cai na página, na action, no token e nos sinais', async ({ browser }) => {
    membro = await criarMembro(`abm${marca}`, { tenant: rede!.tenantId, rotulo: 'Aberta', permissoes: [] })
    const { data: u } = await db().from('users').select('auth_id').eq('id', membro.userId).single<{ auth_id: string }>()
    const authId = u!.auth_id
    const senha = await comSenha(authId)
    const topico = `e2e-ab-m-${marca}`
    expect((await db().from('sinais').upsert({ tenant_id: rede!.tenantId, topico, chave: '' })).error).toBeNull()

    const [ctxA, pA, ctxB, pB] = await duasAbas(browser, membro.estado)
    try {
      // O controle: a segunda aba está dentro, com o token e os sinais.
      await pB.goto(membro.destino)
      await expect(pB).not.toHaveURL(/\/login|excluir-conta/)
      expect(await statusDoToken(pB)).toBe(200)
      expect(await sinaisPeloToken(membro.accessToken, topico), 'o controle: o token lê o sinal da rede').toBe(1)

      const r = await chamarAcao(pA, ACAO, 'excluirMinhaConta', '/update-password', [senha])
      expect(r.texto).toContain(DEPOIS)

      await pB.goto(membro.destino)
      await expect(pB).toHaveURL(/\/excluir-conta\?feito=1/)
      await expect(pB.getByText('Sua conta foi excluída.')).toBeVisible()
      // A action não passa do contexto (a senha nem se confere).
      const ra = await chamarAcao(pB, ACAO, 'excluirMinhaConta', '/update-password', ['qualquer'])
      expect(ra.texto).not.toMatch(/Senha incorreta|Muitas tentativas|Não deu para conferir/)
      expect(await statusDoToken(pB), 'a rota do token recusa o login apagado').toBe(401)
      expect(await sinaisPeloToken(membro.accessToken, topico), 'o token velho não lê mais sinal').toBe(0)
    } finally {
      await ctxA.close()
      await ctxB.close()
    }
  })

  test('a cliente: a outra aba cai no portal, no token e nos sinais', async ({ browser }) => {
    cliente = await clienteComSessao(`abc${marca}`, { id: rede!.branchId, slug }, { tenant: rede!.tenantId })
    const { data: c } = await db().from('clients').select('auth_id').eq('id', cliente.clientId).single<{ auth_id: string }>()
    const authId = c!.auth_id
    const senha = await comSenha(authId)
    const topico = `e2e-ab-c-${marca}`
    expect((await db().from('sinais').upsert({ tenant_id: rede!.tenantId, topico, chave: authId })).error).toBeNull()

    const [ctxA, pA, ctxB, pB] = await duasAbas(browser, cliente.estado)
    try {
      for (const tela of ['', '/perfil', '/agendamentos']) {
        await pB.goto(`/${slug}/cliente${tela}`)
        await expect(pB, `o controle: ${tela || 'Início'}`).not.toHaveURL(/\/login|excluir-conta/)
      }
      expect(await statusDoToken(pB)).toBe(200)
      expect(await sinaisPeloToken(cliente.accessToken, topico), 'o controle: o token lê o sinal dela').toBe(1)

      const r = await chamarAcao(pA, ACAO, 'excluirMinhaConta', `/${slug}/cliente/perfil`, [senha])
      expect(r.texto).toContain(DEPOIS)

      for (const tela of ['', '/perfil', '/agendamentos']) {
        await pB.goto(`/${slug}/cliente${tela}`)
        await expect(pB, `${tela || 'Início'} cai`).toHaveURL(/\/excluir-conta\?feito=1/)
      }
      await expect(pB.getByText('Sua conta foi excluída.')).toBeVisible()
      expect(await statusDoToken(pB), 'a rota do token recusa o login apagado').toBe(401)
      expect(await sinaisPeloToken(cliente.accessToken, topico), 'o token velho não lê mais sinal').toBe(0)
    } finally {
      await ctxA.close()
      await ctxB.close()
    }
  })
})
