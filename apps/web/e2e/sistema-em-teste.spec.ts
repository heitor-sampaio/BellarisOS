import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { chamarAcao } from './apoio/acao-direta'
import { adiarRede, apagarRedeDeTeste, limpezaAdiada } from './apoio/limpeza-adiada'

/**
 * O acompanhamento das redes em teste grátis, no sistema (o Heitor, 02/12/2026:
 * "uma espécie de CRM pra saber exatamente quem entrou em periodo de testes,
 * quanto tempo está no periodo de testes, quando foi o ultimo login, se criou
 * uma unidade… e fazer um followup nesse cliente se necessário").
 *
 * - a tela "Em teste" mostra a rede no teste: o dia e o total, o último
 *   acesso, as unidades e quem criou a rede;
 * - o ADMIN anota (a nota e o próximo contato), fica no banco e na auditoria
 *   da plataforma, e a linha diz "Hoje";
 * - o GERENTE vê as anotações com o formulário travado; nem ele nem o SUPORTE
 *   anotam, editam ou apagam pela action direta;
 * - o ADMIN edita e apaga a anotação (o Heitor, 02/12: "Anotações devem poder
 *   ser editadas e apagadas");
 * - a rede que sai do teste sai da lista e aparece em "Saíram do teste" (o
 *   Heitor, 02/12, "4 - sim");
 * - a rede não vê o acompanhamento no registro da plataforma (o Heitor, 02/12:
 *   "3 - esconde da rede, fica só no sistema");
 * - a rede de simulação ([sim]) só aparece com "Mostrar simulações" (o Heitor,
 *   28/12: "pode esconder as simulações") e não conta nos números (02/12).
 */

test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
const SIS = () => urlDaPlataforma('sistema')

const marca = Date.now().toString(36)
const db = () => banco()
const NOTA = `Liguei para a dona, volta a testar na segunda ${marca}`
const NOTA_EDITADA = `Ela pediu para ligar amanhã ${marca}`

/** 'AAAA-MM-DD' do instante em Brasília (o relógio do teste grátis). */
const diaEmSP = (d: Date | string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(typeof d === 'string' ? new Date(d) : d)
const diaBR = (dia: string) => dia.split('-').reverse().join('/')

let admin: AtendenteDeTeste
let gerente: AtendenteDeTeste
let suporte: AtendenteDeTeste
let outra: OutraRede
let dona: MembroDeTeste
let nomeDaRede = ''
let nomeDaDona = ''

test.beforeAll(async () => {
  test.setTimeout(600_000)
  admin = await criarAtendente(`etad${marca}`, { papel: 'ADMIN' })
  gerente = await criarAtendente(`etge${marca}`, { papel: 'GERENTE' })
  suporte = await criarAtendente(`etsu${marca}`, { papel: 'SUPORTE' })
  outra = await criarOutraRede(`et${marca}`)
  // Quem criou a rede: o membro no cargo de sistema Admin da rede. Entrar
  // (a sessão do apoio) é o último acesso.
  dona = await criarMembro(`etdona${marca}`, { tenant: outra.tenantId, donoDaRede: true, permissoes: [] })

  const { data: t } = await db().from('tenants').select('name, created_at').eq('id', outra.tenantId)
    .single<{ name: string; created_at: string }>()
  nomeDaRede = t!.name
  // Dez dias depois do dia em que nasceu: um teste de 11 dias.
  const fim = new Date(Date.parse(`${diaEmSP(t!.created_at)}T12:00:00Z`) + 10 * 86_400_000).toISOString().slice(0, 10)
  const { error } = await db().from('tenants')
    .update({ plan_status: 'trial', trial_ends_at: `${fim}T23:59:59-03:00` }).eq('id', outra.tenantId)
  expect(error).toBeNull()
  const { data: u } = await db().from('users').select('name').eq('id', dona.userId).single<{ name: string }>()
  nomeDaDona = u!.name
})

test.afterAll(async () => {
  if (dona) await dona.limpar()
  if (outra) {
    await db().from('platform_audit_log').delete().eq('tenant_id', outra.tenantId)
    await db().from('platform_trial_notes').delete().eq('tenant_id', outra.tenantId)
    await outra.limpar()
  }
  for (const a of [admin, gerente, suporte]) if (a) await a.limpar()
})

async function comSessao(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

const linha = (p: Page) => p.locator(`[data-rede-em-teste="${outra.tenantId}"]`)

test.describe.serial('o acompanhamento das redes em teste', () => {
  test('a rede em teste aparece com o dia, o último acesso, as unidades e quem a criou', async ({ browser }) => {
    await comSessao(browser, admin.estado, async p => {
      await p.goto(`${SIS()}/em-teste?teste=1`)
      await expect(p.getByRole('heading', { name: 'Em teste', exact: true })).toBeVisible()
      await expect(linha(p)).toBeVisible()
      await expect(linha(p)).toContainText(nomeDaRede)
      await expect(linha(p)).toContainText(nomeDaDona)
      // Nasceu agora: dia 1 (2, se a meia-noite de Brasília passou no meio).
      await expect(linha(p).locator('[data-dia-do-teste]')).toHaveText(/^Dia [12] de 11$/)
      await expect(linha(p).locator('[data-ultimo-acesso]')).toHaveText('hoje')
      await expect(linha(p).locator('[data-unidades]')).toHaveText('1')
      await expect(linha(p).locator('[data-proximo-contato]')).toHaveText('—')

      // Sem ?teste=1, a rede [e2e] não aparece (como em Redes).
      await p.goto(`${SIS()}/em-teste`)
      await expect(p.getByRole('heading', { name: 'Em teste', exact: true })).toBeVisible()
      await expect(linha(p)).toHaveCount(0)
    })
  })

  test('o ADMIN anota com o próximo contato de hoje: fica no banco, na auditoria, e a linha diz "Hoje"', async ({ browser }) => {
    const hoje = diaEmSP(new Date())
    await comSessao(browser, admin.estado, async p => {
      await p.goto(`${SIS()}/em-teste?teste=1`)
      await linha(p).getByRole('button', { name: /^Anotar/ }).click()
      const janela = p.getByRole('dialog', { name: `Acompanhamento: ${nomeDaRede}` })
      await expect(janela).toBeVisible()
      await expect(janela).toContainText(nomeDaDona)
      await janela.getByLabel('Anotação').fill(NOTA)
      await janela.getByLabel('Próximo contato').fill(hoje)
      await janela.getByRole('button', { name: 'Salvar anotação' }).click()
      await expect(p.getByText('Anotação salva.')).toBeVisible({ timeout: 15_000 })
      await expect(linha(p).locator('[data-proximo-contato]')).toContainText('Hoje')

      // A anotação fica no histórico, com quem anotou.
      await linha(p).getByRole('button', { name: /^Anotar \(1\)/ }).click()
      const historico = p.getByRole('dialog', { name: `Acompanhamento: ${nomeDaRede}` }).getByRole('list', { name: 'Anotações' })
      await expect(historico).toContainText(NOTA)
    })

    const { data: notas } = await db().from('platform_trial_notes').select('nota, proximo_contato, staff_id').eq('tenant_id', outra.tenantId)
    expect(notas).toEqual([{ nota: NOTA, proximo_contato: hoje, staff_id: admin.staffId }])
    await expect.poll(async () => ((await db().from('platform_audit_log').select('id')
      .eq('tenant_id', outra.tenantId).eq('kind', 'teste.anotado')).data ?? []).length).toBe(1)
  })

  test('o GERENTE vê as anotações com o formulário travado', async ({ browser }) => {
    await comSessao(browser, gerente.estado, async p => {
      await p.goto(`${SIS()}/em-teste?teste=1`)
      await linha(p).getByRole('button', { name: /^Anotações \(1\)/ }).click()
      const janela = p.getByRole('dialog', { name: `Acompanhamento: ${nomeDaRede}` })
      await expect(janela.getByRole('list', { name: 'Anotações' })).toContainText(NOTA)
      await expect(janela.getByLabel('Anotação')).toBeDisabled()
      await expect(janela.getByRole('button', { name: 'Salvar anotação' })).toBeDisabled()
    })
  })

  test('nem o GERENTE nem o SUPORTE anotam pela action direta', async ({ browser }) => {
    for (const [quem, estado] of [['gerente', gerente.estado], ['suporte', await suporte.estadoNo('sistema')]] as const) {
      await comSessao(browser, estado, async p => {
        await chamarAcao(p, 'actions/em-teste.ts', 'anotarAcompanhamento', `${SIS()}/em-teste`, [
          outra.tenantId, { nota: `hack ${quem} ${marca}`, proximoContato: null },
        ]).catch(() => null)
      })
    }
    const { data } = await db().from('platform_trial_notes').select('id').eq('tenant_id', outra.tenantId).like('nota', 'hack %')
    expect(data ?? []).toHaveLength(0)
  })

  // O Heitor, 02/12: "Anotações devem poder ser editadas e apagadas".
  test('o GERENTE não vê editar nem apagar; nem ele nem o SUPORTE editam ou apagam pela action direta', async ({ browser }) => {
    const { data: n } = await db().from('platform_trial_notes').select('id').eq('tenant_id', outra.tenantId).single<{ id: string }>()
    await comSessao(browser, gerente.estado, async p => {
      await p.goto(`${SIS()}/em-teste?teste=1`)
      await linha(p).getByRole('button', { name: /^Anotações \(1\)/ }).click()
      const item = p.getByRole('dialog', { name: `Acompanhamento: ${nomeDaRede}` })
        .getByRole('list', { name: 'Anotações' }).getByRole('listitem')
      await expect(item).toContainText(NOTA)
      await expect(item.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0)
      await expect(item.getByRole('button', { name: 'Apagar', exact: true })).toHaveCount(0)
    })
    for (const [quem, estado] of [['gerente', gerente.estado], ['suporte', await suporte.estadoNo('sistema')]] as const) {
      await comSessao(browser, estado, async p => {
        await chamarAcao(p, 'actions/em-teste.ts', 'editarAnotacao', `${SIS()}/em-teste`, [
          n!.id, { nota: `hack ${quem} ${marca}`, proximoContato: null },
        ]).catch(() => null)
        await chamarAcao(p, 'actions/em-teste.ts', 'apagarAnotacao', `${SIS()}/em-teste`, [n!.id]).catch(() => null)
      })
    }
    const { data } = await db().from('platform_trial_notes').select('nota, updated_at').eq('id', n!.id).single()
    expect(data).toEqual({ nota: NOTA, updated_at: null })
  })

  test('o ADMIN edita a anotação (o texto e o próximo contato) e depois a apaga', async ({ browser }) => {
    const amanha = diaEmSP(new Date(Date.now() + 86_400_000))
    const registros = async (kind: string) => ((await db().from('platform_audit_log').select('id')
      .eq('tenant_id', outra.tenantId).eq('kind', kind)).data ?? []).length
    await comSessao(browser, admin.estado, async p => {
      await p.goto(`${SIS()}/em-teste?teste=1`)
      await linha(p).getByRole('button', { name: /^Anotar \(1\)/ }).click()
      const janela = p.getByRole('dialog', { name: `Acompanhamento: ${nomeDaRede}` })
      const item = janela.getByRole('list', { name: 'Anotações' }).getByRole('listitem')

      await item.getByRole('button', { name: 'Editar', exact: true }).click()
      await item.getByLabel('Anotação').fill(NOTA_EDITADA)
      await item.getByLabel('Próximo contato').fill(amanha)
      await item.getByRole('button', { name: 'Salvar', exact: true }).click()
      await expect(p.getByText('Anotação editada.')).toBeVisible({ timeout: 15_000 })
      await expect(item).toContainText(NOTA_EDITADA)
      await expect(item).toContainText('editada')
      // A anotação mais nova manda no próximo contato da linha: amanhã, sem selo.
      await expect(linha(p).locator('[data-proximo-contato]')).toHaveText(diaBR(amanha))

      const { data: editada } = await db().from('platform_trial_notes').select('nota, proximo_contato, updated_at')
        .eq('tenant_id', outra.tenantId).single<{ nota: string; proximo_contato: string; updated_at: string | null }>()
      expect(editada!.nota).toBe(NOTA_EDITADA)
      expect(editada!.proximo_contato).toBe(amanha)
      expect(editada!.updated_at).not.toBeNull()
      await expect.poll(() => registros('teste.anotacao_editada')).toBe(1)

      await item.getByRole('button', { name: 'Apagar', exact: true }).click()
      await item.getByRole('button', { name: 'Apagar anotação' }).click()
      await expect(p.getByText('Anotação apagada.')).toBeVisible({ timeout: 15_000 })
      await expect(janela.getByText('Nenhuma anotação ainda.')).toBeVisible()
      await expect(linha(p).locator('[data-proximo-contato]')).toHaveText('—')
    })
    const { data: restantes } = await db().from('platform_trial_notes').select('id').eq('tenant_id', outra.tenantId)
    expect(restantes ?? []).toHaveLength(0)
    await expect.poll(() => registros('teste.anotacao_apagada')).toBe(1)
  })

  test('a rede que sai do teste sai da lista', async ({ browser }) => {
    expect((await db().from('tenants').update({ plan_status: 'active' }).eq('id', outra.tenantId)).error).toBeNull()
    await comSessao(browser, admin.estado, async p => {
      await p.goto(`${SIS()}/em-teste?teste=1`)
      await expect(p.getByRole('heading', { name: 'Em teste', exact: true })).toBeVisible()
      await expect(linha(p)).toHaveCount(0)
    })
  })

  // O Heitor, 02/12 ("4 - sim"): acompanhar também quem acabou de sair do teste.
  test('a rede que saiu aparece em "Saíram do teste", com a situação', async ({ browser }) => {
    await comSessao(browser, admin.estado, async p => {
      await p.goto(`${SIS()}/em-teste?teste=1`)
      await p.getByRole('tab', { name: /^Saíram do teste/ }).click()
      await expect(p.getByRole('tab', { name: /^Saíram do teste/ })).toHaveAttribute('aria-selected', 'true')
      await expect(linha(p)).toBeVisible()
      await expect(linha(p)).toContainText(nomeDaRede)
      await expect(linha(p).locator('[data-situacao]')).toHaveText('Em dia')
      // A anotação continua valendo para quem saiu.
      await expect(linha(p).getByRole('button', { name: /^Anotar/ })).toBeVisible()
    })
  })

  // O Heitor, 31/12: "essa visualizacao demora muito pra trocar, sem qualquer
  // indicacao de que algo esta sendo processado". As duas listas já vêm juntas.
  test('trocar entre "Em teste" e "Saíram do teste" não vai ao servidor, e o endereço acompanha', async ({ browser }) => {
    await comSessao(browser, admin.estado, async p => {
      const aba = (nome: RegExp) => p.getByRole('tab', { name: nome })
      await p.goto(`${SIS()}/em-teste?teste=1`, { waitUntil: 'networkidle' })
      await expect(linha(p)).toHaveCount(0)

      const pedidos: string[] = []
      p.on('request', r => { if (new URL(r.url()).pathname === '/em-teste') pedidos.push(r.url()) })
      await aba(/^Saíram do teste/).click()
      await expect(linha(p)).toBeVisible()
      expect(pedidos, 'pedidos ao servidor na troca').toEqual([])
      await expect(p).toHaveURL(/[?&]ver=saiu/)
      await aba(/^Em teste/).click()
      await expect(aba(/^Em teste/)).toHaveAttribute('aria-selected', 'true')
      await expect(linha(p)).toHaveCount(0)
      await expect(p).not.toHaveURL(/ver=/)
      // O voltar do navegador desfaz a troca.
      await p.goBack()
      await expect(aba(/^Saíram do teste/)).toHaveAttribute('aria-selected', 'true')
      await expect(linha(p)).toBeVisible()
      expect(pedidos, 'pedidos ao servidor na volta').toEqual([])

      // Recarregar abre na mesma aba.
      await p.reload()
      await expect(aba(/^Saíram do teste/)).toHaveAttribute('aria-selected', 'true')
      await expect(linha(p)).toBeVisible()
    })
  })

  // O Heitor, 31/12: "pode acelerar a consulta e colocar o aviso de carregando".
  test('enquanto o servidor não responde, a página e o "Mostrar simulações" dizem que estão carregando', async ({ browser }) => {
    await comSessao(browser, admin.estado, async p => {
      let soltar = () => {}
      const segurar = () => { const espera = new Promise<void>(ok => { soltar = ok }); return espera }
      let espera = Promise.resolve()
      // Segura só a navegação; a busca antecipada do Next (que traz o esqueleto) passa.
      await p.route(u => u.pathname === '/em-teste', async r => {
        const h = r.request().headers()
        if (h['rsc'] && !h['next-router-prefetch']) await espera
        await r.continue()
      })

      await p.goto(`${SIS()}/`, { waitUntil: 'networkidle' })
      espera = segurar()
      await p.getByRole('navigation', { name: 'Administração do sistema' }).getByRole('link', { name: 'Em teste' }).click()
      await expect(p.getByRole('status', { name: 'Carregando' })).toBeVisible()
      soltar()
      await expect(p.getByRole('heading', { name: 'Em teste', exact: true })).toBeVisible()
      await expect(p.getByRole('status', { name: 'Carregando' })).toHaveCount(0)

      const mostrar = p.getByRole('link', { name: 'Mostrar simulações' })
      espera = segurar()
      await mostrar.click()
      await expect(mostrar).toHaveAttribute('aria-busy', 'true')
      soltar()
      await expect(p).toHaveURL(/sim=1/)
      await expect(mostrar).toHaveAttribute('aria-pressed', 'true')
      await expect(mostrar).not.toHaveAttribute('aria-busy', 'true')
    })
  })

  // O Heitor, 02/12: "3 - esconde da rede, fica só no sistema".
  test('a rede não vê o acompanhamento em Configurações → Suporte; ele fica só no sistema', async ({ browser }) => {
    // Os três registros existem (anotou, editou, apagou) e o sistema os mostra.
    const { data: doTeste } = await db().from('platform_audit_log').select('kind')
      .eq('tenant_id', outra.tenantId).like('kind', 'teste.%')
    expect((doTeste ?? []).map(r => r.kind).sort()).toEqual(['teste.anotacao_apagada', 'teste.anotacao_editada', 'teste.anotado'])
    await comSessao(browser, dona.estado, async p => {
      await p.goto('/admin/settings?tab=suporte')
      const secao = p.locator('section', { has: p.getByRole('heading', { name: 'O que a plataforma fez na sua rede' }) })
      await expect(secao).toBeVisible()
      await expect(secao).not.toContainText('acompanhamento do período de teste')
    })
  })

  // O Heitor, 28/12: "pode esconder as simulações" (era "não tira as redes de teste em
  // nada, só não conta para as metricas", 02/12).
  test('a rede [sim] em teste só aparece com "Mostrar simulações", e não conta nos números da aba', async ({ browser }) => {
    const cartao = (p: Page, rotulo: string) =>
      p.locator('.sistema-kpi', { has: p.getByText(rotulo, { exact: true }) }).locator('.sistema-kpi-valor')
    const numeros = async (p: Page) => ({
      emTeste: await cartao(p, 'Em teste').textContent(),
      em7: await cartao(p, 'Terminam em 7 dias').textContent(),
      nunca: await cartao(p, 'Nunca acessaram').textContent(),
      sub: await p.locator('.suporte-sub').textContent(),
    })
    let antes: Awaited<ReturnType<typeof numeros>> | null = null
    await comSessao(browser, admin.estado, async p => {
      await p.goto(`${SIS()}/em-teste`)
      await expect(p.getByRole('heading', { name: 'Em teste', exact: true })).toBeVisible()
      antes = await numeros(p)
    })
    // Termina em 3 dias e ninguém entrou: contaria nos três cartões.
    const { data, error } = await db().from('tenants').insert({
      name: `[sim] Em teste ${marca}`, slug: `e2e-sim-et-${marca}`, email: `e2e-sim-et-${marca}@bellaris.invalid`,
      plan_status: 'trial', is_active: true, trial_ends_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    const sim = data!.id
    const daSim = (p: Page) => p.locator(`[data-rede-em-teste="${sim}"]`)
    try {
      await comSessao(browser, admin.estado, async p => {
        await p.goto(`${SIS()}/em-teste`)
        expect(await numeros(p)).toEqual(antes)
        await expect(daSim(p)).toHaveCount(0)
        await p.getByRole('link', { name: 'Mostrar simulações' }).click()
        await expect(daSim(p)).toBeVisible()
        expect(await numeros(p)).toEqual(antes)
      })
    } finally {
      // A limpeza do apoio nunca apaga [sim]: renomeia antes.
      await db().from('tenants').update({ name: `[e2e] Em teste ${marca}` }).eq('id', sim)
      if (limpezaAdiada()) adiarRede(sim)
      else for (const f of await apagarRedeDeTeste(sim)) console.warn(`[e2e] não apagou ${f.o_que}: ${f.erro}`)
    }
  })
})
