import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao, chamarAcaoComFormulario } from './apoio/acao-direta'

/**
 * D2 da simulação de 2026-10-29: a dona da clínica (Admin da rede) não
 * conseguia se marcar como quem atende. No editor dela o Cargo não tinha
 * "Admin da rede" e vinha com o primeiro cargo da lista selecionado — salvar o
 * "Atende clientes" a rebaixaria —, e `updateTeamMember` recusava o cargo de
 * sistema. Ela não aparecia na agenda, e a avaliação que fez ficou no nome de
 * outra profissional (histórico, comissão, relatórios).
 *
 * Agora: o cargo de sistema dela aparece travado, o "atende" e o horário se
 * gravam sem tocar no cargo, o cargo de Admin da rede não se troca pela
 * Equipe, a última Admin ativa não se desativa, e a Equipe da UNIDADE lista
 * quem é da rede e atende ali (A5/A7), sem deixar a unidade editá-la.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let slug = ''
let dona: MembroDeTeste | null = null
let socia: MembroDeTeste | null = null
let gerenteDaUnidade: MembroDeTeste | null = null
const nomeDaDona = `${PREFIXO} Dona dad${marca}`
const nomeDaGerente = `${PREFIXO} Gerente dag${marca}`

async function como(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

/** Os nomes de quem o agendar da equipe oferece na unidade. */
async function quemAtendeNa(p: Page, branchId: string): Promise<string[]> {
  const r = await chamarAcao(p, 'actions/appointments.ts', 'dadosParaAgendar', '/admin/agenda', [branchId])
  expect(r.status, r.texto.slice(0, 200)).toBe(200)
  const lista = /"professionals":([\s\S]*?)"rooms"/.exec(r.texto)?.[1] ?? ''
  expect(lista, `a resposta traz a lista: ${r.texto.slice(0, 400)}`).not.toBe('')
  return [...lista.matchAll(/"name":"([^"]+)"/g)].map(m => m[1]!)
}

const membro = async (id: string) =>
  (await db().from('users').select('role_id, branch_id, provides_services, is_active').eq('id', id).single()).data

test.beforeAll(async () => {
  rede = await criarOutraRede(`da${marca}`)
  // O portal da rede manda ao /setup a rede sem onboarding.
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug

  dona = await criarMembro(`dad${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  socia = await criarMembro(`das${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Socia', permissoes: [] })
  gerenteDaUnidade = await criarMembro(`dag${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Gerente',
    permissoes: [{ modulo: 'team', nivel: 'MANAGE' }, { modulo: 'agenda', nivel: 'MANAGE' }],
  })
})

test.afterAll(async () => {
  for (const m of [dona, socia, gerenteDaUnidade]) {
    if (m) await db().from('domain_events').delete().eq('entidade_id', m.userId)
  }
  await gerenteDaUnidade?.limpar()
  await socia?.limpar()
  await dona?.limpar()
  await rede?.limpar()
})

test('a dona marca "Atende clientes" pela Equipe, continua Admin da rede e entra na agenda da unidade', async ({ browser }) => {
  await como(browser, dona!.estado, async p => {
    await p.goto('/admin/team')
    await p.getByTitle(`Editar ${nomeDaDona}`).click()
    const modal = p.getByRole('dialog')
    // O cargo dela aparece — travado —, e não o primeiro cargo da lista.
    const cargo = modal.locator(`#tme-role-${dona!.userId}`)
    await expect(cargo).toHaveValue(dona!.roleId)
    await expect(cargo).toBeDisabled()
    await modal.getByLabel(/Atende clientes/).check()
    await modal.getByRole('button', { name: 'Salvar' }).click()
    await expect(modal).toHaveCount(0)
  })

  await expect.poll(async () => (await membro(dona!.userId))?.provides_services, { message: 'gravou o "atende"' }).toBe(true)
  const depois = await membro(dona!.userId)
  expect(depois?.role_id, 'continua Admin da rede').toBe(dona!.roleId)
  expect(depois?.branch_id, 'continua da rede').toBeNull()

  await como(browser, dona!.estado, async p => {
    expect(await quemAtendeNa(p, rede!.branchId), 'pode ser escolhida no agendar').toContain(nomeDaDona)
    await p.goto(`/${slug}/agenda`)
    await expect(p.getByText(nomeDaDona).first()).toBeVisible()
  })
})

// Revisto pelo Heitor (2026-10-29): o cargo de Admin da rede passou a se dar e
// a se tirar pela Equipe — só por outra Admin (o bloco do fim). A própria
// Admin continua sem mudar o próprio cargo.
test('a Admin da rede não muda o próprio cargo pela Equipe', async ({ browser }) => {
  await como(browser, dona!.estado, async p => {
    const r = await chamarAcaoComFormulario(p, 'actions/team.ts', 'updateTeamMember', '/admin/team', [undefined], {
      userId: dona!.userId, roleId: gerenteDaUnidade!.roleId, scope: 'network', redirectPath: '/admin/team',
    })
    expect(r.texto, 'a action recusa').toMatch(/próprio cargo de Admin da rede: peça/)
  })
  expect((await membro(dona!.userId))?.role_id, 'nada mudou').toBe(dona!.roleId)
})

test('a Equipe da unidade lista quem é da rede e atende ali, sem deixar a unidade editá-la', async ({ browser }) => {
  // Independe da ordem: a dona atende.
  expect((await db().from('users').update({ provides_services: true }).eq('id', dona!.userId)).error).toBeNull()
  await como(browser, gerenteDaUnidade!.estado, async p => {
    await p.goto(`/${slug}/team`)
    const linha = p.getByRole('row', { name: new RegExp(nomeDaDona.replace(/[[\]]/g, '\\$&')) })
    await expect(linha).toBeVisible()
    // Uma unidade só: o "Da rede" é o nome da rede (PO2).
    const { data: aRede } = await db().from('tenants').select('name').eq('id', rede!.tenantId).single<{ name: string }>()
    await expect(linha).toContainText(aRede!.name)
    await expect(linha).toContainText('Atende')
    await expect(linha.getByTitle(/^Editar /), 'a unidade não edita quem é da rede').toHaveCount(0)
    await expect(linha.getByTitle('Desativar membro')).toHaveCount(0)
    // Controle: a própria gerente, da unidade, tem o lápis.
    await expect(p.getByTitle(`Editar ${nomeDaGerente}`)).toBeVisible()
    // A sócia (da rede, não atende) não entra na lista da unidade.
    await expect(p.getByText(`${PREFIXO} Socia das${marca}`)).toHaveCount(0)
    // A12 da 6ª simulação: a lista recortada diz o recorte (a Carol via 3 de 7, sem saber por quê).
    const { data: unidade } = await db().from('branches').select('name').eq('id', rede!.branchId).single<{ name: string }>()
    // O recorte mora na dica do título (2026-11-16).
    await p.getByRole('button', { name: 'Sobre a equipe da unidade' }).hover()
    await expect(p.locator('[data-recorte-da-equipe]')).toContainText(`Equipe da unidade ${unidade!.name}`)
    await expect(p.locator('[data-recorte-da-equipe]')).toContainText('atende aqui')
    // A13: "Adicionar membro" diz em que unidade a pessoa entra.
    await p.getByRole('button', { name: 'Adicionar membro' }).click()
    await expect(p.getByRole('dialog', { name: 'Novo membro' })).toContainText(`Entra na unidade ${unidade!.name}`)
  })
})

test('a última Admin da rede ativa não se desativa', async ({ browser }) => {
  await como(browser, dona!.estado, async p => {
    // Controle: com duas admins, uma desativa a outra.
    const r1 = await chamarAcao(p, 'actions/team.ts', 'deactivateTeamMember', '/admin/team', [socia!.userId, '/admin/team'])
    expect(r1.status, r1.texto.slice(0, 200)).toBe(200)
  })
  await expect.poll(async () => (await membro(socia!.userId))?.is_active).toBe(false)

  // A gerente da rede (equipe MANAGE) tenta desativar a única que sobrou.
  const gestora = await criarMembro(`dar${marca}`, {
    tenant: rede!.tenantId, rotulo: 'Gestora', permissoes: [{ modulo: 'team', nivel: 'MANAGE' }],
  })
  try {
    await como(browser, gestora.estado, async p => {
      const r = await chamarAcao(p, 'actions/team.ts', 'deactivateTeamMember', '/admin/team', [dona!.userId, '/admin/team'])
      expect(r.texto, 'a action diz por quê').toMatch(/única Admin da rede ativa: a rede/)
    })
    expect((await membro(dona!.userId))?.is_active, 'a última admin segue ativa').toBe(true)
  } finally {
    await db().from('domain_events').delete().eq('entidade_id', gestora.userId)
    await gestora.limpar()
  }
})

/**
 * Revisão do Heitor (2026-10-29) das decisões (1) e (3) do D2:
 * - "Somente um admin pode promover alguém a admin": quem TEM o cargo de
 *   sistema Admin da rede dá esse cargo a outro membro (uma sócia). Ninguém
 *   mais — nem quem tem a Equipe em Gerenciar.
 * - "Somente admin pode alterar admin": cargo, "atende", horário, comissão e
 *   desativação de uma Admin da rede só por outra Admin da rede (ou por ela
 *   mesma, no que já pode). A gerente da rede deixa de poder.
 */
test.describe.serial('só a Admin da rede mexe na Admin da rede', () => {
  let gestora: MembroDeTeste | null = null
  let colega: MembroDeTeste | null = null
  const ARQ = 'actions/team.ts'

  test.beforeAll(async () => {
    // A gerente da rede: Equipe e Financeiro em Gerenciar, abrangência de rede.
    gestora = await criarMembro(`dag2${marca}`, {
      tenant: rede!.tenantId, rotulo: 'Gestora',
      permissoes: [{ modulo: 'team', nivel: 'MANAGE' }, { modulo: 'financial', nivel: 'MANAGE' }],
    })
    colega = await criarMembro(`dac${marca}`, {
      tenant: rede!.tenantId, rotulo: 'Colega', permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }],
    })
    // Independe da ordem: a sócia ativa.
    expect((await db().from('users').update({ is_active: true }).eq('id', socia!.userId)).error).toBeNull()
  })
  test.afterAll(async () => {
    await db().from('commission_rules').delete().eq('tenant_id', rede!.tenantId)
    for (const m of [gestora, colega]) if (m) await db().from('domain_events').delete().eq('entidade_id', m.userId)
    await colega?.limpar()
    await gestora?.limpar()
  })

  test('quem tem a Equipe em Gerenciar não promove ninguém a Admin; a Admin promove', async ({ browser }) => {
    await como(browser, gestora!.estado, async p => {
      await p.goto('/admin/team')
      await p.getByTitle(`Editar ${PREFIXO} Colega dac${marca}`).click()
      const opcoes = p.getByRole('dialog').locator(`#tme-role-${colega!.userId} option`)
      await expect(opcoes.first()).toBeAttached()
      expect(await opcoes.allTextContents(), 'a gerente não vê o cargo de Admin').not.toContain('Admin da rede')
      const r = await chamarAcaoComFormulario(p, ARQ, 'updateTeamMember', '/admin/team', [undefined], {
        userId: colega!.userId, roleId: dona!.roleId, scope: 'network', redirectPath: '/admin/team',
      })
      expect(r.texto, 'a action recusa').toMatch(/Só quem é Admin da rede (dá|altera)/)
    })
    expect((await membro(colega!.userId))?.role_id, 'a colega segue no cargo dela').toBe(colega!.roleId)

    // Controle: a Admin vê o cargo e promove (a abrangência é a rede).
    await como(browser, dona!.estado, async p => {
      await p.goto('/admin/team')
      await p.getByTitle(`Editar ${PREFIXO} Colega dac${marca}`).click()
      const opcoes = p.getByRole('dialog').locator(`#tme-role-${colega!.userId} option`)
      await expect(opcoes.first()).toBeAttached()
      expect(await opcoes.allTextContents()).toContain('Admin da rede') // o Heitor, 17/12: "Admin da rede" também com uma unidade
      const r = await chamarAcaoComFormulario(p, ARQ, 'updateTeamMember', '/admin/team', [undefined], {
        userId: colega!.userId, roleId: dona!.roleId, scope: 'branch', branchId: rede!.branchId, redirectPath: '/admin/team',
      })
      expect(r.texto).toContain('"success":true')
    })
    const promovida = await membro(colega!.userId)
    expect(promovida?.role_id, 'promovida a Admin').toBe(dona!.roleId)
    expect(promovida?.branch_id, 'a Admin é da rede, peça o formulário o que pedir').toBeNull()
  })

  test('quem tem a Equipe em Gerenciar não altera a Admin: nem "atende", nem comissão, nem desativa', async ({ browser }) => {
    await como(browser, gestora!.estado, async p => {
      await p.goto('/admin/team')
      const linha = p.getByRole('row', { name: new RegExp(`Socia das${marca}`) })
      await expect(linha).toBeVisible()
      await expect(linha.getByTitle(/^Editar /), 'sem o lápis na Admin').toHaveCount(0)
      await expect(linha.getByTitle('Desativar membro'), 'sem desativar a Admin').toHaveCount(0)

      const r = await chamarAcaoComFormulario(p, ARQ, 'updateTeamMember', '/admin/team', [undefined], {
        userId: socia!.userId, roleId: socia!.roleId, scope: 'network', providesServices: 'on', redirectPath: '/admin/team',
      })
      expect(r.texto, '"atende"').toMatch(/Só quem é Admin da rede (dá|altera)/)
      const d = await chamarAcao(p, ARQ, 'deactivateTeamMember', '/admin/team', [socia!.userId, '/admin/team'])
      expect(d.texto, 'desativar').toMatch(/Só quem é Admin da rede (dá|altera)/)
      const c = await chamarAcao(p, 'actions/comissoes.ts', 'salvarRegrasDoProfissional', '/admin/team',
        [socia!.userId, { padrao: { tipo: 'PERCENTAGE', valor: 40 }, excecoes: [] }])
      expect(c.texto, 'comissão').toMatch(/Só quem é Admin da rede (dá|altera)/)
    })
    const s = await membro(socia!.userId)
    expect(s?.provides_services, 'o "atende" não mudou').toBe(false)
    expect(s?.is_active, 'segue ativa').toBe(true)
    expect((await db().from('commission_rules').select('id').eq('professional_id', socia!.userId)).data, 'sem comissão').toEqual([])

    // Controle: outra Admin altera.
    await como(browser, dona!.estado, async p => {
      await p.goto('/admin/team')
      const r = await chamarAcaoComFormulario(p, ARQ, 'updateTeamMember', '/admin/team', [undefined], {
        userId: socia!.userId, roleId: socia!.roleId, scope: 'network', providesServices: 'on', redirectPath: '/admin/team',
      })
      expect(r.texto).toContain('"success":true')
      const c = await chamarAcao(p, 'actions/comissoes.ts', 'salvarRegrasDoProfissional', '/admin/team',
        [socia!.userId, { padrao: { tipo: 'PERCENTAGE', valor: 40 }, excecoes: [] }])
      expect(c.texto).toContain('"ok":true')
    })
    expect((await membro(socia!.userId))?.provides_services, 'controle: a Admin marcou').toBe(true)
  })

  test('uma Admin rebaixa outra (que não é a última), confirmando antes (A10); a si mesma, não', async ({ browser }) => {
    const nomeDaColega = `${PREFIXO} Colega dac${marca}`
    await como(browser, dona!.estado, async p => {
      await p.goto('/admin/team')
      // A10 da 6ª simulação: rebaixar a Marta (dona) não perguntava nada. Avisa
      // e confirma (princípio 2: a clínica decide; no máximo, avisar).
      await p.getByTitle(`Editar ${nomeDaColega}`).click()
      const modal = p.getByRole('dialog')
      await modal.locator(`#tme-role-${colega!.userId}`).selectOption(colega!.roleId)
      await modal.getByRole('button', { name: 'Salvar', exact: true }).click()
      const pergunta = modal.locator('[data-rebaixar-admin]')
      await expect(pergunta).toContainText(`${nomeDaColega} é Admin`)
      await expect(pergunta).toContainText('deixa de ter acesso total')
      expect((await membro(colega!.userId))?.role_id, 'perguntar não troca o cargo').toBe(dona!.roleId)

      // Pela action direta, sem a confirmação, também só pergunta.
      const r = await chamarAcaoComFormulario(p, ARQ, 'updateTeamMember', '/admin/team', [undefined], {
        userId: colega!.userId, roleId: colega!.roleId, scope: 'network', redirectPath: '/admin/team',
      })
      expect(r.texto, 'sem confirmar, pergunta').toContain('deixa de ter acesso total')
      expect((await membro(colega!.userId))?.role_id).toBe(dona!.roleId)

      await pergunta.getByRole('button', { name: 'Trocar o cargo mesmo assim' }).click()
      await expect(modal).toBeHidden({ timeout: 15_000 })
      const eu = await chamarAcaoComFormulario(p, ARQ, 'updateTeamMember', '/admin/team', [undefined], {
        userId: dona!.userId, roleId: gerenteDaUnidade!.roleId, scope: 'network', redirectPath: '/admin/team',
      })
      expect(eu.texto, 'a si mesma não').toMatch(/próprio cargo de Admin da rede: peça/)
    })
    expect((await membro(colega!.userId))?.role_id, 'a colega voltou ao cargo dela').toBe(colega!.roleId)
    expect((await membro(dona!.userId))?.role_id, 'a dona segue Admin').toBe(dona!.roleId)
  })
})

/**
 * eq-01 (revisão do Heitor, 2026-11-02: "oferecer no cadastro; o caminho em
 * dois passos não protege nada"): a Admin só promovia pela EDIÇÃO — cadastrava
 * a sócia como Gerente e depois a editava para Admin. O "Adicionar membro"
 * oferece o cargo de Admin a quem é Admin, e a Admin nasce da clínica toda.
 * Quem gere a equipe sem ser Admin não o vê (o servidor já recusava).
 */
test('eq-01: a Admin cadastra a sócia já como Admin, sem unidade fixa; o gestor da equipe não vê o cargo', async ({ browser }) => {
  const email = `e2e-socia-eq01-${marca}@bellaris.invalid`
  const gestor = await criarMembro(`dae${marca}`, { tenant: rede!.tenantId, rotulo: 'Gestor', permissoes: [{ modulo: 'team', nivel: 'MANAGE' }] })
  try {
    await como(browser, gestor.estado, async p => {
      await p.goto('/admin/team')
      await p.getByRole('button', { name: 'Adicionar membro' }).click()
      const opcoes = await p.locator('#tm-role option').allTextContents()
      expect(opcoes.some(o => /^Admin/.test(o)), opcoes.join(' | ')).toBe(false)
    })
    await como(browser, dona!.estado, async p => {
      await p.goto('/admin/team')
      await p.getByRole('button', { name: 'Adicionar membro' }).click()
      const janela = p.getByRole('dialog', { name: 'Novo membro da equipe' })
      await janela.locator('#tm-name').fill(`${PREFIXO} Sócia nova ${marca}`)
      await janela.locator('#tm-email').fill(email)
      await janela.locator('#tm-role').selectOption({ value: dona!.roleId })
      // A Admin é da clínica toda: a abrangência não se pergunta.
      await expect(janela.locator('#tm-branch')).toHaveCount(0)
      // O porquê mora na dica do Cargo (2026-11-16).
      await janela.getByRole('button', { name: 'Sobre a escolha do acesso' }).hover()
      await expect(janela.getByText(/Admin da rede tem acesso à rede toda/)).toBeVisible()
      await janela.locator('#tm-password').fill('Senha-forte-123')
      await janela.getByRole('button', { name: 'Criar membro' }).click()
      await expect(janela).toBeHidden({ timeout: 20_000 })
    })
    const { data: nova } = await db().from('users').select('role_id, branch_id').eq('email', email).single()
    expect(nova).toEqual({ role_id: dona!.roleId, branch_id: null })
  } finally {
    const { data: u } = await db().from('users').select('id, auth_id').eq('email', email).maybeSingle()
    if (u) {
      await db().from('domain_events').delete().eq('entidade_id', u.id)
      await db().from('users').delete().eq('id', u.id)
      if (u.auth_id) await db().auth.admin.deleteUser(u.auth_id as string)
    }
    await gestor.limpar()
  }
})
