import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { apagarAgendamentos } from './apoio/limpeza'
import { chamarAcao } from './apoio/acao-direta'
import { responderAnamnese } from './apoio/anamnese'

/**
 * FI-07 (o Heitor, 2026-10-29: "tudo que for obrigatório é obrigatório e
 * barra qualquer progressão se não for feito"): a obrigatória sem resposta
 * barra o "Salvar ficha" — a de atendimento e a de saúde, pela equipe — NO
 * SERVIDOR, não só na tela.
 *
 * A Conferência 2 (11/12, AT7) achou as duas ações aceitando a obrigatória em
 * branco quando chamadas sem a tela: `salvarFichaDoProcedimento` gravou a
 * "Queixa principal" vazia, e `salvarAnamneseGeral` fechou a ficha de saúde
 * sem "Medicamentos em uso" ("Respondida pela equipe"). A tela já barrava;
 * o servidor, não.
 */

const marca = Date.now().toString(36)
const db = () => banco()
const FICHA = `Ficha do salvar ${marca}`

let rede: OutraRede | null = null
let membro: MembroDeTeste | null = null
let slug = ''
let fichaId = ''

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: membro!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function atendimentoEmCurso(rotulo: string): Promise<{ id: string; cliente: string }> {
  const cliente = await rede!.criarCliente(rotulo)
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede!.branchId, client_id: cliente, procedure_id: rede!.procedureId, professional_id: membro!.userId,
    status: 'IN_PROGRESS', source: 'INTERNAL', duration_min: 30, price: 0,
    scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 20 * 60_000).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return { id: data!.id, cliente }
}

const respostasGravadas = async (agendamento: string) =>
  ((await db().from('medical_record_entries').select('form_data').eq('appointment_id', agendamento).maybeSingle())
    .data?.form_data as { ficha?: { answers?: Record<string, unknown> } } | null)?.ficha?.answers ?? null

const anamneseGravada = async (cliente: string) =>
  (await db().from('medical_records').select('general_anamnesis').eq('client_id', cliente).maybeSingle())
    .data?.general_anamnesis as { respostas?: Record<string, unknown>; origem?: string } | null

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`sf${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const { data: ficha, error } = await db().from('forms').insert({
    tenant_id: rede.tenantId, name: FICHA, is_active: true, tipo: 'PROCEDIMENTO',
    schema: { rows: [
      { id: 'r1', fields: [
        { id: 'queixa', type: 'text', label: 'Queixa principal', required: true },
        { id: 'detalhe', type: 'text', label: 'Detalhe' },
      ] },
    ] },
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  fichaId = ficha!.id
  expect((await db().from('procedures').update({ form_id: fichaId, price: 0 }).eq('id', rede.procedureId)).error).toBeNull()
  // A ficha (de atendimento e de saúde) é do Prontuário em Gerenciar (UM4).
  membro = await criarMembro(`sfm${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Prontuário',
    permissoes: [
      { modulo: 'agenda', nivel: 'MANAGE' },
      { modulo: 'atendimento', nivel: 'MANAGE' },
      { modulo: 'clients', nivel: 'VIEW' },
      { modulo: 'medical_records', nivel: 'MANAGE' },
    ],
  })
  expect((await db().from('users').update({ provides_services: true }).eq('id', membro.userId)).error).toBeNull()
})
test.afterAll(async () => {
  if (rede) {
    const { data: ags } = await db().from('appointments').select('id').eq('branch_id', rede.branchId)
    expect(await apagarAgendamentos((ags ?? []).map(a => a.id as string)), 'a limpeza tem de apagar tudo').toEqual([])
    await db().from('procedures').update({ form_id: null }).eq('id', rede.procedureId)
    await db().from('forms').delete().eq('id', fichaId)
  }
  await membro?.limpar(); await rede?.limpar()
})

test('o "Salvar ficha de atendimento" com a obrigatória em branco é recusado no servidor; respondida, grava', async ({ browser }) => {
  const { id } = await atendimentoEmCurso(`Salvar ficha ${marca}`)
  const rota = `/${slug}/agenda/${id}`
  await como(browser, async p => {
    const vazia = await chamarAcao(p, 'actions/anamnesis.ts', 'salvarFichaDoProcedimento', rota,
      [{ appointmentId: id, slug, answers: { queixa: '', detalhe: 'só o detalhe' } }])
    expect(vazia.texto).toContain('Falta preencher')
    expect(vazia.texto).toContain('na ficha de atendimento.')
    expect(vazia.texto).not.toContain('"ok":true')
    expect(await respostasGravadas(id), 'nada se grava com a obrigatória em branco').toBeNull()

    const semAChave = await chamarAcao(p, 'actions/anamnesis.ts', 'salvarFichaDoProcedimento', rota,
      [{ appointmentId: id, slug, answers: { detalhe: 'sem a pergunta' } }])
    expect(semAChave.texto).toContain('na ficha de atendimento.')
    expect(await respostasGravadas(id)).toBeNull()

    // O controle: respondida, a mesma ação grava.
    const cheia = await chamarAcao(p, 'actions/anamnesis.ts', 'salvarFichaDoProcedimento', rota,
      [{ appointmentId: id, slug, answers: { queixa: 'Manchas', detalhe: '' } }])
    expect(cheia.texto).toContain('"ok":true')
    expect((await respostasGravadas(id))?.queixa).toBe('Manchas')
  })
})

test('o "Salvar" da ficha de saúde pela equipe com obrigatória em branco é recusado no servidor; completa, grava', async ({ browser }) => {
  const { id, cliente } = await atendimentoEmCurso(`Salvar saúde ${marca}`)
  const rota = `/${slug}/agenda/${id}`
  // As respostas que cobrem todas as obrigatórias da ficha da rede — tiradas
  // da gravação direta do apoio, que depois se apaga.
  const completas = await responderAnamnese(cliente, rede!.tenantId)
  expect(Object.keys(completas).length, 'a ficha padrão tem obrigatórias').toBeGreaterThan(0)
  expect((await db().from('medical_records').update({ general_anamnesis: null }).eq('client_id', cliente)).error).toBeNull()
  const umaObrigatoria = Object.keys(completas)[0]!
  const semUma = Object.fromEntries(Object.entries(completas).filter(([k]) => k !== umaObrigatoria))

  await como(browser, async p => {
    const vazia = await chamarAcao(p, 'actions/pre-atendimento.ts', 'salvarAnamneseGeral', rota, [{ clientId: cliente, respostas: {} }])
    expect(vazia.texto).toContain('na ficha de saúde.')
    expect(vazia.texto).not.toContain('"ok":true')
    expect(await anamneseGravada(cliente), 'a ficha de saúde não se envia vazia').toBeNull()

    const faltando = await chamarAcao(p, 'actions/pre-atendimento.ts', 'salvarAnamneseGeral', rota, [{ clientId: cliente, respostas: semUma }])
    expect(faltando.texto).toContain('na ficha de saúde.')
    expect(await anamneseGravada(cliente), 'nem com uma obrigatória em branco').toBeNull()

    const cheia = await chamarAcao(p, 'actions/pre-atendimento.ts', 'salvarAnamneseGeral', rota, [{ clientId: cliente, respostas: completas }])
    expect(cheia.texto).toContain('"ok":true')
    expect((await anamneseGravada(cliente))?.origem).toBe('EQUIPE')
  })
})
