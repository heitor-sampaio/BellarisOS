'use server'

import { z } from 'zod'
import { getTenantContext, assertPermission, alcancaUnidade, vistaPessoal, can } from '@/lib/auth'
import { semAcesso } from '@/lib/sem-acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { documentosDoAgendamento } from '@/lib/documentos/leitura'
import { documentoNaJanela, type DocumentoDaJanela } from '@/lib/documentos/na-janela'
import { faltandoDoCadastro, COLUNAS_DA_CLIENTE_NOS_DOCUMENTOS } from '@/lib/documentos/falta-no-cadastro'
import { colheOsDocumentos, semOMotivoSeNaoVe } from '@/lib/documentos/acesso'
import { quemCompletaOCadastro } from '@/lib/equipe/quem-desfaz'
import { textoDeQuemCompletaOCadastro } from '@/lib/equipe/textos-de-quem-pode'

/**
 * Os termos e contratos de um agendamento, para a JANELA da agenda (A34 da 6ª
 * simulação, 2026-11-04): a janela não dizia se o termo que bloqueia o início
 * estava assinado — só a sessão dizia. Só o título, a situação e se bloqueia
 * (nada do conteúdo); o agendamento da rede e ao alcance da unidade. Na vista
 * pessoal da agenda (SM2), só o dela. A forma de cada linha é
 * `documentoNaJanela` (lib/documentos/na-janela.ts).
 */
export async function documentosDaJanela(appointmentId: string): Promise<DocumentoDaJanela[]> {
  const ctx = await getTenantContext()
  const pessoal = vistaPessoal(ctx, 'agenda')
  if (!can(ctx, 'agenda', 'VIEW') && !pessoal) throw semAcesso()
  if (!z.string().uuid().safeParse(appointmentId).success) return []
  const ap = await ler(createAdminClient().from('appointments').select('id, branch_id, client_id, professional_id, branches!inner(tenant_id)')
    .eq('id', appointmentId).eq('branches.tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o agendamento') as
    { id: string; branch_id: string; client_id: string | null; professional_id: string | null } | null
  if (!ap || !alcancaUnidade(ctx, ap.branch_id)) return []
  if (pessoal && ap.professional_id !== pessoal) return []
  // O motivo da dispensa, só a quem vê os documentos da cliente (o Heitor, 17/12, fora da lista).
  const docs = semOMotivoSeNaoVe(ctx, await documentosDoAgendamento(ctx.tenantId!, ap.id))
  // Colhe quem está na janela (o Heitor, 2026-11-16: colher não pede o módulo
  // Documentos, que é o dos modelos) — com os Documentos no plano da rede.
  const colhe = colheOsDocumentos(ctx)
  const completa = can(ctx, 'clients', 'MANAGE')
  const linhas = docs.map(d => documentoNaJanela(d, { colhe, completa, clienteId: ap.client_id }))
  // D3 da 46ª (DD-02): a quem não completa, os nomes de quem completa (da unidade do agendamento).
  if (!linhas.some(l => l.quemCompleta)) return linhas
  const texto = textoDeQuemCompletaOCadastro(await quemCompletaOCadastro(ctx.tenantId!, ap.branch_id).catch(() => null))
  return linhas.map(l => l.quemCompleta ? { ...l, quemCompleta: texto } : l)
}

export interface FaltaNoCadastroDoTermo {
  titulo:   string
  bloqueia: boolean
  /** "Data de nascimento", "CPF" — sem "Cliente · ". */
  faltando: string[]
}

/**
 * A17 da 12ª simulação (2026-11-11; princípio 3): o termo do Peeling só dizia
 * "Faltam dados: Data de nascimento" DEPOIS de agendado — a F55 (A9 da 11ª)
 * levou o aviso à janela do agendamento, não ao Agendar. Aqui, antes de agendar:
 * os modelos ligados ao procedimento (o termo, o contrato e os outros
 * documentos), as variáveis do
 * CADASTRO (cliente e responsável) obrigatórias que a ficha não tem — a mesma
 * régua da montagem (`variavelObrigatoria`, `valoresDoDocumento`). Só avisa
 * (princípio 2): o agendamento segue. Acessório: falhou, sem aviso.
 */
export async function faltaNoCadastroAoAgendar(clientId: string, procedureId: string): Promise<{
  termos: FaltaNoCadastroDoTermo[]; podeCompletar: boolean
  /**
   * A9 da 16ª (princípio 3): os documentos que BLOQUEIAM o início, pelo nome —
   * o "Para assinar · bloqueia" só aparecia no card e na ficha, depois de agendado.
   */
  bloqueiam: string[]
} | null> {
  try {
    const ctx = await getTenantContext()
    assertPermission(ctx, 'agenda', 'MANAGE')
    if (!z.string().uuid().safeParse(clientId).success || !z.string().uuid().safeParse(procedureId).success) return null
    const admin = createAdminClient()
    const [proc, cli] = await Promise.all([
      ler(admin.from('procedures').select('consent_template_id, contract_template_id, outros_documentos')
        .eq('id', procedureId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar os modelos do procedimento') as
        Promise<{ consent_template_id: string | null; contract_template_id: string | null; outros_documentos: string[] | null } | null>,
      ler(admin.from('clients')
        .select(COLUNAS_DA_CLIENTE_NOS_DOCUMENTOS)
        .eq('id', clientId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o cadastro da cliente'),
    ])
    // Os "Outros documentos" (DC1b) também nascem ao agendar o avulso.
    const ids = [...new Set([proc?.consent_template_id, proc?.contract_template_id, ...(proc?.outros_documentos ?? [])].filter((x): x is string => !!x))]
    if (!cli || !ids.length) return null
    const [modelos, versoes] = await Promise.all([
      ler(admin.from('document_templates').select('id, name, enforcement, current_version')
        .in('id', ids).eq('tenant_id', ctx.tenantId!).eq('is_active', true), 'buscar os modelos') as
        Promise<{ id: string; name: string; enforcement: string; current_version: number }[] | null>,
      ler(admin.from('document_template_versions').select('template_id, version, variables')
        .in('template_id', ids).eq('tenant_id', ctx.tenantId!), 'buscar as versões dos modelos') as
        Promise<{ template_id: string; version: number; variables: string[] | null }[] | null>,
    ])
    const termos: FaltaNoCadastroDoTermo[] = []
    for (const m of modelos ?? []) {
      const versao = (versoes ?? []).find(v => v.template_id === m.id && v.version === m.current_version)
      // A régua da montagem, a mesma do PDV antes de vender o pacote (A6 da 18ª).
      const faltando = faltandoDoCadastro(versao?.variables ?? [], cli as Record<string, unknown>)
      if (faltando.length) termos.push({ titulo: m.name, bloqueia: m.enforcement === 'BLOQUEIA', faltando })
    }
    const bloqueiam = (modelos ?? []).filter(m => m.enforcement === 'BLOQUEIA').map(m => m.name)
    return termos.length || bloqueiam.length ? { termos, podeCompletar: can(ctx, 'clients', 'MANAGE'), bloqueiam } : null
  } catch (e) {
    console.error('[agenda] o que falta no cadastro para os termos:', e instanceof Error ? e.message : e)
    return null
  }
}
