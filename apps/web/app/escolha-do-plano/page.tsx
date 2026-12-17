import { redirect } from 'next/navigation'
import { lerClaims, marcaDaPlataforma } from '@/lib/plataforma/contexto'
import { getCachedMember, getCachedRede } from '@/lib/cached-queries'
import { logoutAction } from '@/actions/auth'
import { sessaoDeSuporteAtual } from '@/lib/suporte/requisicao'
import { ativosEExcedente } from '@/lib/planos/aplicar-escolha'
import { temExcedente } from '@/lib/planos/escolha-do-plano'
import { EscolhaDoPlano } from '@/components/admin/escolha-do-plano'

/**
 * O plano que vale tem menos unidades, membros ou números do que a rede usa
 * (a troca feita pelo sistema, o fim do teste com plano menor): a equipe
 * inteira fica parada até a escolha (R122-1, o Heitor, 17/12). O portão do
 * `buildContext` manda todo mundo da equipe para cá. A Admin da rede (o cargo
 * de sistema gravado, fora da sessão de suporte) escolhe o que fica; o resto
 * da equipe vê o aviso.
 *
 * Fora dos layouts das redes, e sem `getTenantContext` para quem não escolhe
 * (que mandaria de volta para cá): lê a pessoa pelos claims, como a
 * `/conta-suspensa`. Rede que já cabe no plano sai daqui sozinha.
 */
export const dynamic = 'force-dynamic'

export default async function EscolhaDoPlanoPage() {
  const claims = await lerClaims()
  if (!claims) redirect('/login')
  if (marcaDaPlataforma(claims)) redirect('/login?acesso=plataforma')
  const meta = (claims.app_metadata ?? {}) as { tenant_id?: string | null }
  const tenantId = meta.tenant_id ?? null
  if (!tenantId) redirect('/auth/redirect')

  const rede = await getCachedRede(tenantId)
  if (!rede) redirect('/auth/redirect')
  // Conferido de novo, sem o cache. Quem muda o que conta (a escolha, o sistema) expira a
  // situação da rede, e o portão libera na próxima tela.
  const { excede, ativos } = await ativosEExcedente(tenantId)
  if (!temExcedente(excede)) redirect('/auth/redirect')

  const membro = await getCachedMember(claims.sub)
  const escolhe = !!membro?.isActive && membro.ehAdminDaRede && !(await sessaoDeSuporteAtual())

  return (
    <main className="suporte-centro" style={{ minHeight: '100dvh', background: 'var(--bg-app)', padding: 'var(--content-pad-x)' }}>
      <div className="card suporte-cartao-estreito">
        <p className="overline">{rede.nome}</p>
        <h1 className="suporte-titulo">{escolhe ? 'Escolha o que fica no plano' : 'O plano da rede mudou'}</h1>
        {escolhe ? (
          <EscolhaDoPlano excede={excede} ativos={ativos} eu={membro!.id} />
        ) : (
          <p className="suporte-texto">A Admin da rede precisa escolher o que fica no plano.</p>
        )}
        <form action={logoutAction}>
          <button type="submit" className="btn-ghost">Sair</button>
        </form>
      </div>
    </main>
  )
}
