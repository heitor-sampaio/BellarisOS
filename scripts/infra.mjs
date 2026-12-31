/**
 * O monitoramento da infra (desenho de 2026-12-31): mede cada serviço, entrega
 * ao Sistema (`POST /api/cron/infra`) e manda o e-mail que ele devolver. Roda
 * dentro do Automations Cron, a cada 5 minutos (`CRON_JOBS=infra,…`).
 *
 * O e-mail sai daqui, e não do Sistema, para o aviso existir com o Sistema ou o
 * banco fora. Os serviços de fora são chamados sem chave: responder qualquer
 * coisa abaixo de 500 é estar no ar. Nada gasta, grava nem envia.
 */
const LIMITE_MS = 10_000
const ESPERA_MS = 30_000

const no = base => base?.trim().replace(/\/+$/, '')
const chave = env => ({ apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY })
const SUPABASE = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']

/** `precisa`: as variáveis. `nosso`: só vale com 200. As chaves são as de apps/sistema/lib/infra/servicos.ts. */
const SERVICOS = [
  { servico: 'app', nome: 'App da rede', precisa: ['APP_URL'], nosso: true, pedido: e => [`${no(e.APP_URL)}/api/health`] },
  { servico: 'sistema', nome: 'Sistema', precisa: ['SISTEMA_URL'], nosso: true, pedido: e => [`${no(e.SISTEMA_URL)}/api/health`] },
  { servico: 'suporte', nome: 'Suporte', precisa: ['SUPORTE_URL'], nosso: true, pedido: e => [`${no(e.SUPORTE_URL)}/api/health`] },
  { servico: 'site', nome: 'Site', precisa: ['SITE_URL'], nosso: true, pedido: e => [`${no(e.SITE_URL)}/robots.txt`] },
  // Uma função pública que lê uma tabela: passa pela API e chega ao Postgres.
  { servico: 'banco', nome: 'Banco de dados', precisa: SUPABASE, nosso: true, pedido: e => [`${no(e.NEXT_PUBLIC_SUPABASE_URL)}/rest/v1/rpc/planos_do_site`,
    { method: 'POST', headers: { ...chave(e), 'content-type': 'application/json' }, body: '{}' }] },
  { servico: 'login', nome: 'Login', precisa: SUPABASE, nosso: true, pedido: e => [`${no(e.NEXT_PUBLIC_SUPABASE_URL)}/auth/v1/health`, { headers: chave(e) }] },
  { servico: 'arquivos', nome: 'Arquivos e fotos', precisa: SUPABASE, nosso: true, pedido: e => [`${no(e.NEXT_PUBLIC_SUPABASE_URL)}/storage/v1/status`, { headers: chave(e) }] },
  { servico: 'tempo-real', nome: 'Tempo real', precisa: SUPABASE,
    ws: e => `${no(e.NEXT_PUBLIC_SUPABASE_URL).replace(/^http/, 'ws')}/realtime/v1/websocket?vsn=1.0.0&apikey=${encodeURIComponent(e.NEXT_PUBLIC_SUPABASE_ANON_KEY)}` },
  { servico: 'uazapi', nome: 'WhatsApp Web', precisa: ['UAZAPI_BASE_URL'], pedido: e => [`${no(e.UAZAPI_BASE_URL)}/`] },
  { servico: 'meta', nome: 'Meta', precisa: [], pedido: () => ['https://graph.facebook.com/'] },
  { servico: 'asaas', nome: 'Asaas', precisa: [], pedido: () => ['https://api.asaas.com/v3/'] },
  { servico: 'openai', nome: 'OpenAI', precisa: [], pedido: () => ['https://api.openai.com/v1/models'] },
  { servico: 'resend', nome: 'Resend', precisa: [], pedido: () => ['https://api.resend.com/'] },
]

function abrirWs(url) {
  return new Promise((ok, falha) => {
    const ws = new WebSocket(url)
    const prazo = setTimeout(() => { falha(Object.assign(new Error('prazo'), { name: 'TimeoutError' })); ws.close() }, LIMITE_MS)
    ws.onopen = () => { clearTimeout(prazo); ok(); ws.close() }
    ws.onerror = () => { clearTimeout(prazo); falha(new Error('recusado')) }
  })
}

/**
 * @type {{ buscar: typeof fetch, abrirWs: (url: string) => Promise<unknown>, espera: (ms: number) => Promise<unknown>,
 *   log: Pick<Console, 'log' | 'warn' | 'error'>, agora: () => Date }}
 */
const PADRAO = { buscar: fetch, abrirWs, espera: ms => new Promise(ok => setTimeout(ok, ms)), log: console, agora: () => new Date() }

/** Só o motivo, nunca a mensagem crua: ela pode trazer o endereço com a chave. */
const motivo = e => ['TimeoutError', 'AbortError'].includes(e?.name) ? 'sem resposta em 10 s' : 'não conectou'

/** @param {Record<string, string | undefined>} env @param {Partial<typeof PADRAO>} [deps] */
export async function conferirTudo(env, deps = {}) {
  const d = { ...PADRAO, ...deps }
  const daVez = SERVICOS.filter(s => {
    const faltam = s.precisa.filter(v => !env[v]?.trim())
    if (faltam.length) d.log.warn(`[infra] ${s.nome} fica de fora: falta ${faltam.join(', ')}`)
    return !faltam.length
  })
  return Promise.all(daVez.map(async s => {
    const inicio = Date.now()
    const fim = erro => ({ servico: s.servico, ok: !erro, ms: Date.now() - inicio, ...(erro ? { erro } : {}) })
    try {
      if (s.ws) { await d.abrirWs(s.ws(env)); return fim() }
      const [url, init] = s.pedido(env)
      const r = await d.buscar(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(LIMITE_MS) })
      await r.body?.cancel()
      return fim((s.nosso ? r.status === 200 : r.status < 500) ? undefined : `respondeu ${r.status}`)
    } catch (e) {
      return fim(motivo(e))
    }
  }))
}

/** Entrega ao Sistema. `{ erro }` quando ele não registrou. */
export async function entregarAoSistema(env, corpo, buscar = fetch) {
  try {
    const r = await buscar(`${no(env.SISTEMA_URL)}/api/cron/infra`, {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.CRON_SECRET}` },
      body: JSON.stringify(corpo),
    })
    const j = await r.json().catch(() => null)
    return r.ok && j?.ok ? j : { erro: `respondeu ${r.status}` }
  } catch (e) {
    return { erro: motivo(e) === 'não conectou' ? 'não conectou' : 'sem resposta' }
  }
}

const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`).replaceAll('&#60;', '&lt;').replaceAll('&#62;', '&gt;')
const FONTE = "font-family:'Hanken Grotesk',Arial,Helvetica,sans-serif;"
const TABELA = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"'
/** Fundo e letra do selo: as cores do Rosé Vivo por extenso, porque programa de e-mail não lê `var(--token)`. */
const TONS = { perigo: ['#fdecea', '#b42318'], aviso: ['#fbeed6', '#c98a1e'], bom: ['#e2f1ea', '#3f9b6f'] }

/**
 * O e-mail do aviso, na mesma moldura dos e-mails do teste. Mora aqui, e não no
 * Sistema, porque também sai quando o Sistema está fora.
 */
export function htmlDoAviso({ titulo, itens, link }) {
  const item = ({ nome, selo, tom, linhas }) => {
    const [fundo, letra] = TONS[tom] ?? TONS.aviso
    return `
<tr><td style="border-top:1px solid #f0e6e3;padding:16px 0;">
<table ${TABELA}><tr>
<td style="${FONTE}font-size:16px;font-weight:800;color:#221619;">${esc(nome)}</td>
<td align="right" valign="top"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:${fundo};${FONTE}font-size:12px;font-weight:700;color:${letra};white-space:nowrap;">${esc(selo)}</span></td>
</tr></table>
<div style="padding-top:4px;${FONTE}font-size:15px;line-height:1.6;color:#6b5d61;">${linhas.map(esc).join('<br>')}</div>
</td></tr>`
  }
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(titulo)}</title>
<style>@media (max-width:480px){.miolo{padding:22px 18px !important}.titulo{font-size:22px !important}}</style></head>
<body style="margin:0;padding:0;background-color:#f8f8f8;">
<table ${TABELA}><tr><td align="center" style="padding:32px 12px;">
<table ${TABELA} style="max-width:600px;">
<tr><td style="padding:0 4px 18px 4px;${FONTE}font-size:22px;font-weight:800;letter-spacing:-0.5px;color:#c34d6b;">BellarisOS &#10022;</td>
<td align="right" style="padding:0 4px 18px 4px;${FONTE}font-size:13px;color:#6b5d61;">Infra</td></tr>
<tr><td colspan="2" class="miolo" style="background-color:#ffffff;border:1px solid #f0e6e3;border-radius:12px;padding:32px;">
<h1 class="titulo" style="margin:0 0 20px 0;${FONTE}font-size:26px;line-height:1.25;font-weight:800;letter-spacing:-0.6px;color:#221619;">${esc(titulo)}</h1>
<table ${TABELA}>${itens.map(item).join('')}
</table>${link ? `
<a href="${esc(link)}" style="display:inline-block;margin-top:12px;padding:13px 27px;border:1px solid #c34d6b;border-radius:10px;background-color:#c34d6b;${FONTE}font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">Abrir a Infra</a>` : ''}
</td></tr>
<tr><td colspan="2" align="center" style="padding:22px 8px 0 8px;${FONTE}font-size:13px;line-height:1.7;color:#6b5d61;">Este e-mail é automático e não recebe respostas.</td></tr>
</table></td></tr></table>
</body></html>`
}

async function enviarEmail(env, d, { chave: idempotencia, assunto, texto, titulo, itens, link }) {
  try {
    const r = await d.buscar('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json', 'Idempotency-Key': idempotencia },
      body: JSON.stringify({
        from: 'BellarisOS <nao-responda@bellarisos.com>', to: env.INFRA_AVISO_PARA.split(',').map(p => p.trim()).filter(Boolean),
        subject: assunto, text: texto, ...(itens?.length ? { html: htmlDoAviso({ titulo, itens, link }) } : {}),
      }),
    })
    if (r.ok) return true
    // A mesma chave já saiu nas últimas 24 horas com outro texto: já foi avisado.
    if (r.status === 409 && (await r.json().catch(() => null))?.name === 'invalid_idempotent_request') return true
    d.log.error(`[infra] o Resend recusou o aviso (${r.status})`)
  } catch (e) {
    d.log.error(`[infra] o aviso não saiu: ${motivo(e)}`)
  }
  return false
}

/** Uma rodada. `false` deixa a execução vermelha no painel da Railway. */
export async function rodarInfra(env, deps = {}) {
  const d = { ...PADRAO, ...deps }
  const faltam = ['SISTEMA_URL', 'CRON_SECRET'].filter(v => !env[v]?.trim())
  if (faltam.length) { d.log.error(`[infra] faltam as variáveis: ${faltam.join(', ')}`); return false }
  const avisa = !!env.RESEND_API_KEY?.trim() && !!env.INFRA_AVISO_PARA?.trim()
  if (!avisa) d.log.warn('[infra] sem RESEND_API_KEY ou INFRA_AVISO_PARA: nenhum aviso sai por e-mail')

  let medidas = await conferirTudo(env, d)
  let r = await entregarAoSistema(env, { medidas, avisa }, d.buscar)
  if (r.erro) {
    await d.espera(ESPERA_MS)
    medidas = await conferirTudo(env, d)
    r = await entregarAoSistema(env, { medidas, avisa }, d.buscar)
  }
  const ruins = medidas.filter(m => !m.ok).map(m => `${SERVICOS.find(s => s.servico === m.servico).nome}: ${m.erro}`)
  d.log.log(`[infra] ${medidas.length - ruins.length} de ${medidas.length} no ar${ruins.length ? ` (${ruins.join('; ')})` : ''}`)

  if (r.erro) {
    d.log.error(`[infra] o Sistema não registrou: ${r.erro}`)
    // Um por hora enquanto durar: a chave é a mesma na hora.
    if (avisa) await enviarEmail(env, d, {
      chave: `infra-sem-registro-${d.agora().toISOString().slice(0, 13)}`,
      assunto: 'BellarisOS: o monitoramento não consegue registrar',
      texto: [`O Sistema não registrou a conferência: ${r.erro}.`, ruins.length ? `Fora do ar agora:\n${ruins.join('\n')}` : 'Os serviços conferidos responderam.'].join('\n\n'),
      titulo: 'O monitoramento não consegue registrar',
      itens: [
        { nome: 'Registro da conferência', selo: 'parado', tom: 'perigo', linhas: [`Motivo: ${r.erro}`, ...(ruins.length ? [] : ['Os serviços conferidos responderam'])] },
        ...medidas.filter(m => !m.ok).map(m => ({ nome: SERVICOS.find(s => s.servico === m.servico).nome, selo: 'fora do ar', tom: 'perigo', linhas: [`Motivo: ${m.erro}`] })),
      ],
    })
    return false
  }
  if (!r.aviso) return true
  if (!(await enviarEmail(env, d, r.aviso))) return false
  // Não confirmou: a próxima rodada manda de novo com a mesma chave, e o Resend não repete.
  return !(await entregarAoSistema(env, { avisados: r.aviso.marcar }, d.buscar)).erro
}
