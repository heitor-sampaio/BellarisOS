import { redirect } from 'next/navigation'
import { can } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { semAcesso } from '@/lib/sem-acesso'
import { abreAlgumaAba } from '@/lib/configuracoes/abas'
import { Configuracoes, ABAS_DA_REDE } from '@/app/_shared/configuracoes'

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; meta_step?: string; meta_error?: string; meta_error_reason?: string }>
}) {
  const { tab, meta_step, meta_error, meta_error_reason } = await searchParams
  // CF2 (2026-11-14): o Eventos saiu daqui — é o "O que já aconteceu" das Automações.
  if (tab === 'eventos') redirect('/admin/automacoes/eventos')

  const ctx = await portalDaRede()
  // Entra quem abre alguma aba da rede, no nível de cada aba: as Fichas e os
  // Cargos com o Ver (o Heitor, 25/11, "8 - a"), a LGPD com Clientes em Ver
  // (LG-08, D1 da 51ª).
  if (!abreAlgumaAba(ABAS_DA_REDE, (m, n) => can(ctx, m, n))) throw semAcesso()

  return (
    <Configuracoes
      basePath="/admin/settings"
      abas={ABAS_DA_REDE}
      abaPedida={tab}
      subtitulo="Preferências globais da rede"
      atalhoParaEquipe
      metaStep={meta_step}
      metaError={meta_error}
      metaErrorReason={meta_error_reason}
    />
  )
}
