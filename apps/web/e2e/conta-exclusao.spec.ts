import { test, expect, type Browser, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, clienteComSessao, type MembroDeTeste, type ClienteDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * A exclusão de conta pelo app (o Heitor, 2026-12-03: "precisamos adicionar a
 * exclusão de conta"; R85, a cliente: "Apaga o login e avisa cada rede do
 * pedido de eliminação (a proposta)"; R86, a equipe: "Exclui pelo app, com
 * essas travas (a proposta)").
 *
 * - A action não recebe id: quem exclui é a sessão, e só a própria conta.
 * - A sessão não chama as funções do banco (só o servidor).
 * - A senha errada não exclui, e o limite para na sexta tentativa.
 * - A última Admin ativa da rede é recusada; com outra Admin, exclui.
 * - O membro excluído fica desativado, com o nome e sem o e-mail; não se
 *   reativa; o que ficou com ele se repassa; a rede o cadastra de novo com o
 *   mesmo e-mail, como membro novo.
 * - A cliente: o login some, as fichas ficam (sem o login) em cada rede, e
 *   cada rede é avisada.
 *
 * Escrito em 2026-12-03, não rodado (o Heitor roda).
 */

const marca = Date.now().toString(36)
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const db = () => banco()
const ACAO = 'actions/conta.ts'

let rede: OutraRede | null = null
let redeB: OutraRede | null = null
let dona: MembroDeTeste | null = null
let socia: MembroDeTeste | null = null
let gestora: MembroDeTeste | null = null
let renata: MembroDeTeste | null = null
let limite: MembroDeTeste | null = null
let cliente: ClienteDeTeste | null = null
let fichaB = ''
let slug = ''

const authDe = async (m: MembroDeTeste) =>
  (await db().from('users').select('auth_id').eq('id', m.userId).single<{ auth_id: string }>()).data!.auth_id
const loginExiste = async (authId: string) => !!(await db().auth.admin.getUserById(authId)).data?.user
const membro = async (id: string) =>
  (await db().from('users').select('name, email, is_active, conta_excluida_em').eq('id', id).single<{ name: string; email: string; is_active: boolean; conta_excluida_em: string | null }>()).data

/** Uma senha conhecida no login de teste (o apoio dá uma aleatória, que o spec não vê). */
async function comSenha(authId: string): Promise<string> {
  const senha = `E2e-exclui-${marca}-${authId.slice(0, 6)}`
  expect((await db().auth.admin.updateUserById(authId, { password: senha })).error).toBeNull()
  return senha
}

async function como(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  rede = await criarOutraRede(`ex${marca}`)
  redeB = await criarOutraRede(`exb${marca}`)
  slug = `e2e-un-ex${marca}`
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).in('id', [rede.tenantId, redeB.tenantId])).error).toBeNull()

  dona    = await criarMembro(`exd${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  gestora = await criarMembro(`exg${marca}`, { tenant: rede.tenantId, rotulo: 'Gestora', permissoes: [{ modulo: 'team', nivel: 'MANAGE' }, { modulo: 'crm', nivel: 'MANAGE' }] })
  renata  = await criarMembro(`exr${marca}`, { tenant: rede.tenantId, rotulo: 'Renata', permissoes: [] })
  limite  = await criarMembro(`exl${marca}`, { tenant: rede.tenantId, rotulo: 'Limite', permissoes: [] })
})

test.afterAll(async () => {
  for (const r of [rede, redeB]) {
    if (!r) continue
    const { data } = await db().from('leads').select('id').eq('tenant_id', r.tenantId)
    const ids = (data ?? []).map(l => l.id as string)
    if (ids.length) { await db().from('lead_events').delete().in('lead_id', ids); await db().from('leads').delete().in('id', ids) }
    await db().from('contacts').delete().eq('tenant_id', r.tenantId)
  }
  for (const m of [dona, socia, gestora, renata, limite]) {
    if (!m) continue
    await db().from('user_notifications').delete().eq('user_id', m.userId)
    await db().from('domain_events').delete().eq('entidade_id', m.userId)
    await m.limpar()
  }
  await cliente?.limpar()
  await rede?.limpar()
  await redeB?.limpar()
})

test.describe.serial('excluir a própria conta', () => {
  test('a sessão não chama as funções da exclusão (só o servidor)', async () => {
    const comoRenata = createClient(URL_, ANON, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${renata!.accessToken}` } },
    })
    const alvo = await authDe(gestora!)
    const r1 = await comoRenata.rpc('conta_excluir', { p_auth_id: alvo })
    expect(r1.error, 'a sessão não executa conta_excluir').not.toBeNull()
    const r2 = await comoRenata.rpc('conta_exclusao_tentar', { p_auth_id: alvo })
    expect(r2.error, 'a sessão não executa conta_exclusao_tentar').not.toBeNull()
    expect(await loginExiste(alvo), 'o login da outra pessoa segue lá').toBe(true)
  })

  test('o membro não exclui outra pessoa: o id que chega não vale, só a sessão', async ({ browser }) => {
    const alvo = await authDe(gestora!)
    const senhaDaAlvo = await comSenha(alvo)
    const daRenata = await authDe(renata!)
    await como(browser, renata!.estado, async p => {
      // A senha da OUTRA pessoa, e o id dela como segundo argumento: a action
      // confere a senha contra o login da SESSÃO.
      const r = await chamarAcao(p, ACAO, 'excluirMinhaConta', '/update-password', [senhaDaAlvo, alvo])
      expect(r.status, r.texto.slice(0, 200)).toBe(200)
      expect(r.texto).toContain('Senha incorreta')
    })
    expect(await loginExiste(alvo), 'o login da outra pessoa segue lá').toBe(true)
    expect(await loginExiste(daRenata), 'e o de quem chamou também').toBe(true)
    expect((await membro(gestora!.userId))?.is_active).toBe(true)
  })

  test('a senha errada não exclui, e a sexta tentativa em 15 minutos é recusada', async ({ browser }) => {
    const authId = await authDe(limite!)
    const senha = await comSenha(authId)
    await como(browser, limite!.estado, async p => {
      for (let i = 0; i < 5; i++) {
        const r = await chamarAcao(p, ACAO, 'excluirMinhaConta', '/update-password', [`errada-${i}`])
        expect(r.texto, `tentativa ${i + 1}`).toContain('Senha incorreta')
      }
      const r = await chamarAcao(p, ACAO, 'excluirMinhaConta', '/update-password', [senha])
      expect(r.texto, 'nem a senha certa passa do limite').toContain('Muitas tentativas')
    })
    expect(await loginExiste(authId)).toBe(true)
    expect((await membro(limite!.userId))?.is_active).toBe(true)
  })

  test('a última Admin ativa da rede é recusada, e a troca de senha diz o caminho', async ({ browser }) => {
    const authId = await authDe(dona!)
    const senha = await comSenha(authId)
    await como(browser, dona!.estado, async p => {
      await p.goto('/update-password')
      await expect(p.locator('[data-excluir-conta-ultima-admin]')).toContainText('Ajuda')
      await expect(p.getByRole('button', { name: 'Excluir minha conta' })).toHaveCount(0)
      const r = await chamarAcao(p, ACAO, 'excluirMinhaConta', '/update-password', [senha])
      expect(r.texto).toMatch(/única Admin da rede ativa/)
    })
    expect(await loginExiste(authId), 'o login da última Admin segue lá').toBe(true)
    expect((await membro(dona!.userId))?.is_active).toBe(true)
  })

  test('com outra Admin, a Admin exclui: fica desativada com o nome, a Equipe é avisada, não se reativa e o que ficou se repassa', async ({ browser }) => {
    socia = await criarMembro(`exs${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Socia', permissoes: [] })
    const { data: funil } = await db().from('crm_funnels')
      .insert({ tenant_id: rede!.tenantId, name: 'Funil e2e', is_default: true, position: 0 }).select('id').single<{ id: string }>()
    const { data: etapa } = await db().from('crm_stages')
      .insert({ tenant_id: rede!.tenantId, funnel_id: funil!.id, name: 'Novo', color: '#c34d6b', position: 0, outcome: 'OPEN' })
      .select('id').single<{ id: string }>()
    const { data: lead, error: eLead } = await db().from('leads').insert({
      tenant_id: rede!.tenantId, name: `${PREFIXO} Oportunidade ${marca}`, phone: '5548' + String(Date.now()).slice(-9),
      crm_stage_id: etapa!.id, owner_id: dona!.userId,
    }).select('id').single<{ id: string }>()
    expect(eLead).toBeNull()

    const authId = await authDe(dona!)
    const senha = await comSenha(authId)
    const nomeAntes = (await membro(dona!.userId))!.name
    const emailAntes = (await membro(dona!.userId))!.email
    await como(browser, dona!.estado, async p => {
      await p.goto('/update-password')
      await expect(p.getByRole('button', { name: 'Excluir minha conta' })).toBeVisible()
      const r = await chamarAcao(p, ACAO, 'excluirMinhaConta', '/update-password', [senha])
      expect(r.texto).toContain('/excluir-conta?feito=1')
    })
    expect(await loginExiste(authId), 'o login some').toBe(false)
    const depois = await membro(dona!.userId)
    expect(depois?.is_active, 'desativada').toBe(false)
    expect(depois?.conta_excluida_em, 'com a marca').not.toBeNull()
    expect(depois?.name, 'o nome continua').toBe(nomeAntes)
    // O e-mail sai com o login (a R86: "apaga o login (o e-mail e a senha)"): fica o marcador do id.
    expect(depois?.email, 'o e-mail sai de users').toBe(`conta-excluida-${dona!.userId}@excluida.invalid`)

    // Quem tem a Equipe em Gerenciar (a gestora e a outra Admin) é avisado.
    await expect.poll(async () => (await db().from('user_notifications').select('user_id')
      .eq('type', 'equipe.conta_excluida').in('user_id', [gestora!.userId, socia!.userId])).data?.length ?? 0).toBe(2)

    await como(browser, socia!.estado, async p => {
      const re = await chamarAcao(p, 'actions/team.ts', 'reactivateTeamMember', '/admin/team', [dona!.userId, '/admin/team'])
      expect(re.texto, 'não se reativa').toContain('excluiu a própria conta')

      await p.goto('/admin/team')
      const linha = p.locator('tr').filter({ hasText: nomeAntes })
      await expect(linha).toContainText('Conta excluída')
      await expect(linha.getByRole('button', { name: 'Repassar o que ficou' })).toBeVisible()

      const rp = await chamarAcao(p, 'actions/team.ts', 'repassarDoMembroExcluido', '/admin/team',
        [dona!.userId, '/admin/team', { agendamentos: [], cancelar: [], oportunidades: [{ id: lead!.id, para: socia!.userId }] }])
      expect(rp.status, rp.texto.slice(0, 200)).toBe(200)
    })
    await expect.poll(async () => (await db().from('leads').select('owner_id').eq('id', lead!.id).single()).data?.owner_id).toBe(socia!.userId)

    // Com o e-mail liberado, a rede cadastra a pessoa de novo, como membro novo.
    try {
      await como(browser, socia!.estado, async p => {
        await p.goto('/admin/team')
        await expect(p.locator('tr').filter({ hasText: nomeAntes }), 'a linha da excluída não mostra e-mail nenhum')
          .not.toContainText('excluida.invalid')
        await p.getByRole('button', { name: 'Adicionar membro' }).click()
        const janela = p.getByRole('dialog', { name: 'Novo membro da equipe' })
        await janela.locator('#tm-name').fill(`${PREFIXO} De volta ${marca}`)
        await janela.locator('#tm-email').fill(emailAntes)
        await janela.locator('#tm-role').selectOption({ value: dona!.roleId })
        await janela.locator('#tm-password').fill('Senha-forte-123')
        await janela.getByRole('button', { name: 'Criar membro' }).click()
        await expect(janela).toBeHidden({ timeout: 20_000 })
      })
      const { data: novo } = await db().from('users').select('id, is_active').eq('tenant_id', rede!.tenantId).eq('email', emailAntes).single()
      expect(novo?.is_active, 'o membro novo, com o mesmo e-mail').toBe(true)
      expect(novo?.id, 'é outra linha').not.toBe(dona!.userId)
    } finally {
      const { data: u } = await db().from('users').select('id, auth_id').eq('tenant_id', rede!.tenantId).eq('email', emailAntes).maybeSingle()
      if (u) {
        await db().from('user_notifications').delete().eq('user_id', u.id)
        await db().from('domain_events').delete().eq('entidade_id', u.id)
        await db().from('users').delete().eq('id', u.id)
        await db().auth.admin.deleteUser(u.auth_id as string)
      }
    }
  })

  test('a cliente exclui: o login some, as fichas ficam nas duas redes sem o login, e cada rede é avisada', async ({ browser }) => {
    cliente = await clienteComSessao(`exc${marca}`, { id: rede!.branchId, slug }, { tenant: rede!.tenantId })
    const { data: ela } = await db().from('clients').select('auth_id').eq('id', cliente.clientId).single<{ auth_id: string }>()
    const loginDela = ela!.auth_id
    fichaB = await redeB!.criarCliente('Mesma pessoa')
    expect((await db().from('clients').update({ auth_id: loginDela }).eq('id', fichaB)).error).toBeNull()
    // Quem responde à LGPD na rede B: uma Admin.
    const donaB = await criarMembro(`exdb${marca}`, { tenant: redeB!.tenantId, donoDaRede: true, rotulo: 'DonaB', permissoes: [] })
    // Outra cliente da mesma rede, com login: não é tocada.
    const outra = await clienteComSessao(`exo${marca}`, { id: rede!.branchId, slug }, { tenant: rede!.tenantId })
    const { data: daOutra } = await db().from('clients').select('auth_id').eq('id', outra.clientId).single<{ auth_id: string }>()
    try {
      const senha = await comSenha(loginDela)
      await como(browser, cliente.estado, async p => {
        await p.goto(`/${slug}/cliente/perfil`)
        await expect(p.getByRole('button', { name: 'Excluir minha conta' })).toBeVisible()
        // O id da outra cliente no segundo argumento não vale.
        const r = await chamarAcao(p, ACAO, 'excluirMinhaConta', `/${slug}/cliente/perfil`, [senha, daOutra!.auth_id])
        expect(r.texto).toContain('/excluir-conta?feito=1')
      })
      expect(await loginExiste(loginDela), 'o login dela some').toBe(false)
      expect(await loginExiste(daOutra!.auth_id), 'o da outra cliente fica').toBe(true)
      const fichas = (await db().from('clients').select('id, auth_id').in('id', [cliente.clientId, fichaB])).data ?? []
      expect(fichas.length, 'as duas fichas ficam').toBe(2)
      expect(fichas.every(f => f.auth_id === null), 'sem o login').toBe(true)

      await expect.poll(async () => (await db().from('user_notifications').select('user_id, title')
        .eq('type', 'lgpd.pedido').in('user_id', [socia!.userId, donaB.userId]).like('title', '%excluiu a conta do app%')).data?.length ?? 0,
      'cada rede recebe o pedido').toBe(2)
    } finally {
      await db().from('user_notifications').delete().eq('user_id', donaB.userId)
      await donaB.limpar()
      await outra.limpar()
    }
  })

  test('a trava da última Admin vale no banco para rebaixar e desativar ao mesmo tempo', async () => {
    // Duas Admins; as duas saem juntas (uma desativada, outra rebaixada), por
    // gravações separadas: o gatilho `users_ultima_admin` deixa uma passar.
    const r = await criarOutraRede(`exu${marca}`)
    const a = await criarMembro(`exua${marca}`, { tenant: r.tenantId, donoDaRede: true, rotulo: 'AdminA', permissoes: [] })
    const b = await criarMembro(`exub${marca}`, { tenant: r.tenantId, donoDaRede: true, rotulo: 'AdminB', permissoes: [] })
    try {
      const { data: naoDefinido } = await db().from('tenant_roles').select('id').eq('tenant_id', r.tenantId).eq('key', 'NAO_DEFINIDO').maybeSingle<{ id: string }>()
      const { data: outro } = naoDefinido ? { data: naoDefinido } : await db().from('tenant_roles').select('id')
        .eq('tenant_id', r.tenantId).neq('key', 'NETWORK_ADMIN').limit(1).single<{ id: string }>()
      const [r1, r2] = await Promise.all([
        db().from('users').update({ is_active: false }).eq('id', a.userId),
        db().from('users').update({ role_id: outro!.id }).eq('id', b.userId),
      ])
      const erros = [r1.error, r2.error].filter(Boolean)
      expect(erros.length, 'uma das duas é recusada').toBe(1)
      expect(erros[0]!.message).toContain('ultima_admin')
      const { data: cargoAdmin } = await db().from('tenant_roles').select('id')
        .eq('tenant_id', r.tenantId).eq('key', 'NETWORK_ADMIN').single<{ id: string }>()
      const { data: admins } = await db().from('users').select('id')
        .eq('tenant_id', r.tenantId).eq('is_active', true).eq('role_id', cargoAdmin!.id)
      expect(admins?.length, 'a rede segue com uma Admin ativa').toBe(1)
    } finally {
      // A limpeza reativa e devolve o cargo antes de apagar (o gatilho não olha o delete).
      await a.limpar()
      await b.limpar()
      await r.limpar()
    }
  })

  test('a página pública abre sem sessão e diz o que se apaga e o que fica', async ({ page }) => {
    await page.goto('/excluir-conta')
    await expect(page.getByRole('heading', { name: 'Excluir sua conta', level: 1 })).toBeVisible()
    await expect(page.locator('main')).toContainText('20 anos')
    await expect(page.locator('main')).toContainText('5 anos')
    await page.goto('/excluir-conta?feito=1')
    await expect(page.locator('[data-conta-excluida]')).toContainText('Sua conta foi excluída.')
    await page.goto('/privacidade')
    await expect(page.locator('main a[href="/excluir-conta"]')).toBeVisible()
  })
})
