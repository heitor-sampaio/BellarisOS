import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, mensagemDoErro } from '@estetica-os/nucleo/lib/db'

/**
 * O envio dos webhooks do sistema (desenho de 2026-12-09): reivindica as linhas
 * da fila (`webhooks_reivindicar`), faz o POST e grava o resultado. A linha que
 * falha espera e tenta de novo; na sexta falha, desiste.
 */
export const ESPERAS_EM_MINUTOS = [5, 30, 120, 360, 1440] as const
export const MAX_TENTATIVAS = 6
export const TEMPO_LIMITE_MS = 10_000

/** Quanto o cron espera por uma passagem inteira (a rota tem `maxDuration` 60). */
const ORCAMENTO_DA_PASSAGEM_MS = 45_000
const LOTE = 20

/** O que fica na linha depois de uma falha: a tentativa a mais e quando tentar de novo. */
export function depoisDaFalha(tentativasAntes: number, agora: Date): { tentativas: number; situacao: 'pendente' | 'falhou'; proximaEm: string } {
  const tentativas = tentativasAntes + 1
  if (tentativas >= MAX_TENTATIVAS) return { tentativas, situacao: 'falhou', proximaEm: agora.toISOString() }
  const espera = ESPERAS_EM_MINUTOS[Math.min(tentativasAntes, ESPERAS_EM_MINUTOS.length - 1)]!
  return { tentativas, situacao: 'pendente', proximaEm: new Date(agora.getTime() + espera * 60_000).toISOString() }
}

/**
 * O host que não sai para a internet: `localhost`, `*.localhost`, `*.internal`,
 * `*.local` e IP literal de loopback, privado, link-local ou 0.0.0.0. Sem
 * resolver DNS: o que se barra é o endereço digitado (SSRF barato).
 */
function hostInterno(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) return true
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (v4) return ipv4Interno(Number(v4[1]), Number(v4[2]))
  if (h.startsWith('[') && h.endsWith(']')) return ipv6Interno(h.slice(1, -1))
  return false
}

function ipv4Interno(a: number, b: number): boolean {
  return a === 0 || a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
}

/** O `URL` já normaliza o IPv6 (minúsculo, comprimido, IPv4 embutido em hexa). */
function ipv6Interno(h: string): boolean {
  const lados = h.split('::')
  if (lados.length > 2) return true
  const esq = lados[0] ? lados[0].split(':') : []
  const dir = lados.length === 2 && lados[1] ? lados[1].split(':') : []
  const g = [...esq, ...Array(Math.max(0, 8 - esq.length - dir.length)).fill('0'), ...dir].map(x => parseInt(x, 16))
  if (g.length !== 8 || g.some(n => Number.isNaN(n))) return true
  const zeros = (ate: number) => g.slice(0, ate).every(n => n === 0)
  if (zeros(8) || (zeros(7) && g[7] === 1)) return true                       // :: e ::1
  if ((g[0]! & 0xfe00) === 0xfc00 || (g[0]! & 0xffc0) === 0xfe80) return true  // fc00::/7 e fe80::/10
  if (zeros(5) && g[5] === 0xffff) return ipv4Interno(g[6]! >> 8, g[6]! & 0xff) // ::ffff:a.b.c.d
  return false
}

/**
 * `https://` com host que sai para a internet. `http://127.0.0.1:<porta>` só no
 * build do E2E (produção nunca define a variável).
 */
export function urlPermitida(url: string): boolean {
  if (typeof url !== 'string' || url !== url.trim() || /\s/.test(url)) return false
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (u.protocol === 'https:') return u.hostname.length > 0 && !hostInterno(u.hostname)
  return u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port !== '' && process.env.WEBHOOKS_HTTP_LOCAL_TESTE === '1'
}

export async function postar(url: string, carga: unknown): Promise<{ ok: boolean; status: number | null; erro: string | null }> {
  if (!urlPermitida(url)) return { ok: false, status: null, erro: 'Endereço não permitido.' }
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(carga),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      redirect: 'manual',
    })
    // O corpo não interessa; solta a conexão.
    await r.body?.cancel().catch(() => undefined)
    const ok = r.status >= 200 && r.status < 300
    return { ok, status: r.status, erro: ok ? null : `O receptor respondeu ${r.status}.` }
  } catch (e) {
    const nome = (e as { name?: string }).name
    return { ok: false, status: null, erro: nome === 'TimeoutError' ? `Sem resposta em ${TEMPO_LIMITE_MS / 1000} s.` : mensagemDoErro(e) }
  }
}

type Reivindicada = { id: string; url: string; carga: unknown; tentativas: number; enviando_em: string }

/**
 * Reivindica, posta e grava. A reivindicação é a condição da gravação: se outra
 * passagem tomou a linha (a nossa venceu os 5 min), ela não é sobrescrita, e a
 * linha não conta. O endereço que não é permitido não recebe POST: vai direto
 * a `falhou`. Repete em lotes até a fila esgotar ou o orçamento de tempo acabar.
 */
export async function enviarPendentes(): Promise<{ enviados: number; falhas: number }> {
  const admin = createAdminClient()
  const limite = Date.now() + ORCAMENTO_DA_PASSAGEM_MS
  const httpLocal = process.env.WEBHOOKS_HTTP_LOCAL_TESTE === '1'
  let enviados = 0
  let falhas = 0
  for (;;) {
    const lote = (await gravar(admin.rpc('webhooks_reivindicar', { p_limite: LOTE, p_http_local: httpLocal }), 'reivindicar os webhooks')) as Reivindicada[] | null
    const linhas = lote ?? []
    for (const l of linhas) {
      let valores: Record<string, unknown>
      let ok: boolean
      if (!urlPermitida(l.url)) {
        ok = false
        valores = {
          tentativas: l.tentativas + 1, situacao: 'falhou', proxima_em: new Date().toISOString(),
          ultimo_status: null, ultimo_erro: 'Endereço não permitido.', enviando_em: null,
        }
      } else {
        const r = await postar(l.url, l.carga)
        ok = r.ok
        if (r.ok) {
          valores = { situacao: 'enviado', enviado_em: new Date().toISOString(), ultimo_status: r.status, ultimo_erro: null, enviando_em: null }
        } else {
          const d = depoisDaFalha(l.tentativas, new Date())
          valores = {
            tentativas: d.tentativas, situacao: d.situacao, proxima_em: d.proximaEm,
            ultimo_status: r.status, ultimo_erro: (r.erro ?? '').slice(0, 500), enviando_em: null,
          }
        }
      }
      try {
        const gravadas = (await gravar(admin.from('platform_webhook_envios').update(valores)
          .eq('id', l.id).eq('enviando_em', l.enviando_em).select('id'), ok ? 'gravar o envio feito' : 'gravar a falha do envio')) as { id: string }[] | null
        if (!gravadas?.length) {
          console.warn('[webhooks] reivindicação perdida', l.id)
          continue
        }
        if (ok) enviados++
        else falhas++
      } catch (e) {
        // A linha fica reivindicada: volta à fila sozinha em 5 minutos.
        console.error('[webhooks] gravar o resultado:', l.id, mensagemDoErro(e))
      }
    }
    if (linhas.length < LOTE || Date.now() >= limite) break
  }
  return { enviados, falhas }
}
