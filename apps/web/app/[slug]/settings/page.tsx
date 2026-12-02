import { notFound, redirect } from 'next/navigation'
import { can, alcancaUnidade } from '@/lib/auth'
import { portalDaUnidade } from '@/lib/abrangencia-do-portal'
import { semAcesso } from '@/lib/sem-acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { abreAlgumaAba } from '@/lib/configuracoes/abas'
import { Configuracoes, ABAS_DA_UNIDADE } from '@/app/_shared/configuracoes'

/**
 * Configurações no portal da unidade.
 *
 * O conteúdo é da REDE — cargos, modelos de ficha e integrações valem para
 * todas as unidades — e é por isso que a faixa de aviso está aqui. A tela
 * existe mesmo assim porque quem tem unidade fixa não entra em `/admin`: sem
 * ela, dar `settings`, `roles` ou `forms` em MANAGE a uma gerente não mudava
 * nada. Fora daqui ficam "Unidades" (o card leva a `/admin/branches`) e
 * "LGPD" (a lista é da rede inteira, sem recorte por unidade).
 *
 * Quem tem unidade fixa edita a aba Unidade (a dela) e importa para ela; as
 * outras abas são da clínica toda e só dizem isso (H7, 2026-11-01).
 *
 * A checagem é própria porque o layout protege a navegação, não a URL.
 */
export default async function BranchSettingsPage({
  params,
  searchParams,
}: {
  params:       Promise<{ slug: string }>
  searchParams: Promise<{ tab?: string; meta_step?: string; meta_error?: string; meta_error_reason?: string }>
}) {
  const { slug } = await params
  const { tab, meta_step, meta_error, meta_error_reason } = await searchParams
  // CF2: o Eventos é o "O que já aconteceu" das Automações (que são da rede).
  if (tab === 'eventos') redirect('/admin/automacoes/eventos')
  const ctx = await portalDaUnidade(slug)
  // Entra quem abre alguma aba da unidade, no nível de cada aba: as Fichas e os
  // Cargos com o Ver (o Heitor, 25/11, "8 - a"), a LGPD com Clientes em Ver
  // (LG-08, D1 da 51ª).
  if (!abreAlgumaAba(ABAS_DA_UNIDADE, (m, n) => can(ctx, m, n))) throw semAcesso()
  // A unidade da tela: é para ela que a aba Importações cadastra os clientes.
  const unidade = await ler(createAdminClient().from('branches').select('id, name')
    .eq('slug', slug).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a unidade')
  if (!unidade || !alcancaUnidade(ctx, unidade.id as string)) notFound()

  return (
    <Configuracoes
      basePath={`/${slug}/settings`}
      abas={ABAS_DA_UNIDADE}
      abaPedida={tab}
      // Quem tem unidade fixa mexe só na unidade dela (H7, 2026-11-01): o resto
      // das abas diz que é da clínica toda, e o aviso de "alterar aqui muda para
      // todas" sairia convidando a mexer. Quem é da rede continua lendo o aviso.
      subtitulo={ctx.branchId === null ? 'Cargos, modelos de ficha e integrações da rede' : 'Os dados e as salas da unidade, e o que vale para a rede toda'}
      aviso={ctx.branchId === null ? 'Estas configurações valem para a rede inteira. Alterar aqui muda para todas as unidades.' : undefined}
      atalhoParaEquipe={false}
      unidadeDaTela={{ id: unidade.id as string, nome: unidade.name as string }}
      metaStep={meta_step}
      metaError={meta_error}
      metaErrorReason={meta_error_reason}
    />
  )
}
