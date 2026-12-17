import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * Conferência das regras sem teste (17/12), prontuário:
 *  - PT-11: corrigir a evolução não muda o autor (o registro segue com quem o
 *    escreveu, na tela e no pacote LGPD; o "Editado por X em dd/mm", sem a hora,
 *    diz quem corrigiu); a ficha do procedimento do cancelado e da falta não se
 *    preenche (`salvarFichaDoProcedimento` recusa sem gravar).
 *
 * Rede `[e2e]` própria.
 */
test.setTimeout(180_000)

const marca = `pt${Date.now().toString(36)}`
const db = () => banco()
const EVOLUCAO_ANTES = `Evolucao de quem atendeu ${marca}`
const EVOLUCAO_NOVA = `Evolucao corrigida ${marca}`

let rede: OutraRede
let slug = ''
let dona: MembroDeTeste
let nomeDaDona = ''
let nomeDeQuemEscreveu = ''
let cliente = ''
let concluido = ''

async function como(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: m.estado, viewport: { width: 1440, height: 900 } })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function agendamento(status: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: rede.professionalId,
    source: 'INTERNAL', duration_min: 30, price: 0, status,
    scheduled_at: new Date(Date.now() - 26 * 3600_000).toISOString(), ...extra,
  }).select('id').single<{ id: string }>()
  expect(error, status).toBeNull()
  return data!.id
}

test.beforeAll(async () => {
  rede = await criarOutraRede(marca)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  nomeDeQuemEscreveu = (await db().from('users').select('name').eq('id', rede.professionalId).single<{ name: string }>()).data!.name
  dona = await criarMembro(`d${marca}`, {
    tenant: rede.tenantId, rotulo: 'Dona',
    permissoes: [{ modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'medical_records', nivel: 'MANAGE' }, { modulo: 'agenda', nivel: 'MANAGE' }],
  })
  nomeDaDona = (await db().from('users').select('name').eq('id', dona.userId).single<{ name: string }>()).data!.name
  const rows = [{ id: 'r1', fields: [{ id: 'obs', type: 'text', label: 'Observação da ficha' }] }]
  const { data: form, error: eF } = await db().from('forms').insert({ tenant_id: rede.tenantId, name: `Ficha ${marca}`, is_active: true, schema: { rows }, tipo: 'PROCEDIMENTO' }).select('id').single<{ id: string }>()
  expect(eF).toBeNull()
  expect((await db().from('procedures').update({ form_id: form!.id }).eq('id', rede.procedureId)).error).toBeNull()

  cliente = await rede.criarCliente('Helena')
  concluido = await agendamento('COMPLETED', { completed_at: new Date(Date.now() - 25 * 3600_000).toISOString() })
  const { data: pr } = await db().from('medical_records').insert({ client_id: cliente }).select('id').single<{ id: string }>()
  // A evolução escrita por quem atendeu (o profissional da rede, não a dona).
  expect((await db().from('medical_record_entries').insert({
    medical_record_id: pr!.id, appointment_id: concluido, professional_id: rede.professionalId, notes: EVOLUCAO_ANTES,
  })).error).toBeNull()
})

test.afterAll(async () => {
  await db().from('lgpd_requests').delete().eq('client_id', cliente)
  await dona?.limpar()
  await rede?.limpar()
})

test('PT-11: corrigir a evolução não muda o autor; o "Editado por" diz quem corrigiu, com o dia e sem a hora', async ({ browser }) => {
  await como(browser, dona, async p => {
    await p.goto(`/${slug}/agenda/${concluido}`)
    await p.getByRole('button', { name: 'Editar registro' }).click()
    await p.getByLabel('Evolução', { exact: true }).fill(EVOLUCAO_NOVA)
    await p.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect.poll(async () => (await db().from('medical_record_entries').select('notes').eq('appointment_id', concluido).single()).data?.notes).toBe(EVOLUCAO_NOVA)
    await p.reload()
    const editado = p.locator('[data-registro-editado] span', { hasText: 'Editado por' })
    await expect(editado).toHaveText(new RegExp(`^Editado por ${nomeDaDona.replace(/[[\]]/g, '\\$&')} em \\d{2}/\\d{2}$`))
  })
  const { data: entrada } = await db().from('medical_record_entries').select('professional_id').eq('appointment_id', concluido).single<{ professional_id: string }>()
  expect(entrada!.professional_id, 'o registro segue com quem o escreveu').toBe(rede.professionalId)

  // O pacote LGPD diz o mesmo: o atendimento é de quem escreveu, a versão de antes, de quem corrigiu.
  await como(browser, dona, async p => {
    const r = await chamarAcao(p, 'actions/lgpd.ts', 'exportarDadosPelaEquipe', `/admin/clients/${cliente}`, [cliente, { incluirProntuario: true }])
    expect(r.texto).toContain('"ok":true')
  })
  let caminho = ''
  await expect.poll(async () => {
    const { data } = await db().from('lgpd_requests').select('status, export_json_path').eq('client_id', cliente).maybeSingle()
    caminho = (data?.export_json_path as string | null) ?? ''
    return data?.status
  }, { timeout: 60_000 }).toBe('completed')
  const { data: url } = await db().storage.from('lgpd-exports').createSignedUrl(caminho, 60)
  type Atendimento = { profissional: string | null; observacoes: string | null; versoesAnteriores?: { evolucao: string | null; por: string }[] }
  const pacote = await (await fetch(url!.signedUrl)).json() as { prontuario: { atendimentos: Atendimento[] } }
  const atendimento = pacote.prontuario.atendimentos.find(a => a.observacoes === EVOLUCAO_NOVA)
  expect(atendimento?.profissional, 'o nome mostrado é o de quem escreveu').toBe(nomeDeQuemEscreveu)
  expect(atendimento?.versoesAnteriores?.map(v => [v.evolucao, v.por])).toEqual([[EVOLUCAO_ANTES, nomeDaDona]])
})

test('PT-11: a ficha do procedimento do cancelado e da falta não se preenche (a action recusa sem gravar)', async ({ browser }) => {
  const cancelado = await agendamento('CANCELLED', { cancelled_at: new Date().toISOString(), cancellation_reason: 'e2e' })
  const falta = await agendamento('NO_SHOW')
  const emAndamento = await agendamento('IN_PROGRESS', { scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 20 * 60_000).toISOString() })
  const RECUSA = 'Este agendamento foi cancelado ou a cliente não compareceu: não há ficha do atendimento a preencher.'
  await como(browser, dona, async p => {
    for (const id of [cancelado, falta]) {
      const r = await chamarAcao(p, 'actions/anamnesis.ts', 'salvarFichaDoProcedimento', `/${slug}/agenda/${concluido}`,
        [{ appointmentId: id, slug, answers: { obs: 'não deveria gravar' } }])
      expect(r.texto, id === cancelado ? 'o cancelado' : 'a falta').toContain(RECUSA)
    }
    // Controle: a mesma chamada, no atendimento em andamento, grava.
    const ok = await chamarAcao(p, 'actions/anamnesis.ts', 'salvarFichaDoProcedimento', `/${slug}/agenda/${concluido}`,
      [{ appointmentId: emAndamento, slug, answers: { obs: 'grava' } }])
    expect(ok.texto).toContain('"ok":true')
  })
  const { data } = await db().from('medical_record_entries').select('appointment_id').in('appointment_id', [cancelado, falta, emAndamento])
  expect((data ?? []).map(e => e.appointment_id)).toEqual([emAndamento])
})
