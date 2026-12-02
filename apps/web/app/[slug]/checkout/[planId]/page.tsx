import { notFound } from 'next/navigation'
import { idOu404 } from '@/lib/id-da-rota'
import { assertRecurso, alcancaUnidade } from '@/lib/auth'
import { portalDaUnidade } from '@/lib/abrangencia-do-portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { CheckoutDePlano } from '@/app/_shared/checkout-de-plano'
import { ler } from '@/lib/db'

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ slug: string; planId: string }>
}) {
  const { slug, planId } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(planId)
  const ctx              = await portalDaUnidade(slug)
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'planos_de_tratamento')

  const branch = await ler(createAdminClient()
    .from('branches')
    .select('id, name')
    .eq('slug', slug)
    .eq('tenant_id', ctx.tenantId!)
    .single(), 'buscar a unidade')
  if (!branch) notFound()
  // A sessão só lê sinais (o Heitor, 19/11, "vai na 2"): a unidade se lê pelo
  // servidor, e a abrangência que a RLS conferia se confere aqui.
  if (!alcancaUnidade(ctx, branch.id as string)) notFound()

  return <CheckoutDePlano branchId={branch.id} branchName={branch.name} slug={slug} planId={planId} />
}
