import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { can } from '@/lib/auth'
import type { TenantContext } from '@estetica-os/types'
import { caixasDoAlcance } from '@/lib/inbox/alcance'
import { ehMotivo, rotuloDoMotivo } from './rotulos'
import type { Rodada } from './rodada'
import type { SituacaoDoDestinatario } from './tipos'

export const FILTROS = ['todas', 'enviadas', 'falharam', 'puladas', 'faltam', 'incertas'] as const
export type FiltroDosDestinatarios = typeof FILTROS[number]
const SITUACOES: Record<Exclude<FiltroDosDestinatarios, 'todas'>, SituacaoDoDestinatario[]> = {
  enviadas: ['ENVIADA'], falharam: ['FALHOU'], puladas: ['PULADA'], faltam: ['FILA', 'ENVIANDO'], incertas: ['INCERTA'],
}
const POR_VEZ = 50

export interface DestinatarioNaTela { id: string; nome: string; rotulo: string; tom: 'bom' | 'ruim' | 'neutro'; motivo: string | null; conversaId: string | null }
export interface PaginaDeDestinatarios { linhas: DestinatarioNaTela[]; proximo: number | null }

/** Quem está no envio, na ordem dele, em partes. O link da conversa só para quem a abriria no inbox. */
export async function lerDestinatarios(ctx: TenantContext, rodada: Rodada, filtro: FiltroDosDestinatarios, depoisDe: number): Promise<PaginaDeDestinatarios> {
  const admin = createAdminClient()
  let q = admin.from('campanha_destinatarios')
    .select('id, ordem, situacao, motivo, respondida_em, conversa_id, clients(name), conversations(whatsapp_number_id)')
    .eq('rodada_id', rodada.id).eq('tenant_id', rodada.tenant_id).gt('ordem', depoisDe).order('ordem').order('id').limit(POR_VEZ + 1)
  if (filtro !== 'todas') q = q.in('situacao', SITUACOES[filtro])
  const linhas = (await ler(q, 'listar quem está no envio') as unknown as {
    id: string; ordem: number; situacao: SituacaoDoDestinatario; motivo: string | null; respondida_em: string | null; conversa_id: string | null
    clients: { name: string } | null; conversations: { whatsapp_number_id: string | null } | null
  }[] | null) ?? []
  const caixas = can(ctx, 'crm', 'VIEW') ? await caixasDoAlcance(admin, ctx) : []
  const alcanca = (numero: string | null) => caixas === null || (!!numero && caixas.includes(numero))
  const pagina = linhas.slice(0, POR_VEZ)
  // À parte: a mensagem não tem chave estrangeira para cá (sobrevive à campanha excluída).
  const mensagens = pagina.length ? (await ler(admin.from('messages').select('campanha_destinatario_id, status').eq('tenant_id', rodada.tenant_id)
    .in('campanha_destinatario_id', pagina.map(l => l.id)).order('created_at'), 'ler as mensagens do envio') as { campanha_destinatario_id: string; status: string }[] | null) ?? [] : []
  const ultima = new Map(mensagens.map(m => [m.campanha_destinatario_id, m.status]))
  return {
    linhas: pagina.map(l => ({
      id: l.id, nome: l.clients?.name ?? 'Cliente', ...comoEsta(l, ultima.get(l.id)),
      motivo: l.situacao === 'PULADA' && ehMotivo(l.motivo) ? rotuloDoMotivo(l.motivo) : l.situacao === 'FALHOU' || l.situacao === 'INCERTA' ? l.motivo : null,
      conversaId: l.conversa_id && can(ctx, 'crm', 'VIEW') && alcanca(l.conversations?.whatsapp_number_id ?? null) ? l.conversa_id : null,
    })),
    proximo: linhas.length > POR_VEZ ? pagina[pagina.length - 1]!.ordem : null,
  }
}

function comoEsta(l: { situacao: SituacaoDoDestinatario; respondida_em: string | null }, status: string | undefined): Pick<DestinatarioNaTela, 'rotulo' | 'tom'> {
  if (l.situacao === 'ENVIADA') {
    if (l.respondida_em) return { rotulo: 'Respondeu', tom: 'bom' }
    return { rotulo: status === 'read' ? 'Lida' : status === 'delivered' ? 'Entregue' : 'Enviada', tom: 'bom' }
  }
  if (l.situacao === 'FALHOU') return { rotulo: 'Falhou', tom: 'ruim' }
  if (l.situacao === 'INCERTA') return { rotulo: 'Não deu para confirmar', tom: 'ruim' }
  return { rotulo: { FILA: 'Na fila', ENVIANDO: 'Enviando', PULADA: 'Não recebe', CANCELADA: 'Cancelada' }[l.situacao], tom: 'neutro' }
}
