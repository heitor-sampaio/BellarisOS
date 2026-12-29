import { test, expect, type Browser, type Page } from '@playwright/test'
import { regrasDeUso } from '@estetica-os/nucleo/lib/uso/catalogo'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * Redes → Uso, no Sistema (o Heitor, 29/12/2026: "saber quais funcionalidades do
 * sistema são mais usadas pelos usuarios, pra saber o que é bom e o que é ruim").
 * Sete redes [e2e] com o marcador deste spec; `?teste=1&grupo=` conta só elas.
 *
 * | rede | inbox | fichas |
 * | A | abriu; duas pessoas, em duas semanas | criou uma |
 * | B C D | abriram | — |
 * | E | só mandou o link de um documento (não é uso) | — |
 * | F | fora do plano | — |
 * | G | rede interna: fora de tudo | — |
 * Todas abriram a agenda há 20 dias (então já se julga pela abertura).
 */
const marca = Date.now().toString(36)
const db = () => banco()
const SIS = () => urlDaPlataforma('sistema')
const GRUPO = `Uso ${marca}`
const naUrl = () => `teste=1&grupo=${encodeURIComponent(GRUPO)}`
const LETRAS = [...'ABCDEFG']
const redes: Record<string, OutraRede> = {}
const membros: MembroDeTeste[] = []
let admin: AtendenteDeTeste | null = null
let gerente: AtendenteDeTeste | null = null

const ha = (dias: number) => new Date(Date.now() - dias * 86_400_000)
const dia = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
const ok = (r: { error: unknown }, oQue: string) => expect(r.error, oQue).toBeNull()

/** Uma gravação em nome da pessoa: é o cabeçalho que as actions mandam, e o que a Auditoria lê. */
async function comoPessoa(userId: string, tabela: string, corpo: object, extra: Record<string, string> = {}, method = 'POST') {
  const { data: u } = await db().from('users').select('auth_id').eq('id', userId).single<{ auth_id: string }>()
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY!
  const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${tabela}`, {
    method, body: JSON.stringify(corpo),
    headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'content-type': 'application/json', Prefer: 'return=minimal', 'x-bellaris-ator': u!.auth_id, ...extra },
  })
  expect(r.ok, await r.clone().text()).toBe(true)
}
async function mensagem(letra: string, userId: string, em: Date, content = 'Oi') {
  const { data, error } = await db().from('conversations')
    .insert({ tenant_id: redes[letra]!.tenantId, status: 'open', channel: 'whatsapp', provider: 'uazapi', contact_name: `[e2e] ${marca}` }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  ok(await db().from('messages').insert({ conversation_id: data!.id, tenant_id: redes[letra]!.tenantId, direction: 'outbound', content, sent_by_id: userId, created_at: em.toISOString() }), 'a mensagem')
}
type Linha = { tenant_id: string; chave: string; abriu_em: string | null; usou_em: string | null; usou_desde: string | null; semanas: number; pessoas: number }
async function calcular(desde = dia(ha(29))) {
  const { data, error } = await db().rpc('plataforma_uso', { p_desde: desde, p_regras: regrasDeUso(), p_somente_teste: true, p_grupo: GRUPO })
  expect(error).toBeNull()
  return data as { desde: string; linhas: Linha[] }
}
const deLa = (r: { linhas: Linha[] }, letra: string, chave: string) => r.linhas.find(l => l.tenant_id === redes[letra]!.tenantId && l.chave === chave)

test.beforeAll(async () => {
  test.setTimeout(600_000)
  for (const l of LETRAS) {
    redes[l] = await criarOutraRede(`u${l.toLowerCase()}${marca}`)
    // A rede já existia: o que nasce no primeiro minuto dela é do sistema.
    ok(await db().from('tenants').update({ name: `[e2e] ${GRUPO} ${l}`, created_at: ha(100).toISOString() }).eq('id', redes[l]!.tenantId), `a rede ${l}`)
  }
  for (const [i, l] of ['A', 'A', 'E'].entries()) {
    membros.push(await criarMembro(`u${i}${marca}`, { tenant: redes[l]!.tenantId, branchId: redes[l]!.branchId, permissoes: [] }))
  }
  const [a1, a2, e] = membros.map(m => m.userId) as [string, string, string]
  ok(await db().from('uso_do_sistema').insert([
    ...LETRAS.map(l => ({ tenant_id: redes[l]!.tenantId, chave: 'agenda', dia: dia(ha(20)) })),
    ...['A', 'B', 'C', 'D', 'G'].map(l => ({ tenant_id: redes[l]!.tenantId, chave: 'inbox', dia: dia(ha(3)) })),
  ]), 'as aberturas')
  await mensagem('A', a1, ha(2)); await mensagem('A', a2, ha(16))
  await mensagem('E', e, ha(2), 'Assine aqui: https://app.bellarisos.com/assinar/abc')
  ok(await db().from('platform_redes_internas').insert({ tenant_id: redes.G!.tenantId }), 'a rede interna')
  const { data: pl, error: ePl } = await db().from('platform_plans').insert({ nome: `[e2e] Plano uso ${marca}`, valor_centavos: 0 }).select('id').single<{ id: string }>()
  expect(ePl).toBeNull()
  ok(await db().from('tenant_subscriptions').insert({
    // Sem plano, o banco não guarda o retrato: a rede teria tudo.
    tenant_id: redes.F!.tenantId, plan_id: pl!.id, valor_centavos: 0, cobranca: 'sem_cobranca',
    recursos: { limites: {}, funcionalidades: FUNCIONALIDADES.map(f => f.chave).filter(c => c !== 'inbox') },
  }), 'o plano sem o inbox')
  // O que nasce junto com a unidade não é gesto (o setup semeia em nome da pessoa).
  await comoPessoa(a1, 'crm_funnels', { tenant_id: redes.A!.tenantId, name: `[e2e] Semeado ${marca}` })
  await new Promise(r => setTimeout(r, 21_000))
  await comoPessoa(a1, 'forms', { tenant_id: redes.A!.tenantId, name: `[e2e] Ficha ${marca}`, schema: [] })
  await comoPessoa(a1, 'publicos', { tenant_id: redes.A!.tenantId, nome: `[e2e] Pelo Copilot ${marca}` }, { 'x-bellaris-via': 'copilot' })
  const tx = { branch_id: redes.A!.branchId, amount: 10, created_by: a1, description: '[e2e]', due_date: dia(new Date()), is_paid: true }
  await comoPessoa(a1, 'financial_transactions', { ...tx, type: 'EXPENSE', category: 'Aluguel' })
  await comoPessoa(a2, 'financial_transactions', { ...tx, type: 'EXPENSE', category: 'Compra de estoque' })
  // Na E, só o que o sistema grava ao agendar, atender e deixar a receber.
  const E = redes.E!
  const clienteE = await E.criarCliente('uso'), clienteA = await redes.A!.criarCliente('uso')
  const { data: ag, error: eAg } = await db().from('appointments').insert({
    branch_id: E.branchId, client_id: clienteE, procedure_id: E.procedureId, professional_id: E.professionalId, scheduled_at: new Date().toISOString(), duration_min: 30, price: 10,
  }).select('id').single<{ id: string }>()
  expect(eAg).toBeNull()
  await comoPessoa(e, `appointments?id=eq.${ag!.id}`, { status: 'IN_PROGRESS', started_at: new Date().toISOString() }, {}, 'PATCH')
  const { data: pr, error: ePr } = await db().from('medical_records').upsert({ client_id: clienteE }, { onConflict: 'client_id' }).select('id').single<{ id: string }>()
  expect(ePr).toBeNull()
  await comoPessoa(e, 'medical_record_entries', { medical_record_id: pr!.id, appointment_id: ag!.id, professional_id: E.professionalId })
  await comoPessoa(e, 'financial_transactions', { ...tx, branch_id: E.branchId, type: 'INCOME', category: 'Serviços', appointment_id: ag!.id, client_id: clienteE, is_paid: false })
  ok(await db().from('financial_transactions').update({ is_paid: true, paid_at: new Date().toISOString() }).eq('appointment_id', ag!.id), 'receber depois')
  // Na A, a primeira ficha de saúde da cliente.
  await comoPessoa(a1, 'medical_records', { client_id: clienteA, general_anamnesis: { alergias: 'não' } })
  admin = await criarAtendente(`usoa${marca}`, { papel: 'ADMIN' })
  gerente = await criarAtendente(`usog${marca}`, { papel: 'GERENTE' })
})
test.afterAll(async () => {
  for (const l of Object.keys(redes)) await db().from('tenant_subscriptions').delete().eq('tenant_id', redes[l]!.tenantId)
  await db().from('platform_plans').delete().eq('nome', `[e2e] Plano uso ${marca}`)
  await admin?.limpar(); await gerente?.limpar()
  for (const m of membros) await m.limpar()
  for (const r of Object.values(redes)) await r.limpar()
})

test('a conta do banco: o gesto da pessoa conta, o efeito e o que o sistema semeia não', async () => {
  const r = await calcular()
  expect(r.desde).toBe(dia(ha(20)))
  expect(deLa(r, 'A', 'inbox')).toMatchObject({ abriu_em: dia(ha(3)), usou_em: dia(ha(2)), usou_desde: dia(ha(16)), semanas: 2, pessoas: 2 })
  expect(deLa(r, 'E', 'inbox'), 'o link do documento').toBeUndefined()
  expect(deLa(r, 'A', 'fichas')).toMatchObject({ abriu_em: null, usou_em: dia(new Date()), semanas: 1, pessoas: 1 })
  expect(deLa(r, 'A', 'oportunidades'), 'o funil semeado').toBeUndefined()
  expect(deLa(r, 'A', 'campanhas'), 'pelo Copilot').toBeUndefined()
  // Só o aluguel: a compra de estoque lança a despesa sozinha.
  expect(deLa(r, 'A', 'financeiro')).toMatchObject({ pessoas: 1 })
  for (const chave of ['prontuario', 'pdv']) expect(deLa(r, 'E', chave), `${chave}: só efeito`).toBeUndefined()
  expect(deLa(r, 'E', 'agenda')).toMatchObject({ usou_em: null, pessoas: 0 })
  expect(deLa(r, 'A', 'prontuario')).toMatchObject({ pessoas: 1 })
  expect(r.linhas.filter(l => l.tenant_id === redes.G!.tenantId), 'a rede interna').toEqual([])
  // Fora do período não conta, e o primeiro uso continua sendo o primeiro.
  expect(deLa(await calcular(dia(ha(5))), 'A', 'inbox')).toMatchObject({ usou_desde: dia(ha(16)), semanas: 1, pessoas: 1 })
})

test('a chave pública não lê nem calcula', async () => {
  const anon = { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, Authorization: `Bearer ${membros[0]!.accessToken}`, 'content-type': 'application/json' }
  const raiz = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`
  for (const t of ['uso_do_sistema', 'platform_redes_internas']) expect((await fetch(`${raiz}/${t}?select=*`, { headers: anon })).ok, t).toBe(false)
  const r = await fetch(`${raiz}/rpc/plataforma_uso`, { method: 'POST', headers: anon, body: JSON.stringify({ p_desde: '2026-01-01', p_regras: [] }) })
  expect(r.ok).toBe(false)
})

async function como(browser: Browser, quem: AtendenteDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: quem.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const linha = (p: Page, chave: string) => p.locator(`[data-uso="${chave}"]`)
const cel = (p: Page, chave: string, rotulo: string) => linha(p, chave).locator(`td[data-label="${rotulo}"]`)

test.describe('a tela', () => {
  test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build')

  test('cada funcionalidade com os números e a leitura, o que pede atenção primeiro', async ({ browser }) => {
    await como(browser, gerente!, async p => {
      await p.goto(`${SIS()}/redes?${naUrl()}`)
      await p.getByRole('navigation', { name: 'Abas de Redes' }).getByRole('link', { name: 'Uso' }).click()
      await expect(p.getByRole('heading', { name: 'Uso das funcionalidades' })).toBeVisible()
      await p.goto(`${SIS()}/redes/uso?${naUrl()}`)
      for (const [rotulo, valor] of [['Têm', '5'], ['Abriram', '4'], ['Usaram', '1'], ['Voltaram', '1'], ['Pessoas', '2'], ['Leitura', 'Abrem e não usam']]) {
        await expect(cel(p, 'inbox', rotulo!), rotulo).toHaveText(valor!)
      }
      await expect(cel(p, 'fichas', 'Leitura')).toHaveText('Poucas abrem')
      await expect(cel(p, 'pre_pago', 'Abriram')).toHaveText('—')
      const ordem = await p.locator('[data-uso]').evaluateAll(els => els.map(e => e.getAttribute('data-uso')))
      expect(ordem.indexOf('fichas')).toBeLessThan(ordem.indexOf('inbox'))
      await p.getByLabel('Grupo').selectOption('Atendimento')
      await expect(linha(p, 'inbox')).toHaveCount(0)
      await expect(linha(p, 'fichas')).toBeVisible()
    })
  })

  test('a linha abre as redes, sem nome de pessoa', async ({ browser }) => {
    await como(browser, gerente!, async p => {
      await p.goto(`${SIS()}/redes/uso?${naUrl()}`)
      await linha(p, 'inbox').getByRole('link').click()
      await expect(p.getByRole('heading', { name: 'Inbox' })).toBeVisible()
      const a = p.locator(`[data-rede="${redes.A!.tenantId}"]`)
      await expect(a.locator('td[data-label="Voltou"]')).toHaveText('Sim')
      await expect(a.locator('td[data-label="Pessoas"]')).toHaveText('2')
      await expect(p.locator('[data-rede]')).toHaveCount(5)
      await expect(p.locator('body')).not.toContainText(`u0${marca}`)
      await a.getByRole('link').click()
      await expect(p).toHaveURL(new RegExp(`/redes/${redes.A!.tenantId}`))
      expect((await p.goto(`${SIS()}/redes/uso/nao-existe`))!.status()).toBe(404)
    })
  })

  test('a rede interna sai e volta da conta; o Gerente não muda', async ({ browser }) => {
    const G = redes.G!.tenantId
    await como(browser, gerente!, async p => {
      await p.goto(`${SIS()}/redes/${G}`)
      await expect(p.getByRole('checkbox', { name: 'Rede interna' })).toBeDisabled()
    })
    await como(browser, admin!, async p => {
      await p.goto(`${SIS()}/redes/${G}`)
      const caixa = p.getByRole('checkbox', { name: 'Rede interna' })
      await expect(caixa).toBeChecked()
      await caixa.click()
      await expect(caixa).not.toBeChecked()
      await expect.poll(async () => (await db().from('platform_redes_internas').select('tenant_id').eq('tenant_id', G)).data).toEqual([])
      await p.goto(`${SIS()}/redes/uso?${naUrl()}`)
      await expect(cel(p, 'inbox', 'Têm')).toHaveText('6')
      await p.goto(`${SIS()}/redes/${G}?aba=registro`)
      await expect(p.getByText('Pôs a rede de volta na conta do Uso')).toBeVisible()
    })
  })
})
