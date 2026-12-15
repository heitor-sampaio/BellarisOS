import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { responderAnamnese } from './apoio/anamnese'
import { expirarRede } from './apoio/copilot'
import { chamarAcao } from './apoio/acao-direta'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'

/**
 * As três regras de Comissões que a conferência não executa pela tela (a data
 * é sempre a de hoje, o fuso é um só e a rede nasce no teste grátis) —
 * Conferência 2, etapa 4, 2026-12-15:
 * - CF-07: o período da comissão é o do LANÇAMENTO, não o do atendimento;
 * - CF-08: o mês e os limites do fechamento seguem o fuso da rede;
 * - CM-02: sem as comissões no plano, a aba some e a configuração, o
 *   fechamento e a comissão da pessoa travam — e a comissão segue calculada.
 */

test.describe.configure({ mode: 'serial' })
const marca = Date.now().toString(36)
const db = () => banco()
const FUSO = 'America/Rio_Branco'
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null
let cliente = ''
let planoBase = ''

const mesNaRede = (d: Date) => `${new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit' }).format(d)}-01`

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`cpfp${marca}`)
  const b = db()
  expect((await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  expect((await b.from('branches').update({ fuso: FUSO }).eq('id', rede.branchId)).error).toBeNull()
  expect((await b.from('users').update({ provides_services: true }).eq('id', rede.professionalId)).error).toBeNull()
  expect((await b.from('commission_configs').upsert({ tenant_id: rede.tenantId, periodo: 'MENSAL' }, { onConflict: 'tenant_id' })).error).toBeNull()
  cliente = await rede.criarCliente('Período e fuso')
  await responderAnamnese(cliente, rede.tenantId)
  dona = await criarMembro(`cpfpd${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  const { data, error } = await b.from('platform_plans').insert({ nome: `[e2e] Plano sem comissões ${marca}`, valor_centavos: 0 }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  planoBase = data!.id
})
test.afterAll(async () => {
  await dona?.limpar()
  if (rede) await db().from('tenant_subscriptions').delete().eq('tenant_id', rede.tenantId)
  await rede?.limpar()
  if (planoBase) await db().from('platform_plans').delete().eq('id', planoBase)
})

/** Um atendimento marcado para `quando`, concluído e pago agora, com 10% de comissão. */
async function concluidoEPago(preco: number, quando: Date) {
  const b = db()
  const { data: ap, error } = await b.from('appointments').insert({
    branch_id: rede!.branchId, client_id: cliente, professional_id: rede!.professionalId, procedure_id: rede!.procedureId,
    scheduled_at: quando.toISOString(), duration_min: 30, price: preco, status: 'IN_PROGRESS', source: 'INTERNAL',
  }).select('id').single<{ id: string }>()
  expect(error, `${PREFIXO} criar o atendimento`).toBeNull()
  expect((await b.rpc('concluir_atendimento', {
    p_agendamento: ap!.id, p_tenant: rede!.tenantId, p_ator: null, p_ator_nome: null,
    p_dados: { insumos: [], comissoes: [{ procedure_id: rede!.procedureId, origem: 'AVULSO', treatment_plan_id: null, regra_tipo: 'PERCENTAGE', regra_valor: 10, preco }] },
  })).error, 'concluir').toBeNull()
  expect((await b.rpc('confirmar_pagamento_do_atendimento', {
    p_agendamento: ap!.id, p_tenant: rede!.tenantId, p_ator: null, p_ator_nome: null,
    p_dados: { metodo: 'PIX', pontos: 0, desconto: 0, valor_final: preco },
  })).error, 'pagar').toBeNull()
  return ap!.id
}
async function comDona(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: dona!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const ROTA = '/admin/financeiro/comissoes'
const daPessoa = (p: Page) => p.locator(`[data-comissoes-de="${rede!.professionalId}"]`)

test('CF-07: o atendimento de 45 dias atrás pago hoje é comissão deste mês', async ({ browser }) => {
  const antes = new Date(Date.now() - 45 * 86_400_000)
  await concluidoEPago(310, antes)
  await comDona(browser, async p => {
    await p.goto(`${ROTA}?periodo=${mesNaRede(new Date())}`)
    await expect(daPessoa(p)).toContainText('R$ 31,00')
    await p.goto(`${ROTA}?periodo=${mesNaRede(antes)}`)
    await expect(p.getByLabel('Período')).toHaveValue(mesNaRede(antes))
    await expect(p.getByText('R$ 31,00')).toHaveCount(0)
  })
})

test('CF-08: a comissão das 23h do dia 31 no Acre é de outubro, embora já seja novembro em Brasília', async ({ browser }) => {
  const b = db()
  const lancadaEm = async (preco: number, quando: string) => {
    const ap = await concluidoEPago(preco, new Date('2026-10-30T15:00:00Z'))
    expect((await b.from('commissions').update({ released_at: quando }).eq('appointment_id', ap)).error).toBeNull()
    return ap
  }
  // 04:00 UTC: 31/10 às 23h na rede, 01/11 à 1h em Brasília. 05:30 UTC: 01/11 às 00:30 na rede.
  const doDia31 = await lancadaEm(470, '2026-11-01T04:00:00Z')
  const doDia1 = await lancadaEm(530, '2026-11-01T05:30:00Z')
  await comDona(browser, async p => {
    await p.goto(`${ROTA}?periodo=2026-10-01`)
    await expect(daPessoa(p)).toContainText('R$ 47,00')
    await expect(p.getByText('R$ 53,00')).toHaveCount(0)

    // O fechamento de outubro usa o mesmo limite: paga a do dia 31 e deixa a do dia 1º.
    const r = await chamarAcao(p, 'actions/comissoes.ts', 'fecharComissoes', ROTA, [rede!.professionalId, rede!.branchId, '2026-10-01', 'PIX'])
    expect(r.texto).toContain('"ok":true')
  })
  const situacao = async (ap: string) => (await b.from('commissions').select('status').eq('appointment_id', ap)).data
  expect(await situacao(doDia31)).toEqual([{ status: 'PAID' }])
  expect(await situacao(doDia1)).toEqual([{ status: 'OPEN' }])
})

test('CM-02: sem as comissões no plano, a aba some e tudo trava; a comissão segue calculada e volta com o plano', async ({ browser }) => {
  const recursos = { funcionalidades: FUNCIONALIDADES.map(f => f.chave).filter(c => c !== 'comissoes'), limites: { unidades: null, membros: null, whatsapp: null } }
  const comRecursos = async (r: typeof recursos | null) => {
    expect((await db().from('tenant_subscriptions').upsert({ tenant_id: rede!.tenantId, plan_id: planoBase, valor_centavos: 0, recursos: r }, { onConflict: 'tenant_id' })).error).toBeNull()
    await expirarRede(rede!.tenantId)
  }
  const RECUSADA = /BELLARIS_SEM_ACESSO|Forbidden|Você não tem acesso a esta ação/
  const abas = (p: Page) => p.locator('[data-abas-do-financeiro]')

  await comRecursos(recursos)
  await comDona(browser, async p => {
    await p.goto('/admin/financeiro')
    await expect(abas(p)).toBeVisible()
    await expect(abas(p).getByText('Comissões')).toHaveCount(0)
    const chamadas: [string, unknown[]][] = [
      ['salvarConfigDeComissao', [{}]],
      ['salvarRegrasDoProfissional', [rede!.professionalId, { padrao: { tipo: 'PERCENTAGE', valor: 99 }, excecoes: [] }]],
      ['salvarComissaoDoProcedimento', [rede!.procedureId, {}]],
      ['fecharComissoes', [rede!.professionalId, rede!.branchId, mesNaRede(new Date()), 'PIX']],
    ]
    for (const [funcao, args] of chamadas) {
      expect((await chamarAcao(p, 'actions/comissoes.ts', funcao, '/admin/settings', args)).texto, funcao).toMatch(RECUSADA)
    }
  })
  const ap = await concluidoEPago(590, new Date())
  const { data } = await db().from('commissions').select('amount').eq('appointment_id', ap)
  expect(data?.map(c => Number(c.amount)), 'calculada mesmo sem o recurso').toEqual([59])

  await comRecursos(null)
  await comDona(browser, async p => {
    await p.goto('/admin/financeiro')
    await expect(abas(p).getByText('Comissões')).toBeVisible()
    await p.goto(`${ROTA}?periodo=${mesNaRede(new Date())}`)
    await expect(daPessoa(p)).toContainText('R$ 143,00') // a pagar: 31 (a CF-07) + 53 (a CF-08) + 59
  })
})
