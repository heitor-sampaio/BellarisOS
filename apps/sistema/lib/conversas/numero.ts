import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar, ler } from '@estetica-os/nucleo/lib/db'
import { decifrarSegredos } from '@estetica-os/nucleo/lib/integracoes/cofre'
import type { UazapiConfig } from '@estetica-os/nucleo/lib/whatsapp/types'

/** O número das Conversas: um só, na linha 1 de `platform_chat_numero`. */
export interface NumeroDoChat {
  conectado: boolean; telefone: string | null; nome: string | null
  config: UazapiConfig; historico: HistoricoDoChat | null
}
export interface HistoricoDoChat { situacao: 'trazendo' | 'concluido' | 'falhou'; conversas: number }

/** Sem sinal por mais que isto, a importação morreu com o servidor. */
export const HISTORICO_PARADO_MS = 15 * 60_000

interface Linha {
  conectado: boolean; telefone: string | null; nome: string | null; config: Record<string, unknown>
  historico_situacao: HistoricoDoChat['situacao'] | null; historico_conversas: number; historico_sinal_em: string | null
}

export async function lerNumero(): Promise<NumeroDoChat | null> {
  const l = await ler(createAdminClient().from('platform_chat_numero')
    .select('conectado, telefone, nome, config, historico_situacao, historico_conversas, historico_sinal_em')
    .eq('id', 1).maybeSingle<Linha>(), 'ler o número das Conversas')
  if (!l) return null
  const parado = l.historico_situacao === 'trazendo'
    && Date.now() - new Date(l.historico_sinal_em ?? 0).getTime() > HISTORICO_PARADO_MS
  return {
    conectado: l.conectado, telefone: l.telefone, nome: l.nome, config: decifrarSegredos(l.config) as unknown as UazapiConfig,
    historico: l.historico_situacao && { situacao: parado ? 'falhou' : l.historico_situacao, conversas: l.historico_conversas },
  }
}

export async function atualizarNumero(dados: Record<string, unknown>): Promise<void> {
  await gravar(createAdminClient().from('platform_chat_numero')
    .update({ ...dados, updated_at: new Date().toISOString() }).eq('id', 1), 'atualizar o número das Conversas')
}

const resumo = (s: string) => createHash('sha256').update(s).digest()

/** O número, se o token da entrega é o dele. Comparado em tempo constante. */
export async function numeroPeloToken(token: string): Promise<NumeroDoChat | null> {
  const n = await lerNumero()
  return n?.config.token && timingSafeEqual(resumo(n.config.token), resumo(token)) ? n : null
}
