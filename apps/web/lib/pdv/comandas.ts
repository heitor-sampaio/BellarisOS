import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerTodas } from '@/lib/db'
import { nomesDasMaquininhas } from '@/lib/financeiro/vezes-da-rede'
import { maquininhaDoRotulo } from '@/lib/financeiro/formas'
import { valorDoResgateNaDescricao } from '@/lib/financeiro/texto-do-pago-sem-dinheiro'
import { CHAVES_DA_VENDA } from '@/lib/pdv/parcelas-da-cliente'
import { procedimentosDosPlanos } from '@/lib/financeiro/procedimentos-do-plano'
import { nomeDoPlano } from '@/lib/plano-de-tratamento/nome'

/**
 * As comandas do PDV (PDV1/PDV2, a revisão do Heitor de 2026-11-13). A
 * situação sai do banco (`pdv_comandas`): aberta é a não cancelada sem o
 * lançamento vivo pago; paga, a que tem. Nada se conta aqui.
 */

import type { ComandaDoPdv, EstornoAnteriorDaComanda, SituacaoDoPdv } from './situacoes'
import { pagaEmDaComanda } from './situacoes'
export { SITUACOES_DO_PDV, situacaoDoPdv, type ComandaDoPdv, type SituacaoDoPdv } from './situacoes'

interface Linha {
  id: string; numero: number; origem: ComandaDoPdv['origem']; aberta_em: string; cancelada_em: string | null; cancelada_motivo: string | null
  client_id: string; cliente: string | null; appointment_id: string | null; procedimento: string | null
  profissional: string | null; agendado_para: string | null; atendimento_status: string | null
  valor: number | string; paga: boolean; paga_em: string | null; recebido: number | string | null; forma: string | null; estornada: boolean | null
  treatment_plan_id: string | null
  em_aberto: number | string | null; parcelas_em_aberto: number | null; proxima_parcela: string | null; produtos: number | null
  ja_pago: number | string | null
  formas: { forma: string; vezes: number | null; valor: number | string; bandeira?: string | null; maquininha?: string | null }[] | null
  desconto: number | string | null; fidelidade: number | string | null; voucher: string | null
  estorno_anterior: {
    quando: string; valor: number | string; forma: string | null; vezes: number | null
    desconto: number | string | null; fidelidade: number | string | null; voucher: string | null
  } | null
}

/** As comandas cujas clientes têm TODAS as tags (a régua do banco, `metrics_tem_as_tags`). */
async function dasClientesComAsTags(tenantId: string, linhas: Linha[], tags: readonly string[]): Promise<Linha[]> {
  const clientes = [...new Set(linhas.map(l => l.client_id).filter((id): id is string => !!id))]
  if (!clientes.length) return []
  const com = await lerTodas<{ client_id: string }>((de, ate) => createAdminClient()
    .rpc('clientes_com_as_tags', { p_tenant: tenantId, p_clientes: clientes, p_tags: [...tags] })
    .order('client_id').range(de, ate), 'conferir as tags das clientes das comandas')
  const ok = new Set(com.map(c => c.client_id))
  return linhas.filter(l => !!l.client_id && ok.has(l.client_id))
}

/** As comandas de UMA unidade na situação pedida; a janela é a do dia (pagas e canceladas). */
export async function comandasDoPdv(args: {
  tenantId: string; branchId: string; situacao: SituacaoDoPdv; de: Date; ate: Date
  /**
   * A15 da 45ª (CLAUDE.md §1, Tags): só as comandas das clientes com TODAS as
   * tags. A lista lida inteira (em páginas), e a régua no banco
   * (`clientes_com_as_tags`); a comanda sem cliente sai.
   */
  tags?: readonly string[]
}): Promise<ComandaDoPdv[]> {
  const admin = createAdminClient()
  const todas = await lerTodas<Linha>((de, ate) => admin
    .rpc('pdv_comandas', {
      p_tenant: args.tenantId, p_branch: args.branchId, p_situacao: args.situacao,
      p_de: args.de.toISOString(), p_ate: args.ate.toISOString(),
    })
    .order('aberta_em', { ascending: false }).order('id')
    .range(de, ate), 'carregar as comandas do PDV')
  const linhas = args.tags?.length ? await dasClientesComAsTags(args.tenantId, todas, args.tags) : todas
  // A15 da 26ª: o nome da maquininha do cartão (só com mais de uma na rede).
  const maquininhas = linhas.some(l => l.formas?.some(f => f.maquininha)) ? await nomesDasMaquininhas(args.tenantId) : null
  // A2 da 38ª (princípio 3): a comanda quitada depois (a última parcela do crediário, o
  // a receber) diz a hora do último pagamento — `paga_em` é a do fechamento.
  const quitadas = linhas.filter(l => l.paga && l.origem !== 'VENDA' && !(Number(l.em_aberto ?? 0) > 0))
  const ultimo = new Map<string, string>()
  const guardar = (chave: string | null, quando: string | null) => {
    if (chave && quando && (!ultimo.has(chave) || Date.parse(quando) > Date.parse(ultimo.get(chave)!))) ultimo.set(chave, quando)
  }
  const emLotes = (xs: readonly string[]) => Array.from({ length: Math.ceil(xs.length / 150) }, (_, i) => xs.slice(i * 150, (i + 1) * 150))
  for (const [coluna, ids] of [
    ['appointment_id', [...new Set(quitadas.filter(l => l.origem === 'ATENDIMENTO').map(l => l.appointment_id).filter(Boolean) as string[])]],
    ['treatment_plan_id', [...new Set(quitadas.filter(l => l.origem === 'PLANO').map(l => l.treatment_plan_id).filter(Boolean) as string[])]],
  ] as const) {
    for (const lote of emLotes(ids)) {
      const pagos = await lerTodas<{ appointment_id: string | null; treatment_plan_id: string | null; paid_at: string | null }>((de, ate) => admin
        .from('financial_transactions').select('appointment_id, treatment_plan_id, paid_at, branches!inner(tenant_id)')
        .eq('branches.tenant_id', args.tenantId).in(coluna, lote)
        .eq('type', 'INCOME').eq('is_paid', true).is('estorno_de', null)
        .or('notes.is.null,notes.neq.Estornada')
        .order('id').range(de, ate), 'ler o último pagamento das comandas')
      for (const t of pagos) guardar(coluna === 'appointment_id' ? t.appointment_id : t.treatment_plan_id, t.paid_at)
    }
  }
  // D3 da 49ª (PD-03): a comanda paga com o voucher e os pontos separa os dois. O lançamento guarda os dois juntos
  // (`loyalty_discount`); a parte dos pontos é a dos resgates dos pagamentos vivos do atendimento (o do atendimento
  // e o dos produtos levam o agendamento), com o valor que o banco grava na descrição.
  const pontosDe = new Map<string, number>()
  const comVoucherEPontos = [...new Set(linhas
    .filter(l => l.origem === 'ATENDIMENTO' && l.paga && l.voucher && Number(l.fidelidade ?? 0) > 0)
    .map(l => l.appointment_id).filter(Boolean) as string[])]
  for (const lote of emLotes(comVoucherEPontos)) {
    const resgates = await lerTodas<{ appointment_id: string | null; description: string | null; pagamento: unknown }>((de, ate) => admin
      .from('loyalty_transactions')
      .select('id, appointment_id, description, branches!inner(tenant_id), pagamento:financial_transactions!loyalty_transactions_transaction_id_fkey(estorno_de, notes)')
      .eq('branches.tenant_id', args.tenantId).eq('kind', 'RESGATE').in('appointment_id', lote)
      .order('id').range(de, ate), 'ler os pontos das comandas')
    for (const r of resgates) {
      const valor = valorDoResgateNaDescricao(r.description)
      // O pagamento do resgate (um só, pela chave): o estornado não conta.
      const pg = (Array.isArray(r.pagamento) ? r.pagamento[0] : r.pagamento) as { estorno_de: string | null; notes: string | null } | null | undefined
      if (!r.appointment_id || valor == null || !pg || pg.estorno_de || pg.notes === 'Estornada') continue
      pontosDe.set(r.appointment_id, Math.round(((pontosDe.get(r.appointment_id) ?? 0) + valor) * 100) / 100)
    }
  }
  // A5 da 67ª (PL-19, princípio 3): a comanda do plano sem nome dado pela rede se chama pelos
  // procedimentos dele, como na equipe e no app (`nomeDoPlano`; o banco diz "Plano de tratamento").
  const procsDosPlanos = await procedimentosDosPlanos(linhas.filter(l => l.origem === 'PLANO').map(l => l.treatment_plan_id))
  const emParcelas = await comandasEmParcelas(admin, args.tenantId, args.branchId, linhas
    .filter(l => l.paga && !l.estornada && !l.cancelada_em && Number(l.em_aberto ?? 0) > 0).map(l => l.id))
  return linhas.map(l => ({
    id: l.id, numero: l.numero, origem: l.origem, abertaEm: l.aberta_em, canceladaEm: l.cancelada_em, canceladaMotivo: l.cancelada_motivo,
    clienteId: l.client_id, cliente: l.cliente ?? '—', agendamentoId: l.appointment_id,
    procedimento: l.origem === 'PLANO' && l.treatment_plan_id ? nomeDoPlano(l.procedimento, procsDosPlanos.get(l.treatment_plan_id) ?? []) : l.procedimento,
    profissional: l.profissional, agendadoPara: l.agendado_para,
    atendimento: l.atendimento_status, valor: Number(l.valor), paga: l.paga,
    pagaEm: pagaEmDaComanda({ paga: l.paga, origem: l.origem, emAberto: Number(l.em_aberto ?? 0), pagaEm: l.paga_em },
      ultimo.get((l.origem === 'PLANO' ? l.treatment_plan_id : l.appointment_id) ?? '')),
    recebido: l.recebido == null ? null : Number(l.recebido), forma: l.forma, estornada: !!l.estornada,
    planoId: l.treatment_plan_id,
    emAberto: Number(l.em_aberto ?? 0), parcelasEmAberto: l.parcelas_em_aberto ?? 0, proximaParcela: l.proxima_parcela, produtos: l.produtos ?? 0,
    emParcelas: emParcelas.has(l.id),
    jaPago: Number(l.ja_pago ?? 0),
    // D3, A1 e A2 da 17ª: as formas, os descontos e o estorno anterior (do banco).
    // A1 da 19ª: e a bandeira do cartão.
    formas: (l.formas ?? []).map(f => ({ forma: f.forma, vezes: Number(f.vezes ?? 1), valor: Number(f.valor), bandeira: f.bandeira ?? null, maquininha: maquininhaDoRotulo(maquininhas, f.maquininha) })),
    desconto: Number(l.desconto ?? 0), fidelidade: Number(l.fidelidade ?? 0), voucher: l.voucher ?? null,
    pontos: l.appointment_id ? pontosDe.get(l.appointment_id) ?? 0 : 0,
    estornoAnterior: l.estorno_anterior ? {
      quando: l.estorno_anterior.quando, valor: Number(l.estorno_anterior.valor), forma: l.estorno_anterior.forma,
      vezes: Number(l.estorno_anterior.vezes ?? 1), desconto: Number(l.estorno_anterior.desconto ?? 0),
      fidelidade: Number(l.estorno_anterior.fidelidade ?? 0), voucher: l.estorno_anterior.voucher ?? null,
    } satisfies EstornoAnteriorDaComanda : null,
  }))
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const emLotesDe150 = (xs: readonly string[]) => Array.from({ length: Math.ceil(xs.length / 150) }, (_, i) => xs.slice(i * 150, (i + 1) * 150))

/**
 * A3 da 60ª simulação (CR-06; princípio 3): das comandas fechadas com valor a
 * receber, as que o têm em PARCELAS do crediário — o lançamento em aberto com
 * número e total de parcela, a mesma régua do título da comanda
 * (`tituloDoEmAbertoDaComanda`). O topo dizia "1 venda com parcelas a receber"
 * para o valor único. As chaves da venda ligam a comanda aos lançamentos, como
 * em `parcelasEmAbertoDaCliente`; só os desta unidade.
 */
async function comandasEmParcelas(
  admin: ReturnType<typeof createAdminClient>, tenantId: string, branchId: string, ids: readonly string[],
): Promise<Set<string>> {
  const em = new Set<string>()
  if (!ids.length) return em
  type Chaves = Partial<Record<(typeof CHAVES_DA_VENDA)[number] | 'appointment_id', string | null>> & { id: string }
  const comandas: Chaves[] = []
  for (const lote of emLotesDe150(ids)) {
    comandas.push(...await lerTodas<Chaves>((de, ate) => admin.from('comandas')
      .select('id, appointment_id, client_package_id, procedure_sale_id, product_sale_id, credito_vendido_id, treatment_plan_id')
      .eq('tenant_id', tenantId).in('id', lote).order('id').range(de, ate), 'ler as vendas das comandas a receber'))
  }
  // Os produtos acrescentados na comanda do atendimento são recebidos junto (lançamentos com a venda deles).
  const doAtendimento = comandas.filter(c => c.appointment_id).map(c => c.id)
  const produtos: { comanda_id: string; product_sale_id: string }[] = []
  for (const lote of emLotesDe150(doAtendimento)) {
    produtos.push(...await lerTodas<{ comanda_id: string; product_sale_id: string }>((de, ate) => admin.from('comanda_itens')
      .select('comanda_id, product_sale_id').eq('tenant_id', tenantId).in('comanda_id', lote).not('product_sale_id', 'is', null)
      .order('comanda_id').order('product_sale_id').range(de, ate), 'ler os produtos das comandas a receber'))
  }
  // Cada chave (a coluna e o id) leva às comandas dela.
  const donos = new Map<string, Set<string>>()
  const ligar = (coluna: string, valor: string | null | undefined, comanda: string) => {
    if (!valor || !UUID.test(valor)) return
    const k = `${coluna}:${valor}`
    donos.set(k, (donos.get(k) ?? new Set()).add(comanda))
  }
  for (const c of comandas) for (const k of ['appointment_id', ...CHAVES_DA_VENDA] as const) ligar(k, c[k], c.id)
  for (const p of produtos) ligar('product_sale_id', p.product_sale_id, p.comanda_id)
  const porColuna = new Map<string, string[]>()
  for (const k of donos.keys()) {
    const [coluna, valor] = k.split(':') as [string, string]
    porColuna.set(coluna, [...(porColuna.get(coluna) ?? []), valor])
  }
  for (const [coluna, valores] of porColuna) {
    for (const lote of emLotesDe150(valores)) {
      const abertas = await lerTodas<Record<string, string | null>>((de, ate) => admin.from('financial_transactions')
        .select('id, appointment_id, client_package_id, procedure_sale_id, product_sale_id, credito_vendido_id, treatment_plan_id')
        .eq('branch_id', branchId).eq('type', 'INCOME').eq('is_paid', false).is('estorno_de', null).gt('amount', 0)
        .or('notes.is.null,notes.neq.Estornada')
        .not('parcela_numero', 'is', null).not('parcela_total', 'is', null)
        .in(coluna, lote).order('id').range(de, ate), 'ler as parcelas das comandas a receber')
      for (const a of abertas) for (const c of donos.get(`${coluna}:${a[coluna]}`) ?? []) em.add(c)
    }
  }
  return em
}
