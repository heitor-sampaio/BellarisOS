import { formatBRL } from '@estetica-os/utils'
import type { LeadEvent, TipoDoFato } from '@/lib/lead-events'

/**
 * O que a cliente ligada fez, na linha do tempo do card (D4 da 48ª;
 * crm-inbox:OP-01, "a linha do tempo (inclusive o que a cliente ligada fez)").
 *
 * As linhas vêm de `crm_fatos_da_cliente` (o servidor lê, desde que a
 * oportunidade nasceu). Decisão do Claude, 29/11: o que é da agenda (check-in,
 * atendimento, falta, cancelamento) aparece a quem tem a Agenda ou os Clientes
 * em Ver — é o que a agenda e o Histórico da ficha já mostram; a compra, a
 * quem vê o card (o card já diz "Comprou X" e o vendido, OP-29/OP-30).
 */
export interface LinhaDoFato {
  id:    string
  tipo:  string
  em:    string
  o_que: string | null
  quem:  string | null
  valor: number | string | null
}

const DA_AGENDA = new Set<TipoDoFato>(['CHECK_IN', 'ATENDIDA', 'FALTOU', 'CANCELADO'])
const TIPOS = new Set<TipoDoFato>(['CHECK_IN', 'ATENDIDA', 'FALTOU', 'CANCELADO', 'COMPROU', 'CANCELOU_COMPRA'])

// O espaço do Intl é o não separável: a linha lê igual ao resto da tela.
const reais = (v: number | string | null) => {
  const n = Number(v ?? 0)
  return formatBRL(Number.isFinite(n) ? n : 0).replace(/\u00a0/g, ' ')
}

function texto(tipo: TipoDoFato, oQue: string, quem: string | null, valor: number | string | null): { titulo: string; detalhe: string | null } {
  switch (tipo) {
    case 'CHECK_IN':          return { titulo: `Check-in: ${oQue}`, detalhe: null }
    case 'ATENDIDA':        return { titulo: `Atendimento: ${oQue}`, detalhe: quem ? `com ${quem}` : null }
    case 'FALTOU':          return { titulo: `Não compareceu: ${oQue}`, detalhe: null }
    case 'CANCELADO':       return { titulo: `Cancelado: ${oQue}`, detalhe: null }
    case 'COMPROU':         return { titulo: `Comprou ${oQue}`, detalhe: reais(valor) }
    case 'CANCELOU_COMPRA': return { titulo: `Compra cancelada: ${oQue}`, detalhe: `${reais(valor)} cancelado` }
  }
}

export function fatosDaClienteNaLinhaDoTempo(
  linhas: readonly LinhaDoFato[], opcoes: { veAgenda: boolean },
): LeadEvent[] {
  const fatos: LeadEvent[] = []
  for (const l of linhas) {
    const tipo = l.tipo as TipoDoFato
    if (!TIPOS.has(tipo)) continue
    if (DA_AGENDA.has(tipo) && !opcoes.veAgenda) continue
    const { titulo, detalhe } = texto(tipo, l.o_que?.trim() || 'Atendimento', l.quem, l.valor)
    fatos.push({
      id: `cliente:${l.id}`, type: 'CLIENTE',
      from_stage_name: null, to_stage_name: null, from_funnel_name: null, to_funnel_name: null,
      actor_name: null, changes: null, created_at: l.em,
      fato: { tipo, titulo, detalhe },
    })
  }
  return fatos
}

/** A linha do tempo do card com os fatos da cliente, do mais recente ao mais antigo. */
export function juntarNaLinhaDoTempo(doCard: readonly LeadEvent[], fatos: readonly LeadEvent[]): LeadEvent[] {
  return [...doCard, ...fatos].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}
