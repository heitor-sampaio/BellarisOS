import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { assertPermission, assertRecurso, can } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { catalogoDoPublico, opcoesDoPublico } from '@/lib/publicos/ler'
import { EditorDePublico } from '@/components/admin/publicos/editor'

export const dynamic = 'force-dynamic'

export default async function NovoPublicoPage() {
  const ctx = await portalDaRede()
  assertRecurso(ctx, 'campanhas')
  assertPermission(ctx, 'marketing', 'VIEW')
  // O público é da rede toda: só a Admin da rede cria. Quem não é volta à lista, que diz por quê.
  if (!can(ctx, 'marketing', 'MANAGE') || !mexeNaConfigDaRede(ctx)) redirect('/admin/notificacoes/publicos')
  const [catalogo, opcoes] = await Promise.all([catalogoDoPublico(), opcoesDoPublico(ctx.tenantId!)])

  return (
    <div>
      <Link href="/admin/notificacoes/publicos" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)', fontWeight: 600, textDecoration: 'none', marginBottom: 12 }}>
        <ChevronLeft size={14} /> Públicos
      </Link>
      <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)', letterSpacing: 'var(--tracking-tight)', color: 'var(--text)', marginBottom: 24 }}>
        Novo público
      </h1>
      <EditorDePublico catalogo={catalogo} opcoes={opcoes} />
    </div>
  )
}
