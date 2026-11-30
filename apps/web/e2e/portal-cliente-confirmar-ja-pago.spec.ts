import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { clienteComSessao, type ClienteDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * D10 da 8ª simulação (2026-11-06): no app, a sessão coberta pelo pacote
 * aparecia como "Valor R$ 180,00" no Confirmar. A agenda gravava a sessão "2
 * de 3" do pacote, e a cliente não sabia que já estava pago (sobra da F28:
 * o valor cobrado foi corrigido na lista de agendamentos, não no assistente).
 *
 * Agora o Confirmar diz "Incluído no pacote X (sessão 2 de 3)" (A10 da 15ª: o
 * "Já pago" mentia com o pacote no crediário em aberto) — o MESMO
 * crédito que o agendamento vai usar (`pagoParaAgendar`). O procedimento
 * sem nada pago segue com o preço.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let cliente: ClienteDeTeste | null = null
let slug = ''
let outroProc = ''
const PACOTE = `[e2e] Pacote Limpeza ${marca}`

test.beforeAll(async () => {
  test.setTimeout(150_000)
  rede = await criarOutraRede(`cjp${marca}`)
  const b = db()
  slug = (await b.from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  expect((await b.from('users').update({ branch_id: rede.branchId, provides_services: true }).eq('id', rede.professionalId)).error).toBeNull()
  expect((await b.from('procedures').update({ visible_on_client_app: true, price: 180, duration_min: 30, name: `[e2e] Limpeza ${marca}` }).eq('id', rede.procedureId)).error).toBeNull()
  const op = await b.from('procedures').insert({
    tenant_id: rede.tenantId, name: `[e2e] Peeling ${marca}`, category: 'e2e', duration_min: 30, price: 250, visible_on_client_app: true,
  }).select('id').single<{ id: string }>()
  expect(op.error).toBeNull()
  outroProc = op.data!.id
  cliente = await clienteComSessao(`cjpc${marca}`, { id: rede.branchId, slug }, { tenant: rede.tenantId })
  // O pacote de 3 sessões, com a 1ª já feita: a próxima é a 2 de 3.
  const sp = await b.from('service_packages').insert({
    tenant_id: rede.tenantId, procedure_id: rede.procedureId, name: PACOTE, total_sessions: 3, price: 450,
  }).select('id').single<{ id: string }>()
  expect(sp.error).toBeNull()
  const cp = await b.from('client_packages').insert({
    client_id: cliente.clientId, package_id: sp.data!.id, branch_id: rede.branchId, total_sessions: 3, used_sessions: 1, price: 450,
  }).select('id').single<{ id: string }>()
  expect(cp.error).toBeNull()
  const ss = await b.from('package_sessions').insert([1, 2, 3].map(n => ({
    client_package_id: cp.data!.id, session_number: n, procedure_id: rede!.procedureId, preco: 150, status: n === 1 ? 'USED' : 'AVAILABLE',
  })))
  expect(ss.error).toBeNull()
})

test.afterAll(async () => {
  if (rede) {
    const b = db()
    const { data: cps } = await b.from('client_packages').select('id').eq('branch_id', rede.branchId)
    const ids = (cps ?? []).map(c => c.id as string)
    if (ids.length) await b.from('package_sessions').delete().in('client_package_id', ids)
    await b.from('client_packages').delete().eq('branch_id', rede.branchId)
    await b.from('service_packages').delete().eq('tenant_id', rede.tenantId)
  }
  await cliente?.limpar(); await rede?.limpar()
})

test('D10 e A10 da 15ª: o Confirmar da sessão coberta pelo pacote diz "Incluído no pacote X (sessão 2 de 3)", não o preço nem "Já pago"', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: cliente!.estado })
  const p = await ctx.newPage()
  try {
    const confirmar = async (procedimento: string) => {
      await p.goto(`/${slug}/cliente/agendamentos/novo`)
      await p.getByRole('button', { name: new RegExp(procedimento) }).first().click()
      // A2 da 10ª: com UMA profissional, o passo dela some e a tela vai à data.
      const prof = p.getByRole('button', { name: /\[e2e\] Prof/ }).first()
      await expect(prof.or(p.getByText('Escolha a data e o horário disponível.'))).toBeVisible()
      if (await prof.isVisible()) await prof.click()
      // O primeiro dia com horário livre: amanhã em diante.
      for (let d = 1; d <= 7; d++) {
        const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + d * 86_400_000))
        await p.locator('input[type="date"]').fill(dia)
        const hora = p.getByRole('button', { name: /^\s*\d{2}:\d{2}\s*$/ }).first()
        if (await hora.waitFor({ timeout: 8_000 }).then(() => true, () => false)) { await hora.click(); break }
      }
      await expect(p.getByText('Confirme os detalhes do seu agendamento.')).toBeVisible()
    }
    await confirmar(`Limpeza ${marca}`)
    const resumo = p.locator('.card').filter({ hasText: 'Procedimento' })
    await expect(resumo).toContainText(`Incluído no pacote ${PACOTE} (sessão 2 de 3)`)
    await expect(resumo).not.toContainText('Já pago')
    await expect(resumo).not.toContainText('180,00')

    // O que não tem nada pago segue com o preço de tabela.
    await confirmar(`Peeling ${marca}`)
    await expect(p.locator('.card').filter({ hasText: 'Procedimento' })).toContainText('250,00')
  } finally { await ctx.close() }
  expect(outroProc).toBeTruthy()
})

// D11 da 51ª (PP-05: "marcar para depois da validade é recusado, em todo caminho"): o app oferecia o horário depois
// da validade como "Incluído no pacote" e só recusava no Confirmar. A data vai até o último dia do pacote, e o dia
// depois diz a recusa no lugar dos horários.
test('D11 da 51ª: o agendar do app não oferece o dia depois da validade do pacote', async ({ browser }) => {
  const b = db()
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  const depois = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + 2 * 86_400_000))
  // O pacote vale até hoje (meio-dia de Brasília).
  expect((await b.from('client_packages').update({ expires_at: new Date(`${hoje}T12:00:00-03:00`).toISOString() })
    .eq('client_id', cliente!.clientId)).error).toBeNull()
  const ctx = await browser.newContext({ storageState: cliente!.estado })
  const p = await ctx.newPage()
  try {
    await p.goto(`/${slug}/cliente/agendamentos/novo`)
    await p.getByRole('button', { name: new RegExp(`Limpeza ${marca}`) }).first().click()
    const prof = p.getByRole('button', { name: /\[e2e\] Prof/ }).first()
    await expect(prof.or(p.getByText('Escolha a data e o horário disponível.'))).toBeVisible()
    if (await prof.isVisible()) await prof.click()
    const data = p.locator('input[type="date"]')
    await expect(data).toHaveAttribute('max', hoje)
    await data.fill(depois)
    await expect(p.locator('[data-depois-da-validade]')).toContainText('Este pacote vale até')
    await expect(p.locator('[data-depois-da-validade]')).toContainText('marque a sessão até esse dia')
    await expect(p.getByRole('button', { name: /^\s*\d{2}:\d{2}\s*$/ }), 'nenhum horário depois da validade').toHaveCount(0)
  } finally {
    await ctx.close()
    await b.from('client_packages').update({ expires_at: null }).eq('client_id', cliente!.clientId)
  }
})
