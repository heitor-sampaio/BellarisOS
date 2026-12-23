import { test, expect, type Browser, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { banco } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * O resultado e os comandos do envio por WhatsApp na tela (o Heitor, 23/12:
 * "Gostei das opcoes de controle. Descadastro e resultado ok.").
 */
test.describe.configure({ timeout: 120_000 })
const marca = Date.now().toString(36)
const db = () => banco()
const DIA = 24 * 3_600_000
let rede: OutraRede, admin: MembroDeTeste, soVe: MembroDeTeste, comCrm: MembroDeTeste, minhasCaixas: MembroDeTeste
let seq = Date.now() % 100_000

test.beforeAll(async () => {
  test.setTimeout(240_000)
  rede = await criarOutraRede(`cwr${marca}`)
  admin = await criarMembro(`cwr${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  soVe = await criarMembro(`cws${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'marketing', nivel: 'VIEW' }] })
  comCrm = await criarMembro(`cwc${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'marketing', nivel: 'VIEW' }, { modulo: 'crm', nivel: 'VIEW' }] })
  minhasCaixas = await criarMembro(`cwm${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'marketing', nivel: 'VIEW' }, { modulo: 'crm', nivel: 'VIEW' }] })
  expect((await db().from('tenant_roles').update({ inbox_caixas: 'minhas' }).eq('id', minhasCaixas.roleId)).error).toBeNull()
})
test.afterAll(async () => { for (const x of [minhasCaixas, comCrm, soVe, admin, rede]) await x?.limpar() })

/** Um número que não fala com ninguém: aqui nada se envia. */
async function numero(provider: 'uazapi' | 'official' = 'uazapi') {
  const t = randomUUID().slice(0, 8)
  const { data, error } = await db().from('whatsapp_numbers').insert({ tenant_id: rede.tenantId, provider, label: `N ${t}`, is_active: true, is_default: false,
    ...(provider === 'official' ? { phone_number_id: `R${t}`, waba_id: `W${t}` } : {}),
    config: provider === 'uazapi' ? { token: t, baseUrl: 'http://127.0.0.1:9' } : { accessToken: t, phoneNumberId: `R${t}`, wabaId: `W${t}`, graphBase: 'http://127.0.0.1:9' } }).select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
async function campanha(extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('notification_campaigns').insert({ tenant_id: rede.tenantId, name: `C ${randomUUID().slice(0, 8)}`, status: 'ACTIVE', type: 'IMMEDIATE',
    title: 'Oi', body: '', notification_type: 'promotion', channels: ['whatsapp'], total_sent: 0, ...extra }).select('id, name').single<{ id: string; name: string }>()
  expect(error).toBeNull()
  return data!
}
async function rodada(campanhaId: string, numeroId: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db().from('campanha_rodadas').insert({ tenant_id: rede.tenantId, campanha_id: campanhaId, numero_id: numeroId, dia: '2026-12-23',
    config: { numeroId, mensagem: { tipo: 'texto', texto: 'Oi, {{first_name}}!', imagem: null, foraDaJanela: null }, intervaloMin: 30, intervaloMax: 60, horaInicio: '00:00', horaFim: '23:59', maxPorDia: null, quemRecebe: 'nao_saiu' }, ...extra })
    .select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
interface Linha { nome?: string; situacao: string; motivo?: string; codigo?: number; status?: string; respondeuEm?: number; saiu?: boolean; cobrada?: boolean; enviadaHa?: number }
async function linhas(rodadaId: string, numeroId: string, ls: Linha[]) {
  const fones = ls.map(() => { seq += 1; return `48992${String(seq % 1_000_000).padStart(6, '0')}` })
  const { data: cs, error } = await db().from('clients').insert(ls.map((l, i) => ({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: l.nome ?? `Cli${i} ${marca}`, phone: fones[i] }))).select('id, phone')
  expect(error).toBeNull()
  const doFone = new Map((cs as { id: string; phone: string }[]).map(c => [c.phone, c.id]))
  const saida: { conversa: string | null; destinatario: string }[] = []
  for (const [i, l] of ls.entries()) {
    const chave = `55${fones[i]!.slice(0, 2)}${fones[i]!.slice(-8)}`, saiuDoBanco = ['ENVIADA', 'FALHOU'].includes(l.situacao)
    const enviada = new Date(Date.now() - (l.enviadaHa ?? DIA))
    const conversa = saiuDoBanco ? (await db().from('conversations').insert({ tenant_id: rede.tenantId, channel: 'whatsapp', whatsapp_number_id: numeroId, client_id: doFone.get(fones[i]!),
      contact_phone: `55${fones[i]}`, contact_name: l.nome ?? 'Cli', status: 'open' }).select('id').single<{ id: string }>()).data!.id : null
    const { data: d, error: e } = await db().from('campanha_destinatarios').insert({ tenant_id: rede.tenantId, rodada_id: rodadaId, client_id: doFone.get(fones[i]!), ordem: i + 1, telefone: `55${fones[i]}`, telefone_chave: chave,
      situacao: l.situacao, motivo: l.motivo ?? null, erro_codigo: l.codigo ?? null, conversa_id: conversa, enviada_em: l.situacao === 'ENVIADA' ? enviada.toISOString() : null, concluida_em: saiuDoBanco ? enviada.toISOString() : null,
      respondida_em: l.respondeuEm === undefined ? null : new Date(enviada.getTime() + l.respondeuEm).toISOString() }).select('id').single<{ id: string }>()
    expect(e).toBeNull()
    if (conversa) expect((await db().from('messages').insert({ tenant_id: rede.tenantId, conversation_id: conversa, direction: 'outbound', content: 'Oi', channel: 'whatsapp', status: l.status ?? (l.situacao === 'FALHOU' ? 'failed' : 'sent'),
      provider: 'uazapi', external_id: randomUUID(), whatsapp_number_id: numeroId, de_campanha: true, campanha_destinatario_id: d!.id, ...(l.cobrada ? { cobranca_categoria: 'marketing', cobrada: true } : {}) })).error).toBeNull()
    if (l.saiu) expect((await db().from('campanha_preferencias').insert({ tenant_id: rede.tenantId, telefone_chave: chave, situacao: 'SAIU', origem: 'resposta' })).error).toBeNull()
    saida.push({ conversa, destinatario: d!.id })
  }
  return saida
}
async function como<T>(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}
const metrica = async (r: string) => (await db().rpc('metrics_campanha_rodada', { p_tenant: rede.tenantId, p_rodada: r })).data as Record<string, unknown>

test('os contadores: lida conta como entregue, a falha tardia sai das enviadas, e a rede vizinha não lê', async () => {
  const n = await numero(), c = await campanha(), r = await rodada(c.id, n, { situacao: 'PAUSADA' })
  await linhas(r, n, [
    { situacao: 'ENVIADA', status: 'sent' }, { situacao: 'ENVIADA', status: 'delivered', cobrada: true }, { situacao: 'ENVIADA', status: 'read', respondeuEm: 6 * DIA, cobrada: true },
    { situacao: 'ENVIADA', status: 'read', respondeuEm: 1000, saiu: true }, { situacao: 'FALHOU', codigo: 131026, motivo: 'Este celular não tem WhatsApp.' },
    { situacao: 'PULADA', motivo: 'saiu' }, { situacao: 'PULADA', motivo: 'sem_telefone' }, { situacao: 'INCERTA' }, { situacao: 'FILA' }, { situacao: 'FILA' }])
  expect(await metrica(r)).toMatchObject({ total: 10, enviadas: 4, entregues: 3, lidas: 2, respondidas: 2, sairam: 1, falharam: 1, puladas: 2, incertas: 1, faltam: 2, canceladas: 0,
    cobradas: { marketing: 2 }, puladas_por: { saiu: 1, sem_telefone: 1 } })
  expect((await db().rpc('metrics_campanha_rodada', { p_tenant: randomUUID(), p_rodada: r })).data).toBeNull()
})

test('mais de mil clientes: conta todas, e a lista vem em partes', async ({ browser }) => {
  const n = await numero(), c = await campanha(), r = await rodada(c.id, n, { situacao: 'PAUSADA' })
  const { data: cs } = await db().from('clients').insert(Array.from({ length: 1000 }, (_, i) => ({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: `Mil${String(i).padStart(4, '0')}`, phone: '' }))).select('id')
  const { data: mais } = await db().from('clients').insert(Array.from({ length: 200 }, (_, i) => ({ tenant_id: rede.tenantId, branch_id: rede.branchId, name: `Mil${1000 + i}`, phone: '' }))).select('id')
  const todas = [...cs!, ...mais!].map((x, i) => ({ tenant_id: rede.tenantId, rodada_id: r, client_id: x.id, ordem: i + 1, situacao: 'PULADA', motivo: 'sem_telefone' }))
  for (let i = 0; i < todas.length; i += 600) expect((await db().from('campanha_destinatarios').insert(todas.slice(i, i + 600))).error).toBeNull()
  expect(await metrica(r)).toMatchObject({ total: 1200, puladas: 1200 })
  await como(browser, admin, async p => {
    await p.goto(`/admin/notificacoes/${c.id}`)
    const envio = p.locator('[data-envio]')
    await expect(envio.locator('[data-destinatario]')).toHaveCount(50)
    await envio.getByRole('button', { name: 'Ver mais' }).click()
    await expect(envio.locator('[data-destinatario]')).toHaveCount(100)
  })
})

test('andando: o andamento, a previsão e pausar; pausado: o motivo, continuar e cancelar', async ({ browser }) => {
  const n = await numero(), c = await campanha(), r = await rodada(c.id, n, { situacao: 'ENVIANDO', espera_ate: new Date(Date.now() + 3 * DIA).toISOString(), espera_motivo: 'maximo_do_dia' })
  await linhas(r, n, [{ situacao: 'ENVIADA' }, { situacao: 'FILA' }, { situacao: 'FILA' }])
  await como(browser, admin, async p => {
    p.on('dialog', d => d.accept())
    await p.goto(`/admin/notificacoes/${c.id}`)
    const envio = p.locator('[data-envio]')
    await expect(envio).toContainText('1 de 3')
    await expect(envio).toContainText(/Máximo do dia atingido\. Continua em/)
    // Com o envio aberto, a campanha não se edita, não se arquiva nem se pausa por fora dele.
    for (const nome of ['Editar', 'Arquivar', 'Pausar', 'Enviar agora']) await expect(p.getByRole('button', { name: nome, exact: true })).toHaveCount(0)
    await envio.getByRole('button', { name: 'Pausar envio' }).click()
    await expect(envio).toHaveAttribute('data-envio', 'PAUSADA')
    // A tela se atualiza sozinha, com o motivo da pausa que o sistema faz.
    await db().from('campanha_rodadas').update({ motivo: 'O número da campanha não está mais ativo.', pausada_por_sistema: true }).eq('id', r)
    await expect(envio).toContainText('O número da campanha não está mais ativo.', { timeout: 30_000 })
    await envio.getByRole('button', { name: 'Cancelar envio' }).click()
    await expect(envio).toHaveAttribute('data-envio', 'CANCELADA')
    await expect(envio.getByRole('button', { name: /envio/ })).toHaveCount(0)
  })
  expect(await metrica(r)).toMatchObject({ enviadas: 1, canceladas: 2, faltam: 0 })
})

test('pausado, dá para trocar o número, a mensagem e o ritmo; quem recebe não muda', async ({ browser }) => {
  const [n, outro] = [await numero(), await numero()], c = await campanha(), r = await rodada(c.id, n, { situacao: 'PAUSADA' })
  await linhas(r, n, [{ situacao: 'ENVIADA' }])
  await como(browser, admin, async p => {
    await p.goto(`/admin/notificacoes/${c.id}`)
    await p.getByRole('button', { name: 'Editar envio' }).click()
    const janela = p.getByRole('dialog', { name: 'Editar envio' })
    await expect(janela.getByLabel('Mensagem do WhatsApp')).toHaveValue('Oi, {{first_name}}!')
    await expect(janela.getByLabel('Quem recebe')).toHaveCount(0)
    await janela.getByLabel('Número', { exact: true }).selectOption(outro)
    await janela.getByLabel('Mensagem do WhatsApp').fill('Nova')
    await janela.getByLabel('Até quantos segundos').fill('90')
    await janela.getByRole('button', { name: 'Continuar envio' }).click()
    await expect(janela).toHaveCount(0)
  })
  const { data } = await db().from('campanha_rodadas').select('numero_id, config').eq('id', r).single()
  expect(data).toMatchObject({ numero_id: outro, config: { numeroId: outro, mensagem: { texto: 'Nova' }, intervaloMin: 30, intervaloMax: 90, quemRecebe: 'nao_saiu' } })
})

test('terminado: enviar de novo diz para quantas e quem fica de fora', async ({ browser }) => {
  const n = await numero(), c = await campanha({ status: 'COMPLETED' }), r = await rodada(c.id, n, { situacao: 'CONCLUIDA' })
  await linhas(r, n, [{ situacao: 'ENVIADA' }, { situacao: 'FALHOU', codigo: 131000, motivo: 'Erro da Meta' }, { situacao: 'FALHOU', codigo: 131000, motivo: 'Erro da Meta' },
    { situacao: 'FALHOU', codigo: 131026, motivo: 'Este celular não tem WhatsApp.' }, { situacao: 'FALHOU', codigo: 131049, motivo: 'A Meta segurou', enviadaHa: 1000 }])
  await como(browser, admin, async p => {
    await p.goto(`/admin/notificacoes/${c.id}`)
    const envio = p.locator('[data-envio]')
    await expect(envio.getByRole('button', { name: 'Enviar de novo para 2' })).toBeVisible()
    await expect(envio).toContainText('Ficam de fora: 1 sem WhatsApp, 1 que a Meta segurou há menos de 24 horas.')
    await envio.getByLabel('Mostrar').selectOption('falharam')
    await expect(envio.locator('[data-destinatario]')).toHaveCount(4)
    await expect(envio.locator('[data-destinatario]').first()).toContainText('Erro da Meta')
  })
})

test('quem só vê acompanha sem botões; o link da conversa é de quem tem o CRM e alcança o número', async ({ browser }) => {
  const n = await numero(), c = await campanha(), r = await rodada(c.id, n, { situacao: 'PAUSADA' })
  const [l] = await linhas(r, n, [{ nome: `Joana ${marca}`, situacao: 'ENVIADA', status: 'read' }])
  const ve = (m: MembroDeTeste, fn: (p: Page) => Promise<void>) => como(browser, m, async p => {
    await p.goto(`/admin/notificacoes/${c.id}`)
    await expect(p.locator('[data-destinatario]')).toContainText(`Joana ${marca}`)
    await expect(p.locator('[data-destinatario]')).toContainText('Lida')
    await fn(p)
  })
  await ve(soVe, async p => {
    await expect(p.getByRole('button', { name: /(Continuar|Cancelar|Editar) envio/ })).toHaveCount(0)
    await expect(p.getByRole('link', { name: 'Abrir conversa' })).toHaveCount(0)
  })
  await ve(minhasCaixas, async p => { await expect(p.getByRole('link', { name: 'Abrir conversa' })).toHaveCount(0) })
  await ve(comCrm, async p => { await expect(p.getByRole('link', { name: 'Abrir conversa' })).toHaveAttribute('href', `/admin/inbox?c=${l!.conversa}`) })
})

test('a de todo ano tem um bloco por envio; a lista e o detalhe separam os dois canais', async ({ browser }) => {
  const n = await numero()
  const c = await campanha({ type: 'SCHEDULED', trigger_type: 'ANNUAL_DATE', trigger_config: { month: 5, day: 10 }, channels: ['in_app', 'whatsapp'], total_sent: 4, total_read: 1, body: 'Corpo' })
  const velha = await rodada(c.id, n, { situacao: 'CONCLUIDA', dia: '2025-05-10', criada_em: '2025-05-10T12:00:00Z' }), nova = await rodada(c.id, n, { situacao: 'CONCLUIDA', dia: '2026-05-10', criada_em: '2026-05-10T12:00:00Z' })
  await linhas(velha, n, [{ situacao: 'ENVIADA', status: 'read' }, { situacao: 'ENVIADA', status: 'read' }])
  await linhas(nova, n, [{ situacao: 'ENVIADA' }])
  const so = await campanha({ channels: ['in_app'], total_sent: 7 })
  await como(browser, admin, async p => {
    await p.goto(`/admin/notificacoes/${c.id}`)
    await expect(p.locator('[data-envio]')).toHaveCount(2)
    await expect(p.locator('[data-envio]').first()).toContainText('10/05/2026')
    const cartao = (rotulo: string) => p.locator(`[data-indicador="${rotulo}"]`)
    await expect(cartao('Enviadas · Aviso no celular')).toContainText('4')
    await expect(cartao('Lidas · Aviso no celular')).toContainText('25%')
    await expect(cartao('Enviadas · WhatsApp')).toContainText('3')
    await expect(cartao('Lidas · WhatsApp')).toContainText('67%')
    await p.goto('/admin/notificacoes')
    const l = p.getByRole('row', { name: new RegExp(c.name) })
    // O Heitor, 23/12: "separa o enviada por canais" (quem recebe nos dois contava duas vezes).
    await expect(l.locator('[data-enviadas] [data-canal]')).toHaveText([/Aviso no celular\s*4$/, /WhatsApp\s*3$/])
    await expect(l.locator('[data-lidas] [data-canal]')).toHaveText([/Aviso no celular\s*25%$/, /WhatsApp\s*67%$/])
    // Em 1280 px a tabela cabe inteira, com os botões à vista.
    expect(await p.locator('table').evaluate(t => t.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(0)
    await expect(p.getByRole('row', { name: new RegExp(so.name) }).locator('[data-enviadas] [data-canal]')).toHaveText([/Aviso no celular\s*7$/])
    await expect(cartao('Enviadas · Aviso no celular')).toContainText('11')
    await expect(cartao('Enviadas · WhatsApp')).toContainText(/\d/)
    await expect(l.locator('[data-canais]')).toHaveText('Aviso no celular e WhatsApp')
  })
})

test('a tela do envio: a situação alinha com e sem conversa, e a janela de editar tem margem', async ({ browser }) => {
  const n = await numero(), c = await campanha({ whatsapp: { numeroId: n, mensagem: { tipo: 'texto', texto: 'Oi, {{first_name}}!', imagem: null, foraDaJanela: null },
    intervaloMin: 30, intervaloMax: 60, horaInicio: '09:00', horaFim: '20:00', maxPorDia: 200, quemRecebe: 'nao_saiu' } })
  await linhas(await rodada(c.id, n, { situacao: 'PAUSADA' }), n, [{ nome: 'Ana Paula Ribeiro', situacao: 'ENVIADA', status: 'read' }, { nome: 'Fernanda Dias', situacao: 'FILA' }])
  for (const largura of [1280, 375]) await como(browser, admin, async p => {
    await p.setViewportSize({ width: largura, height: 900 })
    await p.goto(`/admin/notificacoes/${c.id}`)
    const linha = p.locator('[data-destinatario]')
    await expect(linha).toHaveCount(2)
    const x = await linha.evaluateAll(ls => ls.map(l => Math.round(l.children[1]!.getBoundingClientRect().left)))
    expect(x[0]).toBe(x[1])
    await p.getByRole('button', { name: 'Editar envio' }).click()
    const janela = p.getByRole('dialog', { name: 'Editar envio' })
    const [fora, titulo] = [await janela.boundingBox(), await janela.getByRole('heading', { name: 'Editar envio' }).boundingBox()]
    expect(titulo!.x - fora!.x).toBeGreaterThanOrEqual(12)
  })
})
