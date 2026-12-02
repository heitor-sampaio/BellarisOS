import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'
import { chamarAcao } from './apoio/acao-direta'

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
 *   anotam pela action direta;
 * - a rede que sai do teste sai da lista.
 */

test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
const SIS = () => urlDaPlataforma('sistema')

const marca = Date.now().toString(36)
const db = () => banco()
const NOTA = `Liguei para a dona, volta a testar na segunda ${marca}`

/** 'AAAA-MM-DD' do instante em Brasília (o relógio do teste grátis). */
const diaEmSP = (d: Date | string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(typeof d === 'string' ? new Date(d) : d)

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

  test('a rede que sai do teste sai da lista', async ({ browser }) => {
    expect((await db().from('tenants').update({ plan_status: 'active' }).eq('id', outra.tenantId)).error).toBeNull()
    await comSessao(browser, admin.estado, async p => {
      await p.goto(`${SIS()}/em-teste?teste=1`)
      await expect(p.getByRole('heading', { name: 'Em teste', exact: true })).toBeVisible()
      await expect(linha(p)).toHaveCount(0)
    })
  })
})
