import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao, chamarAcaoComFormulario } from './apoio/acao-direta'

/**
 * D2 da 68ª (plataforma CU-03; CLAUDE.md §14: "a action devolve { error } em
 * vez de lançar dentro do useActionState"). Quem tem Procedimentos em
 * Gerenciar, sem o Financeiro, chamava a comissão do procedimento e recebia
 * "Você não tem acesso a esta ação.": a trava do módulo vinha antes da recusa
 * da configuração da rede. Em toda action da configuração da rede, a recusa da
 * rede vem primeiro, como { error }; nada se grava; a Admin da rede grava.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null
let procedimentos: MembroDeTeste | null = null
let configuracoes: MembroDeTeste | null = null
test.describe.configure({ timeout: 120_000 })

async function como(browser: Browser, quem: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`rr68${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  dona = await criarMembro(`rr68d${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  // A Lindalva: Procedimentos em Gerenciar, Estoque em Ver, sem o Financeiro.
  procedimentos = await criarMembro(`rr68p${marca}`, {
    tenant: rede.tenantId, rotulo: 'Procedimentos',
    permissoes: [{ modulo: 'procedures', nivel: 'MANAGE' }, { modulo: 'stock', nivel: 'VIEW' }],
  })
  // Quem lê a aba Unidades sem ser a Admin (Configurações em Ver).
  configuracoes = await criarMembro(`rr68c${marca}`, {
    tenant: rede.tenantId, rotulo: 'Configurações', permissoes: [{ modulo: 'settings', nivel: 'VIEW' }],
  })
})

test.afterAll(async () => {
  if (rede) await db().from('commission_rules').delete().eq('tenant_id', rede.tenantId)
  await configuracoes?.limpar(); await procedimentos?.limpar(); await dona?.limpar(); await rede?.limpar()
})

const regras = async () => {
  const { data, error } = await db().from('commission_rules').select('id')
    .eq('procedure_id', rede!.procedureId).eq('is_active', true)
  expect(error).toBeNull()
  return (data ?? []).length
}

test('a comissão do procedimento, por quem tem Procedimentos em Gerenciar sem o Financeiro: a recusa da rede, sem gravar', async ({ browser }) => {
  const geral = { modo: 'GERAL', geral: { tipo: 'PERCENTAGE', valor: 30 } }
  // A Admin abre a página antes (compila a rota e põe o id da action no manifesto).
  await como(browser, dona!, async p => { await p.goto('/admin/procedures') })
  await como(browser, procedimentos!, async p => {
    const r = await chamarAcao(p, 'actions/comissoes.ts', 'salvarComissaoDoProcedimento', '/admin/procedures', [rede!.procedureId, geral])
    expect(r.texto).not.toContain('Você não tem acesso a esta ação.')
    expect(r.texto).not.toContain('BELLARIS_SEM_ACESSO')
    expect(r.texto).toContain('Esta configuração é só da Admin da rede.') // R91, o Heitor, 04/12
  })
  expect(await regras(), 'nada gravado').toBe(0)

  // Controle: a Admin da rede grava.
  await como(browser, dona!, async p => {
    const r = await chamarAcao(p, 'actions/comissoes.ts', 'salvarComissaoDoProcedimento', '/admin/procedures', [rede!.procedureId, geral])
    expect(r.texto).toContain('"ok":true')
  })
  expect(await regras()).toBeGreaterThan(0)
})

test('abrir unidade (o formulário do useActionState), por quem não é a Admin da rede: "Esta configuração é só da Admin da rede.", sem a tela de erro', async ({ browser }) => {
  const nome = `[e2e] Unidade rr68 ${marca}`
  await como(browser, configuracoes!, async p => {
    const r = await chamarAcaoComFormulario(p, 'actions/branches.ts', 'createBranch', '/admin/settings?tab=unidades', [undefined], {
      name: nome, document: '', _cnpj: 'sem',
    })
    expect(r.texto).toContain('Esta configuração é só da Admin da rede.')
    expect(r.texto).not.toContain('BELLARIS_SEM_ACESSO')
  })
  const { data } = await db().from('branches').select('id').eq('tenant_id', rede!.tenantId).eq('name', nome)
  expect(data, 'a unidade não nasceu').toEqual([])
})
