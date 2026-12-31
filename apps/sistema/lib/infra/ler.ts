import 'server-only'
import type { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler } from '@estetica-os/nucleo/lib/db'
import type { Rodada } from './situacao'

type Admin = ReturnType<typeof createAdminClient>

/** A última rodada e os serviços com queda aberta: o que o Início e a página Infra dizem numa linha. */
export async function lerSituacaoDaInfra(admin: Admin): Promise<{ rodada: Rodada | null; abertas: string[] }> {
  const [rodada, abertas] = await Promise.all([
    ler(admin.from('platform_infra_rodadas').select('em, avisa, medidas').order('em', { ascending: false }).limit(1).maybeSingle<Rodada>(), 'ler a última conferência da infra'),
    // No máximo uma aberta por serviço (platform_infra_quedas_uma_aberta).
    ler(admin.from('platform_infra_quedas').select('servico').is('ate', null), 'ler as quedas abertas'),
  ])
  return { rodada, abertas: ((abertas ?? []) as { servico: string }[]).map(q => q.servico) }
}
