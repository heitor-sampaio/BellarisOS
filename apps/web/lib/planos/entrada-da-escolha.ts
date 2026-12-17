import 'server-only'
import { z } from 'zod'
import { EntradaDoRepasse } from '@/lib/equipe/repasse'

const UUID = z.string().uuid()

/**
 * A escolha do que sai no plano menor (R120 e R122, o Heitor, 17/12), como
 * chega do navegador ou do sistema (a descida agendada): só ids e, de cada
 * membro, o repasse (o mesmo do Desativar, H6).
 */
export const ENTRADA_DA_ESCOLHA = z.object({
  saem: z.object({
    unidades: z.array(UUID).max(200).default([]),
    membros: z.array(z.object({ id: UUID, repasse: EntradaDoRepasse.optional() })).max(1000).default([]),
    whatsapp: z.array(UUID).max(200).default([]),
  }),
  ator: z.object({ id: UUID, nome: z.string().trim().min(1).max(200) }).optional(),
})
