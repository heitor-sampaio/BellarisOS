import { test, expect } from '@playwright/test'
import { createHmac } from 'node:crypto'
import { banco, tenantId, PREFIXO, apagarConversas } from './apoio/banco'
import { criarMembro } from './apoio/sessao'
import { ARQUIVO_DE_SESSAO } from '../playwright.config'
import { plataformaNoAr, urlDaPlataforma } from './apoio/plataforma'
import { funcionalidadeNoAr } from '@estetica-os/nucleo/lib/planos/recursos'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3000'

/**
 * As rotas de `/api/*` são PÚBLICAS no proxy (`lib/supabase/middleware.ts`):
 * ninguém é mandado para o login. Cada uma se defende sozinha — cron pelo
 * `CRON_SECRET`, webhook pela assinatura ou token do provedor, e o resto pela
 * sessão. Aqui se confere que cada defesa
 * existe, porque uma rota nova que esqueça a dela não dá erro nenhum: ela
 * simplesmente atende quem chegar.
 *
 * Achados desta varredura (2026-09-27), corrigidos junto:
 * - `/api/geocode` não conferia sessão: era proxy aberto para o Nominatim,
 *   que bane o IP do servidor acima de 1 consulta/s.
 * - o OAuth da Meta não conferia permissão: qualquer membro logado trocava a
 *   conta Meta da rede pela dele e deixava a integração inativa.
 */

const CRONS = ['copilot-retencao', 'uso-retencao', 'automacoes', 'documentos-pdf', 'estoque-minimo', 'eventos-expirados', 'fidelidade', 'lgpd-exports', 'meta-capi', 'notification-campaigns', 'suporte-sessoes', 'importacoes', 'crm-lembretes', 'emails-do-teste', 'whatsapp-saude']
/** Os do SISTEMA (apps/sistema, outro host desde 2026-10-06): só contra o build. */
const CRONS_DO_SISTEMA = ['assinaturas', 'webhooks']

// Sem sessão nenhuma: o `storageState` padrão do projeto é o do admin.
test.use({ storageState: { cookies: [], origins: [] } })

test('crons recusam sem o CRON_SECRET e com um segredo errado', async ({ request }) => {
  for (const job of CRONS) {
    const sem = await request.get(`/api/cron/${job}`)
    expect(sem.status(), `${job} sem cabeçalho`).toBe(401)
    const errado = await request.get(`/api/cron/${job}`, { headers: { authorization: 'Bearer nao-e-o-segredo' } })
    expect(errado.status(), `${job} com segredo errado`).toBe(401)
  }
  if (!plataformaNoAr()) return
  for (const job of CRONS_DO_SISTEMA) {
    const url = `${urlDaPlataforma('sistema')}/api/cron/${job}`
    expect((await request.get(url)).status(), `${job} sem cabeçalho`).toBe(401)
    expect((await request.get(url, { headers: { authorization: 'Bearer nao-e-o-segredo' } })).status(), `${job} com segredo errado`).toBe(401)
    // Na clínica, o cron do sistema não existe.
    expect((await request.get(`/api/cron/${job}`)).status()).toBe(404)
  }
})

test('o webhook do Asaas recusa sem o token (e nada é gravado)', async ({ request }) => {
  // Mora no SISTEMA (outro host) desde 2026-10-06.
  test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build')
  const webhook = `${urlDaPlataforma('sistema')}/api/webhooks/asaas`
  const id = `evt_sem_token_${Date.now()}`
  const corpo = { id, event: 'PAYMENT_RECEIVED', payment: { id: 'pay_x', subscription: 'sub_x', value: 1, dueDate: '2026-01-01', status: 'RECEIVED' } }
  const sem = await request.post(webhook, { data: corpo })
  expect(sem.status()).toBe(401)
  const errado = await request.post(webhook, { data: corpo, headers: { 'asaas-access-token': 'x'.repeat(40) } })
  expect(errado.status()).toBe(401)
  expect((await banco().from('asaas_events').select('id').eq('id', id)).data ?? []).toHaveLength(0)
})

test('o relatório de erros de uma importação exige sessão', async ({ request }) => {
  const r = await request.get('/api/importacoes/00000000-0000-4000-8000-000000000000/erros', { maxRedirects: 0 })
  expect(r.status()).toBe(401)
})

test('a exportação do relatório de vendas exige sessão', async ({ request }) => {
  const r = await request.get('/api/relatorios/vendas?period=month', { maxRedirects: 0 })
  expect(r.status()).toBe(401)
})

test('a exportação da auditoria (CSV) exige sessão', async ({ request }) => {
  const r = await request.get('/api/auditoria/csv', { maxRedirects: 0 })
  expect(r.status()).toBe(401)
})

test('o PDF de um documento assinado exige sessão', async ({ request }) => {
  const r = await request.get('/api/documentos/00000000-0000-4000-8000-000000000000/pdf', { maxRedirects: 0 })
  expect(r.status()).toBe(401)
})

test('o recibo de um pagamento (PDF) exige sessão', async ({ request }) => {
  const r = await request.get('/api/recibos/00000000-0000-4000-8000-000000000000', { maxRedirects: 0 })
  expect(r.status()).toBe(401)
})

test('encerrar a edição do plano ao fechar a página exige a própria origem e sessão', async ({ request }) => {
  const data = { planos: ['00000000-0000-4000-8000-000000000000'] }
  expect((await request.post('/api/planos/encerrar-edicao', { data })).status(), 'sem origem').toBe(403)
  const r = await request.post('/api/planos/encerrar-edicao', { data, headers: { origin: new URL(BASE).origin }, maxRedirects: 0 })
  expect(r.status(), 'da própria origem, sem sessão').toBe(401)
})

test('o link público de assinatura: sem token válido, nada abre nem assina', async ({ request }) => {
  // A defesa destas rotas é o próprio link (token + CPF), não a sessão.
  const falso = 'A'.repeat(43)
  const abrir = await request.post('/api/assinar/abrir', { data: { token: falso, cpf: '52998224725' } })
  expect(abrir.status()).toBe(404)
  const torto = await request.post('/api/assinar/abrir', { data: { token: '../../x', cpf: '52998224725' } })
  expect(torto.status()).toBe(404)
  const assinar = await request.post('/api/assinar/assinar', {
    data: { token: falso, cpf: '52998224725', assinatura: 'data:image/png;base64,AAAA', hashExibido: 'x', aceite: 'x' },
  })
  expect(assinar.status()).toBe(404)
  const semCorpo = await request.post('/api/assinar/abrir', { data: 'x' })
  expect(semCorpo.status()).toBe(400)
})

test('o link da ficha de pré-atendimento: sem token válido, nada abre nem grava', async ({ request }) => {
  // O mesmo molde do link de assinatura: a defesa é o token + CPF.
  const falso = 'A'.repeat(43)
  const abrir = await request.post('/api/pre-atendimento/abrir', { data: { token: falso, cpf: '52998224725' } })
  expect(abrir.status()).toBe(404)
  const torto = await request.post('/api/pre-atendimento/abrir', { data: { token: '../../x', cpf: '52998224725' } })
  expect(torto.status()).toBe(404)
  const responder = await request.post('/api/pre-atendimento/responder', { data: { token: falso, cpf: '52998224725', respostas: { allergies: 'x' } } })
  expect(responder.status()).toBe(404)
  const semCorpo = await request.post('/api/pre-atendimento/responder', { data: 'x' })
  expect(semCorpo.status()).toBe(400)
})

test('entrar como (suporte) exige alguém da plataforma, verificado', async ({ request, browser }) => {
  // Desde 2026-10-06 a entrada mora no app do SUPORTE (outro host).
  test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build')
  const entrar = `${urlDaPlataforma('suporte')}/api/entrar`
  const form = { tenantId: '00000000-0000-4000-8000-000000000000', userId: '00000000-0000-4000-8000-000000000000', motivo: 'teste' }
  const anonimo = await request.post(entrar, { form, maxRedirects: 0 })
  expect([303, 307], 'sem sessão vai ao login').toContain(anonimo.status())
  expect(anonimo.headers().location ?? '').toContain('/login')

  // Um membro de rede (o admin) não tem sessão lá: o cookie é da clínica.
  const ctx = await browser.newContext({ storageState: ARQUIVO_DE_SESSAO })
  try {
    const membro = await ctx.request.post(entrar, { form, maxRedirects: 0 })
    expect([303, 307]).toContain(membro.status())
    expect(membro.headers().location ?? '').toContain('/login')
  } finally {
    await ctx.close()
  }
  // E na clínica a rota antiga não existe mais.
  const antiga = await request.post('/api/suporte/entrar', { form, maxRedirects: 0 })
  expect(antiga.status()).toBe(404)
})

test('expirar cache (a conversa entre os apps) exige o segredo, e só as tags da lista — nos TRÊS apps', async ({ request }) => {
  const rede = 'rede:2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091'
  const bases = [''].concat(plataformaNoAr() ? [urlDaPlataforma('sistema'), urlDaPlataforma('suporte')] : [])
  for (const base of bases) {
    const rota = `${base}/api/interno/expirar`
    const semNada = await request.post(rota, { data: { tags: [rede] } })
    expect(semNada.status(), rota).toBe(401)
    const errado = await request.post(rota, { data: { tags: [rede] }, headers: { authorization: `Bearer ${'x'.repeat(40)}` } })
    expect(errado.status(), rota).toBe(401)
    // Com o segredo (só existe contra o build: playwright.build.config.ts).
    const segredo = process.env.INTERNO_SECRET
    if (segredo) {
      const tagRuim = await request.post(rota, { data: { tags: ['permissions:x'] }, headers: { authorization: `Bearer ${segredo}` } })
      expect(tagRuim.status(), rota).toBe(400)
      const certo = await request.post(rota, { data: { tags: [rede] }, headers: { authorization: `Bearer ${segredo}` } })
      expect(certo.status(), rota).toBe(200)
    }
  }
})

test('levar o valor ao Asaas (a rede pede ao sistema) exige o segredo', async ({ request }) => {
  test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build')
  const rota = `${urlDaPlataforma('sistema')}/api/interno/levar-valor`
  const rede = '2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091'
  expect((await request.post(rota, { data: { tenantId: rede } })).status()).toBe(401)
  expect((await request.post(rota, { data: { tenantId: rede }, headers: { authorization: `Bearer ${'x'.repeat(40)}` } })).status()).toBe(401)
  // Na clínica, a rota não existe.
  expect((await request.post('/api/interno/levar-valor', { data: { tenantId: rede } })).status()).toBe(404)
})

test('o pedido de assinatura da rede ao sistema exige o segredo', async ({ request }) => {
  test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build')
  const rota = `${urlDaPlataforma('sistema')}/api/interno/assinatura`
  const data = { tenantId: '2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091', pedido: { acao: 'desfazer' }, ator: { id: '2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091', nome: 'x' } }
  expect((await request.post(rota, { data })).status()).toBe(401)
  expect((await request.post(rota, { data, headers: { authorization: `Bearer ${'x'.repeat(40)}` } })).status()).toBe(401)
  // Na clínica, a rota não existe.
  expect((await request.post('/api/interno/assinatura', { data })).status()).toBe(404)
})

test('a escolha do plano menor (o sistema pede ao app da rede) exige o segredo', async ({ request }) => {
  const id = '2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091'
  const data = { tenantId: id, escolha: { saem: { unidades: [id], membros: [], whatsapp: [] }, ator: { id, nome: 'x' } } }
  expect((await request.post('/api/interno/escolha-do-plano', { data })).status()).toBe(401)
  expect((await request.post('/api/interno/escolha-do-plano', { data, headers: { authorization: `Bearer ${'x'.repeat(40)}` } })).status()).toBe(401)
})

test('o teste dos e-mails (o Sistema pede ao app da rede) exige o segredo', async ({ request }) => {
  const data = { numero: 1, texto: {}, para: 'x@x.invalid', nome: 'x', authId: 'x' }
  expect((await request.post('/api/interno/email-do-teste', { data })).status()).toBe(401)
  expect((await request.post('/api/interno/email-do-teste', { data, headers: { authorization: `Bearer ${'x'.repeat(40)}` } })).status()).toBe(401)
})

test('o token do Realtime no suporte exige a sessão de lá', async ({ request }) => {
  test.skip(!plataformaNoAr(), 'a plataforma roda em apps próprios: só contra o build')
  const r = await request.get(`${urlDaPlataforma('suporte')}/api/auth/token`, { maxRedirects: 0 })
  expect(r.status()).not.toBe(200)
  expect(await r.text()).not.toContain('access_token')
})

test('o Copilot exige sessão (e, com ela, a origem da rede — e2e/copilot-esqueleto.spec.ts)', async ({ request }) => {
  const anonimo = await request.post('/api/copilot', { multipart: { texto: 'oi', pagina: '/admin' } })
  expect(anonimo.status()).toBe(401)
})

test('geocode exige sessão', async ({ request, browser }) => {
  const anonimo = await request.post('/api/geocode', { data: { cities: [], ceps: [] } })
  expect(anonimo.status()).toBe(401)

  // Controle: o admin logado é atendido (listas vazias não saem para fora).
  const ctx = await browser.newContext({ storageState: ARQUIVO_DE_SESSAO })
  try {
    const logado = await ctx.request.post('/api/geocode', { data: { cities: [], ceps: [] } })
    expect(logado.status()).toBe(200)
    const grande = await ctx.request.post('/api/geocode', { data: { cities: [], ceps: Array.from({ length: 2001 }, (_, i) => String(i)) } })
    expect(grande.status(), 'acima do teto').toBe(413)
  } finally {
    await ctx.close()
  }
})

// A assinatura do menu (LO-06, A7 da 43ª): só a quem tem sessão. Escrito, não rodado.
test('a assinatura do menu exige sessão', async ({ request, browser }) => {
  expect((await request.get('/api/menu')).status()).toBe(401)
  const ctx = await browser.newContext({ storageState: ARQUIVO_DE_SESSAO })
  try {
    const logado = await ctx.request.get('/api/menu')
    expect(logado.status()).toBe(200)
    expect((await logado.json() as { assinatura?: string }).assinatura).toMatch(/^[0-9a-f]{8}$/)
  } finally {
    await ctx.close()
  }
})

// A11 da 67ª (o Heitor, 03/12, à R89: "Endereço do sistema, que gera o link na hora"). Escrito, não rodado.
test('o Baixar do pacote da LGPD exige sessão, e a recusa volta à tela com o aviso, nunca JSON nem link assinado', async ({ request, browser }) => {
  const rota = '/api/lgpd/exportacoes/00000000-0000-4000-8000-000000000000/pdf'
  const anonimo = await request.get(rota, { maxRedirects: 0 })
  expect([303, 307], 'sem sessão vai ao login').toContain(anonimo.status())
  expect(anonimo.headers().location ?? '').toContain('/login')
  expect(anonimo.headers().location ?? '').not.toContain('token=')

  // Com sessão, o pacote que não existe: o aviso do sistema na tela de onde veio.
  const ctx = await browser.newContext({ storageState: ARQUIVO_DE_SESSAO })
  try {
    const r = await ctx.request.get(rota, { maxRedirects: 0, headers: { referer: `${BASE}/admin/clients` } })
    expect(r.status()).toBe(303)
    expect(r.headers().location ?? '').toContain('/admin/clients?aviso=lgpd-nao-encontrado')
    expect(r.headers()['content-type'] ?? '').not.toContain('json')
    const torto = await ctx.request.get('/api/lgpd/exportacoes/nao-e-uuid/exe', { maxRedirects: 0 })
    expect(torto.status()).toBe(303)
    expect(torto.headers().location ?? '').toContain('aviso=lgpd-nao-encontrado')
  } finally {
    await ctx.close()
  }
})

test('OAuth da Meta: sem sessão e sem permissão de configurações não começa nem grava', async ({ request, browser }) => {
  const inicio = await request.get('/api/oauth/meta?produto=mensagens', { maxRedirects: 0 })
  expect([401, 500], 'sem sessão (500 só se o META_APP_ID faltar no ambiente)').toContain(inicio.status())

  const semConfig = await criarMembro(`oauth${Date.now().toString(36)}`, { rotulo: 'Sem configurações', permissoes: [{ modulo: 'crm', nivel: 'MANAGE' }] })
  const ctx = await browser.newContext({ storageState: semConfig.estado })
  try {
    const r = await ctx.request.get('/api/oauth/meta?produto=mensagens', { maxRedirects: 0 })
    expect([403, 500]).toContain(r.status())

    // O callback é quem GRAVA: mesmo com o state certo no cookie, sem a
    // permissão ele volta com erro antes de trocar o código.
    await ctx.addCookies([{ name: 'meta_oauth_state', value: 'estado-e2e', url: BASE }])
    const cb = await ctx.request.get('/api/oauth/meta/callback?code=x&state=estado-e2e', { maxRedirects: 0 })
    expect(cb.status()).toBe(307)
    expect(cb.headers()['location']).toContain('meta_error_reason=sem_permissao')
  } finally {
    await ctx.close()
    await semConfig.limpar()
  }

  // Controle: o admin começa a conexão normalmente (vai para o Facebook).
  const admin = await browser.newContext({ storageState: ARQUIVO_DE_SESSAO })
  try {
    // Com os Anúncios fora do ar (14/12), o produto no ar é o de mensagens.
    const produto = funcionalidadeNoAr('anuncios') ? 'ads' : 'mensagens'
    const r = await admin.request.get(`/api/oauth/meta?produto=${produto}`, { maxRedirects: 0 })
    if (r.status() !== 500) {
      expect(r.status()).toBe(307)
      expect(r.headers()['location']).toContain('facebook.com')
    }
  } finally {
    await admin.close()
  }
})

test('webhooks: token, verify token e assinatura errados não entram', async ({ request }) => {
  // uazapi: token desconhecido responde 200 (de propósito, para a uazapi não
  // desligar o webhook) e não processa nada.
  const uaz = await request.post('/api/webhooks/uazapi', { data: { token: 'token-que-nao-existe', message: { text: 'oi' } } })
  expect(uaz.status()).toBe(200)
  // O mesmo webhook pelo endereço sem o nome do fornecedor (2026-10-08).
  const web = await request.post('/api/webhooks/whatsapp-web', { data: { token: 'token-que-nao-existe', message: { text: 'oi' } } })
  expect(web.status()).toBe(200)

  // Meta (Messenger/Instagram): handshake e entrega.
  const hand = await request.get('/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=123')
  expect(hand.status()).toBe(403)
  const meta = await request.post('/api/webhooks/meta', { data: { object: 'page', entry: [] }, headers: { 'x-hub-signature-256': 'sha256=00' } })
  expect(meta.status()).toBe(401)
  const metaSem = await request.post('/api/webhooks/meta', { data: { object: 'page', entry: [] } })
  expect(metaSem.status()).toBe(401)
})

test.describe('webhook oficial do WhatsApp confere a assinatura com o segredo DA CAIXA', () => {
  let caixa: string | null = null
  const marca = Date.now().toString(36)
  const phoneNumberId = `e2e${Date.now()}`
  const segredo = `segredo-${marca}`
  const telefone = '5548' + String(Date.now()).slice(-9)

  test.beforeAll(async () => {
    const { data, error } = await banco().from('whatsapp_numbers').insert({
      tenant_id: await tenantId(), provider: 'official', label: `${PREFIXO} Oficial assinatura ${marca}`,
      is_active: true, phone_number_id: phoneNumberId,
      config: { provider: 'official', phoneNumberId, accessToken: 'x', verifyToken: 'x', appSecret: segredo, baseUrl: 'https://e2e.invalido' },
    }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    caixa = data!.id
  })

  test.afterAll(async () => {
    const db = banco()
    if (!caixa) return
    const { data } = await db.from('conversations').select('id').eq('whatsapp_number_id', caixa)
    await apagarConversas((data ?? []).map(c => c.id as string))
    await db.from('whatsapp_numbers').delete().eq('id', caixa)
  })

  test('assinatura errada: 401 e nenhuma conversa; certa: a mensagem entra', async ({ request }) => {
    const corpo = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        metadata: { phone_number_id: phoneNumberId },
        contacts: [{ wa_id: telefone, profile: { name: `${PREFIXO} Remetente ${marca}` } }],
        messages: [{ id: `wamid.e2e.${marca}`, from: telefone, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'oi' } }],
      } }] }],
    })
    const conversas = async () =>
      (await banco().from('conversations').select('id').eq('whatsapp_number_id', caixa!)).data?.length ?? 0

    const outroSegredo = `sha256=${createHmac('sha256', 'outro-segredo').update(corpo).digest('hex')}`
    const errada = await request.post('/api/webhooks/whatsapp', { data: corpo, headers: { 'content-type': 'application/json', 'x-hub-signature-256': outroSegredo } })
    expect(errada.status()).toBe(401)
    const semAssinatura = await request.post('/api/webhooks/whatsapp', { data: corpo, headers: { 'content-type': 'application/json' } })
    expect(semAssinatura.status()).toBe(401)
    expect(await conversas(), 'nada entrou').toBe(0)

    // Controle: com o segredo da caixa, a mesma entrega vira conversa.
    const certa = `sha256=${createHmac('sha256', segredo).update(corpo).digest('hex')}`
    const ok = await request.post('/api/webhooks/whatsapp', { data: corpo, headers: { 'content-type': 'application/json', 'x-hub-signature-256': certa } })
    expect(ok.status()).toBe(200)
    await expect.poll(conversas, { message: 'a entrega assinada entra' }).toBe(1)
  })
})

/**
 * O webhook do APP do BellarisOS como Tech Provider: um só para todas as
 * redes. O handshake do painel da Meta usa o `META_VERIFY_TOKEN`, e o número
 * conectado pelo app chega assinado com o `META_APP_SECRET` — a caixa não tem
 * segredo próprio. Até 2026-09-30 a rota só conhecia o token e o segredo de
 * cada caixa, e o painel da Meta não conseguia verificar a URL.
 */
test.describe('webhook do WhatsApp pelo app da plataforma (Tech Provider)', () => {
  const tokenDoApp = process.env.META_VERIFY_TOKEN
  const segredoDoApp = process.env.META_APP_SECRET
  let caixa: string | null = null
  const marca = Date.now().toString(36)
  const phoneNumberId = `e2eapp${Date.now()}`
  const telefone = '5548' + String(Date.now() + 7).slice(-9)

  test.beforeAll(async () => {
    const { data, error } = await banco().from('whatsapp_numbers').insert({
      tenant_id: await tenantId(), provider: 'official', label: `${PREFIXO} Oficial pelo app ${marca}`,
      is_active: true, phone_number_id: phoneNumberId,
      // Sem appSecret nem verifyToken: é o número que o app da plataforma conectou.
      config: { provider: 'official', phoneNumberId, accessToken: 'x', baseUrl: 'https://e2e.invalido' },
    }).select('id').single<{ id: string }>()
    expect(error).toBeNull()
    caixa = data!.id
  })

  test.afterAll(async () => {
    const db = banco()
    if (!caixa) return
    const { data } = await db.from('conversations').select('id').eq('whatsapp_number_id', caixa)
    await apagarConversas((data ?? []).map(c => c.id as string))
    await db.from('whatsapp_numbers').delete().eq('id', caixa)
  })

  test('o handshake aceita o token do app e só ele', async ({ request }) => {
    test.skip(!tokenDoApp, 'META_VERIFY_TOKEN não está no .env.local')
    const certo = await request.get(`/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(tokenDoApp!)}&hub.challenge=4242`)
    expect(certo.status()).toBe(200)
    expect(await certo.text()).toBe('4242')
    const errado = await request.get('/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=4242')
    expect(errado.status()).toBe(403)
  })

  test('caixa sem segredo próprio confere pelo segredo do app — e chave vazia não passa', async ({ request }) => {
    test.skip(!segredoDoApp, 'META_APP_SECRET não está no .env.local')
    const corpo = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        metadata: { phone_number_id: phoneNumberId },
        contacts: [{ wa_id: telefone, profile: { name: `${PREFIXO} Remetente app ${marca}` } }],
        messages: [{ id: `wamid.e2e.app.${marca}`, from: telefone, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'oi' } }],
      } }] }],
    })
    const conversas = async () =>
      (await banco().from('conversations').select('id').eq('whatsapp_number_id', caixa!)).data?.length ?? 0
    const post = (assinatura: string) => request.post('/api/webhooks/whatsapp',
      { data: corpo, headers: { 'content-type': 'application/json', 'x-hub-signature-256': assinatura } })

    // Chave vazia: qualquer um a calcula — não pode valer como segredo.
    const vazia = `sha256=${createHmac('sha256', '').update(corpo).digest('hex')}`
    expect((await post(vazia)).status()).toBe(401)
    expect(await conversas(), 'nada entrou').toBe(0)

    const doApp = `sha256=${createHmac('sha256', segredoDoApp!).update(corpo).digest('hex')}`
    expect((await post(doApp)).status()).toBe(200)
    await expect.poll(conversas, { message: 'a entrega assinada pelo app entra' }).toBe(1)
  })
})

test('os avisos do CSP são públicos de propósito (o navegador manda sem sessão), mas só aceitam relatório', async ({ request }) => {
  // Nada é gravado no banco: a rota só escreve uma linha no log (lib/seguranca/csp.ts).
  expect((await request.post('/api/csp-relatorio', { headers: { 'content-type': 'text/plain' }, data: 'oi' })).status()).toBe(415)
  expect((await request.get('/api/csp-relatorio')).status()).toBe(405)
})
