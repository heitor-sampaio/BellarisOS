import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { getTenantContext } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { ClientPortalNav } from '@/components/client-portal/client-nav'
import { NotificationBell } from '@/components/client-portal/notification-bell'
import { CapacitorNavFix } from '@/components/client-portal/capacitor-nav-fix'
import Link from 'next/link'
import { ChevronsUpDown } from 'lucide-react'
import { getCachedFichasDoLogin } from '@/lib/cached-queries'
import { registrarEntradaNoPortal } from '@/lib/clientes/destino'
import { ROTA_DO_SELETOR } from '@/lib/clientes/entrada'
import { bonusDePrimeiroAcesso } from '@/lib/fidelidade/bonus'
import { registrarUso } from '@/lib/uso/registrar'
import { nomeDaRedeDoPortal } from '@/lib/clientes/nome-da-rede'
import { RedeDoPortal } from '@/components/client-portal/rede-do-portal'

export default async function ClientPortalLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const ctx = await getTenantContext()

  if (!ctx.isClient) redirect(`/${slug}/dashboard`)

  const admin = createAdminClient()
  // O slug NÃO é único entre redes: a unidade é procurada dentro da rede da
  // ficha do cliente. Só pelo slug, com duas redes usando o mesmo, o
  // `.single()` falhava e o erro era descartado.
  const [cliente, unread, fichas] = await Promise.all([
    ler(admin.from('clients').select('tenant_id, app_account_created_at').eq('id', ctx.clientId!).maybeSingle(), 'buscar o cliente'),
    admin
      .from('client_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('client_id', ctx.clientId!)
      .eq('is_received', false),
    getCachedFichasDoLogin(ctx.userId),
  ])
  // Cliente de mais de uma clínica: o nome da unidade no topo leva ao seletor.
  const variasRedes = fichas.filter(f => f.slug).length > 1
  // O primeiro acesso é POR CLÍNICA: o login marca o da ficha do token, e cada
  // outra clínica dela, na primeira vez que ela abre o portal de lá. O banco
  // decide (uma vez por ficha); o bônus é acessório e nunca lança.
  if (cliente && !cliente.app_account_created_at) await bonusDePrimeiroAcesso(ctx.clientId!)
  const branch = cliente
    ? await ler(admin.from('branches').select('id, name').eq('slug', slug).eq('tenant_id', cliente.tenant_id as string).maybeSingle(), 'buscar a unidade')
    : null
  // A "última clínica usada" do próximo login (lib/clientes/entrada.ts), e a
  // unidade do ENDEREÇO, por onde ele entra (auditoria das regras, 18/11: nunca
  // a unidade de cadastro).
  await registrarEntradaNoPortal(ctx.clientId!, { unidadeId: (branch as { id: string } | null)?.id ?? null })

  // O portal em uso, pela rede: nunca diz qual cliente.
  if (cliente) after(() => registrarUso(cliente.tenant_id as string, null, 'portal'))

  const branchName = (branch as { name: string } | null)?.name ?? 'BellarisOS'
  // O nome da rede nas frases do portal (CA1: o NOME da rede no lugar de "clínica").
  const nomeDaRede = await nomeDaRedeDoPortal(slug)
  // O contador do sino é acessório: a falha fica no log e ele começa em zero.
  if (unread.error) console.error('[cliente/layout] contar as notificações:', unread.error.message)
  const initialUnread = unread.count ?? 0

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg-app)' }}>
      {/* -- Topbar mínima ---------------------------------------- */}
      {/* Header cresce para cobrir a status bar (edge-to-edge).
          O inner div de 52px mantém o conteúdo verticalmente centrado
          abaixo da safe area, sem depender de align-items no wrapper. */}
      <header style={{
        position:    'sticky',
        top:         0,
        zIndex:      50,
        background:  'var(--surface)',
        borderBottom: '1px solid var(--hairline)',
        paddingTop:  'env(safe-area-inset-top, 0px)',
      }}>
        <div style={{
          height:         52,
          display:        'flex',
          alignItems:     'center',
          justifyContent: 'space-between',
          paddingLeft:    '20px',
          paddingRight:   '20px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 0, minWidth: 0 }}>
            <span style={{ fontSize: 'var(--text-card-title)', color: 'var(--brand)', fontWeight: 800, marginRight: 8, lineHeight: 1 }}>✦</span>
            {variasRedes ? (
              <Link href={ROTA_DO_SELETOR} aria-label="Trocar de rede" title="Trocar de rede" className="portal-trocar-rede">
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{branchName}</span>
                <ChevronsUpDown size={16} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
              </Link>
            ) : (
              <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.01em' }}>
                {branchName}
              </span>
            )}
          </div>
          <NotificationBell initialUnread={initialUnread} clientId={ctx.clientId!} />
        </div>
      </header>

      {/* -- Conteúdo ---------------------------------------------- */}
      <main style={{
        maxWidth:      640,
        margin:        '0 auto',
        padding:       '20px 16px',
        paddingBottom: 'calc(76px + env(safe-area-inset-bottom, 0px))',
        minHeight:     'calc(100dvh - 52px)',
      }}>
        <RedeDoPortal nome={nomeDaRede}>{children}</RedeDoPortal>
      </main>

      {/* -- Bottom nav -------------------------------------------- */}
      <ClientPortalNav slug={slug} />
      <CapacitorNavFix />
    </div>
  )
}
