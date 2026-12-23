import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { idOu404 } from '@/lib/id-da-rota'
import { assertPermission, assertRecurso, can } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { adminsAtivasDaRede } from '@/lib/equipe/quem-desfaz'
import { catalogoDoPublico, listarPublicos, nomesDasRegras } from '@/lib/publicos/ler'
import { EditorDePublico } from '@/components/admin/publicos/editor'
import { RegrasPorExtenso } from '@/components/admin/publicos/regras-por-extenso'
import { ContagemAoVivo } from '@/components/admin/publicos/contagem-ao-vivo'
import { AvisoDaConfigDaRede } from '@/components/shared/aviso-da-config-da-rede'
import { fraseDoPublico } from '@/lib/publicos/frase'

export const dynamic = 'force-dynamic'

export default async function PublicoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(id)
  const ctx = await portalDaRede()
  assertRecurso(ctx, 'campanhas')
  assertPermission(ctx, 'marketing', 'VIEW')
  const tenantId = ctx.tenantId!

  const [todos, catalogo] = await Promise.all([listarPublicos(tenantId), catalogoDoPublico()])
  const p = todos.find(x => x.id === id)
  if (!p) notFound()
  const nomes = await nomesDasRegras(tenantId, p.regras)
  const publico = { juncao: p.juncao, regras: p.regras }
  const mexe = can(ctx, 'marketing', 'MANAGE') && mexeNaConfigDaRede(ctx)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <Link href="/admin/notificacoes/publicos" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)', fontWeight: 600, textDecoration: 'none', marginBottom: 12 }}>
          <ChevronLeft size={14} /> Públicos
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)', letterSpacing: 'var(--tracking-tight)', color: 'var(--text)' }}>{p.nome}</h1>
          {p.arquivado_em && <span className="chip chip-muted">Arquivado</span>}
        </div>
      </div>

      {mexe ? (
        <EditorDePublico catalogo={catalogo} opcoes={nomes} publico={{ id: p.id, nome: p.nome, arquivado: p.arquivado_em !== null, ...publico }} emUso={p.campanhas.length > 0} />
      ) : (
        <>
          <AvisoDaConfigDaRede quemMuda={await adminsAtivasDaRede(tenantId)} />
          <div className="card" style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start' }}>
            <RegrasPorExtenso frases={fraseDoPublico(publico, catalogo, nomes)} juncao={p.juncao} />
            <ContagemAoVivo publico={publico} />
          </div>
        </>
      )}

      {p.campanhas.length > 0 && (
        <div className="card" data-campanhas-do-publico style={{ padding: '18px 22px', maxWidth: 860 }}>
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>Campanhas que usam</h2>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {p.campanhas.map(c => (
              <li key={c.id}>
                <Link href={`/admin/notificacoes/${c.id}`} style={{ fontSize: 'var(--text-base-sz)', fontWeight: 600, color: 'var(--brand)', textDecoration: 'none' }}>{c.name}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
