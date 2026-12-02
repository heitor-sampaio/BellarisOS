import { ListaDeInjetaveis } from '@/app/_shared/lista-de-injetaveis'
import { portalDaRede } from '@/lib/abrangencia-do-portal'

/** Planejamentos de injetáveis de toda a rede: lista à esquerda, aberto à direita. */
export default async function AdminInjetaveisLayout({ children }: { children: React.ReactNode }) {
  // A abrangência antes de tudo (D1 da 63ª): fora dela, o mesmo desvio do layout.
  await portalDaRede()
  return (
    <ListaDeInjetaveis branchId={null} basePath="/admin/injetaveis">
      {children}
    </ListaDeInjetaveis>
  )
}
