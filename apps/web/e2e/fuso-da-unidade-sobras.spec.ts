import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { cartaoNaGradeDoDia } from './apoio/agenda'
import { chamarAcao, chamarAcaoComFormulario } from './apoio/acao-direta'
import { addDaysTZ, dayKeyTZ, horaNoFuso, instanteNoFuso } from '../lib/datetime'

/**
 * F64 — o fuso da unidade no que sobrou da F62 (13ª simulação). A Ipê é de
 * Rio Branco (UTC−5) e o navegador está no horário de Brasília (UTC−3): o
 * que se formatava no relógio do APARELHO saía 2 h adiantado, e o modal do
 * agendamento (que convertia duas vezes) 2 h atrasado.
 *
 * - D1: o modal do agendamento diz a hora da unidade.
 * - D3: a ficha (próximos agendamentos e histórico) também.
 * - D6: a tela do atendimento ("concluído em").
 * - D13: a agenda da rede rola até a hora de agora (unidade 24 h).
 * - A7: o "Às" do relógio das automações e os modelos dizem o relógio.
 * - D4: a campanha agendada grava a hora digitada no relógio da rede.
 *
 * Uma rede `[e2e]` só deste spec, com a unidade em Rio Branco, aberta 24 h.
 */

const ACRE = 'America/Rio_Branco'
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let recepcao: MembroDeTeste | null = null
let dona: MembroDeTeste | null = null
let admin: MembroDeTeste | null = null
let slug = ''
let cliente = ''
let futuro = ''
let concluido = ''
// Daqui a 3 dias e ontem, no relógio do Acre.
const DIA = dayKeyTZ(addDaysTZ(new Date(), 3, ACRE), ACRE)
const ONTEM = dayKeyTZ(addDaysTZ(new Date(), -1, ACRE), ACRE)
const brasil = (dia: string) => { const [a, m, d] = dia.split('-'); return `${d}/${m}/${a}` }

async function como<T>(browser: Browser, quem: MembroDeTeste, fn: (p: Page) => Promise<T>) {
  const ctx = await browser.newContext({ storageState: quem.estado, viewport: { width: 1440, height: 900 }, timezoneId: 'America/Sao_Paulo' })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

test.beforeAll(async () => {
  rede = await criarOutraRede(`fzs${marca}`)
  const b = db()
  const diaInteiro = [{ de: '00:00', ate: '24:00' }]
  expect((await b.from('tenants').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', rede.tenantId)).error).toBeNull()
  expect((await b.from('branches').update({
    fuso: ACRE, horario: { dias: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, diaInteiro])) },
  }).eq('id', rede.branchId)).error).toBeNull()
  expect((await b.from('users').update({ atende_em: [rede.branchId], provides_services: true }).eq('id', rede.professionalId)).error).toBeNull()
  expect((await b.from('procedures').update({ duration_min: 60 }).eq('id', rede.procedureId)).error).toBeNull()
  slug = (await b.from('branches').select('slug').eq('id', rede.branchId).single<{ slug: string }>()).data!.slug
  cliente = await rede.criarCliente(`Cliente Acre fzs${marca}`)
  const base = { branch_id: rede.branchId, client_id: cliente, procedure_id: rede.procedureId, professional_id: rede.professionalId, source: 'INTERNAL', duration_min: 60, price: 0 }
  // 18:00 no Acre = 23:00 UTC = 20:00 em Brasília.
  const f = await b.from('appointments').insert({ ...base, status: 'SCHEDULED', scheduled_at: instanteNoFuso(DIA, '18:00', ACRE).toISOString() })
    .select('id').single<{ id: string }>()
  expect(f.error).toBeNull()
  futuro = f.data!.id
  const c = await b.from('appointments').insert({
    ...base, status: 'COMPLETED', scheduled_at: instanteNoFuso(ONTEM, '17:00', ACRE).toISOString(),
    started_at: instanteNoFuso(ONTEM, '17:00', ACRE).toISOString(), completed_at: instanteNoFuso(ONTEM, '18:00', ACRE).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(c.error).toBeNull()
  concluido = c.data!.id
  recepcao = await criarMembro(`fzsr${marca}`, {
    tenant: rede.tenantId, branchId: rede.branchId, rotulo: 'Recepcao',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }],
  })
  dona = await criarMembro(`fzsd${marca}`, {
    tenant: rede.tenantId, rotulo: 'Dona', permissoes: [
      { modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'marketing', nivel: 'MANAGE' },
      { modulo: 'automations', nivel: 'MANAGE' },
    ],
  })
  // Automações e campanhas são configuração da rede toda: só a Admin da rede
  // (o Heitor, 18/11: "Configuração da rede toda só pela conta admin").
  admin = await criarMembro(`fzsa${marca}`, { tenant: rede.tenantId, rotulo: 'Admin', donoDaRede: true, permissoes: [] })
})

test.afterAll(async () => {
  if (rede) {
    await db().from('notification_campaigns').delete().eq('tenant_id', rede.tenantId)
    await db().from('appointments').delete().eq('branch_id', rede.branchId)
  }
  await recepcao?.limpar()
  await dona?.limpar()
  await admin?.limpar()
  await rede?.limpar()
})

test('D1: o modal do agendamento diz a hora do Acre', async ({ browser }) => {
  await como(browser, recepcao!, async p => {
    await p.goto(`/${slug}/agenda?date=${DIA}`)
    await (await cartaoNaGradeDoDia(p, futuro)).click()
    const janela = p.getByRole('dialog', { name: 'Agendamento' })
    await expect(janela.locator('strong', { hasText: /^\d{2}:\d{2}$/ }).first()).toHaveText('18:00')
  })
})

test('D3: a ficha diz a hora do Acre nos próximos agendamentos e no histórico', async ({ browser }) => {
  await como(browser, recepcao!, async p => {
    await p.goto(`/${slug}/clients/${cliente}`)
    await expect(p.getByText('Próximos agendamentos')).toBeVisible()
    await expect(p.getByText(/· 18:00 ·/).first()).toBeVisible()
    await expect(p.getByText(/· 20:00 ·/)).toHaveCount(0)
    await p.goto(`/${slug}/clients/${cliente}?aba=historico`)
    await expect(p.getByText(`${brasil(DIA)} às 18:00`, { exact: false }).first()).toBeVisible()
  })
})

test('D6: a tela do atendimento diz a hora do Acre', async ({ browser }) => {
  await como(browser, recepcao!, async p => {
    await p.goto(`/${slug}/agenda/${concluido}`)
    await expect(p.getByText(`Atendimento concluído em ${brasil(ONTEM)} às 18:00`)).toBeVisible()
  })
})

// A5 da 65ª (FU-04): pelo portal da rede, o aviso do topo do atendimento
// concluído dizia a hora sem o relógio; o Histórico da mesma tela dizia.
test('A5 (65ª): o aviso de concluído, aberto pelo portal da rede, diz o relógio do Acre', async ({ browser }) => {
  await como(browser, admin!, async p => {
    await p.goto(`/admin/agenda/${concluido}`)
    const aviso = p.locator('p', { hasText: `Atendimento concluído em ${brasil(ONTEM)} às 18:00` })
    await expect(aviso).toBeVisible()
    await expect(aviso.locator('[data-nota-do-fuso]')).toHaveText(' · Horário de Rio Branco')
    await expect(p.locator('[data-historico-do-atendimento] [data-nota-do-fuso]')).toHaveText('Horário de Rio Branco')
  })
})

test('D13: a agenda da rede rola até a hora de agora numa unidade 24 h', async ({ browser }) => {
  await como(browser, dona!, async p => {
    await p.goto('/admin/agenda')
    const grade = p.locator('[data-grade-da-rede]')
    await expect(grade).toHaveAttribute('data-rolagem', 'pronta')
    const hora = Number(horaNoFuso(new Date(), ACRE).slice(0, 2))
    const { topo, maximo } = await grade.evaluate(e => ({ topo: e.scrollTop, maximo: e.scrollHeight - e.clientHeight }))
    // Uma hora antes de agora, 72 px por hora, a grade a partir das 00:00.
    expect(topo).toBeCloseTo(Math.min(maximo, Math.max(0, (hora - 1) * 72)), -1)
  })
})

test('A7: o relógio das automações diz o fuso da rede', async ({ browser }) => {
  await como(browser, admin!, async p => {
    await p.goto('/admin/automacoes')
    await p.getByRole('button', { name: 'Usar um modelo' }).click()
    await expect(p.locator('[data-modelo="aniversario"] [data-relogio-da-rede]')).toHaveText('No horário de Rio Branco.')
    await expect(p.locator('[data-modelo="agendou-move-o-card"] [data-relogio-da-rede]'), 'sem relógio, sem nota').toHaveCount(0)
  })
})

test('D4: a campanha agendada grava a hora digitada no relógio da rede, e a tela diz qual', async ({ browser }) => {
  const nome = `[e2e] Campanha fuso fzs${marca}`
  await como(browser, admin!, async p => {
    await p.goto('/admin/notificacoes/nova')
    await p.getByRole('button', { name: /Agendada/ }).click()
    await expect(p.getByLabel('Data e hora do disparo')).toBeVisible()
    await expect(p.locator('[data-relogio-da-rede]')).toHaveText('No horário de Rio Branco.')
    const r = await chamarAcao(p, 'actions/notification-campaigns.ts', 'createCampaign', '/admin/notificacoes/nova', [{
      name: nome, type: 'SCHEDULED', title: 'x', body: 'x', notification_type: 'promo', audience_rules: {},
      scheduled_at: `${DIA}T09:00`,
    }])
    expect(r.status).toBe(200)
  })
  const { data } = await db().from('notification_campaigns').select('scheduled_at').eq('tenant_id', rede!.tenantId).eq('name', nome).single<{ scheduled_at: string }>()
  expect(new Date(data!.scheduled_at).toISOString(), '09:00 no Acre = 14:00 UTC').toBe(instanteNoFuso(DIA, '09:00', ACRE).toISOString())
})

// A1 da 56ª (FU-04: "Vale em toda tela que mostra hora"): a hora certa do Acre,
// e o relógio dito junto dela, na janela do agendamento, no Agendar e na tela do atendimento.
test('A1 (56ª): a janela do agendamento, o Agendar e a tela do atendimento dizem o relógio do Acre', async ({ browser }) => {
  await como(browser, recepcao!, async p => {
    await p.goto(`/${slug}/agenda?date=${DIA}`)
    await (await cartaoNaGradeDoDia(p, futuro)).click()
    const janela = p.getByRole('dialog', { name: 'Agendamento' })
    await expect(janela.locator('span', { has: p.locator('strong', { hasText: /^18:00$/ }) }).locator('[data-nota-do-fuso]'))
      .toContainText('Horário de Rio Branco')
    await p.keyboard.press('Escape')
    await p.getByRole('button', { name: 'Agendar', exact: true }).click()
    const agendar = p.locator('dialog[open]')
    await expect(agendar.getByLabel('Data e hora *')).toBeVisible()
    await expect(agendar.locator('[data-nota-do-fuso]').first()).toHaveText('Horário de Rio Branco')
    await p.goto(`/${slug}/agenda/${concluido}`)
    await expect(p.locator('[data-historico-do-atendimento] [data-nota-do-fuso]')).toHaveText('Horário de Rio Branco')
  })
})

// D1 da 56ª (FU-02, FU-04): a janela do Desativar, no portal da rede (Brasília),
// escrevia os 18:00 do Acre como 20:00. Cada linha sai no relógio da unidade dela.
test('D1 (56ª): a janela do Desativar diz a hora do Acre, com o relógio', async ({ browser }) => {
  const { data: prof } = await db().from('users').select('name').eq('id', rede!.professionalId).single<{ name: string }>()
  await como(browser, admin!, async p => {
    await p.goto('/admin/team')
    await p.locator('tr').filter({ hasText: prof!.name }).getByRole('button', { name: 'Desativar membro' }).click()
    const janela = p.getByRole('dialog', { name: 'Desativar membro?' })
    const linha = janela.locator(`[data-agendamento="${futuro}"]`)
    await expect(linha).toContainText('18:00 (horário de Rio Branco)')
    await expect(linha).not.toContainText('20:00')
    // Só se olha: a janela fecha sem desativar.
    await p.keyboard.press('Escape')
  })
  expect((await db().from('users').select('is_active').eq('id', rede!.professionalId).single<{ is_active: boolean }>()).data!.is_active).toBe(true)
})

// A4 da 65ª (FU-04): a busca do topo dizia "18:00" sem o relógio no próximo
// agendamento; a ficha, a janela e a agenda já diziam. Pela tela e pelo que o
// servidor devolve.
test('A4 (65ª): a busca do topo diz o relógio do Acre no próximo agendamento', async ({ browser }) => {
  await como(browser, recepcao!, async p => {
    await p.goto(`/${slug}/dashboard`)
    await p.getByRole('combobox', { name: 'Busca universal' }).fill(`Cliente Acre fzs${marca}`)
    await expect(p.getByText(/às 18:00 \(horário de Rio Branco\)/).first()).toBeVisible()
    const r = await chamarAcao(p, 'actions/busca.ts', 'buscarTudo', `/${slug}/dashboard`, [`Cliente Acre fzs${marca}`, slug])
    expect(r.texto).toContain('às 18:00 (horário de Rio Branco)')
    expect(r.texto).not.toContain('às 20:00')
  })
})

// A1 da 66ª (FU-04, FU-02 "as datas dos documentos"): o "vale até" do link de
// assinatura e do link da ficha de saúde, gerados pela janela do agendamento,
// saía sem o relógio; a ficha (aba Documentos) já o dizia.
test('A1 (66ª): os links de assinatura e da ficha de saúde dizem o relógio do Acre', async ({ browser }) => {
  const b = db()
  const { data: modelo, error: eM } = await b.rpc('documento_modelo_salvar', {
    p_tenant: rede!.tenantId, p_modelo: null, p_nome: `${PREFIXO} Termo fzs${marca}`, p_tipo: 'TERMO', p_origem: 'EDITOR',
    p_momento: 'AGENDAMENTO', p_exigencia: 'AVISA', p_texto: '# Termo\n\nEu, **{{cliente.nome}}**, CPF {{cliente.cpf}}, autorizo.\n\n[[assinatura]]',
    p_arquivo_path: null, p_arquivo_sha256: null, p_arquivo_nome: null, p_arquivo_tamanho: null, p_arquivo_paginas: null,
    p_variaveis: [], p_usa_pagamento: false, p_ator: null,
  })
  expect(eM).toBeNull()
  const proc = await b.from('procedures').insert({
    tenant_id: rede!.tenantId, name: `${PREFIXO} Peeling fzs${marca}`, category: 'e2e', duration_min: 60, price: 0,
    consent_template_id: (modelo as { id: string }).id,
  }).select('id').single<{ id: string }>()
  expect(proc.error).toBeNull()
  const comCpf = await rede!.criarCliente(`Cliente Links fzs${marca}`)
  expect((await b.from('clients').update({ document: '52998224725' }).eq('id', comCpf)).error).toBeNull()
  const ag = await b.from('appointments').insert({
    branch_id: rede!.branchId, client_id: comCpf, procedure_id: proc.data!.id, professional_id: rede!.professionalId,
    source: 'INTERNAL', duration_min: 60, price: 0, status: 'SCHEDULED', scheduled_at: instanteNoFuso(DIA, '10:00', ACRE).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(ag.error).toBeNull()
  // Quem colhe a assinatura e manda a ficha: Agenda, Clientes e Documentos em Gerenciar.
  const quemManda = await criarMembro(`fzsl${marca}`, {
    tenant: rede!.tenantId, branchId: rede!.branchId, rotulo: 'Links',
    permissoes: [{ modulo: 'agenda', nivel: 'MANAGE' }, { modulo: 'clients', nivel: 'MANAGE' }, { modulo: 'documents', nivel: 'MANAGE' }],
  })
  try {
    await como(browser, quemManda, async p => {
      await p.goto(`/${slug}/agenda?date=${DIA}`)
      await (await cartaoNaGradeDoDia(p, ag.data!.id)).click()
      const janela = p.getByRole('dialog', { name: 'Agendamento' })
      const docs = janela.locator('[data-documentos-do-agendamento]')
      await docs.getByRole('button', { name: 'Enviar link de assinatura' }).click()
      const link = docs.locator('[data-link-de-assinatura]')
      await expect(link.locator('input')).toHaveValue(/\/assinar\//)
      await expect(link).toContainText('Link de uso único, vale até')
      await expect(link.locator('[data-nota-do-fuso]')).toHaveText(' · Horário de Rio Branco')
      const ficha = janela.locator('[data-pre-atendimento-do-agendamento]')
      await ficha.getByRole('button', { name: 'Enviar a ficha' }).click()
      await expect(ficha.getByLabel('Link da ficha')).toHaveValue(/\/pre-atendimento\/[A-Za-z0-9_-]{43}$/)
      const vale = ficha.locator('p', { hasText: 'Vale até' })
      await expect(vale.locator('[data-nota-do-fuso]')).toHaveText(' · Horário de Rio Branco')
    })
  } finally {
    await quemManda.limpar()
  }
})

// A2 da 66ª (FU-04, NC-01): o sino da EQUIPE dizia a hora sem o relógio ("…
// novo horário: 04/12 às 10:00"); o da cliente já o dizia (A2 da 65ª).
test('A2 (66ª): o aviso de remarcado que vai à equipe diz o relógio do Acre', async ({ browser }) => {
  const b = db()
  // Uma cliente só deste caso: a busca (A4) e a ficha (D3) leem o próximo agendamento da outra.
  const avisada = await rede!.criarCliente(`Cliente Aviso fzs${marca}`)
  const ag = await b.from('appointments').insert({
    branch_id: rede!.branchId, client_id: avisada, procedure_id: rede!.procedureId, professional_id: rede!.professionalId,
    source: 'INTERNAL', duration_min: 60, price: 0, status: 'SCHEDULED', scheduled_at: instanteNoFuso(DIA, '12:00', ACRE).toISOString(),
  }).select('id').single<{ id: string }>()
  expect(ag.error).toBeNull()
  await como(browser, recepcao!, async p => {
    // 13:00 no Acre = 15:00 em Brasília.
    const r = await chamarAcaoComFormulario(p, 'actions/appointments.ts', 'rescheduleAppointment', `/${slug}/agenda`, [undefined], {
      _appointmentId: ag.data!.id, _slug: slug, scheduled_at: instanteNoFuso(DIA, '13:00', ACRE).toISOString(),
    })
    expect(r.texto).not.toMatch(/^1:.*"error"/m)
  })
  await expect.poll(async () => ((await b.from('user_notifications').select('body')
    .eq('user_id', rede!.professionalId).eq('type', 'appointment_rescheduled')
    .eq('data->>appointment_id', ag.data!.id)).data ?? []).map(x => x.body as string), { message: 'o aviso à profissional' })
    .toEqual([expect.stringMatching(new RegExp(`Cliente Aviso fzs${marca}.* — novo horário: ${brasil(DIA).slice(0, 5)} às 13:00 \\(horário de Rio Branco\\)\\.$`))])
})
