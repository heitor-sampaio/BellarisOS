'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { iniciaisDoNome } from '@estetica-os/utils'
import { saudacao, primeiroNome } from '@/lib/saudacao'
import { Menu, X } from 'lucide-react'
import { useSidebar } from '@/components/shared/sidebar-context'
import { useRouter } from 'next/navigation'
import { savePushToken } from '@/actions/push-subscriptions'
import { ligarPushDaEquipe } from '@/lib/app-nativo/push-da-equipe'
import { StaffNotificationBell } from '@/components/shared/staff-notification-bell'
import { BuscaUniversal } from '@/components/shared/busca-universal'
import { BannerDoSuporte } from '@/components/shared/banner-do-suporte'
import { Ajuda } from '@/components/shared/ajuda'
import { AvisoDaAssinatura } from '@/components/shared/aviso-da-assinatura'
import type { AvisoDaAssinatura as AvisoDaAssinaturaDados } from '@/lib/redes/aviso'
import type { ResolvedPermissions, SuporteNoContexto } from '@estetica-os/types'
import type { DaPessoa } from '@/lib/menu'
import { useUmaUnidade } from '@/components/shared/uma-unidade'
import { useFuso } from '@/components/shared/fuso'
import { rotuloDoCargo } from '@/lib/unidades/vocabulario'
import { SeletorDeUnidade } from '@/components/shared/seletor-de-unidade'

interface TopbarProps {
  userName:       string
  userRole:       string
  roleLabel?:     string
  internalUserId: string | null
  initialUnread:  number
  /** Slug do portal da unidade; nulo no portal da rede. A busca o usa. */
  slug:           string | null
  /** O que o cargo abre: decide as páginas que a busca oferece. */
  permissions:    ResolvedPermissions
  /** O escopo de cada módulo (o Fechamento do dia pede o financeiro de todos). */
  pessoa?:        DaPessoa
  /** O plano da rede (`ctx.plano`): a busca não oferece página de funcionalidade fora dele. */
  plano?:         { funcionalidades: readonly string[] } | null
  /** A agenda do cargo é "só a própria": a busca não oferece os atalhos de agendar. */
  agendaPropria?: boolean
  /** Quem está é da REDE (`ctx.branchId === null`): a busca, no portal da unidade, acha também o que é só da rede (A18 da 8ª). */
  daRede?:        boolean
  /** A Admin da rede (`mexeNaConfigDaRede`): a busca acha a configuração que só ela abre (CRM-05, 18/11). */
  adminDaRede?:   boolean
  /** Portal da rede: as unidades ativas ao alcance — a busca leva "salas" à aba Unidade de cada uma (A3 da 55ª). */
  unidadesDaBusca?: readonly { slug: string; name: string }[]
  /**
   * A pessoa de VÁRIAS unidades (PO1, 2026-11-14): a unidade em que está e as
   * dela, para o "Unidade: X ▾". Nulo para quem tem uma só ou a rede inteira.
   */
  unidade?:       { atual: { slug: string; name: string }; unidades: { slug: string; name: string }[] } | null
  /** A sessão é do suporte da plataforma: mostra o aviso fixo com o "Sair". */
  suporte?:       SuporteNoContexto | null
  /** Teste acabando ou pagamento em atraso — só para quem administra a rede. */
  assinatura?:    AvisoDaAssinaturaDados | null
  /**
   * A saudação que o SERVIDOR calculou (`saudacao()` no layout): é ela que
   * a hidratação usa, e o navegador troca pela dele logo depois (D18 da 9ª).
   */
  saudacaoInicial?: ReturnType<typeof saudacao>
}

/**
 * A saudação pela hora, sem erro de hidratação (D18 da 9ª simulação,
 * 2026-11-07): o servidor e o navegador a calculavam cada um, e na virada das
 * faixas (00:00, 05:00, 12:00, 18:00 — ou com o relógio do aparelho adiantado)
 * os dois textos diferiam — o React #418 ao recarregar o Estoque, "Boa noite"
 * virando "Olá". A hidratação usa a do servidor (`saudacaoInicial`), e o
 * navegador passa à dele em seguida e a cada minuto.
 */
function assinarOMinuto(avisar: () => void): () => void {
  const t = setInterval(avisar, 60_000)
  return () => clearInterval(t)
}

const ROLE_LABELS: Record<string, string> = {
  NETWORK_ADMIN:     'Admin da rede',
  BRANCH_ADMIN:      'Gerente',
  RECEPTIONIST:      'Recepcionista',
  PROFESSIONAL:      'Profissional',
  FINANCIAL:         'Financeiro',
  MARKETING:         'Marketing',
  COMERCIAL:         'Comercial',
  GERENTE_COMERCIAL: 'Gerente comercial',
}

export function Topbar({ userName, userRole, roleLabel, internalUserId, initialUnread, slug, permissions, pessoa, plano = null, suporte = null, assinatura = null, agendaPropria = false, daRede = false, adminDaRede = false, unidadesDaBusca, unidade = null, saudacaoInicial }: TopbarProps) {
  // "Dra. Lívia", não "Dra."; e a saudação pela hora (era "Bom dia" sempre).
  const firstName  = primeiroNome(userName)
  const fuso       = useFuso()
  const ola        = useSyncExternalStore(assinarOMinuto, () => saudacao(new Date(), fuso), () => saudacaoInicial ?? saudacao(new Date(), fuso))
  const { toggle, isOpen } = useSidebar()
  const umaUnidade = useUmaUnidade()
  const router     = useRouter()

  // No app Android: registra o aparelho e abre a tela do aviso tocado
  // (lib/app-nativo/push-da-equipe). No navegador, nada.
  useEffect(() => {
    let cancelado = false
    let limpar: (() => Promise<void>) | undefined
    import('@capacitor/core').then(async ({ Capacitor }) => {
      if (cancelado || !Capacitor.isNativePlatform()) return
      const { PushNotifications } = await import('@capacitor/push-notifications')
      const desligar = await ligarPushDaEquipe({
        push:        PushNotifications,
        salvarToken: (token) => savePushToken({ token, platform: Capacitor.getPlatform() === 'ios' ? 'ios' : 'android' }),
        abrir:       (caminho) => router.push(caminho),
      })
      if (cancelado) void desligar()
      else limpar = desligar
    }).catch(() => { /* fora do Capacitor */ })
    return () => { cancelado = true; void limpar?.() }
  }, [router])

  return (
    <header style={{
      position:        'fixed',
      top:             'env(safe-area-inset-top, 0px)',
      left:            'var(--sidebar-w)',
      right:           0,
      height:          'var(--topbar-h)',
      background:      'var(--surface)',
      borderBottom:    '1px solid var(--border)',
      display:         'flex',
      alignItems:      'center',
      justifyContent:  'space-between',
      gap:             16,
      padding:         '0 var(--content-pad-x)',
      zIndex:          40,
      transition:      'left var(--sidebar-anim) var(--sidebar-ease)',
    }}>
      {/* Hamburger — visível apenas em mobile (< 1024px). A1 da 39ª: o menu
          aberto desce embaixo da topbar, e este botão o fecha. */}
      <button
        type="button"
        className="btn-ghost show-mobile"
        onClick={toggle}
        aria-label={isOpen ? 'Fechar menu' : 'Abrir menu'}
        aria-expanded={isOpen}
        style={{ padding: 8, marginLeft: -8 }}
      >
        {isOpen ? <X size={20} /> : <Menu size={20} />}
      </button>

      {/* PO1: "Unidade: X ▾" para quem tem várias — troca para a mesma tela na outra. */}
      {unidade && <SeletorDeUnidade atual={unidade.atual} unidades={unidade.unidades} />}

      {/* No modo suporte, o aviso toma o lugar da saudação — e não some */}
      {suporte && <BannerDoSuporte suporte={suporte} />}

      {/* Saudação — cede o lugar à busca quando a topbar aperta (< 1280px) */}
      {!suporte && assinatura && <AvisoDaAssinatura aviso={assinatura} rotaDaAba="/admin/settings?tab=assinatura" />}
      {!suporte && !assinatura && <p className="topbar-saudacao" style={{
        fontSize:   'var(--text-sm-sz)',
        color:      'var(--text-muted)',
        fontWeight: 'var(--weight-semibold)',
      }}>
        {ola}, {firstName} ✦
      </p>}

      {/* Busca universal — no celular vira a lupa do bloco da direita */}
      <BuscaUniversal slug={slug} permissions={permissions} pessoa={pessoa} plano={plano} agendaPropria={agendaPropria} daRede={daRede} adminDaRede={adminDaRede} unidades={unidadesDaBusca} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {/* Ajuda: chamado com o suporte. No modo suporte quem está aqui é o atendente */}
        {internalUserId && !suporte && <Ajuda />}
        {internalUserId && (
          <StaffNotificationBell internalUserId={internalUserId} initialUnread={initialUnread} comAjuda={!suporte} />
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width:          34,
            height:         34,
            borderRadius:   'var(--radius-full)',
            background:     'var(--brand-soft)',
            display:        'flex',
            alignItems:     'center',
            justifyContent: 'center',
            color:          'var(--brand)',
            fontWeight:     'var(--weight-extrabold)',
            fontSize:       'var(--text-xs-sz)',
            flexShrink:     0,
          }}>
            {iniciaisDoNome(userName, 1)}
          </div>
          {/* Nome + cargo — oculto em mobile */}
          <div className="hide-mobile">
            <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)' }}>
              {firstName}
            </p>
            <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>
              {rotuloDoCargo(roleLabel || ROLE_LABELS[userRole] || userRole, umaUnidade)}
            </p>
          </div>
        </div>
      </div>
    </header>
  )
}
