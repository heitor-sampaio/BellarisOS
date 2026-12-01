import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O aviso no celular da automação e a cliente com acesso ao app e SEM
 * aparelho (AX-04 × NC-06; o Heitor, 30/11, R66: "Inves de uma frase de
 * aviso, usa ícones que acendem. Sino para quando ficar guardado no sino,
 * celular quando recebeu no app.").
 *
 * A automação marcava "Aviso no celular: enviado" só por a ficha ter login; a
 * janela "Ligar" já dizia "0 vão receber" (a régua do aparelho,
 * `publico_com_aparelho`) e a campanha, no mesmo caso, dizia "Guardada no
 * sino". Agora a régua é a mesma da campanha: sem aparelho com os avisos
 * ligados (o token do app, ou o navegador com a assinatura), o aviso fica
 * guardado no sino e não conta como enviado. E a tela não diz isso numa
 * frase: o sino acende quando ficou no sino, o celular quando chegou no app.
 */

type Linha = Record<string, unknown>
const banco: Record<string, Linha[]> = {}

function construtor(tabela: string) {
  const filtros: ((l: Linha) => boolean)[] = []
  let uma = false
  const b: Record<string, unknown> = {}
  const cadeia = (fn: (...a: unknown[]) => void) => (...a: unknown[]) => { fn(...a); return b }
  b.select = cadeia(() => {})
  b.eq = cadeia((c, v) => filtros.push(l => l[c as string] === v))
  b.neq = cadeia(() => {})
  b.order = cadeia(() => {})
  b.limit = cadeia(() => {})
  b.maybeSingle = cadeia(() => { uma = true })
  b.then = (ok: (r: unknown) => unknown, falhou?: (e: unknown) => unknown) => {
    const casam = (banco[tabela] ?? []).filter(l => filtros.every(f => f(l)))
    return Promise.resolve({ data: uma ? (casam[0] ?? null) : casam, error: null }).then(ok, falhou)
  }
  return b
}

/** `aparelhos_da_cliente`: os aparelhos registrados da cliente (a régua do notifyClient e da campanha). */
const rpc = async (nome: string, args: { p_cliente: string }) =>
  nome === 'aparelhos_da_cliente'
    ? { data: (banco.aparelhos ?? []).filter(a => a.client_id === args.p_cliente), error: null }
    : { data: null, error: { message: `rpc ${nome} desconhecida` } }

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: construtor, rpc }) }))
vi.mock('@/lib/notifications/notify', () => ({ notifyClient: vi.fn(async () => {}) }))
vi.mock('@/lib/contatos/conversa-de-whatsapp', () => ({ conversaDeWhatsappDaCliente: async () => null }))
vi.mock('@/lib/inbox/enviar', () => ({ enviarNaConversa: vi.fn() }))
vi.mock('@/lib/events/conversa', () => ({ emitirEventoDeConversa: vi.fn() }))

const ator = { tenantId: 't1', automacaoId: 'a1', nome: 'Aniversário', profundidade: 0 }
const fonte = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')

function montar(aparelhos: Linha[]) {
  for (const k of Object.keys(banco)) delete banco[k]
  banco.tenants = [{ id: 't1', name: 'Espaço Açafrão' }]
  banco.clients = [{ id: 'cl-a01', tenant_id: 't1', auth_id: 'auth-a01' }]
  banco.aparelhos = aparelhos
}

describe('o aviso no celular à cliente com acesso ao app', () => {
  it('sem aparelho registrado: guardado no sino, não "enviado" (como a campanha)', async () => {
    montar([])
    const { mandarMensagem } = await import('@/lib/automacoes/acoes-mensagem')
    const r = await mandarMensagem(ator as never, { cliente: { id: 'cl-a01' } }, { canal: 'push', texto: 'Feliz aniversário!' })
    expect(r.resumo).toMatchObject({ enviada: false, guardada: true, canal: 'push' })
  })

  it('o aparelho sem token nem assinatura não conta (a régua da campanha)', async () => {
    montar([{ client_id: 'cl-a01', token: null, endpoint: 'https://push.exemplo/1', keys: null }])
    const { mandarMensagem } = await import('@/lib/automacoes/acoes-mensagem')
    const r = await mandarMensagem(ator as never, { cliente: { id: 'cl-a01' } }, { canal: 'push', texto: 'Oi!' })
    expect(r.resumo).toMatchObject({ enviada: false, guardada: true })
  })

  it('com o app no celular: enviado', async () => {
    montar([{ client_id: 'cl-a01', token: 'fcm-1', endpoint: null, keys: null }])
    const { mandarMensagem } = await import('@/lib/automacoes/acoes-mensagem')
    const r = await mandarMensagem(ator as never, { cliente: { id: 'cl-a01' } }, { canal: 'push', texto: 'Oi!' })
    expect(r.resumo).toMatchObject({ enviada: true, canal: 'push' })
  })

  it('com os avisos ligados no navegador: enviado', async () => {
    montar([{ client_id: 'cl-a01', token: null, endpoint: 'https://push.exemplo/1', keys: { p256dh: 'p', auth: 'a' } }])
    const { mandarMensagem } = await import('@/lib/automacoes/acoes-mensagem')
    const r = await mandarMensagem(ator as never, { cliente: { id: 'cl-a01' } }, { canal: 'push', texto: 'Oi!' })
    expect(r.resumo).toMatchObject({ enviada: true, canal: 'push' })
  })

  it('o "Mandar como aviso no celular" de quem não tem conversa segue a mesma régua', async () => {
    montar([])
    const { mandarMensagem } = await import('@/lib/automacoes/acoes-mensagem')
    const r = await mandarMensagem(ator as never, { cliente: { id: 'cl-a01' } },
      { canal: 'whatsapp', texto: 'Oi!', semConversa: 'aviso_no_celular' })
    expect(r.resumo).toMatchObject({ enviada: false, guardada: true })
  })
})

describe('onde ficou o aviso: o sino ou o celular', () => {
  it('guardado no sino → o sino; recebido → o celular; o WhatsApp e o que não saiu → nenhum', async () => {
    const { ondeFicouOAviso } = await import('@/lib/automacoes/em-portugues')
    expect(ondeFicouOAviso('acao.mensagem', { enviada: false, guardada: true, canal: 'push', motivo: '…' })).toBe('sino')
    expect(ondeFicouOAviso('acao.mensagem', { enviada: true, canal: 'push' })).toBe('celular')
    expect(ondeFicouOAviso('acao.mensagem', { enviada: true, canal: 'push', semConversa: true })).toBe('celular')
    expect(ondeFicouOAviso('acao.mensagem', { enviada: true, canal: 'whatsapp', conversaId: 'c1' })).toBeNull()
    expect(ondeFicouOAviso('acao.mensagem', { enviada: false, motivo: 'A rede não tem número padrão.' })).toBeNull()
    expect(ondeFicouOAviso('acao.notificar_equipe', { avisados: 2 })).toBeNull()
  })
})

describe('os ícones que acendem', () => {
  const marcacao = async (onde: 'sino' | 'celular') => {
    const { SinoOuCelular } = await import('@/components/shared/sino-ou-celular')
    return renderToStaticMarkup(createElement(SinoOuCelular, { onde }))
  }

  it('guardado no sino: o sino aceso, o celular apagado, e a frase curta só para o leitor de tela', async () => {
    const m = await marcacao('sino')
    expect(m).toMatch(/data-icone="sino"[^>]*data-aceso="true"/)
    expect(m).toMatch(/data-icone="celular"[^>]*data-aceso="false"/)
    expect(m).toContain('title="Guardado no sino"')
    expect(m).toMatch(/<span class="sr-only">Guardado no sino<\/span>/)
    expect(m).toMatch(/data-icone="sino"[^>]*color:var\(--brand\)/)
    expect(m).toMatch(/data-icone="celular"[^>]*color:var\(--text-faint\)/)
  })

  it('recebido no celular: o celular aceso, o sino apagado', async () => {
    const m = await marcacao('celular')
    expect(m).toMatch(/data-icone="celular"[^>]*data-aceso="true"/)
    expect(m).toMatch(/data-icone="sino"[^>]*data-aceso="false"/)
    expect(m).toContain('title="Recebido no celular"')
    expect(m).toMatch(/<span class="sr-only">Recebido no celular<\/span>/)
  })

  it('nada de frase explicando à vista: só a frase curta, escondida', async () => {
    const texto = (await marcacao('sino')).replace(/<span class="sr-only">[^<]*<\/span>/, '').replace(/<[^>]+>/g, '').trim()
    expect(texto).toBe('')
  })
})

describe('as telas usam os ícones no lugar da frase', () => {
  it('o passo a passo da execução: o aviso no celular é o ícone, não "Aviso no celular: enviado" nem o "Guardado no sino do app: …"', () => {
    const painel = fonte('components/admin/automacoes/painel-de-execucoes.tsx')
    expect(painel).toMatch(/ondeFicouOAviso\(p\.tipo, p\.resumo\)/)
    expect(painel).toMatch(/<SinoOuCelular/)
  })

  it('a execução que terminou com o aviso guardado mostra o sino, sem a frase do motivo', () => {
    const painel = fonte('components/admin/automacoes/painel-de-execucoes.tsx')
    expect(painel).toMatch(/const guardadaNoSino = ex\.fim\?\.rotulo === 'Guardada no sino'/)
    expect(painel).toMatch(/guardadaNoSino \? <SinoOuCelular onde="sino" \/>/)
    expect(painel).toMatch(/\{ex\.fim && !guardadaNoSino && \(\s*<p data-fim-da-execucao/)
  })

  it('a campanha fala igual (NC-06): o disparo guardado e o enviado são os ícones', () => {
    const p = fonte('app/admin/notificacoes/[id]/page.tsx')
    expect(p).toMatch(/d\.status === 'GUARDADA'[\s\S]{0,80}<SinoOuCelular onde="sino" \/>/)
    expect(p).toMatch(/d\.status === 'SENT'[\s\S]{0,80}<SinoOuCelular onde="celular" \/>/)
  })
})
