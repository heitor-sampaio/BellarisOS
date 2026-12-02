import { redirect } from 'next/navigation'
import { portalDaRede } from '@/lib/abrangencia-do-portal'

/**
 * `/admin/crm` virou duas telas: Inbox e Oportunidades.
 *
 * O redirect fica para não quebrar link salvo nem o atalho antigo do card, que
 * apontava para `?view=inbox&c=<id>`.
 */
export default async function AdminCRMRedirect({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; c?: string; funil?: string }>
}) {
  // A abrangência antes de tudo (D1 da 63ª): fora dela, o mesmo desvio do layout.
  await portalDaRede()
  const { view, c, funil } = await searchParams

  if (view === 'inbox' || c) {
    redirect(c ? `/admin/inbox?c=${encodeURIComponent(c)}` : '/admin/inbox')
  }
  redirect(funil ? `/admin/oportunidades?funil=${encodeURIComponent(funil)}` : '/admin/oportunidades')
}
