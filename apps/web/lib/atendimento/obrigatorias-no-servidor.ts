import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { normalizeFormSchema } from '@/lib/anamnesis'
import { paraAnamneseGeral, type AnamneseGeral } from '@/lib/anamnese-geral'
import { fichaDePreAtendimento } from '@/lib/pre-atendimento/ficha'
import { faltaNaAnamnese, faltaNaFichaDoProcedimento, rotulosQueFaltamNaAnamnese, rotulosQueFaltamNaFicha } from '@/lib/atendimento/obrigatorias'

type Admin = ReturnType<typeof createAdminClient>

/**
 * O SERVIDOR confere as obrigatórias antes de concluir o atendimento ou gerar
 * o plano da avaliação (revisão do Heitor, 2026-10-29): a tela aponta o
 * campo, mas a trava não pode ser só dela. Devolve a mensagem do que falta
 * (a primeira obrigatória vazia, a anamnese antes da ficha — a ordem da tela)
 * ou nulo.
 *
 * Vale o que FICA gravado depois do gesto:
 * - **anamnese**: a que a tela manda gravar (`anamneseNaTela`, já montada por
 *   `anamneseDaEquipeParaGravar`); sem ela, a gravada — a que a cliente
 *   respondeu pelo app ou pelo link vale. A obrigatória só falta quando não
 *   tem resposta em lugar nenhum. As perguntas são as da ficha de
 *   pré-atendimento ATUAL da rede.
 * - **ficha do procedimento**: as respostas que a tela manda (`fichaNaTela`);
 *   sem elas, as salvas antes. As perguntas são as da ficha ligada ao
 *   procedimento AGORA (da rede, `tipo = 'PROCEDIMENTO'`). Procedimento sem
 *   ficha, ou ficha sem obrigatória, não barra nada.
 *
 * Quem não vê o clínico não recebe a ficha nem a anamnese na tela, mas a
 * regra é a mesma: o servidor recusa, e a mensagem diz só o NOME da
 * pergunta (estrutura da ficha, nenhuma resposta).
 */
export async function oQueFaltaParaSeguir(admin: Admin, o: {
  tenantId:       string
  appointmentId:  string
  procedureId:    string | null
  clientId:       string | null
  semInjetaveis:  boolean
  anamneseNaTela: AnamneseGeral | null
  fichaNaTela:    Record<string, unknown> | null
  /**
   * A8 da 25ª (princípio 7): a quem não tem o Prontuário em Gerenciar, quem
   * responde a ficha de saúde (`aQuemPedirAFichaDeSaude`) — só na falta dela.
   */
  aQuemPedirAFicha?: () => Promise<string>
}): Promise<string | null> {
  if (o.clientId) {
    const fichaAtual = await fichaDePreAtendimento(admin, o.tenantId)
    let respostas: Record<string, unknown> | null = o.anamneseNaTela?.respostas ?? null
    if (!respostas) {
      const mr = await ler(admin.from('medical_records').select('general_anamnesis')
        .eq('client_id', o.clientId).maybeSingle(), 'buscar a ficha de saúde da cliente') as { general_anamnesis: unknown } | null
      respostas = paraAnamneseGeral(mr?.general_anamnesis ?? null, fichaAtual)?.respostas ?? {}
    }
    const falta = faltaNaAnamnese(fichaAtual.rows, respostas)
    if (falta) return o.aQuemPedirAFicha ? `${falta.mensagem} ${await o.aQuemPedirAFicha()}` : falta.mensagem
  }

  if (o.procedureId) {
    const proc = await ler(admin.from('procedures').select('form_id')
      .eq('id', o.procedureId).eq('tenant_id', o.tenantId).maybeSingle(), 'buscar o procedimento') as { form_id: string | null } | null
    const form = proc?.form_id
      ? await ler(admin.from('forms').select('schema')
          .eq('id', proc.form_id).eq('tenant_id', o.tenantId).eq('tipo', 'PROCEDIMENTO').maybeSingle(), 'buscar a ficha de atendimento') as { schema: unknown } | null
      : null
    if (form) {
      let respostas = o.fichaNaTela
      if (!respostas) {
        const entrada = await ler(admin.from('medical_record_entries').select('form_data')
          .eq('appointment_id', o.appointmentId).maybeSingle(), 'buscar a ficha salva') as { form_data: { ficha?: { answers?: unknown } } | null } | null
        const salvas = entrada?.form_data?.ficha?.answers
        respostas = salvas && typeof salvas === 'object' && !Array.isArray(salvas) ? salvas as Record<string, unknown> : {}
      }
      const falta = faltaNaFichaDoProcedimento(normalizeFormSchema(form.schema).rows, respostas, { semInjetaveis: o.semInjetaveis })
      if (falta) return falta.mensagem
    }
  }
  return null
}

/**
 * As obrigatórias da ficha de saúde ATUAL da rede que a ficha GRAVADA da
 * cliente não responde — a conta do "Finalizar" (FI-07). Só o NOME das
 * perguntas, nunca resposta: é o que o cartão e a tela do atendimento dizem
 * ANTES, a quem não vê o clínico (A5 da 45ª: "Ficha de saúde pendente").
 */
export async function obrigatoriasDaFichaDeSaudeQueFaltam(admin: Admin, tenantId: string, clientId: string): Promise<string[]> {
  const fichaAtual = await fichaDePreAtendimento(admin, tenantId)
  const mr = await ler(admin.from('medical_records').select('general_anamnesis')
    .eq('client_id', clientId).maybeSingle(), 'buscar a ficha de saúde da cliente') as { general_anamnesis: unknown } | null
  return obrigatoriasQueFaltamNaGravada(fichaAtual, mr?.general_anamnesis ?? null)
}

/** A mesma conta, sem banco: a ficha ATUAL da rede contra a ficha de saúde GRAVADA (o selo da agenda a faz em lote). */
export function obrigatoriasQueFaltamNaGravada(fichaAtual: Awaited<ReturnType<typeof fichaDePreAtendimento>>, gravado: unknown): string[] {
  return rotulosQueFaltamNaAnamnese(fichaAtual.rows, paraAnamneseGeral(gravado, fichaAtual)?.respostas ?? {})
}

/**
 * AT-03 / AT-05 (FI-07): quem conclui sem VER o clínico (sem o Prontuário)
 * descobria a obrigatória em branco só na recusa, depois do "Confirmar
 * conclusão". A tela pede ao servidor, antes, o que falta — só o NOME das
 * perguntas (a estrutura da ficha, o que a recusa já diz), nunca resposta.
 * Vale o que está GRAVADO (essa pessoa não digita o clínico): a ficha de saúde
 * da cliente contra a ficha atual da rede, e a ficha de atendimento salva
 * contra a ligada ao procedimento agora — a mesma conta de `oQueFaltaParaSeguir`.
 */
export async function oQueFaltaSemOClinico(admin: Admin, o: {
  tenantId:      string
  appointmentId: string
  procedureId:   string | null
  clientId:      string | null
  semInjetaveis: boolean
}): Promise<{ saude: string[]; ficha: string[] }> {
  const saude = o.clientId ? await obrigatoriasDaFichaDeSaudeQueFaltam(admin, o.tenantId, o.clientId) : []
  let ficha: string[] = []
  if (o.procedureId) {
    const proc = await ler(admin.from('procedures').select('form_id')
      .eq('id', o.procedureId).eq('tenant_id', o.tenantId).maybeSingle(), 'buscar o procedimento') as { form_id: string | null } | null
    const form = proc?.form_id
      ? await ler(admin.from('forms').select('schema')
          .eq('id', proc.form_id).eq('tenant_id', o.tenantId).eq('tipo', 'PROCEDIMENTO').maybeSingle(), 'buscar a ficha de atendimento') as { schema: unknown } | null
      : null
    if (form) {
      const entrada = await ler(admin.from('medical_record_entries').select('form_data')
        .eq('appointment_id', o.appointmentId).maybeSingle(), 'buscar a ficha salva') as { form_data: { ficha?: { answers?: unknown } } | null } | null
      const salvas = entrada?.form_data?.ficha?.answers
      const respostas = salvas && typeof salvas === 'object' && !Array.isArray(salvas) ? salvas as Record<string, unknown> : {}
      ficha = rotulosQueFaltamNaFicha(normalizeFormSchema(form.schema).rows, respostas, { semInjetaveis: o.semInjetaveis })
    }
  }
  return { saude, ficha }
}
