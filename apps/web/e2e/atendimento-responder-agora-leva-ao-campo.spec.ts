import { test, expect, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { apagarAgendamentos } from './apoio/limpeza'
import { responderAnamnese } from './apoio/anamnese'

/**
 * O Heitor, 17/12, fora da lista da Conferência 2 (etapa 3, Busca): "Corrigir".
 * Ao finalizar com a ficha de saúde incompleta, a janela dizia que os campos
 * "estão marcados na página", e a página ficava num ponto em que eles não
 * aparecem. Agora o "Responder agora" leva a página ao primeiro campo marcado,
 * com o foco nele.
 *
 * Numa rede `[e2e]` própria, com quem atende e tem o Prontuário em Gerenciar.
 */

const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede
let profissional: MembroDeTeste
let slug = ''
const agendamentos: string[] = []

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`rc${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  profissional = await criarMembro(`rcp${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Profissional',
    permissoes: [
      { modulo: 'agenda', nivel: 'MANAGE' },
      { modulo: 'atendimento', nivel: 'MANAGE' },
      { modulo: 'clients', nivel: 'VIEW' },
      { modulo: 'medical_records', nivel: 'MANAGE' },
    ],
  })
  expect((await db().from('users').update({ provides_services: true }).eq('id', profissional.userId)).error).toBeNull()
})
test.afterAll(async () => {
  if (rede) {
    await db().from('treatment_plans').delete().eq('branch_id', rede.branchId)
    expect(await apagarAgendamentos(agendamentos), 'a limpeza tem de apagar tudo').toEqual([])
  }
  await profissional?.limpar(); await rede?.limpar()
})

/** Atendimento em curso de uma cliente que respondeu a ficha de saúde, menos "Medicamentos em uso". */
async function atendimentoComAFichaIncompleta(): Promise<string> {
  const cliente = await rede.criarCliente('Ficha incompleta')
  const respostas = await responderAnamnese(cliente, rede.tenantId)
  const { medications: _tirada, ...semUma } = respostas // eslint-disable-line @typescript-eslint/no-unused-vars
  const { data: mr } = await db().from('medical_records').select('general_anamnesis').eq('client_id', cliente).single()
  expect((await db().from('medical_records')
    .update({ general_anamnesis: { ...(mr!.general_anamnesis as object), respostas: semUma } })
    .eq('client_id', cliente)).error).toBeNull()
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: profissional.userId,
    status: 'IN_PROGRESS', source: 'INTERNAL', duration_min: 30, price: 0,
    scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 20 * 60_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  agendamentos.push(data!.id)
  return data!.id
}

const campo = (p: Page, id: string) => p.locator(`[data-anamnese-geral] [data-campo="${id}"]`)

test('"Responder agora" leva a página ao primeiro campo marcado da ficha de saúde, com o foco nele', async ({ browser }) => {
  const id = await atendimentoComAFichaIncompleta()
  const ctx = await browser.newContext({ storageState: profissional.estado })
  try {
    const p = await ctx.newPage()
    await p.goto(`/${slug}/agenda/${id}`)
    const finalizar = p.getByRole('button', { name: 'Finalizar atendimento' })
    await expect(finalizar).toBeEnabled({ timeout: 20_000 })
    // De onde a pessoa estiver: o fim da página.
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await finalizar.click()

    const falta = p.locator('[data-o-que-falta]')
    await expect(falta.getByText('Medicamentos em uso', { exact: true })).toBeVisible()
    await expect(falta).toContainText('Os campos estão marcados na página.')
    await falta.getByRole('button', { name: 'Responder agora' }).click()
    await expect(falta).toHaveCount(0)

    const medicamentos = campo(p, 'medications')
    await expect(medicamentos).toHaveAttribute('data-invalido', 'true')
    await expect(medicamentos, 'a página está no campo marcado').toBeInViewport()
    await expect(medicamentos.locator('textarea, input').first(), 'com o foco nele').toBeFocused()
  } finally {
    await ctx.close()
  }
})
