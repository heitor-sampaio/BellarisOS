import 'server-only'
import type { PedidoDaRede } from '@estetica-os/types'
import { urlDoHost } from '@estetica-os/nucleo/lib/plataforma/destino'

/**
 * A rede pede ao sistema uma mudança na assinatura (desenho de 2026-12-09):
 * assinar, trocar de plano, mexer num adicional, cancelar, desfazer. Quem fala
 * com o Asaas é o SISTEMA (`/api/interno/assinatura`, com o segredo entre os
 * apps); o pedido nunca leva valor, o valor sai do banco.
 *
 * A falha VOLTA PARA A TELA: a pessoa está esperando a resposta do pedido, e
 * "feito" sem o sistema ter atendido seria mentira. Um `{ error }` do sistema (a recusa do banco, o erro
 * do Asaas) passa como veio. Nunca lança.
 */
export type ResultadoDoPedido = { ok: true; faturaUrl?: string; aviso?: string } | {
  error: string
  /** O e-mail que quem assina ainda não confirmou: a janela pede o link. */
  confirmarEmail?: string
}

const SEM_RESPOSTA = 'O BellarisOS não respondeu. Tente de novo em instantes.'

export async function pedirAoSistema(
  tenantId: string, pedido: PedidoDaRede, ator: { id: string; nome: string },
): Promise<ResultadoDoPedido> {
  try {
    const segredo = process.env.INTERNO_SECRET
    if (!segredo) { console.error('[pedir-ao-sistema] INTERNO_SECRET não definida'); return { error: SEM_RESPOSTA } }
    const r = await fetch(`${urlDoHost('sistema')}/api/interno/assinatura`, {
      method: 'POST',
      headers: { authorization: `Bearer ${segredo}`, 'content-type': 'application/json' },
      body: JSON.stringify({ tenantId, pedido, ator }),
      cache: 'no-store',
      // O sistema fala com o Asaas dentro do pedido (criar assinatura, cobrança avulsa).
      signal: AbortSignal.timeout(45_000),
    })
    const corpo = await r.json().catch(() => null) as
      { ok?: boolean; error?: string; faturaUrl?: string; aviso?: string } | null
    // 200 com { error } é decisão para a tela (recusa do banco, erro do Asaas). Outro status
    // (401 do segredo, 400, 502) não é: a Admin leria "Sem acesso." como falta de permissão dela.
    if (r.ok && corpo && typeof corpo.error === 'string') return { error: corpo.error }
    if (r.ok && corpo?.ok) {
      return { ok: true, ...(corpo.faturaUrl ? { faturaUrl: corpo.faturaUrl } : {}), ...(corpo.aviso ? { aviso: corpo.aviso } : {}) }
    }
    console.error('[pedir-ao-sistema] o sistema respondeu', r.status, typeof corpo?.error === 'string' ? corpo.error : '')
    return { error: SEM_RESPOSTA }
  } catch (e) {
    console.error('[pedir-ao-sistema]', (e as Error).message)
    return { error: SEM_RESPOSTA }
  }
}
