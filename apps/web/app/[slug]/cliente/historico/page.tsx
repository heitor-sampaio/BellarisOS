import { situacaoDoVencimento, emAbertoSemVencimento } from '@/lib/financeiro/vencimentos'
import { unidadesParaLer } from '@/lib/unidades/da-tela'
import { fusoValido } from '@/lib/unidades/fuso'
import { relogioForaDeBrasilia } from '@/lib/unidades/hora-da-unidade'
import { getTenantContext, assertClient } from '@/lib/auth'
import { getAtendimentosAReceber } from '@/lib/metrics/a-receber'
import { createAdminClient } from '@/lib/supabase/admin'
import { assinadosDoCliente } from '@/lib/documentos/leitura'
import { ler, lerTodas } from '@/lib/db'
import { formaDoLancamento } from '@/lib/financeiro/formas'
import { lancamentoAPagarNaUnidade, semADividaRepetida } from '@/lib/financeiro/a-pagar-na-unidade'
import { juntarAsFormasDaParcela, formaERecibosDaLinha } from '@/lib/financeiro/formas-da-parcela'
import { CLIENT_DOCS_BUCKET, getSignedUrls } from '@/lib/storage'
import { HistoricoTabs } from '@/components/client-portal/historico-tabs'
import { notasDaAvaliacao, type NotaNaTela } from '@/lib/avaliacao/notas'
import { notasDosProcedimentos } from '@/lib/avaliacao/leitura'
import { ordemDosPagamentosDoApp } from '@/lib/clientes/ordem-dos-pagamentos'
import { abaDoHistoricoNoApp, textoDoHorarioNoHistorico } from '@/lib/clientes/textos-do-app'
import { textoDoConcluido } from '@/lib/agenda/hora-real'
import { descontosDosLancamentos } from '@/lib/financeiro/desconto-do-lancamento'
import { pagosComFidelidade, type LancamentoSemDinheiro } from '@/lib/financeiro/pago-sem-dinheiro'
import { configDaRede } from '@/lib/fidelidade/leitura'
import { falaDaRedeDoPortal } from '@/lib/clientes/nome-da-rede'
import { notaDoPagamentoQueVoltouParaACliente } from '@/lib/financeiro/notas-do-lancamento'
import { creditoDasDevolucoesDosLancamentos } from '@/lib/financeiro/devolucao-em-credito'

// -- Types ----------------------------------------------------------
export type ProcedimentoItem = {
  id:                  string
  scheduled_at:        string
  procedure_name:      string
  professional_name:   string | null
  /** D11 da 42ª (AG-24): "marcado para 07:30 · concluído às 07:17" — a hora real, como a Agenda do app; sem ela, a marcada. */
  horario:             string
  confirmed:           boolean
  /** F17-3: as notas que ela deu — "Atendimento" e cada procedimento pelo nome. */
  notas:               NotaNaTela[]
  /** O comentário que ela deixou ao avaliar (J-26: não voltava ao histórico). */
  feedback:            string | null
  /** A unidade do atendimento, quando a clínica tem mais de uma (A53 da 8ª). */
  unidade?:            string | null
}

/**
 * O que veio do sistema de ANTES (A42 da 10ª simulação): as sessões feitas nos
 * pacotes trazidos de fora e a última visita da planilha. Não vira atendimento
 * — sem data, profissional nem nota que não existiram (a migração, crm-inbox.md).
 */
export type DeAntesDoSistema = {
  sessoes:      { procedimento: string; quantas: number }[]
  /** AAAA-MM-DD (o dia gravado). */
  ultimaVisita: string | null
}

export type PagamentoItem = {
  id:             string
  description:    string
  amount:         number
  payment_method: string | null
  cartao_vezes:   number | null
  is_paid:        boolean
  paid_at:        string | null
  procedure_name: string | null
  /** O vencimento da parcela/conta a receber (A64), AAAA-MM-DD. */
  vencimento?:    string | null
  /** D13 da 9ª: em aberto com o vencimento antes de hoje. */
  vencida?:       boolean
  /** "Parcela 2 de 3" (A64). */
  parcela?:       string | null
  /** A forma pronta (`formaDoLancamento`): a parcela do crediário sem meio é "Com a clínica" (D6); a parcela em várias formas, as formas (D8 da 36ª). */
  forma?:         string | null
  /** D8 da 36ª (CR-07): o recibo de cada forma da parcela (uma forma: um recibo, sem rótulo). */
  recibos?:       { id: string; forma: string | null }[]
  /** A4 da 36ª (princípio 3): o em aberto sem data diz "Sem vencimento", não a criação. */
  semVencimento?: boolean
  /** A46: o estorno devolvido à cliente (a contra-transação): dinheiro que SAIU, com o sinal. */
  estorno?:       boolean
  /** A46: o pagamento de um pacote cancelado — o dia do cancelamento. */
  pacoteCancelado?: string | null
  /** D7 da 39ª (AG-56): o desconto do que ela pagou, com o motivo — "Desconto R$ 18,00 · aniversário" (o do recibo). */
  desconto?:      string | null
  /** D1 da 82ª (AG-56, PD-03): o que os pontos e o voucher pagaram — o texto da equipe ("Pago com pontos: R$ 30,00"). */
  fidelidade?:    string | null
  /** O atendimento avulso concluído e não pago (A64): não é um lançamento, é `atendimentos_a_receber`. */
  aPagarNaUnidade?: boolean
  /** O atendimento do lançamento: a dívida que já está no "a receber" aparece uma vez só. */
  atendimentoId?: string | null
  /** Estornado: o dinheiro voltou — não é "Pago" nem tem recibo (como o Financeiro do app). */
  estornado?:     boolean
  /** O dia de referência (o do pagamento; o vencimento no em aberto): a ordem da lista (D17). */
  referencia?:    string
  /** A57 da 12ª e D6 da 41ª: o que voltou do pagamento — "R$ 180,00 pagos · R$ 90,00 voltaram como Crédito em <a rede>". */
  devolvidoEmParte?: string | null
}

export type DocumentoItem = {
  id:         string
  name:       string
  category:   string
  file_url:   string
  created_at: string
} | {
  id:         string
  title:      string
  signed_at:  string
  signed_via: string | null
  kind:       'consent'
}

// -- Linhas como os selects as pedem ------------------------------
type AtendimentoLido = {
  id: string; scheduled_at: string; completed_at: string | null; client_confirmed_at: string | null
  procedure_rating: number | null; client_rating: number | null; client_feedback: string | null
  procedures: { name: string } | null; professionals: { name: string } | null
  branches?: { name: string; tenant_id: string; fuso: string | null } | null
}
type PagamentoLido = {
  id: string; description: string; amount: number | string; payment_method: string | null; cartao_vezes: number | null; cartao_bandeira: string | null
  is_paid: boolean; paid_at: string | null; notes: string | null; created_at: string
  due_date: string | null; data_de_referencia: string | null; parcela_numero: number | null; parcela_total: number | null
  type: string; category: string | null; valor_antes_do_estorno: number | string | null
  sale_discount: number | string | null; desconto_motivo: string | null
  product_sale_id: string | null; client_package_id: string | null; procedure_sale_id: string | null; treatment_plan_id: string | null
  loyalty_discount: number | string | null
  client_packages: { cancelado_em: string | null } | null
  appointment_id: string | null
  appointments: { procedures: { name: string } | null } | null
}
type DocumentoLido = { id: string; name: string; category: string; file_path: string; created_at: string; momento: string | null }
const CANAL_NO_PORTAL: Record<string, string> = { CLINICA: 'presencialmente', PAPEL: 'no papel', PORTAL: 'pelo portal', LINK: 'por link' }

export default async function HistoricoPage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ aba?: string }>
}) {
  const [{ slug }, { aba }] = await Promise.all([params, searchParams])
  const { credito: creditoNaRede } = await falaDaRedeDoPortal(slug)
  const ctx = await getTenantContext()
  assertClient(ctx)

  const admin = createAdminClient()
  // O "hoje" do vencimento é o da unidade do endereço (F64, C4).
  const fuso = fusoValido((await ler(admin.from('branches').select('fuso').eq('slug', slug).maybeSingle(),
    'buscar o fuso da unidade') as { fuso: string | null } | null)?.fuso)

  const [procedimentosRes, pagamentosRes, docsRes, consentRes] = await Promise.all([
    // Procedimentos = appointments concluídos
    lerTodas((de, ate) => admin.from('appointments')
      .select('id, scheduled_at, completed_at, client_confirmed_at, procedure_rating, client_rating, client_feedback, procedures(name), professionals:users!professional_id(name), branches(name, tenant_id, fuso)')
      .eq('client_id', ctx.clientId!)
      .eq('status', 'COMPLETED')
      .order('scheduled_at', { ascending: false }).order('id')
      .range(de, ate), 'carregar os atendimentos'),

    // Pagamentos = transações financeiras ligadas ao cliente
    lerTodas((de, ate) => admin.from('financial_transactions')
      .select(`
        id, description, amount, payment_method, cartao_vezes, cartao_bandeira, is_paid, paid_at, notes, created_at,
        due_date, data_de_referencia, parcela_numero, parcela_total, type, category, valor_antes_do_estorno,
        sale_discount, desconto_motivo, product_sale_id, client_package_id, procedure_sale_id, treatment_plan_id, loyalty_discount,
        client_packages(cancelado_em),
        appointment_id, appointments(procedures(name))
      `)
      // Pela ficha, não pelo agendamento: o pagamento de um plano não tem
      // agendamento, e ficava fora da lista do próprio cliente.
      .eq('client_id', ctx.clientId!)
      // A46: o estorno devolvido a ela também (era só a receita).
      .or('type.eq.INCOME,category.eq.Estorno')
      .order('created_at', { ascending: false }).order('id')
      .range(de, ate), 'carregar os pagamentos'),

    // Documentos = só os arquivos que a clínica ENVIOU à cliente (decisão do
    // Heitor, 2026-10-30). A foto clínica, o exame e o laudo anexados ficam
    // com a equipe até alguém enviar pela ficha (`enviado_em`). A data é a
    // do envio.
    lerTodas((de, ate) => admin.from('client_documents')
      .select('id, name, category, file_path, momento, created_at:enviado_em')
      .eq('client_id', ctx.clientId!)
      .is('apagado_em', null)
      .not('enviado_em', 'is', null)
      .order('enviado_em', { ascending: false }).order('id')
      .range(de, ate), 'carregar os documentos'),

    // Termos e contratos assinados (os de agora e o legado do checkout antigo).
    assinadosDoCliente(null, ctx.clientId!),
  ])

  // -- Procedimentos ----------------------------------------------
  const lidos = (procedimentosRes ?? []) as unknown as AtendimentoLido[]
  // F17-3: as notas que ela deu a cada procedimento.
  const notasDasAvaliacoes = await notasDosProcedimentos(admin, lidos.filter(r => r.client_confirmed_at).map(r => r.id))
  // A53 da 8ª: com mais de uma unidade, cada atendimento diz onde foi.
  const redeDosAtendimentos = lidos.find(r => r.branches?.tenant_id)?.branches?.tenant_id ?? null
  const variasUnidades = redeDosAtendimentos
    // A desativada onde ela foi atendida conta (F72, lib/unidades/da-tela).
    ? (await unidadesParaLer(redeDosAtendimentos)).length > 1
    : false
  const procedimentos: ProcedimentoItem[] = lidos.map(r => {
    // O relógio da unidade do atendimento (F62), como o cartão da Agenda do app.
    const fusoDoAtendimento = fusoValido(r.branches?.fuso)
    const horaMarcada = new Date(r.scheduled_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: fusoDoAtendimento })
    return {
    id:                  r.id,
    scheduled_at:        r.scheduled_at,
    procedure_name:      r.procedures?.name ?? 'Procedimento',
    professional_name:   r.professionals?.name ?? null,
    // FU-04 (A4 da 58ª): fora de Brasília, o relógio da unidade dele ("· Horário de Manaus").
    horario:             [textoDoHorarioNoHistorico(horaMarcada, textoDoConcluido(r.scheduled_at, r.completed_at, fusoDoAtendimento)),
      relogioForaDeBrasilia(fusoDoAtendimento)].filter(Boolean).join(' · '),
    confirmed:           r.client_confirmed_at != null,
    notas:               notasDaAvaliacao({ client_rating: r.client_rating, procedure_rating: r.procedure_rating, procedureName: r.procedures?.name ?? 'Procedimento' },
      notasDasAvaliacoes.get(r.id) ?? []),
    feedback:            r.client_feedback?.trim() || null,
    unidade:             variasUnidades ? r.branches?.name ?? null : null,
  }
  })

  // -- Pagamentos -------------------------------------------------
  // D8 da 36ª (CR-07): a parcela paga em várias formas é UMA linha, como na equipe.
  // D7 da 39ª (AG-56, princípio 3): o pago com desconto diz o desconto — o mesmo texto da equipe e do recibo.
  const descontos = await descontosDosLancamentos((pagamentosRes ?? []) as unknown as PagamentoLido[])
  const ficha = await ler(admin.from('clients').select('tenant_id, ultima_visita_antes').eq('id', ctx.clientId!).maybeSingle(), 'buscar a ficha') as { tenant_id: string; ultima_visita_antes: string | null } | null
  // D1 da 82ª (AG-56, PD-03, princípio 3): o pago com pontos ou voucher diz a forma, como na equipe; desligada, nada.
  const comFidelidade: Record<string, string> = ficha && (await configDaRede(ficha.tenant_id, admin)).enabled
    ? await pagosComFidelidade((pagamentosRes ?? []) as unknown as LancamentoSemDinheiro[]) : {}
  // D6 da 41ª (EX-11, PR-08): a parte da venda devolvida que virou crédito diz que virou — como no Financeiro do app.
  const emCredito = ficha
    ? await creditoDasDevolucoesDosLancamentos(ficha.tenant_id, (pagamentosRes ?? []) as { product_sale_id?: string | null }[])
    : {}
  const pagamentosLidos: PagamentoItem[] = juntarAsFormasDaParcela((pagamentosRes ?? []) as unknown as PagamentoLido[]).map(r => ({
    id:             r.id,
    description:    r.description,
    amount:         Number(r.amount),
    payment_method: r.payment_method,
    cartao_vezes:   r.cartao_vezes,
    is_paid:        Boolean(r.is_paid),
    paid_at:        r.paid_at,
    procedure_name: r.appointments?.procedures?.name ?? null,
    estornado:      r.notes === 'Estornada',
    // A64: o vencimento e a parcela — "Pendente" sozinho não dizia quando.
    vencimento:     r.is_paid ? null : (r.due_date ?? r.data_de_referencia ?? null),
    semVencimento:  emAbertoSemVencimento({ pago: Boolean(r.is_paid), vencimento: r.due_date, estornado: r.notes === 'Estornada' }),
    // D7 da 54ª (AC-01): a comanda do atendimento fechada em "A receber", sem data, é "A pagar na unidade" — como o atendimento sem lançamento.
    aPagarNaUnidade: lancamentoAPagarNaUnidade({ pago: Boolean(r.is_paid), vencimento: r.due_date, estornado: r.notes === 'Estornada',
      atendimentoId: r.appointment_id, tipo: r.type, categoria: r.category }),
    atendimentoId:  r.appointment_id,
    // D13 da 9ª: "Vencida em 05/11" (o dia decidido aqui, no servidor).
    vencida:        !r.is_paid && r.notes !== 'Estornada' && situacaoDoVencimento(r.due_date, new Date(), fuso) === 'VENCIDA',
    parcela:        r.parcela_numero && r.parcela_total && r.parcela_total > 1 ? `Parcela ${r.parcela_numero} de ${r.parcela_total}` : null,
    ...formaERecibosDaLinha(r, formaDoLancamento({ metodo: r.payment_method, vezes: r.cartao_vezes, bandeira: r.cartao_bandeira, pago: Boolean(r.is_paid), parcela: r.parcela_numero, credito: creditoNaRede }), creditoNaRede),
    estorno:        r.type === 'EXPENSE' && r.category === 'Estorno',
    pacoteCancelado: r.client_packages?.cancelado_em ?? null,
    desconto:       r.notes === 'Estornada' || r.category === 'Estorno' ? null : descontos[r.id] ?? null,
    fidelidade:     comFidelidade[r.id] ?? null,
    devolvidoEmParte: r.type === 'INCOME' && r.category !== 'Estorno'
      ? notaDoPagamentoQueVoltouParaACliente({ type: r.type, amount: r.amount, is_paid: Boolean(r.is_paid), notes: r.notes, valor_antes_do_estorno: r.valor_antes_do_estorno }, emCredito[r.id] ?? 0, creditoNaRede)
      : null,
    // D17 da 8ª: a mesma ordem do Financeiro do app (era a da criação: 2/2 antes da 1/2).
    referencia:     r.data_de_referencia ?? r.paid_at ?? r.created_at,
  })).sort(ordemDosPagamentosDoApp)
  // A64: o atendimento avulso concluído e não pago (a conta de
  // `atendimentos_a_receber`, a mesma do Fechamento e da ficha) — não tinha
  // lançamento, e não aparecia para a cliente.
  const aReceber = ficha ? await getAtendimentosAReceber({ tenantId: ficha.tenant_id, clienteId: ctx.clientId! }) : null
  // A mesma dívida uma vez só: o "A pagar na unidade" do atendimento que já está no a receber sai (54ª).
  const pagamentos = semADividaRepetida(pagamentosLidos, (aReceber?.itens ?? []).map(a => a.appointmentId))
  pagamentos.unshift(...(aReceber?.itens ?? []).map(a => ({
    id:             `a-receber-${a.appointmentId}`,
    description:    a.procedureName ?? 'Atendimento',
    amount:         a.price,
    payment_method: null,
    cartao_vezes:   null,
    is_paid:        false,
    paid_at:        null,
    procedure_name: a.procedureName,
    aPagarNaUnidade: true,
  })))

  // -- De antes do sistema (A42 da 10ª) ----------------------------
  // A Ana Clara, importada com 5 de 8 sessões feitas, via no Histórico só os
  // 2 atendimentos do sistema: as de antes moravam só no cartão da home.
  const pacotesDeFora = (await ler(admin.from('client_packages')
    .select('usadas_antes, service_packages(procedures(name))')
    .eq('client_id', ctx.clientId!).eq('de_fora', true).gt('usadas_antes', 0), 'carregar os pacotes de antes') ?? []) as unknown as
    { usadas_antes: number; service_packages: { procedures: { name: string } | null } | null }[]
  const deAntes: DeAntesDoSistema = {
    sessoes: pacotesDeFora.map(pc => ({ procedimento: pc.service_packages?.procedures?.name ?? 'Pacote de antes', quantas: Number(pc.usadas_antes) })),
    ultimaVisita: ficha?.ultima_visita_antes ? String(ficha.ultima_visita_antes).slice(0, 10) : null,
  }

  // -- Documentos -------------------------------------------------
  const rawDocs = (docsRes ?? []) as unknown as DocumentoLido[]
  const docUrlMap = await getSignedUrls(CLIENT_DOCS_BUCKET, rawDocs.map(r => r.file_path))
  const clientDocs = rawDocs.map(r => ({
    id:         r.id,
    name:       r.name,
    category:   r.category,
    momento:    r.momento ?? null,
    file_url:   docUrlMap[r.file_path] ?? '',
    created_at: r.created_at,
  }))

  const consentDocs = consentRes.slice(0, 20).map(r => ({
    id:         r.id,
    title:      r.titulo,
    signed_at:  r.assinadoEm,
    signed_via: r.canal ? CANAL_NO_PORTAL[r.canal] ?? null : null,
    kind:       'consent' as const,
  }))

  return (
    <div>
      <h1 style={{ fontSize: 'var(--text-name)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em', marginBottom: 20 }}>
        Histórico
      </h1>
      <HistoricoTabs
        slug={slug}
        procedimentos={procedimentos}
        deAntes={deAntes}
        pagamentos={pagamentos}
        documentos={clientDocs}
        consentimentos={consentDocs}
        abaInicial={abaDoHistoricoNoApp(aba)}
      />
    </div>
  )
}
