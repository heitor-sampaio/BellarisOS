import { redirect } from 'next/navigation'
import { portalDaUnidade } from '@/lib/abrangencia-do-portal'

/** `/[slug]/crm` virou Inbox e Oportunidades. Ver o gêmeo em app/admin/crm. */
export default async function BranchCRMRedirect({
  params, searchParams,
}: {
  params:       Promise<{ slug: string }>
  searchParams: Promise<{ funil?: string; c?: string }>
}) {
  const { slug } = await params
  // A abrangência antes de tudo (D1 da 63ª): fora dela, o mesmo desvio do layout.
  await portalDaUnidade(slug)
  const { funil, c } = await searchParams

  if (c) redirect(`/${slug}/inbox?c=${encodeURIComponent(c)}`)
  redirect(funil ? `/${slug}/oportunidades?funil=${encodeURIComponent(funil)}` : `/${slug}/oportunidades`)
}
