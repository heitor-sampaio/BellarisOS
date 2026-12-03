import 'server-only'
import type { TenantContext } from '@estetica-os/types'
import { getCachedNetworkBranches } from '@/lib/cached-queries'
import { alcancaUnidade } from '@/lib/auth'

/**
 * As unidades ATIVAS ao alcance de quem abre (`ctx.unidades`; null = a rede
 * inteira), por nome. É a lista do "Mudar de unidade" (A6 da 65ª, AG-40): a
 * janela oferece estas (menos a do agendamento), e os layouts dos dois
 * portais as passam à tela para o botão só aparecer quando há para onde
 * mudar (`haParaOndeMudar`).
 */
export async function unidadesAtivasAoAlcance(
  ctx: Pick<TenantContext, 'tenantId' | 'branchId' | 'unidades'>,
): Promise<{ id: string; name: string }[]> {
  if (!ctx.tenantId) return []
  return ((await getCachedNetworkBranches(ctx.tenantId)) as { id: string; name: string }[])
    .filter(u => alcancaUnidade(ctx, u.id))
    .map(u => ({ id: u.id, name: u.name }))
}
