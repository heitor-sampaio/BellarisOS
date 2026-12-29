import { unidadesParaCriar } from '@/lib/unidades/da-tela'
import { vistaPessoal, unidadesDoContexto } from '@/lib/auth'
import { abrirPortalDaUnidade, sairDoEndereco } from '@/lib/abrangencia-do-portal'
import { saidaDoEndereco } from '@/lib/unidades/desativada-no-endereco'
import { redeTemUmaUnidade } from '@/lib/unidades/uma-so'
import { UmaUnidadeProvider } from '@/components/shared/uma-unidade'
import { UnidadesAoAlcanceProvider } from '@/components/shared/unidades-ao-alcance'
import { unidadesAtivasAoAlcance } from '@/lib/unidades/ao-alcance'
import { createAdminClient } from '@/lib/supabase/admin'
import { BranchSidebar } from '@/components/branch/sidebar'
import { Topbar } from '@/components/shared/topbar'
import { avisoDaAssinatura } from '@/lib/redes/aviso'
import { SidebarProvider } from '@/components/shared/sidebar-context'
import { Suspense } from 'react'
import { Copilot } from '@/components/copilot/copilot'
import { CopilotForaDoPlano } from '@/components/copilot/copilot-fora-do-plano'
import { pedidoVemDoApp } from '@/lib/app-nativo/pedido-do-app'
import { copilotNaTela, copilotForaDoPlanoNaTela } from '@/lib/copilot/disponivel'
import { getCachedRede } from '@/lib/cached-queries'
import { AvisoDaUrl, UnidadesDesativadasProvider } from '@/components/shared/aviso-da-url'
import { RegistroDeUso } from '@/components/shared/registro-de-uso'
import { saudacao } from '@/lib/saudacao'
import { menuDaUnidadeFor } from '@/lib/menu'
import { Tour } from '@/components/shared/tour/tour'
import { lerEstadoDoTour } from '@/lib/tour/ler-estado'
import { Novidades } from '@/components/shared/novidades'
import { novidadesDaPessoa } from '@/lib/tour/novidades'
import { AvisoDeVersao } from '@/components/shared/aviso-de-versao'
import { versaoDoServidor } from '@/lib/versao/do-servidor'
import { paradasDoTour } from '@/lib/tour/paradas'
import { FusoProvider } from '@/components/shared/fuso'
import { fusoDaUnidade } from '@/lib/unidades/fuso-da-unidade'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { MenuEmDia } from '@/components/shared/menu-em-dia'
import { assinaturaDoMenu } from '@/lib/sessao/assinatura-do-menu'

export default async function BranchLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  // A abrangência mora em `abrirPortalDaUnidade` (D1 da 63ª), a mesma trava
  // que abre cada tela da unidade: o endereço reservado é 404; a cliente só
  // abre unidade ATIVA da rede da ficha (H5, 2026-11-02: "A cliente é da
  // clínica, pode agendar em qualquer unidade da clínica"), e a tela da equipe
  // aberta por ela leva ao portal dela; a equipe só abre as unidades DELA
  // (EQ1a/PO1), e fora delas, ou na desativada, vale a saída do endereço
  // (J-29, D5 da 30ª).
  const portal = await abrirPortalDaUnidade(slug)
  if (portal.tipo === 'fora') sairDoEndereco(saidaDoEndereco({ slug, todas: portal.todas, unidades: unidadesDoContexto(portal.ctx) }))
  // O app da cliente no fuso da unidade do endereço (F62).
  if (portal.tipo === 'cliente') return <FusoProvider fuso={await fusoDaUnidade(portal.tenantId, portal.unidadeId)}>{children}<AvisoDeVersao versao={versaoDoServidor()} /></FusoProvider>
  const { ctx, unidade: branch, todas: todasAsUnidades } = portal
  // As desativadas da rede (o endereço → o nome): a faixa do aviso diz qual foi.
  const desativadas = Object.fromEntries(todasAsUnidades.filter(u => !u.is_active).map(u => [u.slug, u.name]))

  // As unidades para trocar (quem é da REDE, a abrangência — C60, F70: era o
  // nome do cargo, e a sócia da rede com outro cargo não trocava de unidade)
  // + não-lidas em paralelo. Nome e permissões já vêm no ctx.
  const daRede = ctx.branchId === null
  // A pessoa de VÁRIAS unidades (PO1): o seletor "Unidade: X ▾" do topo, só
  // com as dela que estão ativas (trocar é ENTRAR no portal da outra).
  const minhas = unidadesDoContexto(ctx)
  // O tour do sistema: a leitura corre junto das outras (é acessória; a falha vale "concluído").
  const tourP = !ctx.suporte && !ctx.isClient && ctx.internalUserId && ctx.tenantId ? lerEstadoDoTour(ctx.internalUserId, ctx.tenantId) : Promise.resolve(null)
  const [allBranches, unreadRes, unidadesDoSeletor] = await Promise.all([
    daRede
      // Trocar de unidade é ENTRAR no portal dela: só as ativas (lib/unidades/da-tela).
      ? unidadesParaCriar(ctx.tenantId!).then(us => us.map(({ name, slug }) => ({ name, slug })))
      : Promise.resolve([]),
    ctx.internalUserId
      ? createAdminClient()
          .from('user_notifications')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', ctx.internalUserId)
          .eq('is_received', false)
      : Promise.resolve({ count: 0, error: null }),
    minhas && minhas.length > 1
      ? unidadesParaCriar(ctx.tenantId!).then(us => us.filter(u => minhas.includes(u.id)).map(({ name, slug }) => ({ name, slug })))
      : Promise.resolve([]),
  ])

  const permissions   = ctx.permissions
  // O contador do sino é acessório: a falha fica no log e ele começa em zero.
  if (unreadRes.error) console.error('[slug/layout] contar as notificações:', unreadRes.error.message)
  const initialUnread = unreadRes.count ?? 0
  // A rede de uma unidade (D-19): a régua e o NOME da rede vão às telas do navegador (PO2).
  const umaUnidade = ctx.tenantId ? await redeTemUmaUnidade(ctx.tenantId) : true
  const nomeDaRede = ctx.tenantId ? (await getCachedRede(ctx.tenantId))?.nome ?? null : null
  // A6 da 65ª: as unidades ativas ao alcance dela (o "Mudar de unidade" só com outra).
  const aoAlcance = (await unidadesAtivasAoAlcance(ctx)).map(u => u.id)

  // As datas e horas da tela no fuso da unidade (F62).
  const fuso = await fusoDaUnidade(ctx.tenantId, branch.id)

  // O tour do sistema (o Heitor, 14/12): as paradas saem do menu que a pessoa vê; na sessão de suporte, não abre.
  const tour = await tourP
  const paradas = tour ? paradasDoTour(
    menuDaUnidadeFor(permissions, ctx.plano ?? null, { atende: ctx.providesServices, comissaoDeVenda: ctx.comissaoDeVenda }, { base: `/${branch.slug}`, daRede, adminDaRede: mexeNaConfigDaRede(ctx) }),
    { dashboard: `/${branch.slug}/dashboard`, portal: 'unidade', copilot: copilotNaTela(ctx) },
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
      <BranchSidebar
        slug={branch.slug}
        branchName={branch.name}
        permissions={permissions}
        pessoa={{ atende: ctx.providesServices, comissaoDeVenda: ctx.comissaoDeVenda }}
        plano={ctx.plano ?? null}
        isNetworkAdmin={daRede}
        adminDaRede={mexeNaConfigDaRede(ctx)}
        allBranches={allBranches}
        umaUnidade={umaUnidade}
      />
      <Topbar userName={ctx.userName || 'Usuário'} userRole={ctx.role} roleLabel={ctx.roleLabel} internalUserId={ctx.internalUserId} initialUnread={initialUnread} slug={branch.slug} permissions={permissions} pessoa={{ atende: ctx.providesServices, comissaoDeVenda: ctx.comissaoDeVenda }} plano={ctx.plano ?? null} agendaPropria={vistaPessoal(ctx, 'agenda') !== null} daRede={ctx.branchId === null} adminDaRede={mexeNaConfigDaRede(ctx)}
        unidade={unidadesDoSeletor.length > 1 ? { atual: { slug: branch.slug, name: branch.name }, unidades: unidadesDoSeletor } : null}
        suporte={ctx.suporte ?? null} assinatura={await avisoDaAssinatura(ctx)} saudacaoInicial={saudacao(new Date(), fuso)} />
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
