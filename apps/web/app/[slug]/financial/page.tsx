import { redirect } from 'next/navigation'
import { portalDaUnidade } from '@/lib/abrangencia-do-portal'

/** `/[slug]/financial` virou `/[slug]/financeiro`. Preserva o período do link. */
export default async function FinancialRedirect({
  params, searchParams,
}: {
  params:       Promise<{ slug: string }>
  searchParams: Promise<Record<string, string>>
}) {
  const { slug } = await params
  // A abrangência antes de tudo (D1 da 63ª): fora dela, o mesmo desvio do layout.
  await portalDaUnidade(slug)
  const sp       = new URLSearchParams(await searchParams)
  const query    = sp.toString()
  redirect(`/${slug}/financeiro${query ? `?${query}` : ''}`)
}
