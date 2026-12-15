import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * O que a tela diz da comissão (Conferência 2, etapa 4, 2026-12-15):
 * - CM-06: a recusa de mudar a comissão de uma Admin da rede fala da comissão
 *   (dizia a frase geral, "altera uma Admin da rede");
 * - CF-20: a janela de desativar diz o que acontece com a comissão que ainda
 *   aguarda o pagamento integral da cliente.
 */

const marca = Date.now().toString(36)
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null
let financeiro: MembroDeTeste | null = null

test.beforeAll(async () => {
  rede = await criarOutraRede(`cra${marca}`)
  // Com duas unidades a fala é "Admin da rede" (com uma, só "Admin").
  expect((await banco().from('branches').insert({ tenant_id: rede.tenantId, name: `Segunda ${marca}`, slug: `e2e-cra2-${marca}` })).error).toBeNull()
  dona = await criarMembro(`crad${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  financeiro = await criarMembro(`craf${marca}`, { tenant: rede.tenantId, rotulo: 'Financeiro', permissoes: [{ modulo: 'financial', nivel: 'MANAGE' }] })
})
test.afterAll(async () => { await financeiro?.limpar(); await dona?.limpar(); await rede?.limpar() })

test('CM-06: a recusa diz "a comissão de uma Admin da rede", e nada grava', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: financeiro!.estado })
  try {
    const p = await ctx.newPage()
    await p.goto('/admin/team')
    const r = await chamarAcao(p, 'actions/comissoes.ts', 'salvarRegrasDoProfissional', '/admin/team',
      [dona!.userId, { padrao: { tipo: 'PERCENTAGE', valor: 30 }, excecoes: [] }])
    expect(r.texto).toContain('Só quem é Admin da rede altera a comissão de uma Admin da rede.')
  } finally { await ctx.close() }
  const { data } = await banco().from('commission_rules').select('id').eq('tenant_id', rede!.tenantId).eq('professional_id', dona!.userId)
  expect(data).toEqual([])
})

test('CF-20: a janela de desativar diz quando sai a comissão que aguarda o pagamento integral', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: dona!.estado })
  try {
    const p = await ctx.newPage()
    await p.goto('/admin/team')
    await p.getByRole('row').or(p.locator('li, [data-membro]')).filter({ hasText: 'Financeiro' }).getByRole('button', { name: 'Desativar membro' }).first().click()
    const linha = p.locator('[data-comissao-em-aberto]')
    await expect(linha).toContainText('aguarda o pagamento integral')
    await expect(linha).toContainText('quando a cliente quitar')
    await expect(linha).toContainText('no fechamento seguinte')
  } finally { await ctx.close() }
})
