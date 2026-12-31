import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { conferirTudo, rodarInfra } from '../../../scripts/infra.mjs'
import { PADRAO } from '../../../scripts/cron.mjs'
import { SERVICOS, TAREFAS } from '../../sistema/lib/infra/servicos'

/** O monitoramento da infra (o Heitor, 31/12/2026: "status dos serviços, conferidos a cada 5 minutos"). Nada aqui sai da máquina. */
const ENV = {
  APP_URL: 'https://app.test/', SISTEMA_URL: 'https://sis.test', SUPORTE_URL: 'https://sup.test', SITE_URL: 'https://site.test',
  NEXT_PUBLIC_SUPABASE_URL: 'https://banco.test', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'publica', UAZAPI_BASE_URL: 'https://zap.test',
  CRON_SECRET: 'segredo', RESEND_API_KEY: 'chave-do-resend', INFRA_AVISO_PARA: 'dono@teste.invalid',
}
type Resposta = Response | Error
function falso(por: (url: string, init: RequestInit) => Resposta | undefined = () => undefined) {
  return vi.fn(async (url: string, init: RequestInit = {}) => {
    const r = por(url, init) ?? (url.includes('/api/cron/infra') ? Response.json({ ok: true, aviso: null }) : new Response('{}'))
    if (r instanceof Error) throw r
    return r
  })
}
const deps = (buscar: ReturnType<typeof falso>, x = {}) => ({
  buscar: buscar as never, abrirWs: async () => {}, espera: vi.fn(async () => {}), log: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
  agora: () => new Date('2026-12-31T15:00:00Z'), ...x,
})
const para = (b: ReturnType<typeof falso>, trecho: string) => b.mock.calls.filter(c => c[0].includes(trecho))
const corpo = (c: unknown[]) => JSON.parse(String((c[1] as RequestInit).body))

describe('a conferência', () => {
  it('mede cada serviço da tela, menos as tarefas, que o Sistema sabe', async () => {
    const m = await conferirTudo(ENV, deps(falso()))
    expect(m.map(x => x.servico).sort()).toEqual(SERVICOS.map(s => s.chave).filter(c => c !== 'tarefas').sort())
    expect(m.every(x => x.ok && x.ms >= 0)).toBe(true)
  })

  it('o de fora responde 401 e está no ar; 500 ou sem resposta, não. O nosso só vale com 200', async () => {
    const m = await conferirTudo(ENV, deps(falso(url =>
      url.includes('openai.com') ? new Response('', { status: 401 })
      : url.includes('asaas.com') ? new Response('', { status: 503 })
      : url.includes('app.test') ? new Response('', { status: 404 })
      : url.includes('zap.test') ? Object.assign(new Error('x'), { name: 'TimeoutError' }) : undefined)))
    const de = (s: string) => m.find(x => x.servico === s)
    expect(de('openai')).toMatchObject({ ok: true })
    expect(de('asaas')).toMatchObject({ ok: false, erro: 'respondeu 503' })
    expect(de('app')).toMatchObject({ ok: false, erro: 'respondeu 404' })
    expect(de('uazapi')).toMatchObject({ ok: false, erro: 'sem resposta em 10 s' })
  })

  it('os de fora são chamados sem chave nenhuma, e nada além do banco leva corpo', async () => {
    const b = falso()
    await conferirTudo(ENV, deps(b))
    for (const [url, init] of b.mock.calls) {
      if (/banco\.test/.test(url)) continue
      expect(init!.headers ?? {}, url).toEqual({})
      expect(init!.method ?? 'GET', url).toBe('GET')
    }
  })

  it('sem o endereço de um serviço, ele fica de fora, com aviso', async () => {
    const d = deps(falso())
    const m = await conferirTudo({ ...ENV, SITE_URL: undefined }, d)
    expect(m.some(x => x.servico === 'site')).toBe(false)
    expect(d.log.warn).toHaveBeenCalledWith(expect.stringContaining('SITE_URL'))
  })
})

describe('a entrega e o aviso', () => {
  const aviso = { chave: 'infra-1', assunto: 'Caiu: App da rede', texto: 'x', marcar: [{ id: 'q1', tipo: 'caiu' }] }

  it('entrega ao Sistema, manda o e-mail que ele pediu e confirma', async () => {
    const b = falso((url, i) => url.includes('/api/cron/infra') && 'medidas' in JSON.parse(String(i.body)) ? Response.json({ ok: true, aviso }) : undefined)
    expect(await rodarInfra(ENV, deps(b))).toBe(true)
    const [entrega, confirma] = para(b, '/api/cron/infra')
    expect(corpo(entrega!)).toMatchObject({ avisa: true })
    expect(corpo(confirma!)).toEqual({ avisados: aviso.marcar })
    const email = para(b, 'api.resend.com/emails')[0]!
    expect(corpo(email)).toMatchObject({ to: ['dono@teste.invalid'], subject: 'Caiu: App da rede' })
    expect((email[1]!.headers as Record<string, string>)['Idempotency-Key']).toBe('infra-1')
  })

  it('o e-mail vai com o modelo e o texto puro; o que vem de fora é escapado', async () => {
    const comItens = { ...aviso, titulo: 'App da rede está fora do ar', link: 'https://sis.test/infra', itens: [{ nome: 'App da rede', selo: 'fora do ar', tom: 'perigo', linhas: ['Motivo: <b>502</b>'] }] }
    const b = falso((url, i) => url.includes('/api/cron/infra') && 'medidas' in JSON.parse(String(i.body)) ? Response.json({ ok: true, aviso: comItens }) : undefined)
    await rodarInfra(ENV, deps(b))
    const { html, text } = corpo(para(b, '/emails')[0]!)
    expect(text).toBe('x')
    expect(html).toContain('App da rede está fora do ar</h1>')
    expect(html).toContain('Motivo: &lt;b&gt;502&lt;/b&gt;')
    expect(html).toContain('href="https://sis.test/infra"')
  })

  it('sem o Sistema, o e-mail tem o mesmo modelo, com o que está fora e sem o botão', async () => {
    const b = falso(url => url.includes('sis.test') ? new Response('', { status: 502 }) : undefined)
    await rodarInfra(ENV, deps(b))
    const { html } = corpo(para(b, '/emails')[0]!)
    expect(html).toContain('O monitoramento não consegue registrar</h1>')
    expect(html).toContain('Motivo: respondeu 502')
    expect(html).not.toContain('href=')
  })

  it('o Resend recusou: não confirma, e a próxima rodada tenta de novo', async () => {
    const b = falso(url => url.includes('/emails') ? new Response('', { status: 500 }) : url.includes('/api/cron/infra') ? Response.json({ ok: true, aviso }) : undefined)
    expect(await rodarInfra(ENV, deps(b))).toBe(false)
    expect(para(b, '/api/cron/infra')).toHaveLength(1)
  })

  it('o Sistema não registra: espera, mede de novo e avisa direto, com a mesma chave na mesma hora', async () => {
    const b = falso(url => url.includes('sis.test') ? new Response('', { status: 502 }) : undefined)
    const d = deps(b)
    expect(await rodarInfra(ENV, d)).toBe(false)
    expect(d.espera).toHaveBeenCalledWith(30_000)
    const [email] = para(b, '/emails')
    expect(corpo(email!).text).toContain('Sistema: respondeu 502')
    const chave = (email![1]!.headers as Record<string, string>)['Idempotency-Key']
    expect(chave).toBe('infra-sem-registro-2026-12-31T15')
  })

  it('a oscilação que passa em 30 s não avisa', async () => {
    let n = 0
    const b = falso(url => url.includes('/api/cron/infra') && ++n === 1 ? new Response('', { status: 502 }) : undefined)
    expect(await rodarInfra(ENV, deps(b))).toBe(true)
    expect(para(b, '/emails')).toHaveLength(0)
  })

  it('sem a chave do Resend, registra e diz ao Sistema que não avisa', async () => {
    const b = falso()
    expect(await rodarInfra({ ...ENV, RESEND_API_KEY: undefined }, deps(b))).toBe(true)
    expect(corpo(para(b, '/api/cron/infra')[0]!)).toMatchObject({ avisa: false })
  })
})

describe('o que precisa andar junto', () => {
  it('todo job do cron tem limite na tela', () => {
    const chaves = TAREFAS.map(t => t.chave)
    for (const j of [...PADRAO, 'automacoes', 'custos-railway']) expect(chaves, j).toContain(j)
  })
  it('o script vai na imagem', () => {
    expect(readFileSync(path.resolve(__dirname, '../../../Dockerfile'), 'utf8')).toContain('COPY scripts/infra.mjs /app/infra.mjs')
  })
})
