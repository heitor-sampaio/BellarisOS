import { redirect } from 'next/navigation'
import Link from 'next/link'
import { lerClaims, marcaDaPlataforma } from '@/lib/plataforma/contexto'
import { getCachedMember, getCachedRede, getCachedRedeDoCliente } from '@/lib/cached-queries'
import { motivoDoBloqueio } from '@/lib/redes/situacao'
import { lerAssinatura, faturaEmAberto } from '@/lib/redes/assinatura'
import { reaisDe } from '@/lib/redes/valor'
import { logoutAction } from '@/actions/auth'
import { sessaoDeSuporteAtual } from '@/lib/suporte/requisicao'
import { temFuncionalidade } from '@estetica-os/nucleo/lib/planos/recursos'
import { pedidoVemDoApp } from '@/lib/app-nativo/pedido-do-app'
import { ForaDoApp } from '@/components/shared/fora-do-app'
import { EscolherPlano } from '@/components/admin/escolher-plano'
import { planosParaEscolher } from '@/lib/assinatura/planos-para-escolher'

/**
 * A tela de quem é de uma rede BLOQUEADA (desligada, assinatura suspensa ou
 * cancelada) — o único lugar que a equipe abre (`buildContext` manda para
 * cá). Fora dos layouts das redes, e sem `getTenantContext` (que mandaria de
 * volta para cá): lê a pessoa pelos claims, no servidor.
 *
 * A Admin da rede vê a fatura em aberto e o "Pagar"; sem cobrança ligada
 * (o teste acabou sem plano), escolhe o plano e assina aqui mesmo (desenho de
 * 2026-12-09); os outros, o aviso. O paciente vê que a clínica está indisponível. Rede que voltou a
 * ficar em dia sai daqui sozinha. No app, a fatura fica à vista, sem o
 * "Pagar" (o Heitor, 2026-12-03: "No app, os links de pagar somem").
 */
export const dynamic = 'force-dynamic'

const dia = (ymd: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(`${ymd.slice(0, 10)}T12:00:00`))

const hojeEmBrasilia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

export default async function ContaSuspensaPage() {
  const claims = await lerClaims()
  if (!claims) redirect('/login')
  const marca = marcaDaPlataforma(claims)
  // A equipe da plataforma não entra na clínica (os apps dela são outros hosts).
  if (marca) redirect('/login?acesso=plataforma')

  const meta = (claims.app_metadata ?? {}) as { tenant_id?: string | null; client_id?: string | null; role?: string; role_id?: string | null }
  const ehCliente = !meta.tenant_id && !!meta.client_id
  const tenantId = ehCliente ? await getCachedRedeDoCliente(meta.client_id!) : meta.tenant_id ?? null
  const rede = tenantId ? await getCachedRede(tenantId) : null
  const motivo = rede ? motivoDoBloqueio(rede) : null
  // O paciente também chega aqui quando o PORTAL não está no plano da rede.
  const portalForaDoPlano = ehCliente && !!rede && !temFuncionalidade(rede.recursos, 'portal')
  if (!rede || (!motivo && !portalForaDoPlano)) redirect('/auth/redirect')

  // A conta com o BellarisOS (a fatura, o "Pagar") é só da Admin da rede: o
  // cargo de SISTEMA gravado no membro, nunca a claim `role` (CLAUDE.md §11,
  // C58/F70) — e não mais "A rede inteira" com Configurações em Gerenciar (o
  // Heitor, 18/11: "só pela conta admin"; AS-20 do catálogo de 24/11).
  const administra = !ehCliente && (await getCachedMember(claims.sub))?.ehAdminDaRede === true
  // O atendente do suporte entrando na conta não paga pela clínica.
  const doSuporte = !!(await sessaoDeSuporteAtual())
  const assinatura = administra && !doSuporte && motivo === 'suspensa' ? await lerAssinatura(rede.id) : null
  const fatura = assinatura ? faturaEmAberto(assinatura) : null
  const noApp = await pedidoVemDoApp()
  // Sem fatura e sem cobrança ligada: a Admin da rede assina por aqui (as actions
  // `simularNaContaSuspensa`/`assinarNaContaSuspensa` conferem o mesmo). Pelo app, não.
  const cobranca = assinatura?.assinatura?.cobranca ?? 'sem_cobranca'
  const planos = assinatura && !fatura && !noApp && cobranca !== 'ativa' && cobranca !== 'cortesia'
    ? await planosParaEscolher(null) : null
  // Assinou e fechou a janela antes de o Asaas avisar a fatura (o webhook a grava): sem o
  // link ainda, a linha curta e o "Atualizar"; quando ela chega, é o "Pagar agora" de sempre.
  const faturaAChegar = !!assinatura && !fatura && cobranca === 'ativa'

  const titulo = ehCliente ? 'Portal indisponível'
    : motivo === 'suspensa' ? 'Acesso suspenso por falta de pagamento'
    : motivo === 'cancelada' ? 'Assinatura cancelada'
    : 'Acesso desligado'
  const texto = ehCliente
    ? `O portal de ${rede.nome} está temporariamente indisponível. Fale com a equipe para agendar.`
    : motivo === 'suspensa'
      ? (administra && fatura
          ? 'A assinatura do BellarisOS ficou em atraso além do prazo. Assim que a fatura for paga, o acesso volta sozinho — em alguns minutos.'
          : administra && (planos?.comparativo.planos.length || cobranca === 'ativa')
            ? 'O período de teste ou a assinatura do BellarisOS terminou sem pagamento.'
          : administra
            ? 'O período de teste ou a assinatura do BellarisOS terminou sem pagamento. Fale com o BellarisOS para regularizar.'
            : 'A assinatura do BellarisOS está em atraso. Avise quem administra a rede: assim que for paga, o acesso volta sozinho.')
      : motivo === 'cancelada'
        ? 'A assinatura do BellarisOS desta rede foi cancelada. Para voltar, fale com o BellarisOS.'
        : 'O acesso desta rede ao BellarisOS foi desligado. Fale com o BellarisOS para entender e regularizar.'

  return (
    <main className="suporte-centro" style={{ minHeight: '100dvh', background: 'var(--bg-app)', padding: 'var(--content-pad-x)' }}>
      <div className="conta-suspensa-coluna">
      <div className="card suporte-cartao-estreito">
        <p className="overline">{rede.nome}</p>
        <h1 className="suporte-titulo">{titulo}</h1>
        <p className="suporte-texto">{texto}</p>
        {fatura && (
          <div className="suporte-pilha">
            <p className="suporte-texto">Fatura em aberto: <strong>{reaisDe(fatura.valorCentavos)}</strong>, {fatura.vencimento.slice(0, 10) < hojeEmBrasilia() ? 'vencida' : 'vence'} em {dia(fatura.vencimento)}.</p>
            <ForaDoApp noApp={noApp}>
              {fatura.url && <a href={fatura.url} target="_blank" rel="noreferrer" className="btn-primary" style={{ justifyContent: 'center' }}>Pagar agora (Pix, boleto ou cartão)</a>}
            </ForaDoApp>
          </div>
        )}
        {faturaAChegar && (
          <div className="suporte-pilha">
            <p className="suporte-texto">A fatura está sendo gerada.</p>
            <Link href="/conta-suspensa" prefetch={false} className="btn-secondary" style={{ justifyContent: 'center' }}>Atualizar</Link>
          </div>
        )}
        <form action={logoutAction}>
          <button type="submit" className="btn-ghost">Sair</button>
        </form>
      </div>
      {planos && assinatura && (
        <div className="conta-suspensa-planos">
          <EscolherPlano planos={planos} planoAtual={null} pedirDocumento={!assinatura.rede.documento} naContaSuspensa noApp={noApp} />
        </div>
      )}
      </div>
    </main>
  )
}
