import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { adiarRede, apagarRedeDeTeste, limpezaAdiada, redeAdiada } from './apoio/limpeza-adiada'
import { criarAtendente, plataformaNoAr, urlDaPlataforma, type AtendenteDeTeste } from './apoio/plataforma'

/**
 * As CONTAS do Relatórios e do Painel do sistema, número por número, num
 * cenário fechado (o Heitor, 02/12/2026: "tira as [sim] do relatório e do
 * painel, mas pra isso preciso ter certeza que os calculos dos números batem
 * pq hj não temos nenhuma rede real pra calcular isso").
 *
 * Dez redes [e2e] com o marcador deste spec, uma de cada situação, com o
 * histórico do MRR, as faturas e o Copilot em meses passados. A tela abre com
 * `?teste=1&grupo=<marcador>`, que conta SÓ elas: todo número abaixo é exato,
 * calculado à mão na tabela do cenário. E as redes [sim] (das simulações) não
 * entram nos números do Relatórios nem do Painel; a lista do Início também não as mostra
 * (o Heitor, 28/12: "pode esconder as simulações").
 *
 * O cenário (Mk = k meses atrás; M0 = o mês corrente):
 *
 * | rede | situação                | assinatura             | MRR no histórico        | faturas pagas            |
 * | A    | em dia, plano N1        | R$ 300, cobrança ligada | M3 200, M2 300          | M3 200, M2 300, M1 300, M0 300 |
 * | B    | cancelada (em M2)       | R$ 100, cancelada       | M3 100, M2 0            | M3 100                    |
 * | C    | em atraso, plano N2     | R$ 150, cobrança ligada | M1 150                  | M1 150 (+ R$ 150 vencida) |
 * | D    | cortesia, plano N1      | R$ 0, cortesia          | —                       | —                         |
 * | E    | sem cobrança            | R$ 199, sem cobrança    | —                       | —                         |
 * | F    | em teste, acaba em 5 d  | —                       | —                       | —                         |
 * | G    | teste vencido, não pagou| —                       | —                       | —                         |
 * | H    | suspensa                | —                       | —                       | —                         |
 * | I    | desligada à mão         | —                       | —                       | —                         |
 * | J    | cancelada no mês        | R$ 50, cancelada agora  | —                       | —                         |
 *
 * A e B nasceram em M4 (teste até M4), C em M2 (teste até M1), as outras agora.
 * Copilot no mês corrente: A US$ 0,30 (100 mil tokens), C US$ 0,10 (50 mil).
 */

test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build (playwright.build.config.ts)')
const SIS = () => urlDaPlataforma('sistema')

const marca = Date.now().toString(36)
const GRUPO = `Números ${marca}`
const db = () => banco()

const reais = (centavos: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(centavos / 100)

/** 'AAAA-MM' de k meses atrás, em Brasília. */
function mesAtras(k: number): string {
  const [a = 0, m = 1] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' })
    .format(new Date()).split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1 - k, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
const M0 = mesAtras(0), M1 = mesAtras(1), M2 = mesAtras(2), M3 = mesAtras(3), M4 = mesAtras(4)
/** Dia 6 do mês, meio-dia em Brasília. */
const noMes = (mes: string) => `${mes}-06T15:00:00Z`
const fimDoDia = (dia: string) => `${dia}T23:59:59-03:00`
const daquiA = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString()

let admin: AtendenteDeTeste
const redes: Record<string, string> = {}
const planos: Record<string, string> = {}
let sim: string | null = null

async function novaRede(letra: string, nome = `[e2e] ${GRUPO} ${letra}`): Promise<string> {
  const { data, error } = await db().from('tenants')
    .insert({ name: nome, slug: `e2e-num-${marca}-${letra.toLowerCase()}`, email: `e2e-num-${marca}-${letra.toLowerCase()}@bellaris.invalid` })
    .select('id').single<{ id: string }>()
  expect(error, `criar a rede ${letra}`).toBeNull()
  if (limpezaAdiada() && nome.startsWith('[e2e]')) adiarRede(data!.id)
  return data!.id
}

async function gravar(o_que: string, p: PromiseLike<{ error: unknown }>) {
  const { error } = await p
  expect(error, o_que).toBeNull()
}

test.beforeAll(async () => {
  test.setTimeout(600_000)
  admin = await criarAtendente(`rnad${marca}`, { papel: 'ADMIN' })
  for (const n of ['N1', 'N2']) {
    const { data, error } = await db().from('platform_plans').insert({ nome: `[e2e] Plano ${n} ${marca}`, valor_centavos: 0 })
      .select('id').single<{ id: string }>()
    expect(error).toBeNull()
    planos[n] = data!.id
  }
  for (const l of 'ABCDEFGHIJ') redes[l] = await novaRede(l)
  const r = (l: string) => redes[l]!

  // A situação de cada rede ANTES da assinatura: o gatilho do histórico grava
  // o MRR de agora quando a assinatura entra, já no estado final.
  const situacao: Record<string, Record<string, unknown>> = {
    A: { plan_status: 'active', created_at: noMes(M4), trial_ends_at: fimDoDia(`${M4}-20`) },
    B: { plan_status: 'canceled', created_at: noMes(M4), trial_ends_at: fimDoDia(`${M4}-20`) },
    C: { plan_status: 'past_due', created_at: noMes(M2), trial_ends_at: fimDoDia(`${M1}-03`) },
    D: { plan_status: 'active', trial_ends_at: null },
    E: { plan_status: 'active', trial_ends_at: null },
    F: { plan_status: 'trial', trial_ends_at: daquiA(5) },
    G: { plan_status: 'trial', trial_ends_at: daquiA(-10) },
    H: { plan_status: 'suspended', trial_ends_at: null },
    I: { plan_status: 'trial', is_active: false, trial_ends_at: daquiA(20) },
    J: { plan_status: 'canceled', trial_ends_at: null },
  }
  for (const [l, s] of Object.entries(situacao)) await gravar(`situação de ${l}`, db().from('tenants').update(s).eq('id', r(l)))

  await gravar('assinaturas', db().from('tenant_subscriptions').insert([
    { tenant_id: r('A'), plan_id: planos.N1, valor_centavos: 30_000, cobranca: 'ativa' },
    { tenant_id: r('B'), plan_id: planos.N1, valor_centavos: 10_000, cobranca: 'cancelada', cancelada_em: noMes(M2) },
    { tenant_id: r('C'), plan_id: planos.N2, valor_centavos: 15_000, cobranca: 'ativa' },
    // Cortesia é plano com nada a pagar (sem plano, o gatilho a volta para "sem cobrança").
    { tenant_id: r('D'), plan_id: planos.N1, valor_centavos: 0, cobranca: 'cortesia' },
    { tenant_id: r('E'), valor_centavos: 19_900, cobranca: 'sem_cobranca' },
    { tenant_id: r('J'), valor_centavos: 5_000, cobranca: 'cancelada', cancelada_em: new Date().toISOString() },
  ]))
  await gravar('histórico do MRR', db().from('platform_mrr_historico').insert([
    { tenant_id: r('A'), em: noMes(M3), mrr_centavos: 20_000 },
    { tenant_id: r('A'), em: noMes(M2), mrr_centavos: 30_000 },
    { tenant_id: r('B'), em: noMes(M3), mrr_centavos: 10_000 },
    { tenant_id: r('B'), em: noMes(M2), mrr_centavos: 0 },
    { tenant_id: r('C'), em: noMes(M1), mrr_centavos: 15_000 },
  ]))
  const paga = (l: string, mes: string, valor: number, quando = noMes(mes)) =>
    ({ tenant_id: r(l), asaas_payment_id: `e2e-num-${marca}-${l}-${mes}`, valor_centavos: valor, vencimento: `${mes}-06`, situacao: 'RECEIVED', pago_em: quando })
  await gravar('faturas', db().from('subscription_invoices').insert([
    paga('A', M3, 20_000), paga('A', M2, 30_000), paga('A', M1, 30_000), paga('A', M0, 30_000, new Date().toISOString()),
    paga('B', M3, 10_000),
    paga('C', M1, 15_000),
    { tenant_id: r('C'), asaas_payment_id: `e2e-num-${marca}-C-vencida`, valor_centavos: 15_000, vencimento: `${M0}-01`, situacao: 'OVERDUE' },
  ]))
  await gravar('Copilot', db().from('copilot_uso_mensal').insert([
    { tenant_id: r('A'), mes: `${M0}-01`, tokens: 100_000, pedidos: 5, custo_usd: 0.3 },
    { tenant_id: r('C'), mes: `${M0}-01`, tokens: 50_000, pedidos: 2, custo_usd: 0.1 },
  ]))
})

test.afterAll(async () => {
  // A limpeza do apoio nunca apaga [sim]: se o caso falhou antes de renomear, renomeia aqui.
  if (sim) await db().from('tenants').update({ name: `[e2e] ${GRUPO} S` }).eq('id', sim)
  for (const id of [...Object.values(redes), ...(sim ? [sim] : [])]) {
    await db().from('copilot_uso_mensal').delete().eq('tenant_id', id)
    await db().from('subscription_invoices').delete().eq('tenant_id', id)
    await db().from('tenant_subscriptions').delete().eq('tenant_id', id)
    if (!redeAdiada(id)) for (const f of await apagarRedeDeTeste(id)) console.warn(`[e2e] não apagou ${f.o_que}: ${f.erro}`)
  }
  await db().from('platform_plans').delete().like('nome', `[e2e] Plano N_ ${marca}`)
  if (admin) await admin.limpar()
})

async function comSessao(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: admin.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

const kpi = (p: Page, chave: string) => p.locator(`[data-kpi="${chave}"]`)
const valor = (p: Page, chave: string) => kpi(p, chave).locator('.sistema-kpi-valor')
const nota = (p: Page, chave: string) => kpi(p, chave).locator('.sistema-kpi-nota')
const grupoNaUrl = () => `teste=1&grupo=${encodeURIComponent(GRUPO)}`

test.describe.serial('as contas do Relatórios e do Painel', () => {
  test('Relatórios: os números de agora', async ({ browser }) => {
    await comSessao(browser, async p => {
      await p.goto(`${SIS()}/relatorios?${grupoNaUrl()}`)
      await expect(p.getByRole('heading', { name: 'Receita', exact: true })).toBeVisible()

      // MRR = A 300 + C 150 (em atraso conta; cortesia, sem cobrança e canceladas não).
      await expect(valor(p, 'mrr')).toHaveText(reais(45_000))
      await expect(nota(p, 'mrr')).toHaveText(`ARR ${reais(540_000)}`)
      await expect(valor(p, 'pagantes')).toHaveText('2')
      // Em teste: F e G (ligadas, ainda no teste); I está desligada.
      await expect(nota(p, 'pagantes')).toHaveText('2 em teste')
      await expect(valor(p, 'ticket')).toHaveText(reais(22_500))
      // Churn: dos 6 meses fechados, pagantes no começo M3 0 + M2 2 (A, B) + M1 1 (A) = 3; perdida 1 (B em M2).
      await expect(valor(p, 'churn')).toHaveText('33,3%')
      // LTV = R$ 225 ÷ (1/3).
      await expect(valor(p, 'ltv')).toHaveText(reais(67_500))
      // Saíram do teste em 12 meses: A, B, C, G (vencido) e I (desligada); pagaram A, B, C.
      await expect(valor(p, 'conversao')).toHaveText('60,0%')
      await expect(nota(p, 'conversao')).toHaveText('3 de 5 em 12 meses')
      await expect(valor(p, 'atraso')).toHaveText(reais(15_000))
      await expect(nota(p, 'atraso')).toHaveText(`1 rede · ${reais(15_000)} vencido`)
      await expect(valor(p, 'sem-cobranca')).toHaveText('2')
      await expect(nota(p, 'sem-cobranca')).toHaveText(`1 cortesia · 1 sem cobrança (${reais(19_900)})`)
      // Copilot do mês: US$ 0,40 em 2 redes, média US$ 0,20.
      expect(Number(await valor(p, 'tokens').getAttribute('data-usd'))).toBeCloseTo(0.4, 6)
      await expect(nota(p, 'tokens')).toContainText('2 redes usaram')
      expect(Number(await valor(p, 'tokens-medio').getAttribute('data-usd'))).toBeCloseTo(0.2, 6)
    })
  })

  test('Relatórios: o mês a mês e o por plano', async ({ browser }) => {
    await comSessao(browser, async p => {
      await p.goto(`${SIS()}/relatorios?${grupoNaUrl()}`)
      const linha = (mes: string) => p.locator(`[data-mes="${mes}"]`)
      const cel = (mes: string, rotulo: string) => linha(mes).locator(`td[data-label="${rotulo}"]`)
      const confere = async (mes: string, esperado: Record<string, string>) => {
        for (const [rotulo, texto] of Object.entries(esperado)) await expect(cel(mes, rotulo), `${mes} ${rotulo}`).toHaveText(texto)
      }
      const zero = reais(0)

      await confere(M4, { 'MRR no fim': zero, Novo: zero, Perdido: zero, Pagantes: '0', 'Entraram no teste': '2', Converteram: '0', Recebido: zero })
      // A entra com 200 e B com 100; as duas pagam a primeira fatura.
      await confere(M3, {
        'MRR no fim': reais(30_000), Novo: reais(30_000), Expansão: zero, Contração: zero, Perdido: zero,
        Saldo: reais(30_000), Pagantes: '2', 'Entraram no teste': '0', Converteram: '2', Recebido: reais(30_000),
      })
      // A sobe de 200 para 300; B sai (perde 100).
      await confere(M2, {
        'MRR no fim': reais(30_000), Novo: zero, Expansão: reais(10_000), Contração: zero, Perdido: `${reais(10_000)} (1)`,
        Saldo: zero, Pagantes: '1', 'Entraram no teste': '1', Converteram: '0', Recebido: reais(30_000),
      })
      // C entra com 150 e paga a primeira; A paga a dela.
      await confere(M1, {
        'MRR no fim': reais(45_000), Novo: reais(15_000), Expansão: zero, Perdido: zero,
        Saldo: reais(15_000), Pagantes: '2', 'Entraram no teste': '0', Converteram: '1', Recebido: reais(45_000),
      })
      // O mês corrente: nada mexeu no MRR; 7 redes nasceram; A pagou.
      await confere(M0, {
        'MRR no fim': reais(45_000), Novo: zero, Perdido: zero, Saldo: zero, Pagantes: '2',
        'Entraram no teste': '7', Converteram: '0', Recebido: reais(30_000),
      })
      expect(Number(await cel(M0, 'Gasto com tokens').getAttribute('data-usd'))).toBeCloseTo(0.4, 6)
      expect(Number(await cel(M0, 'Médio por rede').getAttribute('data-usd'))).toBeCloseTo(0.2, 6)
      await expect(cel(M0, 'Médio por rede')).toContainText('(2)')
      await expect(cel(M1, 'Gasto com tokens')).toHaveText('—')

      const plano = (n: string) => p.locator(`[data-plano="[e2e] Plano ${n} ${marca}"]`)
      await expect(p.locator('table[aria-label="Por plano"] tbody tr')).toHaveCount(2)
      for (const [n, mrr, parte] of [['N1', 30_000, '66,7%'], ['N2', 15_000, '33,3%']] as const) {
        await expect(plano(n).locator('td[data-label="Pagantes"]')).toHaveText('1')
        await expect(plano(n).locator('td[data-label="MRR"]')).toHaveText(reais(mrr))
        await expect(plano(n).locator('td[data-label="Parte do MRR"]')).toHaveText(parte)
        await expect(plano(n).locator('td[data-label="Ticket médio"]')).toHaveText(reais(mrr))
      }
    })
  })

  test('Painel: os números do cenário', async ({ browser }) => {
    await comSessao(browser, async p => {
      await p.goto(`${SIS()}/?${grupoNaUrl()}`)
      await expect(p.getByRole('heading', { name: 'Início', exact: true })).toBeVisible()
      await expect(p.getByText('10 redes, 7 novas em 7 dias')).toBeVisible()
      await expect(valor(p, 'mrr')).toHaveText(reais(45_000))
      await expect(nota(p, 'mrr')).toHaveText('2 redes pagantes')
      await expect(p.locator('[data-dinheiro="recebido"]')).toContainText(reais(30_000))
      await expect(valor(p, 'em-teste')).toHaveText('2')
      await expect(nota(p, 'em-teste')).toHaveText('1 acabam em 7 dias')
      // Precisam de atenção, por motivo: C (fatura vencida), H (suspensa sem fatura), F (teste
      // acabando), G (o teste acabou sem assinar), I (desligada).
      for (const [motivo, l] of [['fatura', 'C'], ['atraso', 'H'], ['teste-acabando', 'F'], ['teste-acabou', 'G'], ['desligada', 'I']] as const) {
        await expect(p.locator(`[data-motivo="${motivo}"] li`), motivo).toHaveCount(1)
        await expect(p.locator(`[data-motivo="${motivo}"] li`), motivo).toContainText(`${GRUPO} ${l}`)
      }

      // Os outros quatro números foram para a Receita (o Heitor, 28/12: "seguir com o plano").
      await p.goto(`${SIS()}/relatorios?${grupoNaUrl()}`)
      // Em dia: A, D e E (plano ativo, ligadas).
      await expect(valor(p, 'em-dia')).toHaveText('3')
      await expect(valor(p, 'suspensas')).toHaveText('1')
      await expect(nota(p, 'suspensas')).toHaveText('1 desligadas à mão')
      await expect(valor(p, 'novas')).toHaveText('7')
      await expect(valor(p, 'canceladas')).toHaveText('1')
      await expect(nota(p, 'canceladas')).toHaveText('2 no total')
    })
  })

  test('a rede interna fica fora do Início e da Receita', async ({ browser }) => {
    await gravar('marcar a A como interna', db().from('platform_redes_internas').insert({ tenant_id: redes.A }))
    try {
      await comSessao(browser, async p => {
        for (const rota of ['/', '/relatorios']) {
          await p.goto(`${SIS()}${rota}?${grupoNaUrl()}`)
          await expect(valor(p, 'mrr'), rota).toHaveText(reais(15_000))
        }
      })
    } finally { await gravar('desmarcar', db().from('platform_redes_internas').delete().eq('tenant_id', redes.A!)) }
  })

  test('as redes [sim] não aparecem na lista do Início nem entram nos números', async ({ browser }) => {
    type Ind = { total: number; em_teste: number; ativas: number; mrr_centavos: number; suspensas: number }
    type Rel = { agora: { mrr: number; pagantes: number; em_teste: number } }
    const ler = async () => ({
      ind: (await db().rpc('plataforma_indicadores', { p_somente_teste: false })).data as Ind,
      rel: (await db().rpc('plataforma_relatorio_comercial', { p_somente_teste: false })).data as Rel,
    })
    const antes = await ler()

    // Uma rede de simulação que paga R$ 99 e uma suspensa.
    sim = await novaRede('S', `[sim] ${GRUPO}`)
    await gravar('situação da [sim]', db().from('tenants').update({ plan_status: 'suspended' }).eq('id', sim))
    const depois = await ler()
    expect(depois.ind.total).toBe(antes.ind.total)
    expect(depois.ind.suspensas).toBe(antes.ind.suspensas)
    // Suspensa, ela iria para "Precisam de atenção", mas a simulação não aparece ali
    // (o Heitor, 28/12: "pode esconder as simulações"; era "não tira as redes de teste
    // em nada", 02/12). Em atraso desde muito antes: seria a primeira da lista.
    await gravar('a [sim] no topo da lista', db().from('tenants').update({ em_atraso_desde: '2001-01-01' }).eq('id', sim))
    await comSessao(browser, async p => {
      await p.goto(`${SIS()}/`)
      await expect(p.getByRole('heading', { name: 'Início', exact: true })).toBeVisible()
      await expect(p.getByText(`[sim] ${GRUPO}`)).toHaveCount(0)
      await p.goto(`${SIS()}/relatorios`)
      await expect(valor(p, 'suspensas')).toHaveText(String(antes.ind.suspensas))
    })

    await gravar('a [sim] paga', db().from('tenants').update({ plan_status: 'active' }).eq('id', sim))
    await gravar('assinatura da [sim]', db().from('tenant_subscriptions').insert({ tenant_id: sim, valor_centavos: 9_900, cobranca: 'ativa' }))
    const pagando = await ler()
    expect(pagando.ind).toEqual(antes.ind)
    expect(pagando.rel.agora.mrr).toBe(antes.rel.agora.mrr)
    expect(pagando.rel.agora.pagantes).toBe(antes.rel.agora.pagantes)

    await comSessao(browser, async p => {
      await p.goto(`${SIS()}/relatorios`)
      await expect(valor(p, 'mrr')).toHaveText(reais(antes.rel.agora.mrr))
      await p.goto(`${SIS()}/`)
      await expect(valor(p, 'mrr')).toHaveText(reais(antes.ind.mrr_centavos))
    })

    // Para a limpeza do apoio (que nunca apaga [sim]) levar a rede.
    await gravar('renomear a [sim]', db().from('tenants').update({ name: `[e2e] ${GRUPO} S` }).eq('id', sim))
    if (limpezaAdiada()) adiarRede(sim)
  })
})
