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

/** `https://` com host. `http://127.0.0.1:<porta>` só no build do E2E (produção nunca define a variável). */
export function urlPermitida(url: string): boolean {
  if (typeof url !== 'string' || url !== url.trim() || /\s/.test(url)) return false
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (u.protocol === 'https:') return u.hostname.length > 0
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
 * passagem tomou a linha (a nossa venceu os 5 min), ela não é sobrescrita.
 * Repete em lotes até a fila esgotar ou o orçamento de tempo acabar.
 */
export async function enviarPendentes(): Promise<{ enviados: number; falhas: number }> {
  const admin = createAdminClient()
  const limite = Date.now() + ORCAMENTO_DA_PASSAGEM_MS
  let enviados = 0
  let falhas = 0
  for (;;) {
    const lote = (await gravar(admin.rpc('webhooks_reivindicar', { p_limite: LOTE }), 'reivindicar os webhooks')) as Reivindicada[] | null
    const linhas = lote ?? []
    for (const l of linhas) {
      const r = await postar(l.url, l.carga)
      const condicao = (q: ReturnType<ReturnType<typeof admin.from>['update']>) => q.eq('id', l.id).eq('enviando_em', l.enviando_em)
      try {
        if (r.ok) {
          await gravar(condicao(admin.from('platform_webhook_envios').update({
            situacao: 'enviado', enviado_em: new Date().toISOString(), ultimo_status: r.status, ultimo_erro: null, enviando_em: null,
          })).select('id'), 'gravar o envio feito')
          enviados++
        } else {
          const d = depoisDaFalha(l.tentativas, new Date())
          await gravar(condicao(admin.from('platform_webhook_envios').update({
            tentativas: d.tentativas, situacao: d.situacao, proxima_em: d.proximaEm,
            ultimo_status: r.status, ultimo_erro: (r.erro ?? '').slice(0, 500), enviando_em: null,
          })).select('id'), 'gravar a falha do envio')
          falhas++
        }
      } catch (e) {
        // A linha fica reivindicada: volta à fila sozinha em 5 minutos.
        console.error('[webhooks] gravar o resultado:', l.id, mensagemDoErro(e))
      }
    }
    if (linhas.length < LOTE || Date.now() >= limite) break
  }
  return { enviados, falhas }
}
