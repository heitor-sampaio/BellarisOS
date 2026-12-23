import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { lerNumero, resolveProvider } from './factory'
import { lerNivel } from './limite-nivel'
import type { OfficialAPIProvider } from './official'

/** Sem nunca ter conseguido ler, vale o menor nível da Meta. */
const MENOR_NIVEL = 250
const VALE_MS = 3_600_000

export interface LimiteDaMeta {
  /** Pessoas a cada 24 horas; -1 = sem limite. */
  limite:     number
  /** O que ESTE sistema já usou, por todos os números da rede na mesma conta. */
  usadas:     number
  /** Falso: a Meta não respondeu agora, e o número é o último lido (ou o menor nível). */
  consultado: boolean
  /** Quando abre a próxima vaga. */
  abreEm:     Date | null
}

/** O limite da conta oficial deste número. Nulo quando o número não é oficial. */
export async function limiteDoNumero(numeroId: string, opcoes: { reler?: boolean } = {}): Promise<LimiteDaMeta | null> {
  const numero = await lerNumero(numeroId)
  if (!numero || numero.provider !== 'official') return null
  const admin = createAdminClient()
  const guardado = await ler(admin.from('whatsapp_numbers').select('meta_limite, meta_limite_em').eq('id', numeroId).single(), 'ler o limite guardado') as
    { meta_limite: number | null; meta_limite_em: string | null }

  let limite = guardado.meta_limite
  let consultado = limite !== null && !opcoes.reler && !!guardado.meta_limite_em && Date.now() - new Date(guardado.meta_limite_em).getTime() < VALE_MS
  if (!consultado) {
    const lido = lerNivel(await (resolveProvider(numero.config) as OfficialAPIProvider).lerLimite())
    if (lido !== null) {
      limite = lido
      consultado = true
      await gravar(admin.from('whatsapp_numbers').update({ meta_limite: lido, meta_limite_em: new Date().toISOString() }).eq('id', numeroId), 'guardar o limite da Meta')
    }
  }

  const uso = numero.wabaId
    ? await ler(admin.rpc('whatsapp_uso_do_limite', { p_tenant: numero.tenantId, p_waba: numero.wabaId, p_agora: new Date().toISOString() }), 'contar o uso do limite') as { usadas: number; abre_em: string | null }
    : { usadas: 0, abre_em: null }
  return { limite: limite ?? MENOR_NIVEL, usadas: uso.usadas, consultado, abreEm: uso.abre_em ? new Date(uso.abre_em) : null }
}
