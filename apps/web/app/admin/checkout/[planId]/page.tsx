import { notFound } from 'next/navigation'
import { idOu404 } from '@/lib/id-da-rota'
import { assertRecurso } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { CheckoutDePlano } from '@/app/_shared/checkout-de-plano'

/**
 * Checkout visto do portal da rede: a unidade vem do próprio plano, não da URL.
 * O `slug` resolvido aqui é o endereço da unidade, que as actions do wizard
 * usam no `revalidatePath` — não o portal.
 */
export default async function AdminCheckoutPage({
  params,
}: {
  params: Promise<{ planId: string }>
}) {
  const { planId } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(planId)
  const ctx        = await portalDaRede()
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'planos_de_tratamento')

  const admin = createAdminClient()
  const { data: plan, error: planErr } = await admin
    .from('treatment_plans')
    .select('branch_id, branches!branch_id(name, slug, tenant_id)')
    .eq('id', planId)
    .maybeSingle()

  // Consulta que falha não é plano inexistente.
  if (planErr) throw new Error('Não foi possível carregar o plano: ' + planErr.message)

  const branch = plan?.branches as unknown as { name: string; slug: string; tenant_id: string } | null
  if (!plan?.branch_id || !branch || branch.tenant_id !== ctx.tenantId) notFound()

  return (
    <CheckoutDePlano
      branchId={plan.branch_id as string}
      branchName={branch.name}
      slug={branch.slug}
      planId={planId}
      portal="/admin"
    />
  )
}
