import type { Metadata } from 'next'
import Link from 'next/link'

/**
 * Excluir a conta: a página PÚBLICA (o Heitor, 2026-12-03, "precisamos
 * adicionar a exclusão de conta"; a Google Play exige uma URL pública que diga
 * como excluir a conta e o que acontece com os dados).
 *
 * Pública pela lista do proxy (`PUBLICAS`, lib/supabase/middleware.ts). A
 * exclusão em si é dentro do app, com a senha (`excluirMinhaConta`): aqui se
 * explica o que se apaga e o que fica (R85, a cliente; R86, a equipe), e se
 * leva ao login. Quem acabou de excluir chega com `?feito=1`.
 */

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Excluir sua conta — BellarisOS',
  description: 'Como excluir a sua conta do BellarisOS, o que se apaga e o que fica guardado por lei.',
}

export default async function ExcluirConta({ searchParams }: { searchParams: Promise<{ feito?: string }> }) {
  const { feito } = await searchParams
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-app)' }}>
      <header style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
        <div style={{
          maxWidth: 760, margin: '0 auto', padding: '0 24px', height: 64,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <Link href="/" style={{
            fontSize: 20, fontWeight: 'var(--weight-extrabold)', color: 'var(--brand)',
            letterSpacing: 'var(--tracking-tight)', textDecoration: 'none',
          }}>
            BellarisOS ✦
          </Link>
          {feito !== '1' && (
            <Link href="/login" style={{
              fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-semibold)',
              color: 'var(--text-muted)', textDecoration: 'none',
            }}>
              Entrar
            </Link>
          )}
        </div>
      </header>

      <main style={{ maxWidth: 760, margin: '0 auto', padding: '40px 24px 80px' }}>
        <h1 style={{
          fontSize: 'clamp(1.75rem, 4vw, 2.5rem)', fontWeight: 'var(--weight-extrabold)',
          letterSpacing: 'var(--tracking-tight)', color: 'var(--text)', lineHeight: 1.15, marginBottom: 24,
        }}>
          Excluir sua conta
        </h1>

        {feito === '1' && (
          <div className="card" role="status" data-conta-excluida style={{ marginBottom: 32 }}>
            <p style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)', marginBottom: 6 }}>
              Sua conta foi excluída.
            </p>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
              O seu login não existe mais. O que ficou guardado, e por quê, está logo abaixo.
            </p>
          </div>
        )}

        <Secao titulo="Como excluir">
          <P>
            A conta se exclui de dentro do app (ou do navegador), com a sua senha. Entre com
            o seu e-mail e senha e:
          </P>
          <Lista itens={[
            <><B>Se você é cliente de uma rede:</B> Perfil → Excluir minha conta.</>,
            <><B>Se você trabalha numa rede:</B> Trocar senha → Excluir minha conta.</>,
          ]} />
          <P>O sistema pede a senha de novo e exclui na hora. Não dá para desfazer.</P>
          {feito !== '1' && (
            <Link href="/login" className="btn-primary" style={{ display: 'inline-flex', marginTop: 4 }}>
              Entrar para excluir
            </Link>
          )}
        </Secao>

        <Secao titulo="O que se apaga">
          <Lista itens={[
            <>O seu <B>login</B> (e-mail e senha): o acesso ao app acaba em todas as redes.</>,
            <>Os <B>aparelhos</B> registrados na sua conta param de receber avisos.</>,
          ]} />
        </Secao>

        <Secao titulo="O que fica, e por quê">
          <P><B>Se você é cliente:</B></P>
          <Lista itens={[
            <>A sua <B>ficha fica com cada rede</B> que atende você. O prontuário tem guarda
              obrigatória de <B>20 anos</B> desde o último registro, e o registro financeiro, de{' '}
              <B>5 anos</B> (LGPD, art. 16, I).</>,
            <>Cada rede recebe o seu <B>pedido de eliminação dos dados</B>, confere o que pode ser
              apagado e responde a você pelo contato dela.</>,
            <>Se uma rede der o acesso ao app de novo, nasce um login novo.</>,
          ]} />
          <P><B>Se você trabalha numa rede:</B></P>
          <Lista itens={[
            <>Você fica desativada(o) na rede, e o seu nome continua no que você fez: agenda,
              atendimentos, comissões e o registro de auditoria.</>,
            <>Os agendamentos e as oportunidades que estavam com você são repassados pela rede.</>,
            <>A única Admin ativa de uma rede não exclui a conta. Para encerrar a rede, fale com o
              BellarisOS pela Ajuda, dentro do sistema.</>,
          ]} />
        </Secao>

        <Secao titulo="Sem acesso à conta">
          <P>
            Esqueceu a senha? Peça um link novo em Entrar → Esqueci a senha. Se não conseguir
            entrar, a cliente fala com a rede que a atende, e quem trabalha numa rede fala com o
            encarregado, no contato da <Link href="/privacidade" style={{ color: 'var(--brand)', fontWeight: 'var(--weight-semibold)' }}>Política de Privacidade</Link>.
          </P>
        </Secao>
      </main>

      <footer style={{ borderTop: '1px solid var(--border)', padding: 24, textAlign: 'center' }}>
        <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
          © 2026 BellarisOS · <Link href="/privacidade" style={{ color: 'var(--text-faint)' }}>Privacidade</Link>
        </p>
      </footer>
    </div>
  )
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 36 }}>
      <h2 style={{
        fontSize: 'var(--text-name)', fontWeight: 'var(--weight-extrabold)',
        letterSpacing: 'var(--tracking-tight)', color: 'var(--text)', marginBottom: 12,
      }}>
        {titulo}
      </h2>
      {children}
    </section>
  )
}

function P({ children }: { children: React.ReactNode }) {
  return (
    <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-soft)', lineHeight: 'var(--leading-normal)', marginBottom: 12 }}>
      {children}
    </p>
  )
}

function B({ children }: { children: React.ReactNode }) {
  return <strong style={{ fontWeight: 'var(--weight-bold)', color: 'var(--text)' }}>{children}</strong>
}

function Lista({ itens }: { itens: React.ReactNode[] }) {
  return (
    <ul style={{ margin: '0 0 12px', paddingLeft: 0, listStyle: 'none' }}>
      {itens.map((item, i) => (
        <li key={i} style={{
          display: 'flex', gap: 10, alignItems: 'flex-start',
          fontSize: 'var(--text-base-sz)', color: 'var(--text-soft)',
          lineHeight: 'var(--leading-normal)', marginBottom: 10,
        }}>
          <span aria-hidden style={{ flexShrink: 0, width: 5, height: 5, borderRadius: '50%', background: 'var(--brand)', marginTop: 9 }} />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}
