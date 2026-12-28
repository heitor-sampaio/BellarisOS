import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RedeNaFila } from '@/lib/emails-do-teste/vez'

/** O envio dos e-mails do teste (27/12): uma falha não perde o e-mail, não manda dois e não para as outras redes. */
let fila: RedeNaFila[] = []
let reserva: boolean = true
let ligados = true
let textos: { numero: number; conteudo: unknown }[] = []
const reservas: Record<string, unknown>[] = []
const gravados: Record<string, unknown>[] = []
type Pedido = { url: string; headers: Record<string, string>; corpo: Record<string, unknown> }
const pedidos: Pedido[] = []
let responder: (p: Pedido) => Response | Promise<Response> = () => Response.json({ id: 'x' })

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: (nome: string, args: Record<string, unknown>) => {
      if (nome === 'emails_do_teste_reservar') { reservas.push(args); return Promise.resolve({ data: reserva, error: null }) }
      const q = { linhas: fila, eq(c: string, v: string) { q.linhas = q.linhas.filter(l => l[c as 'tenant_id'] === v); return q },
        range(de: number, ate: number) { return Promise.resolve({ data: q.linhas.slice(de, ate + 1), error: null }) } }
      return q
    },
    from: (tabela: string) => tabela === 'platform_settings'
      ? { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { emails_do_teste_ligados: ligados }, error: null }) }) }) }
      : tabela === 'platform_emails_textos' ? { select: () => Promise.resolve({ data: textos, error: null }) } : ({ update: (campos: Record<string, unknown>) => ({ eq: (_: string, t: string) => ({ eq: (_n: string, n: number) => {
      gravados.push({ ...campos, t, n }); return Promise.resolve({ error: null })
    } }) }) }),
  }),
}))
vi.stubGlobal('fetch', async (url: string, o: { headers: Record<string, string>; body: string }) => {
  const p = { url, headers: o.headers, corpo: JSON.parse(o.body) }
  pedidos.push(p)
  return responder(p)
})

const { ORIGINAIS } = await import('@estetica-os/nucleo/lib/emails-do-teste/conteudo')
const { enviarEmailsDoTeste, enviarProva } = await import('@/lib/emails-do-teste/enviar')
const { lerTokenDeSaida } = await import('@/lib/emails-do-teste/saida')
const rede = (id: string, p: Partial<RedeNaFila> = {}): RedeNaFila => ({
  tenant_id: id, auth_id: `auth-${id}`, nome: 'Helena Prado', email: `${id}@x.test`, entrou_em: '2026-12-27T15:00:00Z', fim_do_teste: '2027-01-04T02:59:59Z',
  tem_unidade: true, ultimo_numero: 0, ultimo_enviado_em: null, pendente: null, pendente_situacao: null, tentativas: 0, ...p,
})
const agora = new Date('2026-12-28T15:00:00Z')
const enviar = (tenantId?: string) => enviarEmailsDoTeste({ agora, tenantId, pausa: 0 })

beforeEach(() => {
  fila = [rede('a')]; reserva = true; ligados = true; textos = []
  reservas.length = 0; gravados.length = 0; pedidos.length = 0
  responder = () => Response.json({ id: 'x' })
  vi.stubEnv('RESEND_API_KEY', 're_segredo')
  vi.stubEnv('CLINICA_URL', 'https://app.exemplo.test/'); vi.stubEnv('RESEND_BASE_URL_TESTE', ''); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'chave')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('o envio', () => {
  it('manda o da vez e grava', async () => {
    expect(await enviar()).toEqual({ enviados: 1, falhas: 0 })
    const { url, headers, corpo } = pedidos[0]!
    expect(url).toBe('https://api.resend.com/emails')
    expect(headers).toMatchObject({ Authorization: 'Bearer re_segredo', 'Idempotency-Key': 'teste/a/1' })
    expect(corpo).toMatchObject({ from: 'BellarisOS <nao-responda@bellarisos.com>', to: ['a@x.test'], subject: 'O dia da clínica numa tela só' })
    // "esses emails sao do tipo nao responda" (o Heitor, 27/12).
    expect(corpo).not.toHaveProperty('reply_to')
    expect(reservas).toEqual([{ p_tenant: 'a', p_numero: 1, p_teto: 60 }])
    expect(gravados).toEqual([{ situacao: 'enviado', enviado_em: expect.any(String), erro: null, t: 'a', n: 1 }])
  })
  it('leva os cabeçalhos de cancelar, com o código da pessoa e sem o e-mail dela', async () => {
    await enviar()
    const h = pedidos[0]!.corpo.headers as Record<string, string>
    expect(h['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    const url = new URL(h['List-Unsubscribe']!.slice(1, -1))
    expect(url.origin + url.pathname).toBe('https://app.exemplo.test/api/emails/sair')
    expect(lerTokenDeSaida(url.searchParams.get('t')!)).toBe('auth-a')
    expect(url.href).not.toContain('x.test/a')
    expect(pedidos[0]!.corpo.html).toContain('https://app.exemplo.test/emails/sair?t=')
  })
  it('sem reserva (outro já pegou, ou o teto do dia), não manda', async () => {
    reserva = false
    expect(await enviar()).toEqual({ enviados: 0, falhas: 0 })
    expect(pedidos).toEqual([])
  })
  it.each(['RESEND_API_KEY', 'CLINICA_URL'])('sem %s, nada sai nem se reserva', async v => {
    vi.stubEnv(v, '')
    expect(await enviar()).toEqual({ enviados: 0, falhas: 0 })
    expect([...pedidos, ...reservas]).toEqual([])
  })
  it('só a rede pedida, no cadastro', async () => {
    fila = [rede('a'), rede('b')]
    await enviar('b')
    expect(pedidos.map(p => p.corpo.to)).toEqual([['b@x.test']])
  })
})

describe('rede de teste e clínica de verdade não se misturam', () => {
  // Na produção há centenas de redes [sim] em teste, com e-mail .invalid; e o E2E pode rodar sobre o mesmo banco.
  const duas = () => { fila = [rede('sim', { email: 'x@bellaris.invalid' }), rede('real')] }
  const para = () => pedidos.map(p => (p.corpo.to as string[])[0])
  it('ao Resend de verdade, nenhum endereço que não existe, nem reserva', async () => {
    duas()
    expect(await enviar()).toEqual({ enviados: 1, falhas: 0 })
    expect(para()).toEqual(['real@x.test'])
    expect(reservas.map(r => r.p_tenant)).toEqual(['real'])
  })
  it('com o Resend falso, só eles', async () => {
    duas(); vi.stubEnv('RESEND_BASE_URL_TESTE', 'http://127.0.0.1:3195')
    expect(await enviar()).toEqual({ enviados: 1, falhas: 0 })
    expect(para()).toEqual(['x@bellaris.invalid'])
    expect(reservas.map(r => r.p_tenant)).toEqual(['sim'])
  })
})

describe('a tela do Sistema', () => {
  it('desligada, nada sai nem se reserva, nem no cadastro', async () => {
    ligados = false
    expect(await enviar()).toEqual({ enviados: 0, falhas: 0 })
    expect(await enviar('a')).toEqual({ enviados: 0, falhas: 0 })
    expect([pedidos, reservas]).toEqual([[], []])
  })
  it('manda o texto editado', async () => {
    const { destino: _, ...t } = structuredClone(ORIGINAIS[1]!)
    textos = [{ numero: 1, conteudo: { ...t, assunto: 'Outro assunto' } }]
    await enviar()
    expect(pedidos[0]!.corpo.subject).toBe('Outro assunto')
  })
  it('o teste vai a quem pediu, mesmo desligada, sem reserva e com chave própria', async () => {
    ligados = false
    const { destino: _, ...t } = structuredClone(ORIGINAIS[2]!)
    expect(await enviarProva({ numero: 2, para: 'eu@x.test', nome: 'Heitor', authId: 'auth-eu', temUnidade: false, texto: { ...t, assunto: 'Rascunho' }, agora })).toBeNull()
    expect(pedidos[0]!.corpo).toMatchObject({ to: ['eu@x.test'], subject: '[Teste] Rascunho' })
    expect(pedidos[0]!.corpo.html).toContain('Criar minha unidade')
    expect(pedidos[0]!.headers['Idempotency-Key']).toMatch(/^prova\//)
    expect([reservas, gravados]).toEqual([[], []])
    vi.stubEnv('RESEND_API_KEY', '')
    expect(await enviarProva({ numero: 2, para: 'eu@x.test', nome: 'Heitor', authId: 'auth-eu', temUnidade: true, texto: t, agora })).toBe('Falta a chave do Resend no serviço BellarisOS.')
  })
})

describe('a rede que acabou de nascer', () => {
  // A do "Nova rede" ganha a marca só no fim da criação; a do site já recebe pelo cadastro.
  it('o cron espera dez minutos; o cadastro, não', async () => {
    fila = [rede('a', { entrou_em: '2026-12-28T14:55:00Z' })]
    expect(await enviar()).toEqual({ enviados: 0, falhas: 0 })
    expect(await enviar('a')).toEqual({ enviados: 1, falhas: 0 })
  })
})

describe('a falha', () => {
  const erro = (status: number, name: string, message: string) => Response.json({ statusCode: status, name, message }, { status })
  it.each([
    ['fora do ar', () => new Response('x', { status: 503 })],
    ['cota do dia', () => erro(429, 'daily_quota_exceeded', 'You have exceeded your daily email sending quota.')],
    ['a chave errada', () => erro(401, 'validation_error', 'API key is invalid')],
    ['o remetente recusado', () => erro(422, 'validation_error', 'Invalid `from` field.')],
    ['a rede caiu', () => { throw new TypeError('fetch failed') }],
  ])('%s: tenta de novo depois, e a próxima rede recebe', async (_n, falha) => {
    fila = [rede('a'), rede('b')]
    responder = p => (p.corpo.to as string[])[0] === 'a@x.test' ? falha() : Response.json({ id: 'x' })
    expect(await enviar()).toEqual({ enviados: 1, falhas: 1 })
    expect(gravados.map(g => g.situacao)).toEqual(['falhou', 'enviado'])
    expect(JSON.stringify(gravados)).not.toContain('re_segredo')
  })
  it('o endereço recusado para a sequência', async () => {
    responder = () => erro(422, 'validation_error', 'Invalid `to` field. The email address needs to follow the `email@example.com` format.')
    await enviar()
    expect(gravados[0]!.situacao).toBe('recusado')
  })
  it('a chave já usada com outro corpo: já saiu, conta como enviado', async () => {
    responder = () => erro(409, 'invalid_idempotent_request', 'modified')
    expect(await enviar()).toEqual({ enviados: 1, falhas: 0 })
  })
  it('outro pedido igual em andamento: falhou, tenta depois', async () => {
    responder = () => erro(409, 'concurrent_idempotent_requests', 'in progress')
    expect(await enviar()).toEqual({ enviados: 0, falhas: 1 })
  })
})
