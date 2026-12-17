import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedBranchProfessionals } from '@/lib/cached-queries'
import { sessoesDoPlanoParaCheckout } from '@/lib/checkout/sessoes-do-plano'
import type { CheckoutPlan } from '@/components/branch/checkout-wizard'
import { ler } from '@/lib/db'
import { precosDoPlano } from '@/lib/checkout/desconto-do-plano'
import { pacoteEquivalente } from '@/lib/checkout/pacote-equivalente'
import { catalogoDePacotes } from '@/lib/pacotes/leitura'
import { redeTemRecurso } from '@estetica-os/nucleo/lib/planos/da-rede'
import { equipeDaVenda } from '@/lib/vendas/equipe-da-venda'
import { contratoAssinadoDoPlano, contratoEmAbertoDoPlano, contratoSemDocumentoDaCliente } from '@/lib/documentos/plano'
import { faltaParaOContratoDoPlano } from '@/lib/documentos/falta-no-cadastro'
import { combinadoDoPlano } from '@/lib/plano-de-tratamento/desconto-combinado'

/**
 * Monta o que o `CheckoutWizard` precisa para um plano.
 *
 * Mora aqui, e não dentro da página, porque o mesmo wizard roda em dois lugares:
 * na página `/checkout/[planId]` e dentro da tela do atendimento, quando quem
 * atende fecha a venda sem sair da sala.
 *
 * ⚠️ Não é um arquivo `'use server'`: quem chama já conferiu a permissão. A
 * autorização mora na página e na action, não aqui.
 */
export async function montarCheckoutPlan(
  planId:   string,
  branchId: string,
  branchName: string,
  tenantId: string,
  /** A anotação do profissional é prontuário: quem não vê clínico recebe nula. */
  veClinico: (professionalId: string | null) => boolean = () => false,
  /** Quem abre o checkout (o "(você)" do "Quem vendeu"). */
  euId: string | null = null,
  /** A18 da 12ª: quem vê a comissão de todos (`veComissaoDeTodos`) lê a de cada um no "Quem vendeu"; os outros, só a própria. */
  veComissoes = false,
): Promise<{ plan?: CheckoutPlan; clientId?: string; error?: string }> {
  const admin = createAdminClient()

  const planRaw = await ler(admin
    .from('treatment_plans')
    .select('id, name, status, professional_notes, professional_id, client_id, branch_id, vendido_por, desconto_combinado_tipo, desconto_combinado_valor, clients(name, document, documento_numero, documento_tipo, birth_date, responsavel_nome, responsavel_cpf, phone)')
    .eq('id', planId)
    .eq('branch_id', branchId)
    .maybeSingle(), 'carregar o plano do checkout')

  if (!planRaw) return { error: 'Plano não encontrado.' }
  // O receber do plano é no PDV, depois do aceite (PT1b): só o plano aceito e
  // ainda não recebido se recebe.
  if (planRaw.status === 'DRAFT' || planRaw.status === 'PROPOSED') {
    return { error: 'Aceite o plano antes de receber.', clientId: planRaw.client_id as string }
  }
  if (planRaw.status !== 'ACCEPTED') {
    return { error: 'Este plano já foi fechado.', clientId: planRaw.client_id as string }
  }
  const jaRecebido = await ler(admin.from('financial_transactions').select('id').eq('treatment_plan_id', planId)
    .eq('type', 'INCOME').is('estorno_de', null).or('notes.is.null,notes.neq.Estornada').limit(1), 'conferir se o plano foi recebido')
  if ((jaRecebido ?? []).length) {
    return { error: 'Este plano já foi recebido.', clientId: planRaw.client_id as string }
  }

  type RawClient = {
    name: string; document: string | null; documento_numero: string | null; documento_tipo: string | null; phone: string | null
    birth_date: string | null; responsavel_nome: string | null; responsavel_cpf: string | null
  }
  const cli = planRaw.clients as unknown as RawClient | null

  const [sessions, precos, professionalsRaw, medRecordRaw, branchesRaw, pacotes, equipe, contratoAssinado, contratoSemDocumento, configDaComissao, contratoFaltaDados, contratoEmAberto] = await Promise.all([
    // D3 da 25ª: sem a trava do Atendimento — quem chama já conferiu quem recebe.
    // D2 da 25ª: ao preço de TABELA, que fecha com o subtotal; o desconto aparece à parte.
    sessoesDoPlanoParaCheckout(tenantId, planId, { precoDeTabela: true }),
    // O total é o de ANTES do desconto: depois de um checkout que falhou no
    // meio, os preços do plano já estão rateados, e o desconto é dado de novo
    // sobre o valor original.
    precosDoPlano(planId),
    getCachedBranchProfessionals(branchId, tenantId),
    ler(admin.from('medical_records').select('id').eq('client_id', planRaw.client_id).maybeSingle(), 'buscar o prontuário do cliente'),
    ler(admin.from('branches').select('id, name').eq('tenant_id', tenantId).eq('is_active', true).order('name'), 'carregar as unidades'),
    // Os pacotes à venda na unidade, para sugerir o equivalente (2026-10-21).
    redeTemRecurso(tenantId, 'pacotes').then(tem => tem ? catalogoDePacotes(tenantId, { branchId, soAtivos: true }) : []),
    // "Quem vendeu" (decisão 4 da 7ª): a equipe que alcança a unidade, como nas outras vendas.
    equipeDaVenda(tenantId, branchId, euId, veComissoes),
    // A36 da 9ª: o contrato já assinado — o checkout parte do pagamento dele.
    contratoAssinadoDoPlano(tenantId, planId),
    // A35 da 9ª: o contrato vai sem o documento da cliente? Avisa antes de emitir.
    contratoSemDocumentoDaCliente(tenantId, cli),
    // C42: a "Venda de plano" da clínica, para dizer a comissão antes de vender.
    ler(admin.from('commission_configs').select('plano_pct').eq('tenant_id', tenantId).maybeSingle(), 'ler a comissão de venda do plano'),
    // A2 da 73ª: o que o contrato do plano da rede pede do cadastro e falta.
    faltaParaOContratoDoPlano(tenantId, planRaw.client_id as string),
    // O Heitor, 17/12, fora da lista: o contrato emitido e ainda não assinado — o checkout parte do pagamento dele.
    contratoEmAbertoDoPlano(tenantId, planId),
  ])

  return {
    clientId: planRaw.client_id as string,
    plan: {
      id:                planRaw.id as string,
      // D4 da 68ª: o título do "Receber o plano" é o nome dado pela rede (PL-19).
      nome:              (planRaw.name as string | null) ?? null,
      status:            planRaw.status as string,
      professionalNotes: veClinico((planRaw.professional_id as string | null) ?? null)
        ? ((planRaw.professional_notes as string | null) ?? null) : null,
      clientName:        cli?.name ?? '—',
      clientDocument:    cli?.document ?? null,
      clientPhone:       cli?.phone ?? null,
      clientId:          planRaw.client_id as string,
      branchName,
      medicalRecordId:   medRecordRaw?.id ?? null,
      sessions,
      total:             precos.subtotal,
      professionals:    ((professionalsRaw ?? []) as { id: string; name: string }[]).map(p => ({ id: p.id, name: p.name })),
      branches:         ((branchesRaw      ?? []) as { id: string; name: string }[]).map(b => ({ id: b.id, name: b.name })),
      currentBranchId:  branchId,
      pacoteEquivalente: pacoteEquivalente(sessions, precos.subtotal, pacotes),
      equipe,
      // A13 da 13ª: quem vendeu, guardado desde a documentação, volta em outra aba.
      vendidoPor:        (planRaw.vendido_por as string | null) ?? null,
      comissaoDoPlanoPct: configDaComissao?.plano_pct != null ? Number(configDaComissao.plano_pct) : null,
      contratoAssinado,
      contratoEmAberto,
      contratoSemDocumento,
      contratoFaltaDados,
      // 22ª A20: o desconto do plano combinado no editor — o checkout parte dele.
      descontoCombinado: combinadoDoPlano(planRaw as { desconto_combinado_tipo?: string | null; desconto_combinado_valor?: number | string | null }),
    },
  }
}
