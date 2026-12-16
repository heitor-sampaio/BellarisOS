import { test, expect, type Browser } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'
import { subirUazapiFalsa, type UazapiFalsa } from './apoio/uazapi-falsa'

/**
 * WL-07 (docs/catalogo/whatsapp-push.md): "Editar uma mensagem sai pelo número
 * que a enviou." Com esse número fora do ar (desligado ou removido), a edição
 * caía no padrão da rede — a escolha de saída tem o padrão por último — ou, sem
 * padrão, mudava só o texto daqui; nos dois casos a tela dizia que editou
 * (Conferência 2, etapa 11, 16/12).
 */
const marca = Date.now().toString(36)
const db = () => banco()
let rede: OutraRede | null = null
let uazapi: UazapiFalsa | null = null
let membro: MembroDeTeste | null = null
let padrao = ''

const ins = async (tabela: string, linha: Record<string, unknown>) => {
  const { data, error } = await db().from(tabela).insert(linha).select('id').single<{ id: string }>()
  expect(error, `criar ${tabela}`).toBeNull()
  return data!.id
}

/** Uma conversa no número dado, com uma mensagem que já saiu por ele. */
async function mensagemQueSaiu(numeroId: string, sufixo: string) {
  const tel = `55489${sufixo}${String(Date.now()).slice(-6)}`
  const agora = new Date().toISOString()
  const conversa = await ins('conversations', {
    tenant_id: rede!.tenantId, channel: 'whatsapp', status: 'open', whatsapp_number_id: numeroId,
    contact_phone: tel, contact_external_id: tel, contact_aliases: [tel], contact_name: `${PREFIXO} ${sufixo}`,
    last_message: 'oi', last_message_at: agora, last_inbound_at: agora,
  })
  return ins('messages', {
    tenant_id: rede!.tenantId, conversation_id: conversa, direction: 'outbound', channel: 'whatsapp',
    content: 'texto que a cliente recebeu', status: 'sent', external_id: `ext-${marca}-${sufixo}`, whatsapp_number_id: numeroId,
  })
}
const numero = (label: string, padraoDaRede = false) => ins('whatsapp_numbers', {
  tenant_id: rede!.tenantId, provider: 'uazapi', label: `${PREFIXO} ${label} ${marca}`, is_active: true,
  is_default: padraoDaRede, config: { token: `tok-${label}-${marca}`, baseUrl: uazapi!.url },
})
async function editar(browser: Browser, mensagem: string) {
  const ctx = await browser.newContext({ storageState: membro!.estado })
  try {
    return await chamarAcao(await ctx.newPage(), 'actions/inbox.ts', 'editMessage', '/admin/inbox', [mensagem, 'texto editado'])
  } finally { await ctx.close() }
}
const textoDa = async (id: string) => (await db().from('messages').select('content, edited_at').eq('id', id).single()).data

test.beforeAll(async () => {
  uazapi = await subirUazapiFalsa()
  rede = await criarOutraRede(`ed${marca}`)
  padrao = await numero('Padrao', true)
  membro = await criarMembro(`ed${marca}`, { tenant: rede.tenantId, permissoes: [{ modulo: 'crm', nivel: 'MANAGE' }] })
})
test.afterAll(async () => { await membro?.limpar(); await rede?.limpar(); await uazapi?.fechar() })

test('WL-07: o número que enviou saiu do ar — a edição é recusada com o motivo, e nada sai por outro', async ({ browser }) => {
  const desligado = await numero('Desligado')
  const msg = await mensagemQueSaiu(desligado, '911')
  expect((await db().from('whatsapp_numbers').update({ is_active: false }).eq('id', desligado)).error).toBeNull()

  const r = await editar(browser, msg)
  expect(r.texto).toContain(`${PREFIXO} Desligado ${marca}`)
  expect(r.texto).toContain('fora do ar')
  expect(uazapi!.para('/message/edit'), 'nada saiu pelo padrão').toEqual([])
  expect(await textoDa(msg), 'a conversa mostra o que a cliente recebeu')
    .toEqual({ content: 'texto que a cliente recebeu', edited_at: null })
})

test('WL-07: sem número padrão também não edita só aqui', async ({ browser }) => {
  const desligado = await numero('SemPadrao')
  const msg = await mensagemQueSaiu(desligado, '922')
  expect((await db().from('whatsapp_numbers').update({ is_active: false, is_default: false }).in('id', [desligado, padrao])).error).toBeNull()
  try {
    await editar(browser, msg)
    expect(await textoDa(msg)).toEqual({ content: 'texto que a cliente recebeu', edited_at: null })
  } finally {
    await db().from('whatsapp_numbers').update({ is_active: true, is_default: true }).eq('id', padrao)
  }
})

test('controle: com o número no ar, a edição sai por ele', async ({ browser }) => {
  const noAr = await numero('NoAr')
  const msg = await mensagemQueSaiu(noAr, '933')
  await editar(browser, msg)
  expect(uazapi!.para('/message/edit').map(c => c.token)).toEqual([`tok-NoAr-${marca}`])
  expect((await textoDa(msg))?.content).toBe('texto editado')
})
