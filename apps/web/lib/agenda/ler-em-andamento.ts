import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas } from '@/lib/db'
import { STATUS_EM_ANDAMENTO_DA_EQUIPE, paraOEmAndamento, type EmAndamentoNaTela, type LinhaDoEmAndamento } from '@/lib/agenda/em-andamento-da-equipe'

/**
 * O que está em andamento AGORA nas unidades pedidas (o Heitor, 25/11 — o
 * painel da unidade, o da rede, a Agenda e a Minha agenda). Quem chama decide
 * as unidades pela abrangência (as da tela, já conferidas) e passa a vista
 * pessoal em `profissional` (só os dela); a permissão da Agenda é da tela.
 *
 * Só o atendimento iniciado e não concluído, de qualquer horário (o Heitor,
 * 17/12, fora da lista: o check-in e o atrasado sem iniciar não contam). Em
 * páginas: nada se corta calado.
 */
export async function lerEmAndamento({ tenantId, unidades, profissional = null, agora = new Date() }: {
  tenantId: string
  unidades: readonly string[]
  profissional?: string | null
  agora?: Date
}): Promise<EmAndamentoNaTela[]> {
  if (unidades.length === 0) return []
  const linhas = (await lerTodas((de, ate) => {
    let q = createAdminClient().from('appointments')
      .select('id, status, scheduled_at, duration_min, clients(name), procedures(name), users!appointments_professional_id_fkey(name), rooms(name), branches!inner(name, fuso, tenant_id)')
      .in('branch_id', [...unidades])
      .eq('branches.tenant_id', tenantId)
      .in('status', [STATUS_EM_ANDAMENTO_DA_EQUIPE])
    if (profissional) q = q.eq('professional_id', profissional)
    return q.order('scheduled_at').order('id').range(de, ate)
  }, 'carregar o que está em andamento')) as unknown as LinhaDoEmAndamento[]
  return paraOEmAndamento(linhas, agora)
}
