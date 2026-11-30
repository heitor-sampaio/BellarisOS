import type { TenantContext } from '@estetica-os/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { formasParaAcharAPessoa } from '@/lib/importacao/normalizar'

type Admin = ReturnType<typeof createAdminClient>

/** O telefone do cadastro (dígitos de `telefoneDoCadastro`) no formato do WhatsApp, com as variantes do nono dígito. */
export function formasDoTelefone(digitos: string): string[] {
  const whatsapp = digitos.length === 10 || digitos.length === 11 ? `55${digitos}` : digitos
  return formasParaAcharAPessoa(whatsapp)
}

/**
 * A ficha que NASCE sem que ninguém tenha dito de quem ela é (quem cadastra
 * não tem o CRM, e a pergunta "É a mesma pessoa do contato X?" é só de quem
 * tem): o contato do telefone, ainda sem ficha, passa a ser dela quando ela é
 * a ÚNICA ficha ativa do número — a ligação automática da conversa
 * (`private.ligar_conversa_a_ficha`; o Heitor, 18/11: "sim, liga sozinha
 * quando bater com uma ficha só"), agora também quando a ficha vem depois do
 * contato (D9 da 50ª; crm-inbox:TG-10, IN-04). As tags dos dois se juntam no
 * banco (`trg_contato_e_ficha_iguais`), e o uso da tag conta uma pessoa.
 *
 * Só o telefone, e só sem dúvida: duas fichas ativas no número (mãe e filha),
 * dois contatos nele, ou um contato que já é de outra ficha (ou cuja
 * oportunidade ou conversa já é) — não liga. Nunca religa. Não mexe nas
 * oportunidades nem nas conversas (converter é de quem tem o CRM).
 */
export async function ligarContatoDoTelefoneAFicha(
  admin: Admin, ctx: TenantContext, digitos: string, clientId: string,
): Promise<boolean> {
  const tenantId = ctx.tenantId!
  const fichas = ((await ler(admin.rpc('fichas_do_telefone', { p_tenant: tenantId, p_digitos: digitos }),
    'conferir as fichas do telefone')) ?? []) as { id: string; ativa: boolean }[]
  const ativas = fichas.filter(f => f.ativa)
  const unica = ativas.length === 1 ? ativas[0] : undefined
  if (!unica || unica.id.toLowerCase() !== clientId.toLowerCase()) return false

  const contatos = ((await ler(admin.from('contacts').select('id, client_id')
    .eq('tenant_id', tenantId).overlaps('identifiers', formasDoTelefone(digitos))
    .limit(5), 'procurar o contato do telefone')) ?? []) as { id: string; client_id: string | null }[]
  const contato = contatos.length === 1 ? contatos[0] : undefined
  if (!contato || contato.client_id) return false
  const contatoId = contato.id

  for (const tabela of ['leads', 'conversations'] as const) {
    const daFicha = ((await ler(admin.from(tabela).select('id')
      .eq('tenant_id', tenantId).eq('contato_id', contatoId).not('client_id', 'is', null)
      .limit(1), 'conferir se a pessoa já é de uma ficha')) ?? []) as { id: string }[]
    if (daFicha.length) return false
  }

  await gravar(admin.from('contacts').update({ client_id: clientId, updated_at: new Date().toISOString() })
    .eq('id', contatoId).eq('tenant_id', tenantId).is('client_id', null), 'ligar o contato à ficha')
  return true
}
