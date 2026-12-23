import { test, expect, type Browser, type Page } from '@playwright/test'
import { banco, PREFIXO } from './apoio/banco'
import { criarMembro, type MembroDeTeste, type Permissao } from './apoio/sessao'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'
import { chamarAcao } from './apoio/acao-direta'

/**
 * Quem mexe nos públicos das campanhas (o Heitor, 18/12), chamando as actions
 * direto: é como a campanha, configuração da rede toda, só da Admin da rede
 * (o Heitor, 18/11: "Configuração da rede toda só pela conta admin"); ver e
 * contar é do Marketing em Ver. A Admin é o controle de cada recusa.
 */
test.describe.configure({ timeout: 180_000 })

const marca = Date.now().toString(36)
const db = () => banco()
const ARQUIVO = 'actions/publicos.ts'
const NOVO = '/admin/notificacoes/publicos/novo'
const SO_VIP = { juncao: 'e', regras: [{ campo: 'cliente.tags', operador: 'tem_todas', valor: [`VIP ${marca}`] }] }

let rede: OutraRede
let vizinha: OutraRede
let admin: MembroDeTeste, ver: MembroDeTeste, semMarketing: MembroDeTeste, daRede: MembroDeTeste

test.beforeAll(async () => {
  test.setTimeout(240_000)
  ;[rede, vizinha] = await Promise.all([criarOutraRede(`pubp${marca}`), criarOutraRede(`pubv${marca}`)])
  const de = (m: string, permissoes: Permissao[]) => criarMembro(`${m}${marca}`, { tenant: rede.tenantId, rotulo: m, permissoes })
  admin = await criarMembro(`puba${marca}`, { tenant: rede.tenantId, donoDaRede: true, permissoes: [] })
  ver = await de('pubver', [{ modulo: 'marketing', nivel: 'VIEW' }])
  semMarketing = await de('pubsem', [{ modulo: 'clients', nivel: 'MANAGE' }])
  daRede = await de('pubger', [{ modulo: 'marketing', nivel: 'MANAGE' }, { modulo: 'settings', nivel: 'MANAGE' }])
  const vip = await rede.criarCliente('Vip')
  await rede.criarCliente('Comum')
  expect((await db().from('clients').update({ tags: [`VIP ${marca}`] }).eq('id', vip)).error).toBeNull()
})

test.afterAll(async () => {
  for (const m of [admin, ver, semMarketing, daRede]) await m?.limpar()
  await rede?.limpar(); await vizinha?.limpar()
})

async function como<T>(browser: Browser, m: MembroDeTeste, fn: (p: Page) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ storageState: m.estado })
  try { return await fn(await ctx.newPage()) } finally { await ctx.close() }
}

async function publicoGravado(nome: string, tenantId = rede.tenantId) {
  const { data, error } = await db().from('publicos').insert({ tenant_id: tenantId, nome, juncao: 'e', regras: SO_VIP.regras })
    .select('id').single<{ id: string }>()
  expect(error).toBeNull()
  return data!.id
}
const ler = async (id: string) => (await db().from('publicos').select('nome, regras, arquivado_em').eq('id', id).maybeSingle()).data
const comONome = async (nome: string) => (await db().from('publicos').select('id').eq('tenant_id', rede.tenantId).eq('nome', nome)).data ?? []

test('só a Admin da rede cria, edita, arquiva e apaga', async ({ browser }) => {
  // O controle primeiro: a action existe e grava para a Admin.
  const criado = `${PREFIXO} Da admin ${marca}`
  await como(browser, admin, async p => {
    const r = await chamarAcao(p, ARQUIVO, 'salvarPublico', NOVO, [{ nome: criado, publico: SO_VIP }])
    expect(r.texto).not.toMatch(/^\d+:\{"error":/m)
  })
  const [novo] = await comONome(criado)
  expect(novo).toBeTruthy()

  const alvo = await publicoGravado(`${PREFIXO} Alvo ${marca}`)
  const antes = await ler(alvo)
  for (const [quem, m] of [['sem o Marketing', semMarketing], ['com o Marketing em Ver', ver], ['da rede, com tudo em Gerenciar, sem ser a Admin', daRede]] as const) {
    await como(browser, m, async p => {
      await chamarAcao(p, ARQUIVO, 'salvarPublico', NOVO, [{ nome: `${PREFIXO} Invasor ${marca}`, publico: SO_VIP }])
      await chamarAcao(p, ARQUIVO, 'salvarPublico', NOVO, [{ id: alvo, nome: `${PREFIXO} Trocado ${marca}`, publico: { juncao: 'e', regras: [] } }])
      await chamarAcao(p, ARQUIVO, 'arquivarPublico', NOVO, [alvo, true])
      await chamarAcao(p, ARQUIVO, 'apagarPublico', NOVO, [alvo])
    })
    expect(await comONome(`${PREFIXO} Invasor ${marca}`), quem).toEqual([])
    expect(await ler(alvo), quem).toEqual(antes)
  }
  await como(browser, admin, async p => {
    await chamarAcao(p, ARQUIVO, 'arquivarPublico', NOVO, [alvo, true])
    expect((await ler(alvo))!.arquivado_em).not.toBeNull()
    await chamarAcao(p, ARQUIVO, 'arquivarPublico', NOVO, [alvo, false])
    expect((await ler(alvo))!.arquivado_em).toBeNull()
    await chamarAcao(p, ARQUIVO, 'apagarPublico', NOVO, [alvo])
    expect(await ler(alvo)).toBeNull()
  })
})

// Regras soltas são só de quem monta: por contagem, quem só vê o Marketing descobriria o total
// pago de uma cliente (o Financeiro) sem ter o módulo. O público salvo, quem vê conta.
test('contar regras soltas é de quem monta; quem vê o Marketing conta o público salvo', async ({ browser }) => {
  const salvo = await publicoGravado(`${PREFIXO} Para contar ${marca}`)
  const CAMPANHAS = 'actions/notification-campaigns.ts'
  await como(browser, ver, async p => {
    const solta = await chamarAcao(p, ARQUIVO, 'contarPublicoNaTela', NOVO, [SO_VIP])
    expect(solta.texto).not.toContain('"count"')
    const doSalvo = await chamarAcao(p, CAMPANHAS, 'previewAudienceCount', '/admin/notificacoes', [salvo])
    expect(doSalvo.texto).toContain('"count":1')
  })
  await como(browser, admin, async p => {
    const r = await chamarAcao(p, ARQUIVO, 'contarPublicoNaTela', NOVO, [SO_VIP])
    expect(r.texto).toContain('"count":1')
    const errado = await chamarAcao(p, ARQUIVO, 'contarPublicoNaTela', NOVO, [{ juncao: 'e', regras: [{ campo: 'x', operador: 'em' }] }])
    expect(errado.texto).toContain('A regra 1 usa um campo que não existe.')
  })
  await como(browser, semMarketing, async p => {
    const r = await chamarAcao(p, ARQUIVO, 'contarPublicoNaTela', NOVO, [SO_VIP])
    expect(r.texto).not.toContain('"count"')
  })
})

test('o público de outra rede não se edita, não se arquiva nem se apaga', async ({ browser }) => {
  const deFora = await publicoGravado(`${PREFIXO} Da vizinha ${marca}`, vizinha.tenantId)
  const antes = await ler(deFora)
  await como(browser, admin, async p => {
    const r = await chamarAcao(p, ARQUIVO, 'salvarPublico', NOVO, [{ id: deFora, nome: 'Tomado', publico: SO_VIP }])
    expect(r.texto).toContain('Público não encontrado.')
    expect((await chamarAcao(p, ARQUIVO, 'arquivarPublico', NOVO, [deFora, true])).texto).toContain('Público não encontrado.')
    expect((await chamarAcao(p, ARQUIVO, 'apagarPublico', NOVO, [deFora])).texto).toContain('Público não encontrado.')
  })
  expect(await ler(deFora)).toEqual(antes)
})

test('o que não se grava: nome repetido ou vazio, regra incompleta; e o público em uso não se apaga', async ({ browser }) => {
  const nome = `${PREFIXO} Repetido ${marca}`
  const id = await publicoGravado(nome)
  expect((await db().from('notification_campaigns').insert({
    tenant_id: rede.tenantId, name: `${PREFIXO} Usa ${marca}`, status: 'DRAFT', type: 'IMMEDIATE', title: 'Oi', body: 'x',
    notification_type: 'promotion', publico_id: id,
  })).error).toBeNull()
  await como(browser, admin, async p => {
    const salvar = async (input: unknown) => (await chamarAcao(p, ARQUIVO, 'salvarPublico', NOVO, [input])).texto
    expect(await salvar({ nome: ` ${nome.toUpperCase()} `, publico: SO_VIP })).toContain('Já existe um público com esse nome.')
    expect(await salvar({ nome: ' ', publico: SO_VIP })).toContain('Dê um nome ao público, de 2 a 60 letras.')
    expect(await salvar({ nome: `${PREFIXO} Incompleto ${marca}`, publico: { juncao: 'e', regras: [{ campo: 'cliente.tags', operador: 'tem_todas', valor: [] }] } }))
      .toContain('escolha ao menos uma opção')
    expect((await chamarAcao(p, ARQUIVO, 'apagarPublico', NOVO, [id])).texto)
      .toContain('Este público é usado por uma campanha. Arquive em vez de apagar.')
  })
  expect(await ler(id)).not.toBeNull()
  expect(await comONome(`${PREFIXO} Incompleto ${marca}`)).toEqual([])
})
