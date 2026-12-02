import { DetalheDeInjetavel } from '@/app/_shared/detalhe-de-injetavel'
import { idOu404 } from '@/lib/id-da-rota'
import { portalDaRede } from '@/lib/abrangencia-do-portal'

/** Um planejamento aberto pelo portal da rede. */
export default async function AdminInjetavelPage({
  params,
}: {
  params: Promise<{ mapId: string }>
}) {
  const { mapId } = await params
  // A abrangência antes de tudo (D1 da 63ª): fora dela, o mesmo desvio do layout.
  await portalDaRede()
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(mapId)
  return <DetalheDeInjetavel mapId={mapId} slug="" basePath="/admin/injetaveis" />
}
