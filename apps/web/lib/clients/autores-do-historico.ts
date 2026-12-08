import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import type { LinhaDoHistorico, RemarcacaoGravada, TrocaGravada } from '@/lib/clients/historico-do-agendamento'

/**
 * Quem fez cada ação nos agendamentos da ficha (J-27): as linhas de
 * `appointment_history` desses agendamentos. A ficha lê no máximo 60
 * agendamentos (`getCachedClientProfileData`), e os ids vão no `.in()`.
 */
export async function historicoDosAgendamentos(
  admin: ReturnType<typeof createAdminClient>, ids: string[],
): Promise<LinhaDoHistorico[]> {
  if (ids.length === 0) return []
  const [linhas, remarcacoes] = await Promise.all([
    ler(admin.from('appointment_history')
      .select('appointment_id, action, changed_by_name, created_at, description')
      .in('appointment_id', ids)
      .order('created_at')
      .limit(1000), 'ler quem fez cada ação nos agendamentos') as Promise<LinhaDoHistorico[] | null>,
    // D5 da 73ª: a remarcação leva o horário gravado, para o texto se refazer no relógio da tela.
    remarcacoesDosAgendamentos(admin, ids),
  ])
  const horarioGravado = new Map(remarcacoes.map(r => [`${r.appointment_id}|${r.created_at}`, r.metadata ?? null]))
  return (linhas ?? []).map(l => l.action === 'RESCHEDULED'
    ? { ...l, metadata: horarioGravado.get(`${l.appointment_id}|${l.created_at}`) ?? null } : l)
}

/**
 * As remarcações dos agendamentos da ficha, com o horário de antes
 * (`metadata.de_scheduled_at`): o evento "Agendamento" da linha do tempo diz o
 * horário que foi agendado, não o remarcado (D5 da 52ª; `horarioQueFoiAgendado`).
 */
export async function remarcacoesDosAgendamentos(
  admin: ReturnType<typeof createAdminClient>, ids: string[],
): Promise<RemarcacaoGravada[]> {
  if (ids.length === 0) return []
  return ((await ler(admin.from('appointment_history')
    .select('appointment_id, created_at, metadata')
    .eq('action', 'RESCHEDULED')
    .in('appointment_id', ids)
    .order('created_at')
    .limit(1000), 'ler as remarcações dos agendamentos')) ?? []) as RemarcacaoGravada[]
}

/**
 * As trocas de profissional e de unidade dos agendamentos da ficha, com o "de"
 * gravado: o "Agendamento" da linha do tempo diz quem atendia e o relógio da
 * unidade de quando foi agendado (D5 da 52ª; `profissionalQueFoiAgendado`,
 * `unidadeQueFoiAgendada`).
 */
export async function trocasDosAgendamentos(
  admin: ReturnType<typeof createAdminClient>, ids: string[],
): Promise<TrocaGravada[]> {
  if (ids.length === 0) return []
  return ((await ler(admin.from('appointment_history')
    .select('appointment_id, action, created_at, metadata')
    .in('action', ['REASSIGNED', 'BRANCH_CHANGED'])
    .in('appointment_id', ids)
    .order('created_at')
    .limit(1000), 'ler as trocas dos agendamentos')) ?? []) as TrocaGravada[]
}

/** O nome de quem atendia quando foi agendado e não atende mais (D5 da 52ª), da rede da ficha. */
export async function nomesDosProfissionais(
  admin: ReturnType<typeof createAdminClient>, tenantId: string, ids: string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const linhas = (await ler(admin.from('users').select('id, name').eq('tenant_id', tenantId).in('id', ids),
    'ler quem atendia quando foi agendado')) as { id: string; name: string }[] | null
  return new Map((linhas ?? []).map(l => [l.id, l.name]))
}
