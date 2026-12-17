import 'server-only'
import { urlDoAppDaRede } from './destino'

/**
 * A descida agendada passou a valer com a escolha do que fica no plano menor
 * (R122-2, o Heitor, 17/12): o sistema pede ao APP DA REDE que desative o
 * resto, por `/api/interno/escolha-do-plano` (com o segredo entre os apps). O
 * desativar mora lá (o repasse, o Auth, o cache do membro, a uazapi).
 *
 * Nunca lança: falhou, devolve o motivo, e o portão do app da rede (R122-1)
 * leva a Admin da rede à escolha.
 */
export async function aplicarEscolhaNoAppDaRede(tenantId: string, escolha: unknown): Promise<string | null> {
  try {
    const segredo = process.env.INTERNO_SECRET
    if (!segredo) return 'INTERNO_SECRET não definida'
    const r = await fetch(`${urlDoAppDaRede()}/api/interno/escolha-do-plano`, {
      method: 'POST',
      headers: { authorization: `Bearer ${segredo}`, 'content-type': 'application/json' },
      body: JSON.stringify({ tenantId, escolha }),
      cache: 'no-store',
      signal: AbortSignal.timeout(60_000),
    })
    const corpo = await r.json().catch(() => null) as { ok?: boolean; error?: string } | null
    if (r.ok && corpo?.ok) return null
    return typeof corpo?.error === 'string' ? corpo.error : `o app da rede respondeu ${r.status}`
  } catch (e) {
    return (e as Error).message
  }
}
