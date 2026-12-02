import type { SupabaseClient } from '@supabase/supabase-js'
import type { TenantContext } from '@estetica-os/types'
import { can, alcancaUnidade } from '@/lib/auth'
import { ler } from '@/lib/db'
import { dayKeyTZ } from '@/lib/datetime'
import { fichaDaTelaDoAtendimento } from '@/lib/atendimento/ficha-do-registro'
import type { ProfileRecordEntry } from '@/components/branch/client-profile'

/**
 * O atendimento EM ANDAMENTO na aba Prontuário da ficha (D5 da 54ª; Decisão B4
 * — decisão do Claude, 01/12). O clínico (a evolução, as fotos, a ficha de
 * atendimento) é do Prontuário em Gerenciar, sem precisar atender (AT-03, UM4;
 * CLAUDE.md §11), e a tela do atendimento pede o Atendimento em Ver (UM1, o
 * Heitor, 23/11): sem este caminho, quem tinha só o Prontuário não escrevia no
 * atendimento que estava acontecendo.
 *
 * Lê pelo servidor, fora do cache da ficha: o que se salva aqui (e na tela do
 * atendimento) aparece na volta. A ficha é a de HOJE do procedimento, com o que
 * já foi salvo — é ela que se preenche (`fichaDaTelaDoAtendimento`, como a
 * tela do atendimento). As actions (`saveDraftNotes`,
 * `salvarFichaDoProcedimento`, `uploadClientDocument`) conferem a permissão, a
 * rede e o alcance; `escreve` só diz à tela o que oferecer.
 */
export interface AtendimentoEmAndamentoLido {
  id:            string
  branchId:      string | null
  scheduledAt:   string
  procedureName: string | null
  fichaAtual:    { name: string; schema: unknown } | null
  registro:      { notes: string | null; intercurrences: string | null; queixas: string | null; form_data: unknown } | null
  /** O fuso da unidade do atendimento (FU-02; D1 da 59ª): sem ele, o de Brasília. */
  fuso?:         string | null
}

function texto(v: string | null | undefined): string | null {
  const t = (v ?? '').trim()
  return t ? t : null
}

function diaNoFuso(iso: string, fuso?: string | null): string {
  const [ano, mes, dia] = dayKeyTZ(iso, fuso ?? undefined).split('-')
  return `${dia}/${mes}/${ano}`
}

export function registrosEmAndamento(
  lidos: AtendimentoEmAndamentoLido[],
  ctx: TenantContext,
): ProfileRecordEntry[] {
  const escreveOClinico = can(ctx, 'medical_records', 'MANAGE')
  return lidos
    .map<ProfileRecordEntry>(a => {
      const daTela = fichaDaTelaDoAtendimento({ encerrado: false, formData: a.registro?.form_data ?? null, fichaAtual: a.fichaAtual })
      return {
        appointmentId:    a.id,
        createdAt:        a.scheduledAt,
        diaDoAtendimento: diaNoFuso(a.scheduledAt, a.fuso),
        procedureName:    a.procedureName,
        ficha:            daTela.ficha && daTela.ficha.rows.length > 0
          ? { name: daTela.ficha.name, rows: daTela.ficha.rows, answers: daTela.respostas } : null,
        evolucao:         texto(a.registro?.notes),
        intercorrencias:  texto(a.registro?.intercurrences),
        queixas:          texto(a.registro?.queixas),
        concluido:        false,
        emAndamento:      true,
        escreve:          escreveOClinico && alcancaUnidade(ctx, a.branchId),
        temRegistro:      !!a.registro,
      }
    })
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
}

/** Os atendimentos em andamento da cliente, na rede, lidos agora (sem cache). */
export async function lerOsEmAndamento(
  admin: SupabaseClient,
  ctx: TenantContext,
  clientId: string,
  /** O nome que a ficha já dá a cada agendamento (a sessão de plano com dois procedimentos diz os dois). */
  nomes: Map<string, string> = new Map(),
  /** O fuso de cada unidade da rede (`fusosDasUnidades`): o dia de cada um no relógio da unidade dele. */
  fusos: Record<string, string> = {},
): Promise<ProfileRecordEntry[]> {
  type Linha = { id: string; branch_id: string | null; scheduled_at: string; procedures: { name: string | null; form_id: string | null } | null }
  const linhas = ((await ler(admin.from('appointments')
    .select('id, branch_id, scheduled_at, procedures(name, form_id), branches!inner(tenant_id)')
    .eq('client_id', clientId).eq('status', 'IN_PROGRESS').eq('branches.tenant_id', ctx.tenantId!),
  'ler os atendimentos em andamento da cliente')) ?? []) as unknown as Linha[]
  if (!linhas.length) return []

  const ids = linhas.map(l => l.id)
  const formIds = [...new Set(linhas.map(l => l.procedures?.form_id).filter((f): f is string => !!f))]
  const [registros, fichas] = await Promise.all([
    ler(admin.from('medical_record_entries').select('appointment_id, notes, intercurrences, queixas, form_data').in('appointment_id', ids),
      'ler o registro dos atendimentos em andamento'),
    formIds.length
      ? ler(admin.from('forms').select('id, name, schema').in('id', formIds).eq('tenant_id', ctx.tenantId!), 'ler as fichas de atendimento')
      : Promise.resolve([]),
  ])
  type Registro = { appointment_id: string; notes: string | null; intercurrences: string | null; queixas: string | null; form_data: unknown }
  const registroDe = new Map(((registros ?? []) as Registro[]).map(r => [r.appointment_id, r]))
  const fichaDe = new Map(((fichas ?? []) as { id: string; name: string; schema: unknown }[]).map(f => [f.id, f]))

  return registrosEmAndamento(linhas.map(l => {
    const f = l.procedures?.form_id ? fichaDe.get(l.procedures.form_id) : undefined
    return {
      id:            l.id,
      branchId:      l.branch_id,
      scheduledAt:   l.scheduled_at,
      procedureName: nomes.get(l.id) ?? l.procedures?.name ?? null,
      fichaAtual:    f ? { name: f.name, schema: f.schema } : null,
      registro:      registroDe.get(l.id) ?? null,
      fuso:          l.branch_id ? fusos[l.branch_id] ?? null : null,
    }
  }), ctx)
}
