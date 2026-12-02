'use client'

import { useEffect, useState } from 'react'
import {
  ArrowRight, Sparkles, UserCheck, UserCog, Clock, Building2, Pencil, CalendarPlus,
  DoorOpen, CircleCheck, UserX, CalendarX, ShoppingBag, Undo2,
} from 'lucide-react'
import { formatDurationLong, secondsSince } from '@estetica-os/utils'
import { getLeadEvents, getContactEvents, getClientEvents } from '@/actions/lead-events'
import type { LeadEvent } from '@/lib/lead-events'
import { useFuso, NotaDoFuso } from '@/components/shared/fuso'
import { trocaDoResponsavel, motivoDaPerdaNoEvento } from '@/lib/crm/linha-do-tempo'

// No relógio da unidade (F62b): montado com o fuso da tela.
const dataHoraNoFuso = (fuso: string) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: fuso, day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
})

function Icone({ type, fato }: { type: LeadEvent['type']; fato?: NonNullable<LeadEvent['fato']>['tipo'] }) {
  const props = { size: 12 }
  // D4 da 48ª (OP-01): o que a cliente ligada fez.
  if (fato === 'CHECK_IN')              return <DoorOpen {...props} />
  if (fato === 'ATENDIDA')            return <CircleCheck {...props} />
  if (fato === 'FALTOU')              return <UserX {...props} />
  if (fato === 'CANCELADO')           return <CalendarX {...props} />
  if (fato === 'COMPROU')             return <ShoppingBag {...props} />
  if (fato === 'CANCELOU_COMPRA')     return <Undo2 {...props} />
  if (type === 'CONVERTED')           return <UserCheck {...props} />
  if (type === 'STAGE_CHANGED')       return <ArrowRight {...props} />
  if (type === 'UNIT_CHANGED')        return <Building2 {...props} />
  if (type === 'UPDATED')             return <Pencil {...props} />
  if (type === 'APPOINTMENT_CREATED') return <CalendarPlus {...props} />
  if (type === 'OWNER_CHANGED')       return <UserCog {...props} />
  return <Sparkles {...props} />
}

/** "Telefone: (11) 9... → (11) 8..." — uma linha por campo alterado. */
function Alteracoes({ changes }: { changes: NonNullable<LeadEvent['changes']> }) {
  return (
    <>
      {changes.map((c, i) => (
        <span key={i} style={{ display: 'block' }}>
          <span style={{ fontWeight: 700, color: 'var(--text)' }}>{c.campo}</span>
          {': '}
          {/* Campo que estava vazio não vira "— → valor": só mostra o novo. */}
          {c.de && <><span style={{ textDecoration: 'line-through' }}>{c.de}</span>{' → '}</>}
          {c.para ?? <em>vazio</em>}
        </span>
      ))}
    </>
  )
}

/** "Comercial · Em contato" — o funil só aparece quando ajuda a distinguir. */
function local(etapa: string | null, funil: string | null, mostrarFunil: boolean) {
  if (!etapa) return null
  return mostrarFunil && funil ? `${funil} · ${etapa}` : etapa
}

function Descricao({ e }: { e: LeadEvent }) {
  const forte = { fontWeight: 700, color: 'var(--text)' }

  // D4 da 48ª (OP-01): o que a cliente ligada fez — "Comprou Pacote X — R$ 480,00".
  if (e.fato) {
    return (
      <span data-fato-da-cliente={e.fato.tipo}>
        <span style={forte}>{e.fato.titulo}</span>
        {e.fato.detalhe && <span style={{ color: 'var(--text-muted)' }}> — {e.fato.detalhe}</span>}
      </span>
    )
  }

  if (e.type === 'STAGE_CHANGED') {
    // Mudou de funil? Então o nome do funil deixa de ser detalhe e vira a
    // informação principal — senão a linha lê "Novo → Novo".
    const trocouFunil = e.from_funnel_name !== e.to_funnel_name
    // D11 da 30ª (OP-26): o motivo da perda gravado no movimento.
    const motivo = motivoDaPerdaNoEvento(e)
    return (
      <span>
        <span style={forte}>{local(e.from_stage_name, e.from_funnel_name, trocouFunil) ?? 'sem etapa'}</span>
        {' → '}
        <span style={forte}>{local(e.to_stage_name, e.to_funnel_name, trocouFunil) ?? 'sem etapa'}</span>
        {motivo && (
          <span data-motivo-da-perda-no-historico style={{ display: 'block' }}>
            <span style={forte}>Motivo da perda</span>: {motivo}
          </span>
        )}
      </span>
    )
  }

  // O tipo continua `CONVERTED` no banco (renomear exigiria migrar dados), mas
  // o que ele registra é o cadastro da ficha — que agora não conclui negócio
  // nenhum. Chamar de "convertido" aqui faria parecer venda ganha.
  if (e.type === 'CONVERTED')     return <span style={forte}>Cadastrado como cliente</span>
  if (e.type === 'OWNER_CHANGED') {
    // D11 da 30ª (OP-09): de quem para quem. O evento antigo, sem o registro, fica como era.
    const troca = trocaDoResponsavel(e)
    if (!troca) return <span style={forte}>Responsável alterado</span>
    return (
      <span data-troca-de-responsavel>
        <span style={forte}>Responsável</span>: <span style={{ textDecoration: 'line-through' }}>{troca.de}</span>{' → '}
        <span style={forte}>{troca.para}</span>
      </span>
    )
  }

  // A unidade é tag e pode ser mais de uma, então lê melhor como qualquer
  // outra alteração: "Unidade: Centro → Centro, Jardins".
  if (e.type === 'UNIT_CHANGED' && e.changes && e.changes.length > 0) {
    return <Alteracoes changes={e.changes} />
  }

  if (e.type === 'APPOINTMENT_CREATED') {
    return (
      <span>
        <span style={forte}>Agendamento criado</span>
        {e.changes?.[0]?.para && (
          <span style={{ color: 'var(--text-muted)' }}> — {e.changes[0].para}</span>
        )}
      </span>
    )
  }

  if (e.type === 'UPDATED' && e.changes && e.changes.length > 0) {
    return <Alteracoes changes={e.changes} />
  }

  const entrada = local(e.to_stage_name, e.to_funnel_name, true)
  return (
    <span>
      <span style={forte}>Oportunidade criada</span>
      {entrada && <span style={{ color: 'var(--text-muted)' }}> em {entrada}</span>}
    </span>
  )
}

/**
 * @param refreshKey muda quando o chamador acabou de alterar o lead. A lista é
 *   carregada uma vez por montagem; sem isso, mover a etapa pela tela ao lado
 *   deixava o histórico exibindo o estado anterior até recarregar a página.
 */
export function LeadTimeline({
  leadId, conversationId, clientId, refreshKey = 0,
}: {
  /** Histórico de UMA oportunidade. Ignorado quando outro escopo vem. */
  leadId?: string
  /** Histórico comercial de um cliente: as oportunidades ligadas a ele. */
  clientId?: string
  /**
   * Histórico do CONTATO: junta as oportunidades dele.
   *
   * No inbox é isto que se quer ver — a pessoa pode ter dois negócios, e o que
   * aconteceu em qualquer um deles faz parte da mesma história de atendimento.
   */
  conversationId?: string
  refreshKey?: number
}) {
  const fuso = useFuso()
  const DATA_HORA = dataHoraNoFuso(fuso)
  // A resposta fica guardada com a CHAVE da busca que a pediu. Enquanto a da
  // chave atual não chega, a lista é "carregando" — derivado, em vez de zerar
  // eventos e erro dentro do efeito a cada troca.
  const chave = `${leadId ?? ''}|${conversationId ?? ''}|${clientId ?? ''}|${refreshKey ?? ''}`
  const [lido, setLido] = useState<{
    chave: string
    eventos: LeadEvent[] | null
    erro: string | null
    // "Agora" fixado quando a lista chega, e não lido durante o render:
    // Date.now() no corpo do componente diverge entre servidor e cliente.
    nowMs: number
  }>({ chave: '', eventos: null, erro: null, nowMs: 0 })
  const atual   = lido.chave === chave
  const eventos = atual ? lido.eventos : null
  const erro    = atual ? lido.erro : null
  const nowMs   = lido.nowMs

  useEffect(() => {
    let ativo = true
    const busca = conversationId ? getContactEvents(conversationId)
      : clientId ? getClientEvents(clientId)
      : leadId   ? getLeadEvents(leadId)
      : Promise.resolve([])
    busca
      .then(r => { if (ativo) setLido({ chave, eventos: r, erro: null, nowMs: Date.now() }) })
      .catch(() => { if (ativo) setLido(l => ({ ...l, chave, eventos: null, erro: 'Não foi possível carregar o histórico.' })) })
    return () => { ativo = false }
  }, [chave, leadId, conversationId, clientId])

  // O evento mais recente é o começo do tempo parado — é o número que diz se o
  // card está esquecido, e é a pergunta que a lista inteira responde. Só o que
  // se fez NO card conta: a compra da cliente não é movimento da oportunidade.
  const paradoDesde = eventos?.find(e => !e.fato)?.created_at ?? null

  return (
    <div>
      <div style={{
        display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
        gap: 10, marginBottom: 10,
      }}>
        <p className="overline" style={{ margin: 0 }}>
          HISTÓRICO
          {/* A1 da 63ª (FU-04): a hora de cada linha diz o relógio fora de Brasília. */}
          <span style={{ textTransform: 'none', letterSpacing: 0 }}><NotaDoFuso prefixo=" · " /></span>
        </p>
        {paradoDesde && (
          <span style={{
            fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', fontWeight: 600,
            display: 'inline-flex', alignItems: 'center', gap: 4,
          }}>
            <Clock size={11} />
            sem movimento há {formatDurationLong(secondsSince(paradoDesde, nowMs))}
          </span>
        )}
      </div>

      {erro && (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 700 }}>{erro}</p>
      )}

      {!erro && eventos === null && (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>Carregando…</p>
      )}

      {!erro && eventos?.length === 0 && (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>
          Nada registrado ainda.
        </p>
      )}

      {!erro && eventos && eventos.length > 0 && (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {eventos.map((e, i) => {
            const ultimo = i === eventos.length - 1
            return (
              <li key={e.id} style={{ display: 'flex', gap: 10 }}>
                {/* Trilho */}
                <div style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center',
                  flexShrink: 0, width: 22,
                }}>
                  <span style={{
                    width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
                    background: 'var(--brand-soft)',
                    border: '1px solid var(--brand-soft-border)',
                    color: 'var(--brand)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Icone type={e.type} fato={e.fato?.tipo} />
                  </span>
                  {!ultimo && (
                    <span style={{ flex: 1, width: 1, background: 'var(--hairline)', minHeight: 12 }} />
                  )}
                </div>

                <div style={{ paddingBottom: ultimo ? 0 : 14, minWidth: 0, flex: 1 }}>
                  <p style={{ fontSize: 'var(--text-sm-sz)', lineHeight: 1.35, color: 'var(--text-muted)' }}>
                    <Descricao e={e} />
                  </p>
                  <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 2 }}>
                    <span title={DATA_HORA.format(new Date(e.created_at))}>
                      {DATA_HORA.format(new Date(e.created_at))}
                    </span>
                    {/* O fato da cliente não tem autor na oportunidade. Card que nasceu de uma
                        mensagem recebida também não: "entrada automática". */}
                    {!e.fato && <>{' · '}{e.actor_name ?? 'entrada automática'}</>}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
