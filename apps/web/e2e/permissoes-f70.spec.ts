import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, sessaoPorEmail, type MembroDeTeste } from './apoio/sessao'
import { chamarAcao, chamarAcaoComFormulario } from './apoio/acao-direta'

/**
 * F70 — Permissões, do levantamento das regras.
 *
 * - C58: o "tudo" da Admin da rede vinha da claim `role` do TOKEN
 *   (`isNetworkAdmin = role === 'NETWORK_ADMIN'`). A Admin rebaixada seguia
 *   com tudo até o token renovar — e qualquer claim que dissesse
 *   NETWORK_ADMIN valia mais que o cargo gravado no banco. Agora o cargo de
 *   sistema é lido do banco (`tenant_roles.key` + `is_system`).
 * - C61: o `/setup` (o primeiro acesso da rede) abria para quem tem unidade
 *   fixa — e as actions recusavam no fim. Vai à unidade dela, com o aviso. Desde
 *   18/11 o setup é só da Admin da rede: quem tem "A rede inteira" sem ser a
 *   Admin vai ao painel da rede, com o mesmo aviso.
 * - C60: Relatórios em "Ver" sem nenhuma aba era aceito (um acesso que não
 *   abre nada), e a matriz se gravava em três passos soltos — agora numa
 *   transação (`salvar_matriz_do_cargo`).
 * - A14 da 13ª: `/<unidade>/financeiro?unidade=<outra>` abria esta unidade,
 *   calado. Agora tira o filtro e avisa.
 * - C62 (H7 = b): quem tem a Equipe em Gerenciar dava um cargo com mais
 *   acesso que o próprio (o Financeiro inteiro, sem tê-lo). Agora a action
 *   recusa e a tela mostra o cargo desligado.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let membro: MembroDeTeste | null = null
let gerente: MembroDeTeste | null = null
let daRede: MembroDeTeste | null = null
let slug = ''

async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`f70perm${marca}`)
  membro = await criarMembro(`f70p${marca}`, {
    tenant: rede.tenantId, rotulo: 'Só vê procedimentos', permissoes: [{ modulo: 'procedures', nivel: 'VIEW' }],
  })
  gerente = await criarMembro(`f70g${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Gerente da unidade',
    permissoes: [{ modulo: 'settings', nivel: 'MANAGE' }, { modulo: 'financial', nivel: 'MANAGE' }],
  })
  // "A rede inteira" (sem unidade) e Configurações em Gerenciar, sem ser a Admin da rede.
  daRede = await criarMembro(`f70r${marca}`, {
    tenant: rede.tenantId, rotulo: 'Configura a rede', permissoes: [{ modulo: 'settings', nivel: 'MANAGE' }],
  })
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
})

test.afterAll(async () => { await daRede?.limpar(); await gerente?.limpar(); await membro?.limpar(); await rede?.limpar() })

test('C58: a claim NETWORK_ADMIN no token não vale mais que o cargo do banco', async ({ browser }) => {
  const b = db()
  const { data: u } = await b.from('users').select('auth_id, email').eq('id', membro!.userId).single<{ auth_id: string; email: string }>()
  // O token passa a dizer "Admin da rede" — o cargo no banco continua o que só vê.
  const { data: au } = await b.auth.admin.getUserById(u!.auth_id)
  const { error } = await b.auth.admin.updateUserById(u!.auth_id, {
    app_metadata: { ...(au.user?.app_metadata ?? {}), role: 'NETWORK_ADMIN' },
  })
  expect(error).toBeNull()
  await sessaoPorEmail(u!.auth_id, u!.email, membro!.estado)

  await como(browser, membro!.estado, p => chamarAcao(p, 'actions/procedures.ts', 'toggleProcedureStatus', '/admin/procedures',
    [rede!.procedureId, false]))
  const { data: proc } = await b.from('procedures').select('is_active').eq('id', rede!.procedureId).single<{ is_active: boolean }>()
  expect(proc!.is_active, 'o procedimento continua ativo: o cargo só vê').toBe(true)
})

test('C61: o /setup de quem tem só uma unidade, com Configurações em Gerenciar, leva à unidade dela, com o aviso', async ({ browser }) => {
  await como(browser, gerente!.estado, async p => {
    const r = await p.request.get('/setup', { maxRedirects: 0 })
    expect([303, 307, 308], 'redireciona').toContain(r.status())
    expect(r.headers().location ?? '').toContain(`/${slug}/dashboard?aviso=setup-da-rede`)
  })
})

// O setup é configuração da rede toda, só da Admin da rede (o Heitor, 18/11:
// "Configuração da rede toda só pela conta admin"): quem tem "A rede inteira"
// e Configurações em Gerenciar, sem ser a Admin, abria o assistente e as
// actions de `actions/setup.ts` recusavam no fim.
test('o /setup de quem tem "A rede inteira" sem ser a Admin da rede leva ao painel da rede, com o aviso', async ({ browser }) => {
  await como(browser, daRede!.estado, async p => {
    const r = await p.request.get('/setup', { maxRedirects: 0 })
    expect([303, 307, 308], 'redireciona').toContain(r.status())
    expect(r.headers().location ?? '').toContain('/admin/dashboard?aviso=setup-da-rede')
  })
})

test('A14: "?unidade=<outra>" no financeiro da unidade tira o filtro e avisa', async ({ browser }) => {
  // A página tem loading.tsx: o redirect sai no streaming (200 e a troca no
  // navegador), não como 307 — confere o que a pessoa vê.
  await como(browser, gerente!.estado, async p => {
    await p.goto(`/${slug}/financeiro?period=month&unidade=outra-unidade-${marca}`)
    await expect(p.getByText('Aqui é o portal desta unidade')).toBeVisible({ timeout: 20_000 })
    expect(p.url()).not.toContain('unidade=outra-unidade')
    expect(p.url()).toContain(`/${slug}/financeiro`)
  })
})

test('C60: Relatórios em "Ver" sem aba é recusado; com aba, a matriz e as abas gravam juntas', async ({ browser }) => {
  const b = db()
  const dona = await criarMembro(`f70d${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  const { data: cargo } = await b.from('tenant_roles')
    .insert({ tenant_id: rede!.tenantId, key: `F70_${marca}`.toUpperCase(), label: `Cargo f70 ${marca}`, is_system: false })
    .select('id').single<{ id: string }>()
  try {
    await como(browser, dona.estado, async p => {
      const salvar = (campos: Record<string, string>) => chamarAcaoComFormulario(p, 'actions/permissions.ts', 'saveRolePermissions',
        '/admin/settings?tab=permissions', [undefined], { roleId: cargo!.id, ...campos })
      const sem = await salvar({ 'level:reports': 'VIEW', 'scope:reports': 'ALL', 'level:procedures': 'VIEW' })
      expect(sem.texto).toContain('Marque ao menos uma aba de Relatórios')
      const { count } = await b.from('role_permissions').select('id', { count: 'exact', head: true }).eq('role_id', cargo!.id)
      expect(count, 'nada se gravou').toBe(0)

      await salvar({ 'level:reports': 'VIEW', 'scope:reports': 'ALL', 'report:vendas': 'on', 'level:procedures': 'VIEW', inbox_caixas: 'minhas' })
      const { data: rel } = await b.from('role_permissions').select('level').eq('role_id', cargo!.id).eq('module', 'reports').single<{ level: string }>()
      expect(rel!.level).toBe('VIEW')
      const { data: abas } = await b.from('role_report_tabs').select('tab').eq('role_id', cargo!.id)
      expect((abas ?? []).map(a => a.tab)).toEqual(['vendas'])
      const { data: papel } = await b.from('tenant_roles').select('inbox_caixas').eq('id', cargo!.id).single<{ inbox_caixas: string }>()
      expect(papel!.inbox_caixas).toBe('minhas')
    })
  } finally {
    await b.from('role_report_tabs').delete().eq('role_id', cargo!.id)
    await b.from('role_permissions').delete().eq('role_id', cargo!.id)
    await b.from('tenant_roles').delete().eq('id', cargo!.id)
    await dona.limpar()
  }
})

// LO-06 (A7 da 43ª): "a próxima navegação ou o recarregar desenham o menu novo". A navegação do Next mantém o
// layout, e o menu ficava o de antes até recarregar. Escrito, não rodado.
test('LO-06: a matriz do cargo muda com a sessão aberta, e a próxima navegação desenha o menu novo, sem recarregar', async ({ browser }) => {
  const b = db()
  const dona = await criarMembro(`f70md${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona do menu', permissoes: [] })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  const quem = await criarMembro(`f70mn${marca}`, {
    tenant: rede!.tenantId, branchId: rede!.branchId, rotulo: 'Agenda e depois relatórios', permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }],
  })
  const aberta = await browser.newContext({ storageState: quem.estado })
  try {
    const p = await aberta.newPage()
    await p.goto(`/${slug}/agenda`)
    const menu = p.locator('aside nav')
    await expect(menu.getByRole('link', { name: 'Dashboard' })).toHaveCount(1)
    await expect(menu.getByRole('link', { name: 'Relatórios' })).toHaveCount(0)
    await p.evaluate(() => { (window as unknown as { semRecarregar?: boolean }).semRecarregar = true })

    await como(browser, dona.estado, async d => {
      const r = await chamarAcaoComFormulario(d, 'actions/permissions.ts', 'saveRolePermissions', '/admin/settings?tab=permissions', [undefined], {
        roleId: quem.roleId, 'level:agenda': 'VIEW', 'scope:agenda': 'ALL', 'level:reports': 'VIEW', 'scope:reports': 'ALL', 'report:vendas': 'on',
      })
      // O retorno da action é a linha `1:` do payload (o resto é a página, que tem "error" nos props do router).
      expect(r.texto).toMatch(/(^|\n)1:\{"success":true\}/)
    })
    const { data: rel } = await b.from('role_permissions').select('level').eq('role_id', quem.roleId).eq('module', 'reports').maybeSingle<{ level: string }>()
    expect(rel?.level, 'o cargo ganhou os Relatórios').toBe('VIEW')

    // A próxima navegação, pelo menu, sem recarregar a página.
    await menu.getByRole('link', { name: 'Dashboard' }).click()
    await expect(p).toHaveURL(new RegExp(`/${slug}/dashboard`))
    await expect(menu.getByRole('link', { name: 'Relatórios' }), 'o menu novo, depois da navegação').toHaveCount(1)
    expect(await p.evaluate(() => (window as unknown as { semRecarregar?: boolean }).semRecarregar), 'sem recarregar').toBe(true)
  } finally {
    await aberta.close()
    await quem.limpar()
    await dona.limpar()
  }
})

test('C62: ninguém dá um cargo com mais acesso que o próprio', async ({ browser }) => {
  const b = db()
  const rh = await criarMembro(`f70rh${marca}`, {
    tenant: rede!.tenantId, rotulo: 'RH', permissoes: [{ modulo: 'team', nivel: 'MANAGE' }],
  })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  const { data: cargo } = await b.from('tenant_roles')
    .insert({ tenant_id: rede!.tenantId, key: `F70FIN_${marca}`.toUpperCase(), label: `Financeiro f70 ${marca}`, is_system: false })
    .select('id').single<{ id: string }>()
  await b.from('role_permissions').insert({ tenant_id: rede!.tenantId, role_id: cargo!.id, module: 'financial', level: 'MANAGE', scope: 'ALL' })
  try {
    const { data: antes } = await b.from('users').select('role_id').eq('id', membro!.userId).single<{ role_id: string }>()
    await como(browser, rh.estado, async p => {
      const r = await chamarAcaoComFormulario(p, 'actions/team.ts', 'updateTeamMember', '/admin/team', [undefined],
        { userId: membro!.userId, roleId: cargo!.id, redirectPath: '/admin/team' })
      expect(r.texto).toContain('tem módulos que você não tem')
    })
    const { data: depois } = await b.from('users').select('role_id').eq('id', membro!.userId).single<{ role_id: string }>()
    expect(depois!.role_id, 'o cargo não mudou').toBe(antes!.role_id)
  } finally {
    await b.from('role_permissions').delete().eq('role_id', cargo!.id)
    await b.from('tenant_roles').delete().eq('id', cargo!.id)
    await rh.limpar()
  }
})

test('C59 (D19): a conta de uma Admin da rede só outra Admin autoriza ao suporte', async ({ browser }) => {
  const b = db()
  const dona = await criarMembro(`f70sa${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  const gerenteDaRede = await criarMembro(`f70sg${marca}`, {
    tenant: rede!.tenantId, rotulo: 'Gerente da rede', permissoes: [{ modulo: 'settings', nivel: 'MANAGE' }],
  })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  try {
    await como(browser, gerenteDaRede.estado, async p => {
      const r = await chamarAcao(p, 'actions/suporte-autorizacao.ts', 'autorizarSuporte', '/admin/settings?tab=suporte',
        [{ userId: dona.userId, horas: 24 }])
      expect(r.texto).toContain('só da Admin da rede')
    })
    const { count } = await b.from('support_grants').select('id', { count: 'exact', head: true }).eq('target_user_id', dona.userId)
    expect(count, 'nenhuma autorização para a conta da Admin').toBe(0)
  } finally {
    await b.from('support_grants').delete().eq('target_user_id', dona.userId)
    await gerenteDaRede.limpar()
    await dona.limpar()
  }
})

test('C67 (H6 = a): desativar a unidade oferece mudar a equipe fixa dela para outra unidade', async ({ browser }) => {
  const b = db()
  const dona = await criarMembro(`f70ua${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  // Duas unidades só deste teste: mover a equipe fixa da unidade da rede
  // levaria junto a gerente que os outros testes usam.
  const { data: fecha } = await b.from('branches')
    .insert({ tenant_id: rede!.tenantId, name: `[e2e] Fecha ${marca}`, slug: `e2e-f70-fecha-${marca}` })
    .select('id').single<{ id: string }>()
  const { data: outra } = await b.from('branches')
    .insert({ tenant_id: rede!.tenantId, name: `[e2e] Segunda ${marca}`, slug: `e2e-f70-seg-${marca}` })
    .select('id').single<{ id: string }>()
  const fixa = await criarMembro(`f70uf${marca}`, {
    tenant: rede!.tenantId, branchId: fecha!.id, rotulo: 'Recepção', permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }],
  })
  try {
    await como(browser, dona.estado, async p => {
      const r = await chamarAcao(p, 'actions/branches.ts', 'moverEquipeDaUnidade', '/admin/settings?tab=unidades',
        [fecha!.id, outra!.id])
      expect(r.status, r.texto.slice(0, 300)).toBe(200)
    })
    const { data: u } = await b.from('users').select('branch_id').eq('id', fixa.userId).single<{ branch_id: string }>()
    expect(u!.branch_id, 'a pessoa fixa passou para a outra unidade').toBe(outra!.id)
  } finally {
    await fixa.limpar()
    await dona.limpar()
    await b.from('branches').delete().in('id', [fecha!.id, outra!.id])
  }
})

// UN-11/UN-12 do catálogo de 24/11: mudar a equipe de unidade pede só a Equipe
// em Gerenciar ("nenhuma ação pede dois", 23/11), e quem atendia na unidade que
// sai passa a atender na de destino — o "Atende" só vale nas unidades da pessoa
// (o Heitor, 23/11), e o resto da lista dela fica. Vai só quem é "só desta
// unidade" (o Heitor, 28/11, à R51: "Só quem tem só ela vai junto; quem tem
// outra fica, e a próxima vira a principal (a proposta)"): a outra unidade da
// pessoa aqui está desativada, então ela vai junto, e a desativada continua dela.
test('mudar a equipe de unidade: a Equipe em Gerenciar basta, e o "Atende" vai junto', async ({ browser }) => {
  const b = db()
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  const { data: fecha } = await b.from('branches')
    .insert({ tenant_id: rede!.tenantId, name: `[e2e] Fecha at ${marca}`, slug: `e2e-f70-fecha-at-${marca}` })
    .select('id').single<{ id: string }>()
  const { data: outra } = await b.from('branches')
    .insert({ tenant_id: rede!.tenantId, name: `[e2e] Destino at ${marca}`, slug: `e2e-f70-dest-at-${marca}` })
    .select('id').single<{ id: string }>()
  const { data: terceira } = await b.from('branches')
    .insert({ tenant_id: rede!.tenantId, name: `[e2e] Terceira at ${marca}`, slug: `e2e-f70-terc-at-${marca}`, is_active: false })
    .select('id').single<{ id: string }>()
  // Só a Equipe em Gerenciar, com "A rede inteira" — sem Configurações.
  const daEquipe = await criarMembro(`f70eq${marca}`, {
    tenant: rede!.tenantId, rotulo: 'Só a Equipe', permissoes: [{ modulo: 'team', nivel: 'MANAGE' }],
  })
  const fixa = await criarMembro(`f70at${marca}`, {
    tenant: rede!.tenantId, branchId: fecha!.id, outrasUnidades: [terceira!.id], rotulo: 'Atende na que fecha',
    permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }], atendeEm: [fecha!.id, terceira!.id],
  })
  try {
    // A prova é o banco: sem Configurações, a página de destino pode levar a
    // pessoa a outra tela depois da action.
    await como(browser, daEquipe.estado, p => chamarAcao(p, 'actions/branches.ts', 'moverEquipeDaUnidade',
      '/admin/settings?tab=unidades', [fecha!.id, outra!.id]))
    const { data: u } = await b.from('users').select('branch_id, outras_unidades, atende_em').eq('id', fixa.userId)
      .single<{ branch_id: string; outras_unidades: string[]; atende_em: string[] | null }>()
    expect(u!.branch_id, 'quem tem só a Equipe em Gerenciar mudou a pessoa de unidade').toBe(outra!.id)
    expect(u!.outras_unidades, 'a desativada continua dela').toEqual([terceira!.id])
    expect([...(u!.atende_em ?? [])].sort(), 'atende na de destino no lugar da que fecha; a outra fica')
      .toEqual([outra!.id, terceira!.id].sort())
  } finally {
    await fixa.limpar()
    await daEquipe.limpar()
    await b.from('branches').delete().in('id', [fecha!.id, outra!.id, terceira!.id])
  }
})

test('C73 (H8): as Importações são de quem é da rede — quem tem unidade fixa não importa', async ({ browser }) => {
  const b = db()
  const fixa = await criarMembro(`f70im${marca}`, {
    tenant: rede!.tenantId, branchId: rede!.branchId, rotulo: 'Recepção que importa', permissoes: [{ modulo: 'clients', nivel: 'MANAGE' }],
  })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  try {
    await como(browser, fixa.estado, p => chamarAcao(p, 'actions/importacao.ts', 'importarContatos', '/admin/settings', [{
      destino: 'clientes', branchId: rede!.branchId, nomeArquivo: `f70-${marca}.csv`,
      mapeamento: ['name', 'phone'], linhas: [['F70 Importada', '48999990070']], oportunidade: null,
    }]))
    const { count } = await b.from('importacoes').select('id', { count: 'exact', head: true }).eq('criada_por', fixa.userId)
    expect(count, 'nenhuma importação começou').toBe(0)
  } finally {
    const { data: imps } = await b.from('importacoes').select('id').eq('criada_por', fixa.userId)
    for (const i of imps ?? []) {
      await b.from('importacao_linhas').delete().eq('importacao_id', i.id)
      await b.from('importacoes').delete().eq('id', i.id)
    }
    await b.from('clients').delete().eq('tenant_id', rede!.tenantId).eq('name', 'F70 Importada')
    await fixa.limpar()
  }
})

test('D9 da 13ª: a pergunta do CNPJ não apaga o Número nem desmarca o Domingo da unidade nova', async ({ browser }) => {
  // Criar a unidade passa por duas idas ao servidor (a pergunta e a resposta), com a lista recarregada: no dev, lento.
  test.setTimeout(150_000)
  const b = db()
  const dona = await criarMembro(`f70nu${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  const nome = `[e2e] Nova f70 ${marca}`
  try {
    await como(browser, dona.estado, async p => {
      await p.goto('/admin/settings?tab=unidades')
      await p.getByRole('button', { name: 'Nova unidade' }).first().click()
      const janela = p.getByRole('dialog', { name: 'Nova unidade' })
      await janela.locator('#br-name').fill(nome)
      await janela.locator('#br-address').fill('Rua das Flores')
      await janela.locator('#br-number').fill('321')
      await janela.getByLabel('Domingo abre').check()
      await janela.getByRole('button', { name: 'Criar unidade' }).click()
      await janela.getByRole('button', { name: 'Criar sem CNPJ' }).click()
      await expect(janela).toBeHidden({ timeout: 60_000 })
    })
    const { data: u } = await b.from('branches').select('address, horario').eq('tenant_id', rede!.tenantId).eq('name', nome)
      .single<{ address: string | null; horario: { dias: Record<string, unknown[]> } | null }>()
    expect(u!.address, 'o Número continua').toBe('Rua das Flores, 321')
    expect((u!.horario?.dias['0'] ?? []).length, 'o Domingo continua aberto').toBeGreaterThan(0)
  } finally {
    await b.from('branches').delete().eq('tenant_id', rede!.tenantId).eq('name', nome)
    await dona.limpar()
  }
})

// A2 da 36ª (o Heitor, 26/11: "isso não é ser intuitivo, é ser explicativo e não isso que eu quero. Ser intuitivo é
// justamente o contrario, ser facil de usar mesmo sem muitas explicações."): o cartão "Cargo novo: começa sem acesso
// nenhum. Dê o nome…" saiu. O "Novo" abre o campo do nome com o "Criar", sem a matriz de outro cargo.
test('A1 da 13ª: Cargos → Novo abre o nome e o Criar, sem a matriz de outro cargo', async ({ browser }) => {
  const b = db()
  const dona = await criarMembro(`f70cn${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  try {
    await como(browser, dona.estado, async p => {
      await p.goto('/admin/settings?tab=permissions')
      await expect(p.getByRole('button', { name: 'Salvar acessos' })).toBeVisible({ timeout: 20_000 })
      await p.getByRole('button', { name: 'Novo' }).click()
      await expect(p.getByRole('textbox', { name: 'Nome do cargo' })).toBeFocused()
      await expect(p.getByRole('button', { name: 'Criar', exact: true })).toBeVisible()
      await expect(p.getByText('Cargo novo: começa sem acesso nenhum')).toHaveCount(0)
      await expect(p.getByRole('button', { name: 'Salvar acessos' })).toBeHidden()
      await p.getByRole('button', { name: 'Cancelar' }).click()
      await expect(p.getByRole('button', { name: 'Salvar acessos' })).toBeVisible()
      // Criado, o painel passa ao cargo novo.
      await p.getByRole('button', { name: 'Novo' }).click()
      await p.getByPlaceholder('Ex.: Agenda e caixa').fill(`Novo f70 ${marca}`)
      await p.getByRole('button', { name: 'Criar', exact: true }).click()
      await expect(p.getByText(`Novo f70 ${marca}`).first()).toBeVisible({ timeout: 20_000 })
      await expect(p.getByText('Cargo novo: começa sem acesso nenhum')).toBeHidden()
      await expect(p.getByRole('heading', { name: new RegExp(`O que Novo f70 ${marca} acessa`) })).toBeVisible()
    })
  } finally {
    await b.from('tenant_roles').delete().eq('tenant_id', rede!.tenantId).eq('label', `Novo f70 ${marca}`)
    await dona.limpar()
  }
})

// D5 da 27ª (princípio 3): no Instituto Helicônia, o "Comercial" foi criado logo ao abrir a aba com um cargo
// escolhido no endereço, o painel seguiu no cargo de antes, e os níveis clicados foram para ele (o Comercial ficou
// vazio). O cargo novo abre no editor, e o que se clica grava NELE.
test('D5 da 27ª: criado o cargo, o editor abre nele e o nível clicado grava no cargo novo, não no de antes', async ({ browser }) => {
  const b = db()
  const dona = await criarMembro(`f70d5${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  const antes = `${PREFIXO} Antes d5 ${marca}`
  const novo = `${PREFIXO} Comercial d5 ${marca}`
  const { data: cargoAntes } = await b.from('tenant_roles')
    .insert({ tenant_id: rede!.tenantId, key: `E2E_D5_${marca}`.toUpperCase(), label: antes }).select('id').single<{ id: string }>()
  try {
    await como(browser, dona.estado, async p => {
      // O cargo de antes escolhido no endereço, e o criar como a primeira ação da tela.
      await p.goto(`/admin/settings?tab=permissions&cargo=${cargoAntes!.id}`)
      await expect(p.getByRole('heading', { name: `O que ${antes} acessa` })).toBeVisible({ timeout: 20_000 })
      await p.getByRole('button', { name: 'Novo' }).click()
      await p.getByPlaceholder('Ex.: Agenda e caixa').fill(novo)
      await p.getByRole('button', { name: 'Criar', exact: true }).click()
      await expect(p.getByRole('heading', { name: `O que ${novo} acessa` })).toBeVisible({ timeout: 20_000 })
      // A tela de volta do servidor não devolve o painel ao cargo de antes.
      await p.waitForLoadState('networkidle')
      await expect(p.getByRole('heading', { name: `O que ${novo} acessa` })).toBeVisible()
      await p.locator('[data-modulo="crm"]').getByRole('button', { name: 'Gerenciar', exact: true }).click()
      await p.getByRole('button', { name: 'Salvar acessos' }).click()
      await expect(p.getByText(`Cargo “${novo}” salvo.`)).toBeVisible({ timeout: 20_000 })
    })
    const { data: criado } = await b.from('tenant_roles').select('id').eq('tenant_id', rede!.tenantId).eq('label', novo).single<{ id: string }>()
    const nivel = async (role: string) => (await b.from('role_permissions').select('level')
      .eq('role_id', role).eq('module', 'crm').maybeSingle<{ level: string }>()).data?.level ?? 'NONE'
    expect(await nivel(criado!.id), 'o CRM em Gerenciar foi para o cargo novo').toBe('MANAGE')
    expect(await nivel(cargoAntes!.id), 'o cargo de antes não mudou').toBe('NONE')
  } finally {
    await b.from('tenant_roles').delete().eq('tenant_id', rede!.tenantId).in('label', [antes, novo])
    await dona.limpar()
  }
})

// D2 da 48ª (REGRESSÃO da D5 da 27ª e da A10 da 31ª; princípios 3 e 7): no Estúdio Bergamota, criado o
// "Comercial com agenda", a agenda, os clientes e o CRM em Gerenciar foram para o "Financeiro". As duas de cima
// não pegavam porque, aqui, a resposta do criar chega antes de qualquer outra mudança do endereço; lá, o roteador
// reescreveu `?cargo=` com o endereço de antes do pedido, e a tela seguiu essa volta. O endereço volta sozinho
// para o cargo de antes: o editor fica no novo, e o nível clicado grava nele.
test('D2 da 48ª: criado o cargo, o endereço que volta sozinho para o cargo de antes não tira o editor do novo', async ({ browser }) => {
  const b = db()
  const dona = await criarMembro(`f70d2${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  const antes = `${PREFIXO} Antes d2 ${marca}`
  const novo = `${PREFIXO} Comercial d2 ${marca}`
  const { data: cargoAntes } = await b.from('tenant_roles')
    .insert({ tenant_id: rede!.tenantId, key: `E2E_D2_${marca}`.toUpperCase(), label: antes }).select('id').single<{ id: string }>()
  try {
    await como(browser, dona.estado, async p => {
      await p.goto(`/admin/settings?tab=permissions&cargo=${cargoAntes!.id}`)
      await expect(p.getByRole('heading', { name: `O que ${antes} acessa` })).toBeVisible({ timeout: 20_000 })
      await p.getByRole('button', { name: 'Novo' }).click()
      await p.getByPlaceholder('Ex.: Agenda e caixa').fill(novo)
      await p.getByRole('button', { name: 'Criar', exact: true }).click()
      await expect(p.getByRole('heading', { name: `O que ${novo} acessa` })).toBeVisible({ timeout: 20_000 })
      await p.waitForLoadState('networkidle')
      // O roteador devolve o endereço de antes do pedido (o `replaceState` do Next leva a mudança à tela).
      await p.evaluate(id => {
        const u = new URL(window.location.href)
        u.searchParams.set('cargo', id)
        window.history.replaceState(window.history.state, '', u.toString())
      }, cargoAntes!.id)
      await p.waitForLoadState('networkidle')
      await expect(p.getByRole('heading', { name: `O que ${novo} acessa` }), 'o editor segue no cargo novo').toBeVisible()
      for (const modulo of ['agenda', 'clients', 'crm']) {
        await p.locator(`[data-modulo="${modulo}"]`).getByRole('button', { name: 'Gerenciar', exact: true }).click()
      }
      await p.getByRole('button', { name: 'Salvar acessos' }).click()
      await expect(p.getByText(`Cargo “${novo}” salvo.`)).toBeVisible({ timeout: 20_000 })
    })
    const { data: criado } = await b.from('tenant_roles').select('id').eq('tenant_id', rede!.tenantId).eq('label', novo).single<{ id: string }>()
    const nivel = async (role: string, modulo: string) => (await b.from('role_permissions').select('level')
      .eq('role_id', role).eq('module', modulo).maybeSingle<{ level: string }>()).data?.level ?? 'NONE'
    for (const modulo of ['agenda', 'clients', 'crm']) {
      expect(await nivel(criado!.id, modulo), `${modulo} em Gerenciar foi para o cargo novo`).toBe('MANAGE')
      expect(await nivel(cargoAntes!.id, modulo), `${modulo}: o cargo de antes não mudou`).toBe('NONE')
    }
  } finally {
    await b.from('tenant_roles').delete().eq('tenant_id', rede!.tenantId).in('label', [antes, novo])
    await dona.limpar()
  }
})

// A10 da 31ª (princípio 7): no banco (25/11), duplicado e renomeado o "Comercial", os níveis foram para o
// "Financeiro" — o primeiro editável. Criar dois seguidos, duplicar e renomear: o editor fica no último criado.
test('criar dois seguidos e duplicar com renomear — o editor fica no cargo novo, e o nível grava nele', async ({ browser }) => {
  const b = db()
  const dona = await criarMembro(`f70a10${marca}`, { tenant: rede!.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  const primeiro = `${PREFIXO} A10 um ${marca}`
  const segundo = `${PREFIXO} A10 dois ${marca}`
  const renomeado = `${PREFIXO} A10 copia ${marca}`
  const nivel = async (label: string) => {
    const { data: r } = await b.from('tenant_roles').select('id').eq('tenant_id', rede!.tenantId).eq('label', label).single<{ id: string }>()
    return (await b.from('role_permissions').select('level').eq('role_id', r!.id).eq('module', 'crm').maybeSingle<{ level: string }>()).data?.level ?? 'NONE'
  }
  try {
    await como(browser, dona.estado, async p => {
      await p.goto('/admin/settings?tab=permissions')
      for (const nome of [primeiro, segundo]) {
        await p.getByRole('button', { name: 'Novo' }).click()
        await p.getByPlaceholder('Ex.: Agenda e caixa').fill(nome)
        await p.getByRole('button', { name: 'Criar', exact: true }).click()
        await expect(p.getByRole('heading', { name: `O que ${nome} acessa` })).toBeVisible({ timeout: 20_000 })
      }
      await p.waitForLoadState('networkidle')
      await expect(p.getByRole('heading', { name: `O que ${segundo} acessa` }), 'o editor segue no último criado').toBeVisible()
      await p.locator('[data-modulo="crm"]').getByRole('button', { name: 'Gerenciar', exact: true }).click()
      await p.getByRole('button', { name: 'Salvar acessos' }).click()
      await expect(p.getByText(`Cargo “${segundo}” salvo.`)).toBeVisible({ timeout: 20_000 })

      // Duplicar o segundo e renomear a cópia: o editor abre na cópia e fica nela.
      await p.getByRole('button', { name: `Duplicar o cargo ${segundo}` }).click()
      const copia = `Cópia de ${segundo}`
      await expect(p.getByRole('heading', { name: `O que ${copia} acessa` })).toBeVisible({ timeout: 20_000 })
      await p.locator('[data-cargo]', { hasText: copia }).getByTitle('Renomear').click()
      await p.getByLabel('Nome do cargo').fill(renomeado)
      await p.getByTitle('Salvar').click()
      await p.waitForLoadState('networkidle')
      await expect(p.getByRole('heading', { name: `O que ${renomeado} acessa` }), 'o editor segue na cópia renomeada').toBeVisible({ timeout: 20_000 })
      await p.locator('[data-modulo="crm"]').getByRole('button', { name: 'Ver', exact: true }).click()
      await p.getByRole('button', { name: 'Salvar acessos' }).click()
      await expect(p.getByText(`Cargo “${renomeado}” salvo.`)).toBeVisible({ timeout: 20_000 })
    })
    expect(await nivel(primeiro), 'o primeiro criado não recebeu o que era do segundo').toBe('NONE')
    expect(await nivel(segundo), 'o segundo ficou com o CRM em Gerenciar').toBe('MANAGE')
    expect(await nivel(renomeado), 'a cópia renomeada ficou com o CRM em Ver').toBe('VIEW')
  } finally {
    await b.from('tenant_roles').delete().eq('tenant_id', rede!.tenantId).in('label', [primeiro, segundo, renomeado, `Cópia de ${segundo}`])
    await dona.limpar()
  }
})

test('A2 da 13ª: Configurações → Geral, para quem tem só uma unidade, é texto — sem campo que parece editável', async ({ browser }) => {
  await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede!.tenantId)
  // A gerente (unidade fixa, Configurações em Gerenciar) lê os dados da clínica: não os edita (H7).
  await como(browser, gerente!.estado, async p => {
    await p.goto(`/${slug}/settings?tab=general`)
    await expect(p.locator('[data-geral-so-leitura]')).toBeVisible({ timeout: 20_000 })
    await expect(p.locator('input[name="name"]')).toHaveCount(0)
  })
})

// A linha da Equipe não diz mais que dá um cargo "mais poderoso que o próprio" (H7/F70), nem a
// de Cargos que se pode "conceder a si mesmo" qualquer acesso (Cargos é só da Admin da rede,
// o Heitor, 18/11); e "O que essa pessoa vai ver" diz que "Na rede" é de quem tem “A rede
// inteira”, e que ali ela só vê (princípio 3). Numa rede [e2e] própria.
test.describe('a tela de Cargos diz a regra de agora: a Equipe não dá cargo acima do próprio, e Cargos é só da Admin da rede', () => {
  let rede: OutraRede | null = null
  let admin: MembroDeTeste | null = null
  let cargoId = ''
  const NOME = `${PREFIXO} Equipe e marketing ${marca}`

  async function como<T>(browser: Browser, estado: string, fn: (p: Page) => Promise<T>) {
    const ctx = await browser.newContext({ storageState: estado, viewport: { width: 1440, height: 900 } })
    try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
  }

  test.beforeAll(async () => {
    test.setTimeout(180_000)
    rede = await criarOutraRede(`crg${marca}`)
    expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
    admin = await criarMembro(`crga${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Admin', permissoes: [] })
    const { data: cargo, error } = await db().from('tenant_roles')
      .insert({ tenant_id: rede.tenantId, key: `E2E_CRG_${marca}`.toUpperCase(), label: NOME }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    cargoId = cargo!.id
    expect((await db().from('role_permissions').insert([
      { module: 'team', level: 'MANAGE' }, { module: 'roles', level: 'MANAGE' }, { module: 'marketing', level: 'MANAGE' },
      { module: 'automations', level: 'MANAGE' }, { module: 'agenda', level: 'VIEW' },
    ].map(x => ({ tenant_id: rede!.tenantId, role_id: cargoId, scope: 'ALL', ...x })))).error).toBeNull()
  })

  test.afterAll(async () => {
    await admin?.limpar()
    if (cargoId) {
      await db().from('role_permissions').delete().eq('role_id', cargoId)
      await db().from('tenant_roles').delete().eq('id', cargoId)
    }
    await rede?.limpar()
  })

  test('as linhas da Equipe e de Cargos e o resumo "Na rede" dizem a regra de agora', async ({ browser }) => {
    await como(browser, admin!.estado, async p => {
      await p.goto('/admin/settings?tab=permissions')
      await p.getByText(NOME).first().click()
      await expect(p.getByRole('heading', { name: new RegExp(`Equipe e marketing ${marca}`) })).toBeVisible()

      // As linhas da Equipe e de Cargos.
      await expect(p.getByText(/mais poderoso que o próprio/)).toHaveCount(0)
      await expect(p.getByText(/conceder a si mesmo/)).toHaveCount(0)
      // O que o nível libera mora na dica ao lado do nome (2026-11-16).
      await p.locator('[data-modulo="team"]').getByRole('button', { name: 'Sobre: Equipe' }).hover()
      await expect(p.getByText(/não passe do próprio/)).toBeVisible()
      await p.locator('[data-modulo="roles"]').getByRole('button', { name: 'Sobre: Cargos e permissões' }).hover()
      await expect(p.getByText(/criar um cargo e mudar o que ele acessa é só da Admin/)).toBeVisible()

      // O resumo "Na rede".
      await expect(p.locator('[data-resumo-na-rede]')).toContainText('Notificações')
      const nota = p.locator('[data-resumo-da-rede]')
      await expect(nota).toContainText('“A rede inteira”')
      await expect(nota).toContainText('só da Admin da rede')
    })
  })
})
