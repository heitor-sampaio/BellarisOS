import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { apagarAgendamentos } from './apoio/limpeza'
import { chamarAcao } from './apoio/acao-direta'
import { responderAnamnese } from './apoio/anamnese'

/**
 * O planejador de injetáveis da ficha do procedimento (pedido do Heitor,
 * 2026-10-29): "precisa incluir lá na ficha o planejador dos injetáveis, onde
 * pode abrir um planejamento já feito ou criar um do zero".
 *
 * O campo "Planejador de injetáveis" era um mapa SOLTO: os pontos ficavam só
 * na resposta da ficha, sem ligação com os planejamentos da cliente. Agora,
 * no atendimento, ele é a porta para o planejador de verdade — lista os
 * planejamentos da cliente, cria um novo ligado a ela e abre o MESMO
 * planejador de Planejamento → Injetáveis, com o "Registrar aplicação". A
 * ficha guarda o id do planejamento usado e um RETRATO dos pontos de quando
 * foi salva ou o atendimento finalizado (na transação da conclusão).
 *
 * O plano é da cliente: quem tem o Prontuário vê os planejamentos dela.
 */

const marca = Date.now().toString(36)
const db = () => banco()

const FICHA = `Ficha de toxina ${marca}`
const NOME_DO_MAPA = `Toxina terço superior ${marca}`
const PONTOS = [
  { id: 'p1', x: 0.42, y: 0.28, product: 'Toxina botulínica', dose: 4, unit: 'UI', applied: null, view: 'rosto_f' },
  { id: 'p2', x: 0.58, y: 0.28, product: 'Toxina botulínica', dose: 4, unit: 'UI', applied: null, view: 'rosto_f' },
]
const RECUSA = 'Planejamento de injetáveis não encontrado para esta cliente.'

let rede: OutraRede | null = null
let profissional: MembroDeTeste | null = null
let slug = ''
let fichaId = ''
const clientes: string[] = []

/** O que o caso 1 deixa para o caso da leitura na ficha da cliente. */
let clienteComMapa = ''
let mapaExistente = ''

test.describe.configure({ mode: 'serial', timeout: 120_000 })

test.beforeAll(async () => {
  test.setTimeout(180_000)
  rede = await criarOutraRede(`fpi${marca}`)
  slug = (await db().from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  const { data: ficha, error } = await db().from('forms').insert({
    tenant_id: rede.tenantId, name: FICHA, is_active: true, tipo: 'PROCEDIMENTO',
    schema: { rows: [
      { id: 'r1', fields: [{ id: 'regiao', type: 'text', label: 'Região tratada' }] },
      { id: 'r2', fields: [{ id: 'mapa', type: 'injectable_map', label: 'Planejador de injetáveis', options: ['Toxina botulínica'] }] },
    ] },
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  fichaId = ficha!.id
  expect((await db().from('procedures').update({ name: `[e2e] Toxina ${marca}`, form_id: fichaId, price: 0 })
    .eq('id', rede.procedureId)).error).toBeNull()
  profissional = await criarMembro(`fpip${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Profissional',
    permissoes: [
      { modulo: 'agenda', nivel: 'MANAGE' },
      { modulo: 'clients', nivel: 'VIEW' },
      { modulo: 'medical_records', nivel: 'MANAGE' },
    ],
  })
  expect((await db().from('users').update({ provides_services: true }).eq('id', profissional.userId)).error).toBeNull()
})

test.afterAll(async () => {
  if (!rede) return
  if (clientes.length) await db().from('injectable_applications').delete().in('client_id', clientes)
  await db().from('injectable_maps').delete().eq('tenant_id', rede.tenantId)
  const { data: ags } = await db().from('appointments').select('id').eq('branch_id', rede.branchId)
  const falhas = await apagarAgendamentos((ags ?? []).map(a => a.id as string))
  expect(falhas, 'a limpeza tem de apagar tudo').toEqual([])
  await db().from('procedures').update({ form_id: null }).eq('id', rede.procedureId)
  if (fichaId) await db().from('forms').delete().eq('id', fichaId)
  await profissional?.limpar()
  await rede.limpar()
})

async function cliente(rotulo: string): Promise<string> {
  const id = await rede!.criarCliente(rotulo)
  clientes.push(id)
  // A ficha de saúde respondida (as obrigatórias): desde a revisão do Heitor de
  // 2026-10-29, a obrigatória sem resposta barra o "Finalizar atendimento".
  await responderAnamnese(id, rede!.tenantId)
  return id
}

async function mapaDa(clientId: string, nome: string, pontos: unknown[] = PONTOS): Promise<string> {
  const { data, error } = await db().from('injectable_maps').insert({
    tenant_id: rede!.tenantId, branch_id: rede!.branchId, client_id: clientId, name: `[e2e] ${nome}`, view: 'rosto_f', points: pontos,
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}

async function atendimentoEmCurso(clientId: string, status = 'IN_PROGRESS'): Promise<string> {
  const { data, error } = await db().from('appointments').insert({
    branch_id: rede!.branchId, client_id: clientId, procedure_id: rede!.procedureId, professional_id: profissional!.userId,
    status, source: 'INTERNAL', duration_min: 30, price: 0,
    scheduled_at: new Date(Date.now() - 30 * 60_000).toISOString(), started_at: new Date(Date.now() - 20 * 60_000).toISOString(),
    ...(status === 'COMPLETED' ? { completed_at: new Date().toISOString() } : {}),
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}

async function como(browser: Browser, fn: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ storageState: profissional!.estado })
  try { await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function finalizar(p: Page, id: string) {
  await p.getByRole('button', { name: 'Finalizar atendimento' }).click()
  await p.getByRole('button', { name: 'Confirmar conclusão' }).click()
  await expect.poll(async () => (await db().from('appointments').select('status').eq('id', id).single()).data?.status).toBe('COMPLETED')
}

type RespostaDoMapa = {
  planejamento?: { id: string; nome: string }
  points?: { id: string; dose: number }[]
  retratoEm?: string
}

async function mapaNaFicha(id: string): Promise<RespostaDoMapa | null> {
  const { data, error } = await db().from('medical_record_entries').select('form_data').eq('appointment_id', id).maybeSingle()
  expect(error).toBeNull()
  const ficha = (data?.form_data as { ficha?: { formId: string; answers: Record<string, unknown> } } | null)?.ficha
  return (ficha?.answers?.mapa as RespostaDoMapa | undefined) ?? null
}

test('abre pelo campo o planejamento que a cliente já tem, registra a aplicação e o "Finalizar" guarda o retrato', async ({ browser }) => {
  clienteComMapa = await cliente('Com mapa')
  mapaExistente = await mapaDa(clienteComMapa, NOME_DO_MAPA)
  const id = await atendimentoEmCurso(clienteComMapa)

  await como(browser, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    const campo = p.locator('[data-campo="mapa"]')
    // O campo lista os planejamentos DA CLIENTE (não um mapa em branco).
    await campo.getByText(NOME_DO_MAPA).click()
    // O mesmo planejador do Planejamento → Injetáveis: os pontos dele, e o
    // "Registrar aplicação" porque está dentro do atendimento.
    await expect(campo.getByRole('heading', { name: `[e2e] ${NOME_DO_MAPA}` })).toBeVisible()
    await campo.getByRole('button', { name: 'Registrar aplicação' }).click()
    await expect(campo.getByText('Aplicação registrada neste atendimento.')).toBeVisible()
    await finalizar(p, id)
  })

  const mapa = await mapaNaFicha(id)
  expect(mapa, 'a ficha guarda o planejamento usado').not.toBeNull()
  expect(mapa!.planejamento).toEqual({ id: mapaExistente, nome: `[e2e] ${NOME_DO_MAPA}` })
  // O "Registrar aplicação" copia a dose prevista nos pontos sem a aplicada (o Heitor, 27/11: "Um botão só,
  // "Registrar aplicação" (a proposta)"): o retrato leva a dose aplicada de cada ponto.
  expect(mapa!.points, 'o retrato dos pontos do planejamento').toEqual(PONTOS.map(p => ({ ...p, applied: p.dose })))
  expect(mapa!.retratoEm).toBeTruthy()

  const { data: aplicacoes } = await db().from('injectable_applications').select('appointment_id, map_id').eq('client_id', clienteComMapa)
  expect(aplicacoes, 'a aplicação fica ligada ao atendimento').toEqual([{ appointment_id: id, map_id: mapaExistente }])

  // O retrato é DAQUELE dia: o planejamento mudar depois não mexe no prontuário.
  expect((await db().from('injectable_maps').update({ points: [] }).eq('id', mapaExistente)).error).toBeNull()
  expect((await mapaNaFicha(id))!.points).toEqual(PONTOS.map(p => ({ ...p, applied: p.dose })))
  expect((await db().from('injectable_maps').update({ points: PONTOS }).eq('id', mapaExistente)).error).toBeNull()
})

test('cria pelo campo um planejamento novo, ligado à cliente; salvar a ficha e finalizar retratam o planejamento salvo', async ({ browser }) => {
  const nova = await cliente('Sem mapa')
  const id = await atendimentoEmCurso(nova)

  await como(browser, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    const campo = p.locator('[data-campo="mapa"]')
    await expect(campo.getByText('Nenhum planejamento de injetáveis ainda.')).toBeVisible()
    await campo.getByRole('button', { name: 'Novo planejamento' }).click()
    const ilustracao = campo.locator('svg:has(image)')
    await expect(ilustracao).toBeVisible()
    await ilustracao.click({ position: { x: 120, y: 90 } })
    await campo.getByRole('button', { name: 'Salvar planejamento' }).click()
    await expect(campo.getByText('Planejamento salvo.')).toBeVisible()
    await p.getByRole('button', { name: 'Salvar ficha' }).click()
    await expect(p.getByText('Salvo', { exact: true })).toBeVisible()

    const { data: criados } = await db().from('injectable_maps').select('id, client_id').eq('client_id', nova)
    expect(criados, 'o planejamento novo nasce ligado à cliente').toHaveLength(1)
    const salvo = await mapaNaFicha(id)
    expect(salvo?.planejamento?.id, '"Salvar ficha" guarda o planejamento usado').toBe(criados![0]!.id)
    expect(salvo?.points, 'e o retrato do que estava salvo nele').toHaveLength(1)

    // Mais um ponto depois de salvar a ficha: o "Finalizar" retrata de novo.
    await ilustracao.click({ position: { x: 160, y: 90 } })
    await campo.getByRole('button', { name: 'Salvar planejamento' }).click()
    // A mensagem do primeiro "Salvar planejamento" ainda está na tela: quem
    // diz que o segundo gravou é o banco (completa de 18/11 — finalizava antes).
    await expect.poll(async () => {
      const { data } = await db().from('injectable_maps').select('points').eq('id', criados![0]!.id).single<{ points: unknown[] }>()
      return data?.points?.length ?? 0
    }, { message: 'o segundo ponto foi salvo no planejamento' }).toBe(2)
    await finalizar(p, id)
  })

  const mapa = await mapaNaFicha(id)
  expect(mapa?.points, 'o retrato é o do planejamento ao finalizar').toHaveLength(2)
})

test('o endpoint recusa retratar o planejamento de OUTRA cliente pelo id', async ({ browser }) => {
  const atendida = await cliente('Atendida')
  const outra = await cliente('Outra')
  const daAtendida = await mapaDa(atendida, `Mapa da atendida ${marca}`)
  const daOutra = await mapaDa(outra, `Mapa da outra ${marca}`)
  const id = await atendimentoEmCurso(atendida)
  const rota = `/${slug}/agenda/${id}`
  const resposta = (mapId: string) => ({ regiao: 'Glabela', mapa: { view: 'rosto_f', points: [], planejamento: { id: mapId, nome: '' } } })

  await como(browser, async p => {
    const recusada = await chamarAcao(p, 'actions/anamnesis.ts', 'salvarFichaDoProcedimento', rota,
      [{ appointmentId: id, slug, answers: resposta(daOutra) }])
    expect(recusada.texto).toContain(RECUSA)
    expect(await mapaNaFicha(id), 'nada foi gravado').toBeNull()

    // Controle: o planejamento da própria cliente passa, com o retrato do gravado.
    const aceita = await chamarAcao(p, 'actions/anamnesis.ts', 'salvarFichaDoProcedimento', rota,
      [{ appointmentId: id, slug, answers: resposta(daAtendida) }])
    expect(aceita.texto).not.toContain(RECUSA)
  })
  const mapa = await mapaNaFicha(id)
  expect(mapa?.planejamento?.id).toBe(daAtendida)
  expect(mapa?.points).toEqual(PONTOS)
})

test('na ficha da cliente, o retrato se lê e leva ao planejamento; a ficha antiga, de mapa solto, continua como está', async ({ browser }) => {
  test.skip(!clienteComMapa, 'depende do primeiro caso')
  // Uma ficha de antes: o mapa solto, só na resposta.
  const antigo = await atendimentoEmCurso(clienteComMapa, 'COMPLETED')
  const { data: prontuario } = await db().from('medical_records').select('id').eq('client_id', clienteComMapa).single<{ id: string }>()
  expect((await db().from('medical_record_entries').insert({
    medical_record_id: prontuario!.id, appointment_id: antigo, professional_id: profissional!.userId,
    created_at: new Date(Date.now() - 86_400_000 * 30).toISOString(),
    form_data: { ficha: {
      formId: fichaId, name: FICHA,
      rows: [{ id: 'r2', fields: [{ id: 'mapa', type: 'injectable_map', label: 'Planejador de injetáveis', options: ['Toxina botulínica'] }] }],
      answers: { mapa: { view: 'rosto_f', points: [PONTOS[0]], confirmedAt: null } },
    } },
  })).error).toBeNull()

  await como(browser, async p => {
    await p.goto(`/${slug}/clients/${clienteComMapa}?aba=fichas`)
    const doPlanejamento = p.locator('[data-retrato-do-planejamento]')
    await expect(doPlanejamento).toHaveCount(1)
    await expect(doPlanejamento.getByText(`[e2e] ${NOME_DO_MAPA}`)).toBeVisible()
    await expect(doPlanejamento.getByText('2 pontos marcados', { exact: false })).toBeVisible()
    // A ficha antiga: o mapa solto, em leitura, como era.
    await expect(p.getByText('1 ponto marcado', { exact: false })).toBeVisible()
    // Fora do atendimento, nada de confirmar ou registrar aplicação.
    await expect(p.getByRole('button', { name: 'Confirmar aplicação' })).toHaveCount(0)
    await expect(p.getByRole('button', { name: 'Registrar aplicação' })).toHaveCount(0)

    const abrir = doPlanejamento.getByRole('link', { name: 'Abrir planejamento' })
    await expect(abrir).toHaveAttribute('href', new RegExp(`aberto=${mapaExistente}`))
    await abrir.click()
    await expect(p.getByRole('heading', { name: `[e2e] ${NOME_DO_MAPA}` })).toBeVisible()
  })
})

test('atend-12: o planejamento escolhido sem nenhum ponto pede confirmação — e o servidor só conclui com ela', async ({ browser }) => {
  const vazia = await cliente('Plano vazio')
  const NOME = `Sem pontos ${marca}`
  await mapaDa(vazia, NOME, [])
  const id = await atendimentoEmCurso(vazia)
  await como(browser, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    const campo = p.locator('[data-campo="mapa"]')
    await campo.getByText(NOME).click()
    await expect(campo.getByRole('heading', { name: `[e2e] ${NOME}` })).toBeVisible()
    await p.getByRole('button', { name: 'Finalizar atendimento' }).click()
    await p.getByRole('button', { name: 'Confirmar conclusão' }).click()
    // O servidor não concluiu: pede a confirmação.
    await expect(p.locator('[data-planejamento-vazio]')).toContainText(`O planejamento "[e2e] ${NOME}" não tem nenhum ponto. Continuar?`)
    expect((await db().from('appointments').select('status').eq('id', id).single()).data?.status).toBe('IN_PROGRESS')
    await p.getByRole('button', { name: 'Continuar sem pontos' }).click()
    await expect.poll(async () => (await db().from('appointments').select('status').eq('id', id).single()).data?.status).toBe('COMPLETED')
  })
  const mapa = await mapaNaFicha(id)
  expect(mapa?.planejamento?.nome).toBe(`[e2e] ${NOME}`)
  expect(mapa?.points).toEqual([])
})

test('atend-12: gerar o plano com o planejamento sem ponto também pergunta, e só a resposta gera', async ({ browser }) => {
  const vazia = await cliente('Plano vazio 2')
  const NOME = `Sem pontos plano ${marca}`
  await mapaDa(vazia, NOME, [])
  const id = await atendimentoEmCurso(vazia)
  await como(browser, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    await p.getByPlaceholder('Anote o que o cliente relatou: queixas estéticas, objetivos, histórico de tratamentos anteriores…').fill(`Rugas ${marca}`)
    const campo = p.locator('[data-campo="mapa"]')
    await campo.getByText(NOME).click()
    await expect(campo.getByRole('heading', { name: `[e2e] ${NOME}` })).toBeVisible()
    await p.getByRole('button', { name: 'Nova sessão' }).click()
    await p.getByRole('button', { name: 'Adicionar procedimento' }).click()
    await p.locator('select').filter({ hasText: 'Selecionar procedimento…' }).selectOption({ label: `[e2e] Toxina ${marca}` })
    await p.getByRole('button', { name: 'Gerar plano · a cliente vai pensar' }).click()
    await expect(p.getByRole('alertdialog').locator('[data-planejamento-vazio]')).toContainText(`O planejamento "[e2e] ${NOME}" não tem nenhum ponto. Continuar?`)
    // O rascunho já existe: o editor da avaliação grava sozinho (o Heitor, 02/12, R78: "sim, o cartão da
    // avaliação também grava sozinho"). Sem a resposta, o plano não é gerado: continua rascunho.
    await expect.poll(async () => (await db().from('treatment_plans').select('status').eq('evaluation_appointment_id', id)).data, 'sem a resposta, nada')
      .toEqual([{ status: 'DRAFT' }])
    await p.getByRole('button', { name: 'Continuar sem pontos' }).click()
    await expect.poll(async () => (await db().from('treatment_plans').select('status').eq('evaluation_appointment_id', id)).data)
      .toEqual([{ status: 'PROPOSED' }])
  })
})

// D6 da 7ª simulação: a Rita marcou 3 pontos e usou "Registrar aplicação" por
// Planejamento → Injetáveis; o campo do planejador da ficha ficou vazio, e o
// prontuário dizia "Nenhum ponto marcado" com a aplicação gravada. O campo
// liga o planejamento que tem a aplicação DESTE atendimento.
test('D6: a aplicação registrada por Planejamento → Injetáveis chega ao campo da ficha e ao prontuário', async ({ browser }) => {
  const ana = await cliente('Ana D6')
  const NOME = `Aplicado pelo planejamento ${marca}`
  const mapaId = await mapaDa(ana, NOME)
  const outro = await mapaDa(ana, `Outro planejamento ${marca}`)
  const id = await atendimentoEmCurso(ana)
  // A aplicação feita pela sub-aba Planejamento → Injetáveis do atendimento.
  expect((await db().from('injectable_applications').insert({
    client_id: ana, map_id: mapaId, appointment_id: id, professional_id: profissional!.userId,
    view: 'rosto_f', points: PONTOS, totals: { 'Toxina botulínica': { planned: 8, applied: 0, unit: 'UI' } },
  })).error).toBeNull()

  await como(browser, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    const campo = p.locator('[data-campo="mapa"]')
    // O campo já abre o planejamento com a aplicação deste atendimento.
    await expect(campo.getByRole('heading', { name: `[e2e] ${NOME}` }), 'o campo liga o planejamento aplicado').toBeVisible()
    await campo.getByRole('button', { name: 'Voltar' }).click()
    await expect(campo.getByRole('button', { name: new RegExp(NOME) }).locator('[data-aplicado-neste-atendimento]'),
      'a lista diz qual foi aplicado aqui').toBeVisible()
    await expect(campo.locator('[data-aplicado-neste-atendimento]')).toHaveCount(1)
    await expect(campo.getByText(`[e2e] Outro planejamento ${marca}`)).toBeVisible()
    await campo.getByText(`[e2e] ${NOME}`).click()
    await finalizar(p, id)
  })
  const mapa = await mapaNaFicha(id)
  expect(mapa?.planejamento?.id, 'o prontuário tem o planejamento aplicado').toBe(mapaId)
  expect(mapa?.points).toEqual(PONTOS)
  expect(outro).toBeTruthy()
})

test('D6: salvar a ficha com o campo vazio (o mapa solto vazio) liga o planejamento aplicado — no servidor', async ({ browser }) => {
  const ana = await cliente('Ana D6 salva')
  const mapaId = await mapaDa(ana, `Aplicado salvo ${marca}`)
  const id = await atendimentoEmCurso(ana)
  expect((await db().from('injectable_applications').insert({
    client_id: ana, map_id: mapaId, appointment_id: id, professional_id: profissional!.userId,
    view: 'rosto_f', points: PONTOS, totals: {},
  })).error).toBeNull()
  const rota = `/${slug}/agenda/${id}`
  await como(browser, async p => {
    // A ficha salva com o mapa solto vazio — o que estava no banco da Ana.
    await chamarAcao(p, 'actions/anamnesis.ts', 'salvarFichaDoProcedimento', rota,
      [{ appointmentId: id, slug, answers: { regiao: 'Glabela', mapa: { view: 'rosto_f', points: [] } } }])
  })
  const mapa = await mapaNaFicha(id)
  expect(mapa?.planejamento?.id, 'salvar a ficha vazia liga o planejamento aplicado neste atendimento').toBe(mapaId)
  expect(mapa?.points).toEqual(PONTOS)
})

// A35: cada clique em "Novo planejamento" criava um vazio (4 na ficha da Ana).
test('A35: "Novo planejamento" reaproveita o vazio da cliente em vez de criar outro', async ({ browser }) => {
  const nova = await cliente('Sem mapa A35')
  const id = await atendimentoEmCurso(nova)
  await como(browser, async p => {
    await p.goto(`/${slug}/agenda/${id}`)
    const campo = p.locator('[data-campo="mapa"]')
    await campo.getByRole('button', { name: 'Novo planejamento' }).click()
    await expect(campo.locator('svg:has(image)')).toBeVisible()
    await campo.getByRole('button', { name: 'Voltar' }).click()
    await campo.getByRole('button', { name: 'Novo planejamento' }).click()
    await expect(campo.locator('svg:has(image)')).toBeVisible()
  })
  const { data: criados } = await db().from('injectable_maps').select('id').eq('client_id', nova)
  expect(criados, 'um planejamento vazio só').toHaveLength(1)
})
