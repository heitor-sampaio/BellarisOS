import { redirect } from 'next/navigation'
import { portalDaRede } from '@/lib/abrangencia-do-portal'

/**
 * A47 da 11ª simulação: `/admin/relatorios` dava 404 (a rota é `/admin/reports`,
 * e o resto do sistema está em português). O endereço em português leva à tela,
 * com o que veio na URL. A página de destino confere a permissão.
 */
export default async function RelatoriosRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  // A abrangência antes de tudo (D1 da 63ª): fora dela, o mesmo desvio do layout.
  await portalDaRede()
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(await searchParams)) for (const x of [v].flat()) if (x != null) q.append(k, x)
  redirect(`/admin/reports${q.size ? `?${q}` : ''}`)
}
