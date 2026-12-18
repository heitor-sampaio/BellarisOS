import type { TenantContext } from '@estetica-os/types'
import { alcancaUnidade, can } from '@/lib/auth'

/**
 * As dores/queixas na tela do plano (R114-4 + R124, o Heitor, 18/12: "Também
 * edita, para quem tem Atendimento e Prontuário em Gerenciar, gravando como
 * correção no histórico do registro").
 *
 * As dores moram no registro da avaliação de onde o plano veio
 * (`medical_record_entries.queixas`). A tela do plano as mostra a quem vê o
 * clínico, e quem tem o Atendimento E o Prontuário em Gerenciar, com a unidade
 * do plano ao alcance, as edita ali. O plano sem avaliação não tem de onde
 * tirá-las, e o envio dele não as pede (`recusaDoEnvioDoPlano`).
 *
 * Fora de `'use server'`: é uma regra, não um endpoint.
 */

type Quem = Pick<TenantContext, 'isNetworkAdmin' | 'permissions' | 'branchId' | 'unidades'>

/** Vê as dores: quem vê o clínico (`podeVerClinico`, o Prontuário em Ver). */
export function veAsDoresNoPlano(ctx: Quem): boolean {
  return can(ctx as TenantContext, 'medical_records', 'VIEW')
}

/** Edita as dores: o Atendimento e o Prontuário em Gerenciar, com a unidade do plano ao alcance. */
export function editaAsDoresNoPlano(ctx: Quem, unidadeId: string | null | undefined): boolean {
  return can(ctx as TenantContext, 'atendimento', 'MANAGE')
    && can(ctx as TenantContext, 'medical_records', 'MANAGE')
    && alcancaUnidade(ctx, unidadeId)
}

export const RECUSA_DAS_DORES_NO_PLANO = 'Editar as dores pede o Atendimento e o Prontuário em Gerenciar.'
