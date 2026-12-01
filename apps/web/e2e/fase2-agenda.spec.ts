import { test, expect } from '@playwright/test'
import { banco, unidadeQueAtende, nomeDeTeste, PREFIXO } from './apoio/banco'
import { apagarAgendamentos, apagarClientes } from './apoio/limpeza'
import { chamarAcaoComFormulario } from './apoio/acao-direta'

/**
 * Agendar e conduzir o atendimento sem sair do `/admin`.
 *
 * Era o buraco que começou tudo: a rede via a agenda das unidades e não
 * conseguia marcar nada, e o card só abria a sessão inteira — confirmar,
 * remarcar, no-show e cancelar existiam apenas no portal da unidade.
 *
 * Tudo que este arquivo cria nasce com o prefixo `[e2e]` e é apagado no fim,
 * por esse prefixo. Nada cadastrado à mão é tocado.
 */

const nomeCliente = nomeDeTeste('Cliente agenda')
const telefone    = '47988' + String(Date.now()).slice(-6)

let appointmentId: string | null = null
let clientId:      string | null = null

/**
 * Um dia bem à frente e um horário fora do expediente.
 *
 * A validação de conflito é real: marcar às 10:00 de amanhã esbarra na agenda
 * que já existe no banco de desenvolvimento, e o teste falharia por dado de
 * ambiente em vez de por defeito.
 */
function diaDeTeste() {
  const d = new Date()
  d.setDate(d.getDate() + 30)
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
  return { dia, local: `${dia}T07:05`, remarcado: `${dia}T07:40` }
}

test.afterAll(async () => {
  // O teste que cai antes de ler o que gravou (o "Agendando…" lento da
  // completa de 06/11, com o banco engasgado) deixava o agendamento e a ficha
  // para trás — e a rodada seguinte, no mesmo dia, esbarrava no choque com
  // eles. Acha pelo nome da ficha rápida, que é só deste teste.
  if (!clientId) {
    const { data } = await banco().from('clients').select('id').eq('name', nomeCliente).maybeSingle()
    clientId = (data?.id as string | undefined) ?? null
  }
  const ids = appointmentId ? [appointmentId]
    : clientId ? ((await banco().from('appointments').select('id').eq('client_id', clientId)).data ?? []).map(a => a.id as string)
    : []
  // Pela limpeza central: aqui o `delete` do cliente falhava calado (a conta de
  // fidelidade que nasce junto travava a FK) e deixou 78 clientes `[e2e]`.
  const falhas = ids.length ? await apagarAgendamentos(ids) : []
  if (clientId) await apagarClientes([clientId], falhas)
  expect(falhas, 'a limpeza do teste tem de apagar tudo que ele criou').toEqual([])
})

test('agenda pela rede: marcar com nome e telefone, confirmar, remarcar e cancelar', async ({ page }) => {
  const { dia, local, remarcado } = diaDeTeste()
  const unidade = await unidadeQueAtende()
  test.skip(unidade === null, 'nenhuma unidade ativa tem profissional que atende — falta cadastro, não é defeito da tela')

  await page.goto(`/admin/agenda?date=${dia}`)
  await page.getByRole('button', { name: 'Agendar' }).click()

  // -- Marcar só com nome e telefone -----------------------------------------
  const modal = page.locator('form').filter({ has: page.locator('input[name="client_name"], input[placeholder*="Buscar cliente"]') }).first()
  await expect(page.getByText('Novo agendamento')).toBeVisible()

  // A unidade é escolhida dentro da ação: é ela que tem sala, profissional e agenda.
  const selectUnidade = modal.locator('select').first()
  await selectUnidade.selectOption({ label: unidade!.name })

  await page.getByRole('button', { name: 'Novo cliente', exact: true }).click()
  await page.locator('input[name="client_name"]').fill(nomeCliente)
  await page.locator('input[name="client_phone"]').fill(telefone)

  // Procedimento e profissional só chegam depois que a unidade responde.
  const procedimento = modal.locator('select[name="procedure_id"]')
  const profissional = modal.locator('select[name="professional_id"]')
  await expect(procedimento.locator('option')).not.toHaveCount(1)
  await expect(profissional.locator('option')).not.toHaveCount(1)
  await procedimento.selectOption({ index: 1 })
  await profissional.selectOption({ index: 1 })
  await modal.locator('input[type="datetime-local"]').fill(local)

  await page.getByRole('button', { name: 'Confirmar agendamento' }).click()
  await expect(page.getByText('Novo agendamento')).toBeHidden()

  // -- O que foi gravado -----------------------------------------------------
  const db = banco()
  const { data: cliente } = await db
    .from('clients').select('id, name, phone, document, email')
    .eq('name', nomeCliente).maybeSingle()
  expect(cliente, 'o cadastro rápido deveria ter criado o cliente').not.toBeNull()
  clientId = cliente!.id as string
  // Nome e telefone bastam: a ficha completa vem depois.
  expect(cliente!.document).toBeNull()
  expect(cliente!.email).toBeNull()

  const { data: ag } = await db
    .from('appointments').select('id, status, scheduled_at, branch_id, source')
    .eq('client_id', clientId).order('created_at', { ascending: false }).limit(1).maybeSingle()
  expect(ag, 'o agendamento deveria existir').not.toBeNull()
  appointmentId = ag!.id as string
  expect(ag!.status).toBe('SCHEDULED')
  expect(ag!.source).toBe('INTERNAL')
  expect(ag!.branch_id).toBeTruthy()

  // -- Ações rápidas na folha, sem sair do /admin ----------------------------
  await page.goto(`/admin/agenda?date=${dia}`)
  const card = page.locator(`[title*="${PREFIXO}"]`).first()
  await expect(card).toBeVisible()
  await card.click()

  await page.getByRole('button', { name: 'Confirmar agendamento' }).click()
  await expect.poll(async () => {
    const { data } = await db.from('appointments').select('status').eq('id', appointmentId!).single()
    return data?.status
  }, { message: 'confirmar deveria gravar CONFIRMED' }).toBe('CONFIRMED')

  // -- Remarcar --------------------------------------------------------------
  await page.goto(`/admin/agenda?date=${dia}`)
  await page.locator(`[title*="${PREFIXO}"]`).first().click()
  await page.getByRole('button', { name: 'Remarcar', exact: true }).click()
  await page.locator('input[type="datetime-local"]').fill(remarcado)
  await page.getByRole('button', { name: 'Confirmar novo horário' }).click()

  await expect.poll(async () => {
    const { data } = await db.from('appointments').select('scheduled_at').eq('id', appointmentId!).single()
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
      .format(new Date(data!.scheduled_at as string))
  }, { message: 'remarcar deveria mover o horário' }).toBe('07:40')

  // -- Cancelar com motivo ---------------------------------------------------
  await page.goto(`/admin/agenda?date=${dia}`)
  await page.locator(`[title*="${PREFIXO}"]`).first().click()
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await page.getByPlaceholder('Descreva o motivo…').fill(`${PREFIXO} desmarcou`)
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click()

  await expect.poll(async () => {
    const { data } = await db.from('appointments')
      .select('status, cancellation_reason').eq('id', appointmentId!).single()
    return `${data?.status}|${data?.cancellation_reason ?? ''}`
  }, { message: 'cancelar deveria gravar status e motivo' }).toBe(`CANCELLED|${PREFIXO} desmarcou`)

  // -- A corrente de eventos acompanhou tudo ---------------------------------
  //
  // Este trecho existe porque emitir evento é a coisa mais fácil de quebrar sem
  // ninguém notar: a tela continua funcionando, o status grava, e só a
  // automação — que ainda nem existe — deixaria de disparar. Aqui as quatro
  // ações acima têm de ter deixado rastro.
  await expect.poll(async () => {
    const { data } = await db.from('domain_events')
      .select('nome').eq('entidade_id', appointmentId!).order('ocorrido_em')
    return (data ?? []).map(e => e.nome).join(',')
  }, { message: 'criar, confirmar, remarcar e cancelar deveriam emitir evento' })
    .toBe('agendamento.criado,agendamento.confirmado,agendamento.remarcado,agendamento.cancelado')

  const { data: evs } = await db.from('domain_events')
    .select('nome, entidade, ator_tipo, ator_nome, origem, branch_id, dados')
    .eq('entidade_id', appointmentId!)

  const porNome = new Map((evs ?? []).map(e => [e.nome as string, e]))

  const criado = porNome.get('agendamento.criado')!
  expect(criado.entidade).toBe('agendamento')
  expect(criado.origem).toBe('app')
  // Quem agiu foi a pessoa logada, não o sistema: sem isto a automação não
  // consegue distinguir o que a equipe fez do que o cliente fez sozinho.
  expect(criado.ator_tipo).toBe('usuario')
  expect(criado.ator_nome).toBeTruthy()
  expect(criado.branch_id).toBeTruthy()
  // O retrato viaja junto — é o que poupa o motor de consultar o banco.
  expect((criado.dados as Record<string, unknown>).clienteNome).toContain(PREFIXO)

  // O motivo do cancelamento é o texto que a automação usaria na mensagem.
  expect((porNome.get('agendamento.cancelado')!.dados as Record<string, unknown>).motivo)
    .toBe(`${PREFIXO} desmarcou`)

  // Remarcação diz de quando para quando; sem o "de", a automação não tem como
  // avisar o cliente do que mudou.
  expect((porNome.get('agendamento.remarcado')!.dados as Record<string, unknown>).deAgendadoPara)
    .toBeTruthy()

  // Cancelar avisa a equipe (§9.8). O aviso sai em `after()`, DEPOIS da
  // resposta — esperar por ele aqui é também o que impede a limpeza de rodar
  // antes e deixar o aviso órfão no sino de gente de verdade.
  await expect.poll(async () => {
    const { count } = await db.from('user_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('type', 'appointment_cancelled')
      .eq('data->>appointment_id', appointmentId!)
    return count ?? 0
  }, { message: 'cancelar deveria avisar a equipe' }).toBeGreaterThan(0)
})

test('choque de horário com cliente novo: recusado, e a ficha rápida não nasce (2026-10-20)', async ({ page }) => {
  // Simulação de um dia de clínica: a recepção marcava num horário ocupado com
  // "nome e telefone"; o agendamento era recusado, mas a ficha ficava criada.
  const unidade = await unidadeQueAtende()
  test.skip(unidade === null, 'nenhuma unidade ativa tem profissional que atende')
  const db = banco()
  const d = new Date(); d.setDate(d.getDate() + 31)
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
  const { data: prof } = await db.from('users').select('id, tenant_id')
    .eq('branch_id', unidade!.id).eq('provides_services', true).eq('is_active', true).limit(1).single<{ id: string; tenant_id: string }>()
  const { data: ocupante } = await db.from('clients').insert({
    tenant_id: prof!.tenant_id, branch_id: unidade!.id, name: nomeDeTeste('Ocupante'), phone: '5548' + String(Date.now()).slice(-9),
  }).select('id').single<{ id: string }>()
  const { data: proc } = await db.from('procedures').select('id').eq('tenant_id', prof!.tenant_id).eq('is_active', true).limit(1).single<{ id: string }>()
  const { data: ag, error } = await db.from('appointments').insert({
    branch_id: unidade!.id, client_id: ocupante!.id, professional_id: prof!.id, procedure_id: proc!.id,
    scheduled_at: new Date(`${dia}T09:00:00-03:00`).toISOString(), duration_min: 60, price: 0, status: 'SCHEDULED', source: 'INTERNAL',
  }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  const nomeNovo = nomeDeTeste('Cliente do choque')
  try {
    await page.goto(`/admin/agenda?date=${dia}`)
    await page.getByRole('button', { name: 'Agendar' }).click()
    const modal = page.locator('form').filter({ has: page.locator('input[name="client_name"], input[placeholder*="Buscar cliente"]') }).first()
    await modal.locator('select').first().selectOption({ label: unidade!.name })
    await page.getByRole('button', { name: 'Novo cliente', exact: true }).click()
    await page.locator('input[name="client_name"]').fill(nomeNovo)
    await page.locator('input[name="client_phone"]').fill('47988' + String(Date.now()).slice(-6))
    const procedimento = modal.locator('select[name="procedure_id"]')
    const profissional = modal.locator('select[name="professional_id"]')
    await expect(procedimento.locator('option')).not.toHaveCount(1)
    await procedimento.selectOption({ index: 1 })
    await profissional.selectOption(prof!.id)
    await modal.locator('input[type="datetime-local"]').fill(`${dia}T09:00`)
    // R06 (o Heitor, 26/11, na página de perguntas: "Desliga o botão, e os três
    // testes conferem o botão desligado (a proposta)"): o choque à vista desliga
    // o Confirmar, com o motivo ao lado.
    await expect(modal.locator('[data-choque-do-horario]')).toContainText('Não vai ser agendado')
    await expect(page.getByRole('button', { name: 'Confirmar agendamento' })).toBeDisabled()
    await expect(modal.locator('[data-motivo-do-confirmar]')).toContainText('Escolha outro horário')
    // A recusa do SERVIDOR continua, e a ficha rápida não nasce: pela ação
    // direta, com o mesmo nome e telefone e o choque.
    const r = await chamarAcaoComFormulario(page, 'actions/appointments.ts', 'addAppointment', '/admin/agenda', [undefined], {
      _branchId: unidade!.id, _slug: unidade!.slug, client_id: '', client_name: nomeNovo,
      client_phone: '47988' + String(Date.now()).slice(-6), procedure_id: proc!.id, professional_id: prof!.id,
      scheduled_at: new Date(`${dia}T09:00:00-03:00`).toISOString(),
    })
    expect(r.texto).toContain('já tem agendamento nesse horário')
    const { data: criado } = await db.from('clients').select('id').eq('name', nomeNovo)
    expect(criado ?? [], 'a ficha rápida não nasceu').toHaveLength(0)
  } finally {
    const falhas = await apagarAgendamentos([ag!.id])
    const { data: sobra } = await db.from('clients').select('id').eq('name', nomeNovo)
    await apagarClientes([ocupante!.id, ...(sobra ?? []).map(c => c.id as string)], falhas)
    expect(falhas).toEqual([])
  }
})
