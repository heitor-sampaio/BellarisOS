import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { emailParaAFicha } from './email-para-a-ficha'

export { emailParaAFicha }

type Admin = ReturnType<typeof createAdminClient>
type ComPessoa = { email?: string | null; pessoa?: { email: string | null } | { email: string | null }[] | null } | null

const daPessoa = (l: ComPessoa) => {
  const p = l?.pessoa
  return (Array.isArray(p) ? p[0] : p)?.email ?? null
}

/**
 * O e-mail da pessoa de quem se agenda pelo CRM (A9 da 51ª): a ficha que o
 * "Agendar" do card (ou do painel do inbox) cria nasce com ele. Pela
 * oportunidade, o do contato dela e, sem ele, a cópia do card; sem
 * oportunidade, o do contato da conversa. Leitura de quem já autorizou
 * (`createCrmAppointment`), com a rede na consulta.
 */
export async function emailDaPessoaDoAgendar(
  admin: Admin, tenantId: string, de: { leadId: string | null; conversationId: string | null },
): Promise<string | null> {
  if (de.leadId) {
    const l = await ler(admin.from('leads')
      .select('email, pessoa:contacts!leads_contato_id_fkey(email)')
      .eq('id', de.leadId).eq('tenant_id', tenantId)
      .maybeSingle(), 'buscar o e-mail da oportunidade') as ComPessoa
    const email = emailParaAFicha(daPessoa(l), l?.email)
    if (email) return email
  }
  if (de.conversationId) {
    const c = await ler(admin.from('conversations')
      .select('pessoa:contacts!conversations_contato_id_fkey(email)')
      .eq('id', de.conversationId).eq('tenant_id', tenantId)
      .maybeSingle(), 'buscar o e-mail da conversa') as ComPessoa
    return emailParaAFicha(daPessoa(c), null)
  }
  return null
}
