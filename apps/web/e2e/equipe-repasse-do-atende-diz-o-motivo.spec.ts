import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { diaEmQueAUnidadeAbre } from './apoio/datas'

/**
 * R106 (o Heitor, 11/12, na página de perguntas: "A linha que fica diz o motivo,
 * como a regra"). A AG-67 diz que o "Repassar todos para" diz o motivo ("X está
 * fora do horário de atendimento nesse horário: escolha outra pessoa."). Na
 * Conferência 2 (11/12), o caminho do Desativar dizia; o de desmarcar o "Atende"
 * não: com a Rita só num dia da semana, "Todos para: Rita" levou o agendamento
 * desse dia e deixou o do outro com quem saiu, sem frase nenhuma.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let dona: MembroDeTeste | null = null
let paula: MembroDeTeste | null = null
let rita: MembroDeTeste | null = null
let cliente = ''

async function como(browser: Browser, estado: string, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const nome = async (m: MembroDeTeste) => (await db().from('users').select('name').eq('id', m.userId).single<{ name: string }>()).data!.name
const em = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`).toISOString()
const diaDaSemana = (dia: string) => new Date(`${dia}T12:00:00-03:00`).getUTCDay()

async function agendar(prof: MembroDeTeste, quando: string): Promise<string> {
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede!.branchId, client_id: cliente, procedure_id: rede!.procedureId, professional_id: prof.userId,
    scheduled_at: quando, duration_min: 60, price: 100, status: 'SCHEDULED',
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}

test.use({ storageState: { cookies: [], origins: [] } })

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`rm${marca}`)
  expect((await db().from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  cliente = await rede.criarCliente('Sofia')
  dona = await criarMembro(`rmd${marca}`, { tenant: rede.tenantId, donoDaRede: true, rotulo: 'Dona', permissoes: [] })
  paula = await criarMembro(`rmp${marca}`, { tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Paula', permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }] })
  rita = await criarMembro(`rmr${marca}`, { tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Rita', permissoes: [{ modulo: 'agenda', nivel: 'VIEW' }] })
  for (const m of [paula, rita]) expect((await db().from('users').update({ atende_em: [rede.branchId] }).eq('id', m.userId)).error).toBeNull()
})

test.afterAll(async () => {
  for (const m of [dona, paula, rita]) if (m) await db().from('domain_events').delete().eq('entidade_id', m.userId)
  await rita?.limpar(); await paula?.limpar(); await dona?.limpar()
  await rede?.limpar()
})

test('desmarcar o "Atende": o "Todos para" diz por que o agendamento fora do horário da escolhida ficou', async ({ browser }) => {
  const diaDela = diaEmQueAUnidadeAbre(3)
  let outroDia = diaEmQueAUnidadeAbre(4)
  if (outroDia === diaDela) outroDia = diaEmQueAUnidadeAbre(5)
  // A Rita atende só no dia da semana do primeiro agendamento.
  const fechado = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [] as { de: string; ate: string }[]]))
  fechado[diaDaSemana(diaDela)] = [{ de: '08:00', ate: '20:00' }]
  expect((await db().from('users').update({ horario: { dias: fechado } }).eq('id', rita!.userId)).error).toBeNull()

  const noDiaDela = await agendar(paula!, em(diaDela, '10:00'))
  const noOutroDia = await agendar(paula!, em(outroDia, '10:00'))
  const nomeDaPaula = await nome(paula!)
  const nomeDaRita = await nome(rita!)

  await como(browser, dona!.estado, async p => {
    await p.goto('/admin/team')
    await p.getByTitle(`Editar ${nomeDaPaula}`).click()
    const modal = p.getByRole('dialog')
    await modal.getByRole('checkbox', { name: /Atende clientes/ }).uncheck()
    await modal.getByRole('button', { name: 'Salvar' }).click()
    const repasse = modal.locator('[data-repasse-do-atende]')
    await expect(repasse).toContainText(`${nomeDaPaula} tem 2 agendamentos em aberto`)
    await repasse.getByLabel('Todos para').selectOption({ label: nomeDaRita })

    const linhaDela = repasse.locator(`[data-agendamento="${noDiaDela}"]`)
    const linhaDoOutro = repasse.locator(`[data-agendamento="${noOutroDia}"]`)
    await expect(linhaDela.getByRole('combobox')).toHaveValue(rita!.userId)
    await expect(linhaDoOutro.getByRole('combobox')).toHaveValue('')
    await expect(linhaDoOutro, 'a linha que fica diz o motivo').toContainText(
      `${nomeDaRita} está fora do horário de atendimento nesse horário: escolha outra pessoa.`)
    await expect(linhaDela).not.toContainText('escolha outra pessoa')

    await modal.getByRole('button', { name: 'Salvar e repassar' }).click()
    await expect(modal).toHaveCount(0)
  })
  const prof = async (id: string) => (await db().from('appointments').select('professional_id').eq('id', id).single<{ professional_id: string }>()).data!.professional_id
  expect(await prof(noDiaDela), 'o do dia dela foi para a Rita').toBe(rita!.userId)
  expect(await prof(noOutroDia), 'o do outro dia ficou com a Paula').toBe(paula!.userId)
})
