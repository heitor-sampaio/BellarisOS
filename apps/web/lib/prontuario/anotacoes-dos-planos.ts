import 'server-only'
import type { TenantContext } from '@estetica-os/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas } from '@/lib/db'
import { alcancaUnidade, podeVerClinico } from '@/lib/auth'

type Admin = ReturnType<typeof createAdminClient>

/** A anotação clínica de um plano (as "Observações de quem atende"), como a aba Prontuário a mostra. */
export interface AnotacaoDoPlano {
  planoId:  string
  nome:     string | null
  criadoEm: string
  texto:    string
}

interface LinhaDoPlano {
  id: string; name: string | null; created_at: string; branch_id: string | null; professional_notes: string | null
}

/**
 * A6 da 50ª (PT-02; CLAUDE.md §11: "o clínico … é do Prontuário em Gerenciar,
 * sem precisar atender"; decisão do Claude, 29/11): a anotação clínica do
 * plano vai a quem tem o Prontuário, na aba Prontuário da ficha — os
 * Tratamentos seguem do Atendimento. Só os planos das unidades ao alcance
 * (PL-01), só os que têm o que dizer, o mais novo primeiro.
 */
export function anotacoesParaATela(ctx: TenantContext, linhas: readonly LinhaDoPlano[]): AnotacaoDoPlano[] {
  if (!podeVerClinico(ctx)) return []
  return linhas
    .filter(p => alcancaUnidade(ctx, p.branch_id) && !!p.professional_notes?.trim())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(p => ({ planoId: p.id, nome: p.name, criadoEm: p.created_at, texto: p.professional_notes!.trim() }))
}

/** As anotações dos planos da cliente, da rede da sessão (o servidor lê; a sessão não). */
export async function anotacoesDosPlanos(admin: Admin, ctx: TenantContext, clientId: string): Promise<AnotacaoDoPlano[]> {
  if (!podeVerClinico(ctx)) return []
  const linhas = await lerTodas<LinhaDoPlano & { clients: { tenant_id: string } | null }>((de, ate) => admin
    .from('treatment_plans')
    .select('id, name, created_at, branch_id, professional_notes, clients!inner(tenant_id)')
    .eq('client_id', clientId).eq('clients.tenant_id', ctx.tenantId!)
    .not('professional_notes', 'is', null)
    .order('created_at', { ascending: false }).order('id')
    .range(de, ate) as unknown as PromiseLike<{ data: (LinhaDoPlano & { clients: { tenant_id: string } | null })[] | null; error: { message: string } | null }>,
  'carregar as anotações dos planos')
  return anotacoesParaATela(ctx, linhas.filter(l => l.clients?.tenant_id === ctx.tenantId))
}
