import { can, podeReceber } from '@/lib/auth'
import type { TenantContext } from '@estetica-os/types'

/**
 * Quem da equipe abre o recibo de um pagamento (ven-06; CS-05): quem recebe ou vê o Financeiro. A rota
 * (`/api/recibos/[id]`) confere isto e a unidade; o PDV mostra o "Recibo" na comanda paga por isto (A1 da
 * 75ª: quem só tem o PDV recebia e não achava o recibo, que morava em telas de outros módulos).
 */
export function podeAbrirORecibo(ctx: TenantContext): boolean {
  return podeReceber(ctx) || can(ctx, 'financial', 'VIEW')
}
