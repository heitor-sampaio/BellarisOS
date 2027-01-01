import Link from 'next/link'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { RealtimeRefresher } from '@estetica-os/nucleo/components/shared/realtime-refresher'
import { termoDaUrl } from '@estetica-os/nucleo/lib/texto'
import { ConversaAbertaNaTela } from '@/components/sistema/conversa-aberta'
import { ListaDeConversas } from '@/components/sistema/lista-de-conversas'
import { ehUuid, lerConversa, listarConversas } from '@/lib/conversas/ler'
import { lerNumero } from '@/lib/conversas/numero'

const PASSO = 50
/** Quantas linhas mostrar: o "Mostrar mais" soma na URL, até mil (o teto do banco por leitura). */
const quantas = (v: string | undefined) => Math.min(950, Math.max(PASSO, Number.parseInt(v ?? '', 10) || 0))

/**
 * As conversas do número de WhatsApp do BellarisOS (o Heitor, 01/01/2027). O
 * ADMIN responde, o GERENTE lê. Regras em docs/regras/plataforma.md.
 */
export default async function ConversasPage({ searchParams }: {
  searchParams: Promise<{ c?: string; q?: string | string[]; lista?: string; msgs?: string }>
}) {
  const ctx = await getPlatformContext({ verSistema: true })
  const p = await searchParams
  const q = termoDaUrl(p.q)
  const c = ehUuid(p.c) ? p.c : null
  const [numero, lista, aberta] = await Promise.all([
    lerNumero(), listarConversas(q, quantas(p.lista), c), c ? lerConversa(c, quantas(p.msgs)) : null,
  ])
  const aviso = !numero ? 'Nenhum WhatsApp conectado.' : !numero.conectado ? 'O WhatsApp está desconectado.' : null
  const configurar = <Link href="/configuracoes#whatsapp" className="btn-primary">Conectar o WhatsApp</Link>

  if (!numero && !lista.conversas.length && !q) {
    return (
      <div className="conversas-sem-numero">
        <RealtimeRefresher tables={['platform_chat_sinais']} />
        <h1 className="suporte-titulo">Conversas</h1>
        {ctx.podeEditar ? configurar : <p className="suporte-texto-fraco">{aviso}</p>}
      </div>
    )
  }
  return (
    <div className="conversas" data-aberta={aberta ? '' : undefined}>
      <RealtimeRefresher tables={['platform_chat_sinais']} debounceMs={250} />
      {aviso && <div className="conversas-aviso" role="status"><span>{aviso}</span>{ctx.podeEditar && configurar}</div>}
      <div className="card conversas-corpo">
        <ListaDeConversas {...lista} aberta={aberta?.id ?? null} q={q} proximas={quantas(p.lista) + PASSO} />
        {/* A chave é a do endereço: se a conversa se une a outra, o que estava escrito fica. */}
        {aberta
          ? <ConversaAbertaNaTela key={c} conversa={aberta} podeEditar={ctx.podeEditar} conectado={!!numero?.conectado}
              voltar={q ? `/conversas?q=${encodeURIComponent(q)}` : '/conversas'}
              anteriores={`/conversas?${new URLSearchParams({ c: c ?? aberta.id, ...(q && { q }), msgs: String(quantas(p.msgs) + PASSO) })}`} />
          : <p className="conversas-nenhuma">Escolha uma conversa</p>}
      </div>
    </div>
  )
}
