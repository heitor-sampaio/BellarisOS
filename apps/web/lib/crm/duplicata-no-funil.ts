import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { etapasAbertasDoFunil } from '@/lib/importacao/oportunidade-aberta'
import { formasParaAcharAPessoa } from '@/lib/importacao/normalizar'

type Admin = ReturnType<typeof createAdminClient>

/**
 * A duplicata no MESMO funil (crm-inbox:OP-05): com uma oportunidade aberta da
 * pessoa nele, a tela diz isto, com "Ver a que existe" e "Criar mesmo assim".
 * A aberta em outro funil não avisa. Uma conferência só para o inbox
 * (`criarOportunidade`) e o quadro (`createLead`, pelo núcleo) — o quadro
 * criava sem aviso (D1 da 58ª).
 */
export const JA_EXISTE_ABERTA_NO_FUNIL = 'Já existe uma oportunidade aberta neste funil.'

/** A oportunidade aberta da pessoa no funil da etapa, se houver (a mais antiga). */
export async function oportunidadeAbertaNoFunil(
  admin: Admin, tenantId: string, contatoId: string, etapaId: string,
): Promise<string | null> {
  const abertas = await etapasAbertasDoFunil(admin, tenantId, etapaId)
  if (!abertas.length) return null
  const linhas = await ler(admin.from('leads').select('id')
    .eq('tenant_id', tenantId).eq('contato_id', contatoId).in('crm_stage_id', abertas)
    .order('created_at').limit(1), 'conferir a oportunidade aberta no funil') as { id: string }[] | null
  return linhas?.[0]?.id ?? null
}

/**
 * A pessoa que a oportunidade NOVA vai ter, antes de gravar: a mesma ordem do
 * gatilho `fn_oportunidade_ganha_contato` — a pessoa dada, a da ficha, a do
 * telefone (as formas do WhatsApp, com e sem o 55). Sem nenhuma, o gatilho
 * cria uma pessoa nova, que não tem duplicata.
 */
export async function pessoaDaNovaOportunidade(
  admin: Admin, tenantId: string,
  p: { contatoId?: string | null; clientId?: string | null; telefone?: string | null },
): Promise<string | null> {
  if (p.contatoId) return p.contatoId
  if (p.clientId) {
    const daFicha = await ler(admin.from('contacts').select('id')
      .eq('tenant_id', tenantId).eq('client_id', p.clientId)
      .order('created_at').limit(1).maybeSingle(), 'buscar a pessoa da ficha') as { id: string } | null
    if (daFicha) return daFicha.id
  }
  if (!p.telefone) return null
  const doTelefone = await ler(admin.from('contacts').select('id')
    .eq('tenant_id', tenantId).overlaps('identifiers', formasParaAcharAPessoa(p.telefone))
    .order('created_at').limit(1).maybeSingle(), 'buscar a pessoa pelo telefone') as { id: string } | null
  return doTelefone?.id ?? null
}
