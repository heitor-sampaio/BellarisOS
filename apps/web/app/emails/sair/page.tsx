import type { Metadata } from 'next'
import { MolduraDaVerificacao } from '@/app/verificar/moldura'
import { ler } from '@/lib/db'
import { lerTokenDeSaida } from '@/lib/emails-do-teste/saida'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'E-mails do teste', robots: { index: false } }

/** Pública (`lib/supabase/middleware.ts`): quem recebeu o e-mail pode não estar logado. */
export default async function SairDosEmailsPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams
  const authId = lerTokenDeSaida(t)
  const saiu = !!authId && !!await ler(createAdminClient().from('platform_emails_saidas')
    .select('auth_id').eq('auth_id', authId).maybeSingle(), 'ler a saída dos e-mails')
  return (
    <MolduraDaVerificacao marca={null}>
      <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start' }}>
        <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)', letterSpacing: 'var(--tracking-tight)', color: 'var(--text)' }}>
          {!authId ? 'Este link não vale' : saiu ? 'Pronto, você saiu da lista' : 'Parar de receber os e-mails do teste?'}
        </h1>
        <p style={{ color: 'var(--text-muted)' }}>
          {!authId ? 'Abra de novo pelo e-mail que você recebeu.' : 'Os e-mails de acesso, como a troca de senha, continuam.'}
        </p>
        {authId && !saiu && (
          <form method="post" action={`/api/emails/sair?t=${encodeURIComponent(t!)}`}>
            <button type="submit" className="btn-primary">Parar de receber</button>
          </form>
        )}
      </div>
    </MolduraDaVerificacao>
  )
}
