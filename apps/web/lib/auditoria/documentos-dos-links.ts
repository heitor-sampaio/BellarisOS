import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import type { TenantContext } from '@estetica-os/types'
import type { NomesDaAuditoria, RegistroDaAuditoria } from './tipos'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

/**
 * A1 da 49ª simulação (plataforma: AD-13, AD-25): o documento de cada link de
 * assinatura da página — o título, a cliente e a unidade dele. O gatilho do
 * link não guarda valor nenhum (o token é credencial) e, até a migration
 * `20261228100002`, nem a unidade nem a cliente: a linha dizia "Criou o link
 * de assinatura", "Da rede". Lido agora, pela rede da sessão (CLAUDE.md §14);
 * só o título, nunca o conteúdo do documento.
 *
 * Entra em `nomesDaAuditoria` (lib/auditoria/leitura.ts), que lê o nome das
 * clientes daqui junto das outras.
 */
export async function documentosDosLinks(
  ctx: TenantContext, registros: readonly RegistroDaAuditoria[],
): Promise<Pick<NomesDaAuditoria, 'documentosDosLinks'>> {
  const tenant = ctx.tenantId
  if (!tenant) return {}
  const ids = [...new Set(registros
    .filter(r => r.tabela === 'document_sign_links' && r.registro_id && UUID.test(r.registro_id))
    .map(r => r.registro_id!))]
  if (!ids.length) return {}
  const admin = createAdminClient()
  const links: { id: string; issued_document_id: string | null }[] = []
  // Em lotes: o CSV pode trazer muitos, e a lista de ids vai na URL.
  for (let i = 0; i < ids.length; i += 150) {
    const lote = await ler(admin.from('document_sign_links').select('id, issued_document_id')
      .eq('tenant_id', tenant).in('id', ids.slice(i, i + 150)), 'ler os documentos dos links da auditoria')
    links.push(...((lote ?? []) as typeof links))
  }
  const documentos = [...new Set(links.map(l => str(l.issued_document_id)).filter((v): v is string => !!v))]
  const lidos: { id: string; title: string | null; client_id: string | null; branch_id: string | null }[] = []
  for (let i = 0; i < documentos.length; i += 150) {
    const lote = await ler(admin.from('issued_documents').select('id, title, client_id, branch_id')
      .eq('tenant_id', tenant).in('id', documentos.slice(i, i + 150)), 'ler os documentos dos links da auditoria')
    lidos.push(...((lote ?? []) as typeof lidos))
  }
  const doc = new Map(lidos.map(d => [d.id, d]))
  return {
    documentosDosLinks: Object.fromEntries(links.flatMap(l => {
      const d = doc.get(str(l.issued_document_id) ?? '')
      return d ? [[l.id, { titulo: str(d.title?.trim()), cliente: str(d.client_id), unidade: str(d.branch_id) }] as const] : []
    })),
  }
}
