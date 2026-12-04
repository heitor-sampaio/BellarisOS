import 'server-only'
import type { TenantContext } from '@estetica-os/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import type { AnamnesisRow } from '@/lib/anamnesis'
import { fichaParaConcluir, type FichaParaConcluir } from '@/lib/atendimento/ficha-do-procedimento'
import { planejamentosDaFicha, temPlanejadorSemPlanejamento } from '@/lib/atendimento/retrato-dos-injetaveis'
import { retratarInjetaveis, planejamentoAplicadoNoAtendimento } from '@/lib/injetaveis/alcance'

type Admin = ReturnType<typeof createAdminClient>

/**
 * A ficha do procedimento que a conclusão grava (D3 da 68ª). Era um trecho do
 * `finishSession`; a pergunta do planejamento sem ponto ao abrir o Finalizar
 * (A8 da 67ª) lia outra coisa (só os ids que a tela mandava) e, quando as duas
 * não batiam, a janela abria sem a pergunta. As duas leem por aqui.
 */

/**
 * Sem a ficha na tela, a SALVA (`medical_record_entries.form_data.ficha`)
 * entra na conclusão quando usa um planejamento, ou quando o planejador está
 * vazio e o atendimento tem aplicação registrada (`soComAplicado`, D6 da 7ª).
 */
export function fichaSalvaQueAConclusaoLe(formData: unknown): { ficha: FichaParaConcluir; soComAplicado: boolean } | null {
  const f = (formData as { ficha?: unknown } | null)?.ficha as { formId?: unknown; name?: unknown; rows?: unknown; answers?: unknown } | undefined
  if (!f || typeof f.formId !== 'string' || !Array.isArray(f.rows) || !f.answers || typeof f.answers !== 'object') return null
  const ficha: FichaParaConcluir = {
    formId: f.formId, name: String(f.name ?? ''), rows: f.rows as AnamnesisRow[], answers: f.answers as Record<string, unknown>,
  }
  if (planejamentosDaFicha(ficha.rows, ficha.answers).length > 0) return { ficha, soComAplicado: false }
  if (temPlanejadorSemPlanejamento(ficha.rows, ficha.answers)) return { ficha, soComAplicado: true }
  return null
}

/**
 * A ficha da conclusão, já com o RETRATO dos planejamentos lido do banco:
 * a da tela (a ficha ligada ao procedimento, da rede, com só os campos dela);
 * sem ela, a salva. `daTela` diz de onde veio: a da tela com planejamento de
 * outra cliente é recusada; a salva cujo planejamento saiu do alcance fica de
 * fora (vale como foi salva).
 */
export async function fichaDaConclusao(
  admin: Admin,
  ctx: TenantContext,
  appt: { id: string; procedure_id: string | null; client_id: string | null },
  fichaDigitada: unknown,
): Promise<{ ficha: FichaParaConcluir | null; daTela: boolean } | { error: string }> {
  let ficha: FichaParaConcluir | null = null
  if (fichaDigitada && typeof fichaDigitada === 'object' && appt.procedure_id) {
    const proc = await ler(admin.from('procedures').select('form_id')
      .eq('id', appt.procedure_id).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o procedimento')
    const form = proc?.form_id
      ? await ler(admin.from('forms').select('id, name, schema')
          .eq('id', proc.form_id as string).eq('tenant_id', ctx.tenantId!).eq('tipo', 'PROCEDIMENTO').maybeSingle(), 'buscar a ficha de atendimento')
      : null
    ficha = fichaParaConcluir(form as { id: string; name: string; schema: unknown } | null, fichaDigitada)
  }
  const daTela = !!ficha
  if (!ficha && appt.client_id) {
    const salva = await ler(admin.from('medical_record_entries').select('form_data')
      .eq('appointment_id', appt.id).maybeSingle(), 'buscar a ficha salva')
    const escolhida = fichaSalvaQueAConclusaoLe(salva?.form_data ?? null)
    if (escolhida && (!escolhida.soComAplicado || !!(await planejamentoAplicadoNoAtendimento(admin, appt.id, appt.client_id)))) {
      ficha = escolhida.ficha
    }
  }
  if (!ficha) return { ficha: null, daTela }
  const retratadas = await retratarInjetaveis(admin, ctx, {
    rows: ficha.rows, answers: ficha.answers, clientId: appt.client_id, appointmentId: appt.id,
  })
  if ('error' in retratadas) return daTela ? { error: retratadas.error } : { ficha: null, daTela }
  return { ficha: { ...ficha, answers: retratadas.answers }, daTela }
}
