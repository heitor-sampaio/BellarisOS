import 'server-only'
import type { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { gravar } from '@estetica-os/nucleo/lib/db'
import { TAREFAS } from './servicos'

export interface Execucao { job: string; ok: boolean; ms: number }

/** O que o cron acabou de rodar. A que falhou não mexe no último acerto: é ele que diz se a tarefa está atrasada. */
export async function registrarTarefas(admin: ReturnType<typeof createAdminClient>, execucoes: Execucao[]) {
  const agora = new Date().toISOString()
  const linhas = execucoes.filter(e => TAREFAS.some(t => t.chave === e.job)).map(e => ({ ...e, ultima_em: agora }))
  const certas = linhas.filter(l => l.ok).map(l => ({ ...l, ultimo_ok_em: agora }))
  const erradas = linhas.filter(l => !l.ok)
  if (certas.length) await gravar(admin.from('platform_infra_tarefas').upsert(certas, { onConflict: 'job' }), 'registrar as tarefas')
  if (erradas.length) await gravar(admin.from('platform_infra_tarefas').upsert(erradas, { onConflict: 'job' }), 'registrar as tarefas que falharam')
}
