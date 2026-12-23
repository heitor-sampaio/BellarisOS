import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'

export type SituacaoDaPreferencia = 'ACEITOU' | 'SAIU'
export type OrigemDaPreferencia = 'ficha' | 'cadastro' | 'portal' | 'importacao' | 'resposta' | 'meta'
export interface Preferencia { situacao: SituacaoDaPreferencia; origem: OrigemDaPreferencia; em: string; por_nome: string | null }

/**
 * O que o CELULAR disse das campanhas de WhatsApp, na rede toda. Nulo volta a
 * "sem registro". Devolve se mudou. A planilha e o cadastro não desfazem a
 * saída (a regra mora no banco, na mesma gravação).
 */
export async function gravarPreferencia(p: {
  tenantId: string; telefone: string; situacao: SituacaoDaPreferencia | null; origem: OrigemDaPreferencia
  clientId?: string | null; por?: { id: string | null; nome: string } | null
}): Promise<boolean> {
  return !!(await ler(createAdminClient().rpc('campanha_preferencia_gravar', {
    p_tenant: p.tenantId, p_telefone: p.telefone, p_situacao: p.situacao, p_origem: p.origem,
    p_cliente: p.clientId ?? null, p_por: p.por?.id ?? null, p_por_nome: p.por?.nome ?? null,
  }), 'gravar a preferência de campanhas'))
}

export async function lerPreferencia(tenantId: string, telefone: string | null): Promise<Preferencia | null> {
  if (!telefone) return null
  return await ler(createAdminClient().rpc('campanha_preferencia_de', { p_tenant: tenantId, p_telefone: telefone }), 'ler a preferência de campanhas') as Preferencia | null
}
