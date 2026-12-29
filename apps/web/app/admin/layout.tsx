import { redirect } from 'next/navigation'
import { quantasUnidadesAtivas, unidadesParaCriar } from '@/lib/unidades/da-tela'
import { vistaPessoal, alcancaUnidade } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { AdminSidebar } from '@/components/admin/sidebar'
import { Topbar } from '@/components/shared/topbar'
import { avisoDaAssinatura } from '@/lib/redes/aviso'
import { SidebarProvider } from '@/components/shared/sidebar-context'
import { Suspense } from 'react'
import { Copilot } from '@/components/copilot/copilot'
import { CopilotForaDoPlano } from '@/components/copilot/copilot-fora-do-plano'
import { pedidoVemDoApp } from '@/lib/app-nativo/pedido-do-app'
import { copilotNaTela, copilotForaDoPlanoNaTela } from '@/lib/copilot/disponivel'
import { AvisoDaUrl, UnidadesDesativadasProvider } from '@/components/shared/aviso-da-url'
import { RegistroDeUso } from '@/components/shared/registro-de-uso'
import { UmaUnidadeProvider } from '@/components/shared/uma-unidade'
import { UnidadesAoAlcanceProvider } from '@/components/shared/unidades-ao-alcance'
import { unidadesAtivasAoAlcance } from '@/lib/unidades/ao-alcance'
import { redeTemUmaUnidade } from '@/lib/unidades/uma-so'
import { getCachedRede, getCachedTodasAsUnidades } from '@/lib/cached-queries'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { MenuEmDia } from '@/components/shared/menu-em-dia'
import { assinaturaDoMenu } from '@/lib/sessao/assinatura-do-menu'
import { FusoProvider } from '@/components/shared/fuso'
import { fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { saudacao } from '@/lib/saudacao'
import { menuDaRedeFor } from '@/lib/menu'
import { Tour } from '@/components/shared/tour/tour'
import { lerEstadoDoTour } from '@/lib/tour/ler-estado'
import { Novidades } from '@/components/shared/novidades'
import { novidadesDaPessoa } from '@/lib/tour/novidades'
import { AvisoDeVersao } from '@/components/shared/aviso-de-versao'
import { versaoDoServidor } from '@/lib/versao/do-servidor'
import { paradasDoTour } from '@/lib/tour/paradas'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Portal da rede: de quem tem "A rede inteira" e da Admin da rede; a cliente
  // volta à home dela (A43), quem tem unidades vai à principal com o aviso
  // (J-29). A mesma trava abre cada tela do /admin (D1 da 63ª).
  const ctx = await portalDaRede()

  const admin = createAdminClient()

  // O tour do sistema: a leitura corre junto das outras (é acessória; a falha vale "concluído").
  const tourP = !ctx.suporte && !ctx.isClient && ctx.internalUserId && ctx.tenantId ? lerEstadoDoTour(ctx.internalUserId, ctx.tenantId) : Promise.resolve(null)
  const [tenant, unreadRes] = await Promise.all([
    // A rede É lida com `ler`: com o erro descartado, uma falha na consulta
    // parecia "onboarding não concluído" e mandava o admin para /setup.
    // A Admin da rede pelo cargo do BANCO (C58/C60, F70), não pela claim.
    (ctx.isNetworkAdmin && ctx.tenantId)
      ? ler(admin.from('tenants').select('onboarding_completed_at').eq('id', ctx.tenantId).maybeSingle(), 'carregar a rede')
      : Promise.resolve(null),
    ctx.internalUserId
      ? admin.from('user_notifications').select('id', { count: 'exact', head: true })
          .eq('user_id', ctx.internalUserId).eq('is_received', false)
      : Promise.resolve({ count: 0, error: null }),
  ])

  // O setup se dá por concluído quando a unidade existe (A1 da 9ª simulação):
  // criada a unidade, toda URL do /admin voltava ao "Tudo pronto!" até o
  // clique em "Acessar o painel" — quem fechava a aba no fim caía nele de
  // novo. Sem unidade ativa, o setup segue sendo o caminho.
  if (ctx.isNetworkAdmin && !tenant?.onboarding_completed_at) {
    if (!(await quantasUnidadesAtivas(ctx.tenantId!))) redirect('/setup')
  }

  // O contador do sino é acessório: falhar aqui não pode derrubar o portal
  // inteiro. A falha fica no log e o sino começa em zero (o realtime corrige).
  if (unreadRes.error) console.error('[admin/layout] contar as notificações:', unreadRes.error.message)
  const initialUnread = unreadRes.count ?? 0
  // A rede de uma unidade (D-19): a régua e o NOME da rede vão às telas do navegador (PO2).
  const umaUnidade = ctx.tenantId ? await redeTemUmaUnidade(ctx.tenantId) : false
  const nomeDaRede = ctx.tenantId ? (await getCachedRede(ctx.tenantId))?.nome ?? null : null
  // A6 da 65ª: as unidades ativas ao alcance (o "Mudar de unidade" só com outra).
  const aoAlcance = (await unidadesAtivasAoAlcance(ctx)).map(u => u.id)

  // As datas e horas da tela no fuso da rede (F62): o das unidades, se é um só.
  const fuso = await fusoDaRede(ctx.tenantId)
  // D5 da 30ª: as desativadas da rede (o endereço → o nome), para o aviso de quem abriu uma delas.
  const desativadas = ctx.tenantId
    ? Object.fromEntries((await getCachedTodasAsUnidades(ctx.tenantId)).filter(u => !u.is_active).map(u => [u.slug, u.name]))
    : {}
  // A3 da 55ª: a busca leva "salas" à aba Unidade de cada unidade ao alcance (quem não é a Admin da rede mexe ali).
  const unidadesDaBusca = ctx.tenantId && !mexeNaConfigDaRede(ctx)
    ? (await unidadesParaCriar(ctx.tenantId)).filter(u => alcancaUnidade(ctx, u.id)).map(u => ({ slug: u.slug, name: u.name }))
    : []

  // O tour do sistema (o Heitor, 14/12): as paradas saem do menu que a pessoa vê; na sessão de suporte, não abre.
  const tour = await tourP
  const paradas = tour ? paradasDoTour(
    menuDaRedeFor(ctx.permissions, ctx.plano ?? null, { atende: ctx.providesServices, comissaoDeVenda: ctx.comissaoDeVenda }, { adminDaRede: mexeNaConfigDaRede(ctx) }),
    { dashboard: '/admin/dashboard', portal: 'rede', copilot: copilotNaTela(ctx) },
  ) : []

  return (
    <UmaUnidadeProvider valor={umaUnidade} nome={nomeDaRede}>
    <FusoProvider fuso={fuso}>
    <UnidadesDesativadasProvider nomes={desativadas}>
    <UnidadesAoAlcanceProvider ids={aoAlcance}>
    <SidebarProvider>
      {/* LO-06 (A7 da 43ª): a próxima navegação desenha o menu novo quando o cargo muda. */}
      {!ctx.suporte && <MenuEmDia assinatura={assinaturaDoMenu(ctx)} />}
      {!ctx.suporte && <Suspense fallback={null}><RegistroDeUso pessoa={ctx.internalUserId} /></Suspense>}
      <AdminSidebar permissions={ctx.permissions} pessoa={{ atende: ctx.providesServices, comissaoDeVenda: ctx.comissaoDeVenda }} plano={ctx.plano ?? null} adminDaRede={mexeNaConfigDaRede(ctx)} />
      <Topbar userName={ctx.userName || 'Usuário'} userRole={ctx.role} roleLabel={ctx.roleLabel} internalUserId={ctx.internalUserId} initialUnread={initialUnread} slug={null} permissions={ctx.permissions} pessoa={{ atende: ctx.providesServices, comissaoDeVenda: ctx.comissaoDeVenda }} plano={ctx.plano ?? null} agendaPropria={vistaPessoal(ctx, 'agenda') !== null} adminDaRede={mexeNaConfigDaRede(ctx)} unidadesDaBusca={unidadesDaBusca} suporte={ctx.suporte ?? null} assinatura={await avisoDaAssinatura(ctx)} saudacaoInicial={saudacao(new Date(), fuso)} />
      <main style={{
        marginLeft:    'var(--sidebar-w)',
        marginTop:     'calc(var(--topbar-h) + env(safe-area-inset-top, 0px))',
        padding:       'var(--content-pad-y) var(--content-pad-x)',
        paddingBottom: 'calc(var(--content-pad-y) + env(safe-area-inset-bottom, 0px))',
        minHeight:     'calc(100vh - var(--topbar-h))',
        transition:    'margin-left var(--sidebar-anim) var(--sidebar-ease)',
        overflowX:     'clip',
        minWidth:      0,
      }}>
        {/* A23 da 15ª: o aviso da URL é uma faixa no topo do conteúdo, não um toast. */}
        <Suspense fallback={null}><AvisoDaUrl /></Suspense>
        {children}
      </main>
      {/* A secretária virtual, por cima de todas as telas da equipe (docs/regras/copilot.md). */}
      {copilotNaTela(ctx) && <Suspense fallback={null}><Copilot /></Suspense>}
      {/* Fora do plano, explicado a quem administra a rede (A51). */}
      {!copilotNaTela(ctx) && copilotForaDoPlanoNaTela(ctx) && (
        <CopilotForaDoPlano assinaturaHref="/admin/settings?tab=assinatura" noApp={await pedidoVemDoApp()} />
      )}
      {/* Antes do tour: ela confere o `?tour=1`, que ele tira do endereço ao abrir. */}
      {tour && <Novidades novidades={novidadesDaPessoa(paradas, tour.novidadesDesde, tour.estado)} />}
      {tour && <Tour paradas={paradas} estado={tour.estado} parada={tour.parada} />}
      <AvisoDeVersao versao={versaoDoServidor()} />
    </SidebarProvider>
    </UnidadesAoAlcanceProvider>
    </UnidadesDesativadasProvider>
    </FusoProvider>
    </UmaUnidadeProvider>
  )
}
