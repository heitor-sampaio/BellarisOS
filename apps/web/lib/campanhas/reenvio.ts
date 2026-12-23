import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas } from '@/lib/db'
import { SEM_WHATSAPP } from './falhas'
import type { Rodada } from './rodada'
import type { Classificada } from './tipos'

export const DIAS_PARA_REENVIAR = 7
const DIA_MS = 24 * 3_600_000

export interface FalhasDaRodada {
  /** As que podem voltar à fila. */
  ids: string[]
  /** As que ficam, por motivo. */
  ficam: { semWhatsapp: number; seguradas: number; sairam: number }
}

/**
 * "Enviar de novo para as que falharam": quem certamente não recebeu e tem por
 * que receber agora. A sem WhatsApp só volta com outro telefone, e a que a Meta
 * segurou (131049) espera 24 horas.
 */
export async function falhasParaReenviar(rodada: Rodada): Promise<FalhasDaRodada> {
  const nada: FalhasDaRodada = { ids: [], ficam: { semWhatsapp: 0, seguradas: 0, sairam: 0 } }
  if (rodada.situacao !== 'CONCLUIDA' || Date.now() - new Date(rodada.criada_em).getTime() > DIAS_PARA_REENVIAR * DIA_MS) return nada
  const admin = createAdminClient()
  const falhas = await lerTodas<{ id: string; client_id: string; telefone_chave: string | null; erro_codigo: number | null; concluida_em: string | null }>((de, ate) =>
    admin.from('campanha_destinatarios').select('id, client_id, telefone_chave, erro_codigo, concluida_em')
      .eq('rodada_id', rodada.id).eq('situacao', 'FALHOU').order('id').range(de, ate), 'ler as que falharam')
  if (!falhas.length) return nada
  const hoje = new Map((await ler(admin.rpc('campanha_classificar', {
    p_tenant: rodada.tenant_id, p_numero: rodada.numero_id, p_clientes: falhas.map(f => f.client_id), p_quem: rodada.config.quemRecebe,
  }), 'conferir quem recebe') as Classificada[]).map(c => [c.client_id, c]))
  for (const f of falhas) {
    const c = hoje.get(f.client_id)
    if (!c || c.motivo === 'saiu' || c.motivo === 'sem_consentimento' || c.motivo === 'inativa') nada.ficam.sairam += 1
    else if (f.erro_codigo === SEM_WHATSAPP && c.chave === f.telefone_chave) nada.ficam.semWhatsapp += 1
    else if (f.erro_codigo === 131049 && f.concluida_em && Date.now() - new Date(f.concluida_em).getTime() < DIA_MS) nada.ficam.seguradas += 1
    else nada.ids.push(f.id)
  }
  return nada
}
