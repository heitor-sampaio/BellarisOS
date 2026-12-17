import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { diaEmQueAUnidadeAbre } from './apoio/datas'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * O Heitor, 17/12, fora da lista da Conferência 2, etapa 4 ("Corrigir"): com
 * pré-pago e pacote do mesmo procedimento, o "Incluído" da janela de agendar
 * escolhia o pré-pago sozinho. Agora nenhum vem escolhido: o campo pergunta
 * "Qual usar?" e o Confirmar espera a escolha. Escolhido o pacote, o
 * agendamento usa a sessão dele.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let quem: MembroDeTeste | null = null
let slug = ''
let cliente = ''
let pacoteDaCliente = ''

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`aipq${marca}`)
  expect((await db().from('procedures').update({ price: 300 }).eq('id', rede.procedureId)).error).toBeNull()
  expect((await db().from('users').update({ provides_services: true, branch_id: rede.branchId, atende_em: [rede.branchId] })
    .eq('id', rede.professionalId)).error).toBeNull()
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  quem = await criarMembro(`aipqm${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Agenda',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'procedures', nivel: 'VIEW' }],
  })
  cliente = await rede.criarCliente('Duas')
  // O pré-pago: 1 unidade, paga.
  const { error: ePp } = await db().rpc('procedimento_vender', {
    p_tenant: rede.tenantId, p_cliente: cliente, p_procedimento: rede.procedureId, p_unidade: rede.branchId,
    p_ator: null, p_quantidade: 1, p_desconto: 30, p_validade_dias: null,
    p_lancamentos: [{ amount: 270, payment_method: 'PIX', is_paid: true }], p_unidades: [{ preco: 270 }],
  })
  expect(ePp, 'vender o pré-pago').toBeNull()
  // O pacote do mesmo procedimento: 2 sessões, pago.
  const { data: pac, error: eP } = await db().rpc('pacote_salvar', {
    p_tenant: rede.tenantId, p_id: null, p_nome: `${PREFIXO} Pacote ${marca}`, p_preco: 500, p_validade: null, p_ativo: true,
    p_itens: [{ procedure_id: rede.procedureId, quantity: 2 }],
  })
  expect(eP, 'criar o pacote').toBeNull()
  const { data: cp, error: eV } = await db().rpc('pacote_vender', {
    p_tenant: rede.tenantId, p_cliente: cliente, p_pacote: pac, p_unidade: rede.branchId, p_ator: null,
    p_lancamentos: [{ amount: 500, payment_method: 'PIX', is_paid: true }],
    p_sessoes: [{ procedure_id: rede.procedureId, preco: 250 }, { procedure_id: rede.procedureId, preco: 250 }],
  })
  expect(eV, 'vender o pacote').toBeNull()
  pacoteDaCliente = cp as string
})

test.afterAll(async () => {
  if (rede) {
    const b = db()
    const { data: cps } = await b.from('client_packages').select('id').eq('branch_id', rede.branchId)
    const ids = (cps ?? []).map(c => c.id as string)
    if (ids.length) {
      await b.from('package_sessions').delete().in('client_package_id', ids)
      await b.from('financial_transactions').update({ client_package_id: null }).in('client_package_id', ids)
      await b.from('client_packages').delete().in('id', ids)
    }
    await b.from('service_packages').delete().eq('tenant_id', rede.tenantId)
  }
  await quem?.limpar(); await rede?.limpar()
})

test('com pré-pago e pacote do mesmo procedimento, o "Incluído" pergunta qual usar e o Confirmar espera', async ({ browser }) => {
  const dia = diaEmQueAUnidadeAbre(1)
  await como(browser, async p => {
    await p.goto(`/${slug}/agenda?date=${dia}&novo=1&cliente=${cliente}`)
    const modal = p.getByRole('dialog', { name: 'Novo agendamento' })
    await expect(modal.getByText(`${PREFIXO} Duas`)).toBeVisible({ timeout: 20_000 })
    await modal.locator('#ag-procedimento').selectOption(rede!.procedureId)

    const incluido = modal.getByLabel('Usar o que já está incluído')
    await expect(incluido, 'nenhum escolhido sozinho').toHaveValue('?')
    await expect(modal.locator('[data-pergunta-do-incluido]')).toContainText('escolha qual usar')
    await expect(modal.locator('[data-credito-pre-escolhido]')).toHaveCount(0)
    await modal.locator('#ag-profissional').selectOption(rede!.professionalId)
    await modal.locator('#ag-quando').fill(`${dia}T10:00`)
    await expect(modal.getByRole('button', { name: 'Confirmar agendamento' }), 'espera a escolha').toBeDisabled()

    // Escolhido o pacote, a pergunta some e o agendamento usa a sessão dele.
    const doPacote = await incluido.locator('option', { hasText: `Pacote ${marca}` }).getAttribute('value')
    expect(doPacote, 'o pacote é uma das opções').toMatch(/^PACOTE:/)
    await incluido.selectOption(doPacote!)
    await expect(modal.locator('[data-pergunta-do-incluido]')).toHaveCount(0)
    await expect(modal.locator('[data-credito-pre-escolhido]')).toContainText('Incluído no')
    await modal.getByRole('button', { name: 'Confirmar agendamento' }).click()
    await expect(modal).toBeHidden({ timeout: 20_000 })
  })
  await expect.poll(async () => (await db().from('package_sessions').select('appointment_id')
    .eq('client_package_id', pacoteDaCliente).not('appointment_id', 'is', null)).data?.length ?? 0,
  { message: 'a sessão do pacote ficou ligada ao agendamento', timeout: 15_000 }).toBe(1)
})
