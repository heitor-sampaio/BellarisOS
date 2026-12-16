import { test, expect, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * Conferência 2, etapa 9 (16/12/2026), no app do suporte:
 * - SI-07 ("abrir uma rede ou um chamado fica no registro da plataforma, uma vez a
 *   cada meia hora por pessoa"): abrir um chamado gravava só "Abriu o painel da
 *   rede", e dois chamados da mesma rede ficavam num registro só, sem dizer qual.
 * - RB-03 ("o setup está concluído quando a rede tem uma unidade ativa"): o painel
 *   dizia "cadastro inicial não concluído" de uma rede que já opera, porque lia só o
 *   fim do /setup.
 */
test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
const SUP = () => urlDaPlataforma('suporte')
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let membro: MembroDeTeste
let atendente: AtendenteDeTeste
const chamados: { id: string; numero: number }[] = []

test.beforeAll(async () => {
  test.setTimeout(300_000)
  rede = await criarOutraRede(`chv${marca}`)
  membro = await criarMembro(`chvm${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  atendente = await criarAtendente(`chv${marca}`, { papel: 'SUPORTE' })
  for (const assunto of ['A agenda não abre', 'O PDV não fecha']) {
    const { data, error } = await db().from('support_tickets')
      .insert({ tenant_id: rede.tenantId, opened_by_user_id: membro.userId, assunto: `${assunto} ${marca}` })
      .select('id, numero').single<{ id: string; numero: number }>()
    expect(error).toBeNull()
    chamados.push(data!)
  }
})

test.afterAll(async () => {
  if (rede) {
    await db().from('support_tickets').delete().eq('tenant_id', rede.tenantId)
    await db().from('platform_audit_log').delete().eq('tenant_id', rede.tenantId)
  }
  await atendente?.limpar()
  await membro?.limpar()
  await rede?.limpar()
})

async function registrados(kind: string) {
  const { data, error } = await db().from('platform_audit_log').select('dados').eq('staff_id', atendente.staffId).eq('tenant_id', rede.tenantId).eq('kind', kind).order('at')
  expect(error).toBeNull()
  return (data ?? []).map(r => (r.dados as { numero?: number }).numero)
}

test('cada chamado aberto fica registrado com o número, uma vez por meia hora; a rede com unidade ativa não é "cadastro inicial não concluído"', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: atendente.estado })
  const abrir = async (p: Page, c: { id: string; numero: number }) => {
    await p.goto(`${SUP()}/chamados/${c.id}`)
    await expect(p.getByRole('heading', { name: new RegExp(`#${c.numero} `) })).toBeVisible()
  }
  try {
    const p = await ctx.newPage()
    await abrir(p, chamados[0]!)
    await abrir(p, chamados[0]!)
    await abrir(p, chamados[1]!)
    await expect.poll(() => registrados('chamado.visualizado')).toEqual([chamados[0]!.numero, chamados[1]!.numero])

    // A rede [e2e] nasce sem o fim do /setup gravado, com uma unidade ativa.
    expect((await db().from('tenants').update({ onboarding_completed_at: null }).eq('id', rede.tenantId)).error).toBeNull()
    await p.goto(`${SUP()}/redes/${rede.tenantId}`)
    await expect(p.locator('.suporte-sub')).toContainText('desde')
    await expect(p.getByText('cadastro inicial não concluído')).toHaveCount(0)
  } finally { await ctx.close() }
})
