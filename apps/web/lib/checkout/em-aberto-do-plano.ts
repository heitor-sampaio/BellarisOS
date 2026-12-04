import { createAdminClient } from '@/lib/supabase/admin'
import { endOfDayTZ } from '@/lib/datetime'
import { lerFusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'
import { procedimentosDosPlanos } from '@/lib/financeiro/procedimentos-do-plano'
import { nomeDoPlano } from '@/lib/plano-de-tratamento/nome'

/**
 * Quanto de um plano de tratamento ainda não foi recebido.
 *
 * Aceitar o plano e pagar por ele viraram dois gestos: quem monta o plano
 * aceita, e o dinheiro é recebido no PDV, na comanda do plano (PV-01, o
 * Heitor, 2026-11-13: "o pagamento acontece por dentro desse PDV, seja do que
 * for"; até então era no check-in do primeiro atendimento). A tela do
 * atendimento só AVISA o que falta, a quem recebe. O vínculo entre os dois é
 * `financial_transactions.treatment_plan_id`.
 *
 * Não é Server Action de propósito: é leitura, usada por componentes de
 * servidor dos dois portais. Em `'use server'` viraria endpoint público.
 */
export interface EmAbertoDoPlano {
  planId:      string
  nome:        string | null
  /**
   * O que falta receber AGORA: em aberto e já vencido (ou sem data). Parcela que
   * vence depois já está combinada — cobrá-la de novo era a cobrança em dobro
   * que a simulação de 2026-10-20 achou. Zero quando não há nada.
   */
  emAberto:    number
  /** Parcelas combinadas que ainda vão vencer: só informação, não se cobra aqui. */
  aVencer:     number
  /** O vencimento mais próximo entre as que vão vencer (ISO), ou nulo. */
  proximoVencimento: string | null
  /** Soma do que já foi recebido. Serve para dizer "R$ X de R$ Y". */
  recebido:    number
  /** Ids dos lançamentos a cobrar agora (os de `emAberto`), na ordem em que devem ser quitados. */
  pendentes:   string[]
}

interface LinhaDoPlano { id: string; amount: number; is_paid: boolean; due_date: string | null; notes?: string | null }

/** A conta, pura: o que já venceu (ou não tem data) × o que vai vencer depois de hoje. */
export function separarOEmAberto(linhas: LinhaDoPlano[], agora: Date, fuso?: string): Omit<EmAbertoDoPlano, 'planId' | 'nome'> {
  // Lançamento zerado é histórico, não dinheiro: é o que sobra quando um saldo
  // em aberto foi substituído por entrada + parcelas (era no check-in; hoje, no
  // PDV). Quitá-lo junto carimbaria um R$ 0,00 no fechamento do caixa.
  // C37 (F67): o pagamento estornado não é dinheiro recebido (o estorno o devolveu).
  const reais = linhas.filter(t => Number(t.amount) > 0 && t.notes !== 'Estornada')
  // O fim de HOJE na unidade do plano (F64, C4): em Manaus às 23:30, o
  // "hoje" de Brasília já era amanhã, e a parcela de amanhã entrava no "agora".
  const fimDeHoje = endOfDayTZ(agora, fuso).getTime()
  const abertas = reais.filter(t => !t.is_paid)
  const vencidas = abertas.filter(t => !t.due_date || new Date(t.due_date).getTime() <= fimDeHoje)
  const futuras = abertas.filter(t => !vencidas.includes(t))
  const soma = (xs: LinhaDoPlano[]) => Math.round(xs.reduce((s, t) => s + Number(t.amount), 0) * 100) / 100
  return {
    emAberto:  soma(vencidas),
    aVencer:   soma(futuras),
    proximoVencimento: futuras.map(t => t.due_date!).sort()[0] ?? null,
    recebido:  soma(reais.filter(t => t.is_paid)),
    pendentes: vencidas.map(t => t.id),
  }
}

export async function emAbertoDoPlano(planId: string): Promise<EmAbertoDoPlano | null> {
  const admin = createAdminClient()

  // D4 da 68ª (PL-19): o aviso diz o plano pelo nome dado ou, sem ele, pelos procedimentos.
  const [{ data: plan }, { data: txs, error }, procsDosPlanos] = await Promise.all([
    admin.from('treatment_plans').select('id, name, status, branch_id').eq('id', planId).maybeSingle(),
    admin
      .from('financial_transactions')
      .select('id, amount, is_paid, due_date, created_at, notes')
      .eq('treatment_plan_id', planId)
      .eq('type', 'INCOME')
      .order('created_at'),
    procedimentosDosPlanos([planId]),
  ])

  if (!plan) return null
  // Erro descartado aqui viraria "R$ 0,00 em aberto" — ou seja, a recepção
  // deixaria de cobrar sem saber. Melhor não afirmar nada.
  if (error) throw new Error(`Erro ao ler o financeiro do plano: ${error.message}`)

  return {
    planId: plan.id as string,
    nome:   nomeDoPlano(plan.name as string | null, procsDosPlanos.get(planId) ?? []),
    ...separarOEmAberto((txs ?? []) as LinhaDoPlano[], new Date(),
      await lerFusoDaUnidade(admin, plan.branch_id as string | null)),
  }
}
