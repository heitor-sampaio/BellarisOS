import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatDia } from '@estetica-os/utils'
import { dataDeClienteDesde, diaDeClienteDesde } from '@/lib/clientes/cliente-desde'
import { CATEGORIAS_DE_ANEXO } from '@/lib/clientes/anexos'
import { fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { isoNoFuso } from '@/lib/datetime'
import { FUSO_PADRAO, fusoValido, nomeDoFuso } from '@/lib/unidades/fuso'
import { geradoEmDoPacote } from '@/lib/lgpd/gerado-em'
import { textoDoProntuarioForaDoPacote, prontuarioNaSolicitacao, type SituacaoDoProntuario } from '@/lib/lgpd/situacao-do-prontuario'
import { generoNoPacote, linhaDaContaNoApp } from '@/lib/lgpd/cadastro-legivel'
import { buildPdf, type PdfSection } from '@/lib/pdf'
import { ensurePrivateBucket, LGPD_BUCKET } from '@/lib/storage'
import { copiarPdfsAssinados } from '@/lib/lgpd/pdfs-assinados'
import { formatBRL, formatDate, formatDateTime, maskCPF, maskPhone } from '@estetica-os/utils'
import { rotuloDoLancamento } from '@/lib/fidelidade/formato'
import { configDaRede } from '@/lib/fidelidade/leitura'
import { lerPreferencia, type OrigemDaPreferencia } from '@/lib/campanhas/preferencia'
import { contaDePontosNoPacote, secaoDeFidelidadeNoPacote } from '@/lib/lgpd/fidelidade-no-pacote'
import { respostasLegiveis, fichaDoProcedimentoLegivel, linhasDaFichaNoPdf, linhasDasVersoesNoPdf, fichasDeSaudeDoProntuario, type FichaDeSaudeDoPacote } from '@/lib/lgpd/prontuario-legivel'
import { lerTodas } from '@/lib/db'
import { rotuloDaForma } from '@/lib/financeiro/formas'
import { planoParaOTitular, linhaDoPlano, linhaDaComunicacao, type PlanoLido } from '@/lib/lgpd/plano'
import { responsavelNoPacote, documentoNoPacote } from '@/lib/lgpd/responsavel'
import { insumosDosAtendimentos, insumosEmTexto, type InsumoDoAtendimento } from '@/lib/lgpd/insumos'
import { fotosDoProntuario, linksDasFotosDasFichas, linhasDasFotosNoPdf, type DocumentoDaFoto, type FotoDoPacote } from '@/lib/lgpd/fotos'
import { linhaDaTransacaoNoPdf, porQuem, type TransacaoDoPacote } from '@/lib/lgpd/linhas-do-pdf'

/**
 * Monta o pacote de dados pessoais de um cliente (LGPD art. 18, II e V).
 *
 * O pacote base — cadastro, agenda, financeiro, fidelidade, comunicações — sai
 * sempre. A parte clínica (anamnese, evolução, fotos) só entra quando
 * alguém da equipe com permissão de prontuário aprova o pedido: o produto não
 * expõe prontuário no autoatendimento, e são dados sensíveis de saúde.
 */

export { LGPD_BUCKET }

/** Quanto tempo o pacote fica disponível para download. */
export const EXPORT_TTL_DAYS = 30

type Json = Record<string, unknown>

// As datas no fuso da clínica (F62b): montadas dentro de buildClientExport, com o dela.
const formatadores = (fuso: string) => ({
  fmtDate:     (v: string | null | undefined) => (v ? formatDate(v, fuso) : '—'),
  fmtDateTime: (v: string | null | undefined) => (v ? formatDateTime(v, fuso) : '—'),
})
const fmtMoney    = (v: unknown) => formatBRL(Number(v ?? 0))

const ORIGEM_DO_AGENDAMENTO: Record<string, string> = {
  INTERNAL: 'A equipe', CLIENT_APP: 'Você, pelo app', COMMERCIAL: 'A equipe comercial', ONLINE: 'Online',
}
const SITUACAO_DA_UNIDADE: Record<string, string> = { DISPONIVEL: 'Disponível', USADA: 'Usada', CANCELADA: 'Cancelada' }
/** A categoria do anexo por extenso: a lista única da ficha (PT-06: RG e comprovante incluídos). */
const COMO_DISSE: Record<OrigemDaPreferencia, string> = {
  ficha: 'pela ficha', cadastro: 'no cadastro', portal: 'pelo app', importacao: 'pela planilha', resposta: 'respondendo à campanha', meta: 'pelo WhatsApp',
}
const CATEGORIA_DO_ANEXO: Record<string, string> = Object.fromEntries(CATEGORIAS_DE_ANEXO.map(c => [c.value, c.label]))
const TIPO_DO_DOCUMENTO: Record<string, string> = { TERMO: 'Termo', CONTRATO: 'Contrato', CONTRATO_PLANO: 'Contrato do plano', CONTRATO_PACOTE: 'Contrato do pacote', DOCUMENTO: 'Documento' }
const SITUACAO_DO_DOCUMENTO: Record<string, string> = {
  PENDENTE: 'Aguardando assinatura', INCOMPLETO: 'Em preparação', ASSINADO: 'Assinado', DISPENSADO: 'Dispensado',
  CANCELADO: 'Cancelado', SUBSTITUIDO: 'Substituído',
}
const CANAL_DA_ASSINATURA: Record<string, string> = { CLINICA: 'Na tela', PORTAL: 'Pelo app', LINK: 'Por link', PAPEL: 'No papel' }
const IDENTIFICACAO: Record<string, string> = {
  SESSAO_PORTAL: 'Pela sua conta no app', PRESENCIAL: 'Presencialmente, com o documento conferido pela equipe',
  CPF: 'Pelo CPF', NASCIMENTO: 'Pela data de nascimento', LEGADO: 'Registro antigo',
}
const SITUACAO_DO_PLANO: Record<string, string> = {
  DRAFT: 'Rascunho', PROPOSED: 'Proposto', ACCEPTED: 'Aceito', COMPLETED: 'Concluído', CANCELLED: 'Cancelado', REJECTED: 'Recusado',
}

/**
 * A rede de segurança do JSON do titular (J-65): tira o que é id (`id`,
 * `…_id`, `…Id`) e troca o nome de coluna (`snake_case`) por camelCase, em
 * qualquer nível — o conteúdo do prontuário e da ficha vem do banco como foi
 * gravado. Com o fuso, o instante em ISO vira 'dd/mm/aaaa hh:mm' no fuso da
 * rede (A24 da 25ª: o titular lia "2026-11-18T17:30:00.000Z"); a data sem
 * hora (o nascimento) fica como está.
 */
export function paraOTitular(v: unknown, fuso?: string): unknown {
  if (Array.isArray(v)) return v.map(x => paraOTitular(x, fuso))
  if (typeof v === 'string') return fuso ? (isoNoFuso(v, fuso) ?? v) : v
  if (!v || typeof v !== 'object') return v
  const saida: Record<string, unknown> = {}
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (k === 'id' || /_id$/.test(k) || /[a-z]Id$/.test(k)) continue
    saida[k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())] = paraOTitular(x, fuso)
  }
  return saida
}

/**
 * O atendimento no fuso da unidade DELE (FU-02; Decisão do Claude 7, 01/12, 58ª
 * simulação): o das 21:00 em Manaus saía às 22:00 (-03:00), no fuso da rede. Fora
 * de Brasília, o relógio vai junto (FU-04); o "gerado em" segue no fuso da rede (FU-05).
 */
const relogioDoAtendimento = (fusoDaUnidade: string | null | undefined): string | null =>
  fusoValido(fusoDaUnidade) === FUSO_PADRAO ? null : nomeDoFuso(fusoDaUnidade)

/** "01/12/2026 21:00 (horário de Manaus)" no PDF; em Brasília, só a hora. */
export function horaDoAtendimentoNoPdf(instante: string | null | undefined, fusoDaUnidade: string | null | undefined): string {
  if (!instante) return '—'
  const relogio = relogioDoAtendimento(fusoDaUnidade)
  return `${formatDateTime(instante, fusoValido(fusoDaUnidade))}${relogio ? ` (${relogio})` : ''}`
}

/** O agendamento no JSON: os instantes no fuso da unidade e, fora de Brasília, o `relogio` logo depois da data. */
export function agendamentoParaOTitular(campos: Json, fusoDaUnidade: string | null | undefined): Json {
  const { data, ...resto } = paraOTitular(campos, fusoValido(fusoDaUnidade)) as Json
  const relogio = relogioDoAtendimento(fusoDaUnidade)
  return relogio ? { data, relogio, ...resto } : { data, ...resto }
}

/**
 * A data SEM hora (o nascimento) no pacote: o dia 'AAAA-MM-DD', como foi
 * gravado (CLAUDE.md §14). D5 da 28ª: o banco a devolve como instante à
 * meia-noite UTC, e o `paraOTitular` a levava ao fuso — a véspera.
 */
export function diaSemHora(valor: string | null | undefined): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(valor ?? '')
  return m ? m[1]! : null
}

/**
 * PR3: o nome da ficha de saúde no retrato. O de fábrica era
 * "Pré-atendimento" (renomeado na migration 20261115100002); o retrato velho
 * guarda o nome de então, e o pacote diz "Ficha de saúde".
 */
function nomeDaFichaDeSaude(nome: string | null | undefined): string {
  const n = (nome ?? '').trim()
  return !n || /^pr[eé]-atendimento$/i.test(n) ? 'Ficha de saúde' : n
}

type AnotacaoLida = { appointment_id: string; texto: string; autor_nome: string; criada_em: string }
type VersaoLida = { appointment_id: string; evolucao: string | null; intercorrencias: string | null; queixas?: string | null; ficha: unknown; editada_por_nome: string; substituida_em: string }

/**
 * O prontuário liberado, legível: cada atendimento por extenso, a ficha pergunta a pergunta.
 *
 * D14 da 39ª (LG-12: "sem repetir a que já veio por um pedido respondido"): a
 * ficha do prontuário (`general_anamnesis`, versão 2) ia ao JSON como
 * `anamneseGeral` E a mesma ficha, pelo pedido respondido, em `fichasDeSaude`.
 * Ela entra nas fichas de saúde pela mesma regra do PDF
 * (`fichasDeSaudeDoProntuario`), uma vez; a ficha antiga (sem a versão 2) segue
 * como estava.
 */
export function prontuarioLegivel(medical: Json | null): Json | null {
  if (!medical) return null
  const anamnese = medical.anamneseGeral as Record<string, unknown> | null
  const entradas = (medical.atendimentos ?? []) as Record<string, unknown>[]
  const v2 = !!anamnese && anamnese.versao === 2
  const fichaDoProntuario: FichaDeSaudeDoPacote | null = v2
    ? {
        respondidaEm:  (anamnese!.respondidoEm as string | null) ?? null,
        respondidaPor: typeof anamnese!.origem === 'string' ? QUEM_RESPONDEU[anamnese!.origem] ?? null : null,
        ficha:         nomeDaFichaDeSaude((anamnese!.ficha as { nome?: string } | null)?.nome),
        respostas:     respostasLegiveis(anamnese!.ficha, anamnese!.respostas),
      }
    : null
  return {
    ...medical,
    anamneseGeral: v2 ? undefined : anamnese,
    fichasDeSaude: fichasDeSaudeDoProntuario((medical.fichasDeSaude ?? []) as FichaDeSaudeDoPacote[], fichaDoProntuario),
    atendimentos: entradas.map(e => {
      // D1 da 26ª: a ficha gravada é { name, rows, answers } — lida por um lugar só.
      const f = (e.form_data as { ficha?: unknown } | null)?.ficha
      const links = e.links_das_fotos as ReadonlyMap<string, string> | undefined
      return {
        data: e.created_at,
        profissional: (e.users as { name?: string } | null)?.name ?? null,
        observacoes: e.notes ?? null,
        intercorrencias: e.intercurrences ?? null,
        doresRelatadas: e.queixas ?? null,
        // D18 da 8ª: do estoque do atendimento (era products_used, que nada grava).
        insumos: e.insumos_do_estoque ?? e.products_used ?? null,
        fichaDoProcedimento: fichaDoProcedimentoLegivel(f, links),
        fotos: Number(e.fotos_do_atendimento ?? ((e.record_photos ?? []) as unknown[]).length),
        // D14 da 39ª (LG-12): as fotos com o link do arquivo (eram só contadas).
        fotosDoAtendimento: (e.fotos_com_link ?? []) as FotoDoPacote[],
        // PR2c (bloco Prontuário): o que se escreveu depois e o que a correção
        // substituiu — o titular tem direito ao registro inteiro, com o rastro.
        anotacoes: ((e.anotacoes_do_atendimento ?? []) as AnotacaoLida[]).map(a => ({ texto: a.texto, por: a.autor_nome, em: a.criada_em })),
        versoesAnteriores: ((e.versoes_do_registro ?? []) as VersaoLida[]).map(v => ({
          evolucao: v.evolucao, intercorrencias: v.intercorrencias,
          // R124: as dores que a tela do plano corrigiu.
          doresRelatadas: v.queixas ?? null,
          fichaDoProcedimento: fichaDoProcedimentoLegivel(v.ficha, links),
          por: v.editada_por_nome, substituidaEm: v.substituida_em,
        })),
      }
    }),
  }
}

const STATUS_LABEL: Record<string, string> = {
  SCHEDULED: 'Agendado', CONFIRMED: 'Confirmado', ARRIVED: 'Check-in', IN_PROGRESS: 'Em atendimento',
  COMPLETED: 'Concluído', CANCELLED: 'Cancelado', NO_SHOW: 'Não compareceu',
}

// A ficha de saúde (pré-atendimento, 2026-10-21): o histórico em palavras.
const SITUACAO_DA_FICHA: Record<string, string> = { PENDENTE: 'Pendente', RESPONDIDO: 'Respondida', CANCELADO: 'Cancelada' }
const TIPO_DA_FICHA: Record<string, string> = { COMPLETO: 'Ficha completa', CONFIRMAR: 'Confirmação ("algo mudou?")' }
const QUEM_RESPONDEU: Record<string, string> = {
  CLIENTE_APP: 'a cliente, pelo app', CLIENTE_LINK: 'a cliente, pelo link', EQUIPE: 'a equipe', LEGADO: 'a equipe',
}

export type ExportResult = { jsonPath: string; pdfPath: string; expiresAt: Date }

export async function buildClientExport(
  requestId: string,
  clientId: string,
  includeMedical: boolean,
  /** A situação do pedido do prontuário (`lgpd_requests.medical_status`): o que dizer quando ele não vai. */
  situacaoDoProntuario: SituacaoDoProntuario = null,
  /** D10 da 35ª: o pacote que a equipe gerou pela ficha (`requested_via = 'equipe'`, LG-10). */
  pelaEquipe = false,
): Promise<ExportResult> {
  const foraDoPacote = textoDoProntuarioForaDoPacote(situacaoDoProntuario, { pelaEquipe })
  const admin = createAdminClient()

  const { data: client, error: clientErr } = await admin
    .from('clients')
    .select('*')
    .eq('id', clientId)
    .single()

  if (clientErr || !client) {
    throw new Error(`Cliente não encontrado: ${clientErr?.message ?? clientId}`)
  }
  // A ficha é da CLÍNICA (H5): o dia e a hora no fuso da rede.
  const fuso = await fusoDaRede(client.tenant_id as string)
  const { fmtDate, fmtDateTime } = formatadores(fuso)

  // Num pedido de LGPD, entregar dados incompletos em silêncio é pior do que
  // falhar: o titular receberia um pacote que parece completo e não é. Por isso
  // cada consulta é verificada, e qualquer erro aborta a geração.
  function unwrap<T>(label: string, res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error(`Falha ao reunir ${label}: ${res.error.message}`)
    return res.data
  }

  const [
    apptRes, txRes, creditRes, loyaltyRes, packageRes,
    documentRes, notificationRes, planRes, branchRes, termosRes, prePagoRes, fichasRes,
  ] = await Promise.all([
    // `users` é desambiguado pela FK: appointments referencia users duas vezes
    // (professional_id e created_by_id) e o embed sem qualificação falha com
    // PGRST201 — o que antes deixava a lista de atendimentos vazia.
    admin.from('appointments')
      .select('scheduled_at, status, price, duration_min, source, client_notes, cancellation_reason, completed_at, branch_id, procedures(name), users!appointments_professional_id_fkey(name)')
      .eq('client_id', clientId).order('scheduled_at', { ascending: false }),
    admin.from('financial_transactions')
      .select('created_at, paid_at, type, category, description, amount, payment_method, is_paid, branch_id')
      .eq('client_id', clientId).order('created_at', { ascending: false }),
    admin.from('internal_credits')
      .select('created_at, amount, description, branch_id').eq('client_id', clientId),
    admin.from('loyalty_accounts')
      // O saldo é a SOMA do extrato (balance deixou de ser escrito em 2026-09-28).
      .select('created_at, loyalty_transactions(created_at, kind, points, description, branches(name))')
      .eq('client_id', clientId).maybeSingle(),
    admin.from('client_packages')
      .select('purchased_at, expires_at, total_sessions, used_sessions, cancelado_em, service_packages(name)')
      .eq('client_id', clientId),
    admin.from('client_documents')
      .select('created_at, name, category, file_name, file_path, mime_type, file_size, apagado_em, appointment_id').eq('client_id', clientId),
    // TODAS (2026-10-22): tinha teto de 200, e o pacote do titular saía
    // incompleto parecendo completo. Em páginas — o PostgREST corta em 1000.
    lerTodas((de, ate) => admin.from('client_notifications')
      .select('created_at, title, body, type, is_read').eq('client_id', clientId)
      .order('created_at', { ascending: false }).order('id').range(de, ate), 'reunir as comunicações')
      .then(data => ({ data, error: null })),
    // Com as sessões, os procedimentos e os valores (A21 da 6ª simulação): o
    // plano saía só com a data e a situação. Sem a anotação da profissional.
    admin.from('treatment_plans')
      .select('created_at, status, branch_id, cancelado_em, valor_cancelado, treatment_plan_sessions(sort_order, treatment_plan_session_procedures(price, procedures(name)))')
      .eq('client_id', clientId).order('created_at', { ascending: false }),
    admin.from('branches').select('id, name, fuso').eq('tenant_id', client.tenant_id),
    // Termos e contratos (§9.4.1): na parte GERAL, porque não carregam dado
    // clínico (o catálogo de variáveis não tem nenhum). Com as evidências do
    // próprio titular — ele tem direito de saber de que aparelho assinou.
    admin.from('issued_documents')
      .select('created_at, title, kind, status, moment, signed_at, verification_code, content_sha256, signed_pdf_sha256, signed_pdf_path, content_text, closed_reason, document_signatures(channel, identity_method, signed_at, ip, user_agent, accepted_text)')
      .eq('client_id', clientId).neq('status', 'A_GERAR').order('created_at', { ascending: false }),
    // Procedimentos pré-pagos (2026-09-30): o que comprou e o que usou.
    admin.from('procedure_sales')
      .select('sold_at, expires_at, quantity, preco_tabela, desconto, price, procedures(name), procedure_sale_units(numero, status, used_at, cancelled_at)')
      .eq('client_id', clientId).order('sold_at', { ascending: false }),
    // A ficha de saúde (pré-atendimento): só o HISTÓRICO na parte geral —
    // quando foi mandada, a situação, quando e por onde foi respondida. As
    // perguntas e respostas são de saúde: vão com o prontuário.
    admin.from('pre_atendimentos')
      .select('created_at, status, modo, origem, respondido_em')
      .eq('client_id', clientId).order('created_at', { ascending: false }),
  ])

  const appointments  = unwrap('os agendamentos', apptRes)
  // O que ela disse das campanhas de WhatsApp, pelo celular da ficha (23/12).
  const daCampanha = await lerPreferencia(client.tenant_id as string, client.phone as string | null)
  const campanhas = daCampanha ? { situacao: daCampanha.situacao === 'SAIU' ? 'Pediu para sair' : 'Aceitou', em: daCampanha.em, como: COMO_DISSE[daCampanha.origem] } : null
  const transactions  = unwrap('as transações', txRes)
  const credits       = unwrap('os créditos', creditRes)
  // D5 da 74ª: a conta vazia de uma rede sem o programa ligado não vai (`contaDePontosNoPacote`).
  const loyalty       = contaDePontosNoPacote(unwrap('a fidelidade', loyaltyRes), (await configDaRede(client.tenant_id as string, admin)).enabled)
  // D1 da 75ª (PG-02): a seção de pontos só com o programa ligado ou com a conta que teve lançamento.
  const fidelidadeLigada = (await configDaRede(client.tenant_id as string, admin)).enabled
  const packages      = unwrap('os pacotes', packageRes)
  const documents     = unwrap('os documentos', documentRes)
  const notifications = unwrap('as comunicações', notificationRes)
  const plans         = unwrap('os planos de tratamento', planRes)
  const branches      = unwrap('as unidades', branchRes)
  const termos        = unwrap('os documentos', termosRes)
  const prePagos      = unwrap('os procedimentos pré-pagos', prePagoRes)
  const fichasDeSaude = (unwrap('as fichas de saúde', fichasRes) ?? []).map(p => ({
    enviadaEm:     p.created_at as string,
    tipo:          TIPO_DA_FICHA[p.modo as string] ?? String(p.modo),
    situacao:      SITUACAO_DA_FICHA[p.status as string] ?? String(p.status),
    respondidaEm:  (p.respondido_em as string | null) ?? null,
    respondidaPor: p.origem ? QUEM_RESPONDEU[p.origem as string] ?? String(p.origem) : null,
  }))

  const branchName = new Map((branches ?? []).map(b => [b.id as string, b.name as string]))
  const unit = (id: string | null | undefined) => (id ? branchName.get(id) ?? '—' : '—')
  // O fuso de cada unidade (FU-02): a hora do atendimento sai no da unidade dele.
  const fusoDaUnidadeNoPacote = new Map((branches ?? []).map(b => [b.id as string, b.fuso as string | null]))
  const fusoDe = (id: string | null | undefined) => (id ? fusoDaUnidadeNoPacote.get(id) ?? fuso : fuso)
  const planos = ((plans ?? []) as unknown as PlanoLido[])
    .map(p => planoParaOTitular(p, SITUACAO_DO_PLANO[p.status] ?? String(p.status), unit(p.branch_id)))

  // ─── Parte clínica (só com aprovação) ──────────────────────────────────────
  let medical: Json | null = null
  if (includeMedical) {
    const recordRes = await admin
      .from('medical_records')
      .select('created_at, general_anamnesis, medical_record_entries(created_at, notes, intercurrences, queixas, products_used, form_data, appointment_id, users(name), record_photos(created_at, type, source))')
      .eq('client_id', clientId)
      .maybeSingle()

    const record = unwrap('o prontuário', recordRes)
    const respondidas = unwrap('as respostas das fichas de saúde', await admin.from('pre_atendimentos')
      .select('respondido_em, origem, ficha, respostas')
      .eq('client_id', clientId).eq('status', 'RESPONDIDO').order('respondido_em', { ascending: false }))
    const fichasRespondidas = (respondidas ?? []).map(p => ({
      respondidaEm:  p.respondido_em as string | null,
      respondidaPor: p.origem ? QUEM_RESPONDEU[p.origem as string] ?? String(p.origem) : null,
      ficha:         nomeDaFichaDeSaude((p.ficha as { nome?: string } | null)?.nome),
      respostas:     respostasLegiveis(p.ficha, p.respostas),
    }))

    // PR2c: as anotações depois do atendimento e as versões de antes da correção.
    const [anotacoesRes, versoesRes] = await Promise.all([
      admin.from('prontuario_anotacoes').select('appointment_id, texto, autor_nome, criada_em')
        .eq('tenant_id', client.tenant_id).eq('client_id', clientId).order('criada_em').order('id'),
      admin.from('prontuario_versoes').select('appointment_id, evolucao, intercorrencias, queixas, ficha, editada_por_nome, substituida_em')
        .eq('tenant_id', client.tenant_id).eq('client_id', clientId).order('substituida_em').order('id'),
    ])
    const anotacoesLidas = (unwrap('as anotações do prontuário', anotacoesRes) ?? []) as AnotacaoLida[]
    const versoesLidas = (unwrap('as versões do prontuário', versoesRes) ?? []) as VersaoLida[]

    // D18 da 8ª: os insumos de cada atendimento moram no estoque (o consumo).
    const insumos = await insumosDosAtendimentos(admin, (record?.medical_record_entries ?? [])
      .map(e => e.appointment_id as string | null).filter((x): x is string => !!x))

    // D14 da 39ª (LG-12): as fotos vão com o link do arquivo, com a validade do pacote.
    const fotos = await fotosDoProntuario(admin, (documents ?? []) as unknown as DocumentoDaFoto[],
      new Set((record?.medical_record_entries ?? []).map(e => e.appointment_id as string | null).filter((x): x is string => !!x)),
      EXPORT_TTL_DAYS * 24 * 60 * 60)

    // E as fotos dos campos da ficha de atendimento (e as das versões de antes da correção).
    const linksDasFichas = await linksDasFotosDasFichas(admin, [
      ...(record?.medical_record_entries ?? []).map(e => (e.form_data as { ficha?: unknown } | null)?.ficha),
      ...versoesLidas.map(v => v.ficha),
    ], EXPORT_TTL_DAYS * 24 * 60 * 60)

    if (record || fichasRespondidas.length || fotos.daFicha.length) {
      medical = {
        criadoEm:      record?.created_at ?? null,
        anamneseGeral: record?.general_anamnesis ?? null,
        // A foto do atendimento entra pela tela DELE (o cartão "Fotos do
        // atendimento", client_documents com appointment_id) — e conta nele, com
        // as de record_photos (D16 da 6ª simulação: o pacote dizia "fotos: 0").
        atendimentos:  (record?.medical_record_entries ?? []).map(e => ({
          ...e,
          fotos_do_atendimento: ((e.record_photos ?? []) as unknown[]).length
            + (documents ?? []).filter(d => d.appointment_id && d.appointment_id === e.appointment_id && d.category === 'foto_clinica' && !d.apagado_em).length,
          insumos_do_estoque: e.appointment_id ? insumos.get(e.appointment_id as string) ?? [] : null,
          links_das_fotos: linksDasFichas,
          fotos_com_link: e.appointment_id ? fotos.porAtendimento.get(e.appointment_id as string) ?? [] : [],
          anotacoes_do_atendimento: anotacoesLidas.filter(a => a.appointment_id === e.appointment_id),
          versoes_do_registro: versoesLidas.filter(v => v.appointment_id === e.appointment_id),
        })),
        fichasDeSaude: fichasRespondidas,
        fotosAnexadasAFicha: fotos.daFicha,
      }
    }
  }

  // ─── JSON (portabilidade) ──────────────────────────────────────────────────
  // Legível para o titular (J-65): nomes em português, situações por extenso
  // e a unidade pelo nome — sem ids nem códigos internos. `paraOTitular` no
  // fim é a rede de segurança: tira o que for id e renomeia o que for coluna.
  const agendamentosDoTitular = (appointments ?? []).map(a => agendamentoParaOTitular({
    data:                 a.scheduled_at,
    procedimento:         (a.procedures as { name?: string } | null)?.name ?? 'Procedimento',
    profissional:         (a.users as { name?: string } | null)?.name ?? null,
    unidade:              unit(a.branch_id),
    situacao:             STATUS_LABEL[a.status as string] ?? String(a.status),
    valor:                Number(a.price ?? 0),
    duracaoEmMinutos:     a.duration_min,
    agendadoPor:          ORIGEM_DO_AGENDAMENTO[a.source as string] ?? null,
    suasObservacoes:      a.client_notes ?? null,
    motivoDoCancelamento: a.cancellation_reason ?? null,
    concluidoEm:          a.completed_at ?? null,
  }, fusoDe(a.branch_id)))
  // Os PDFs assinados: uma cópia de cada no pacote, antes do JSON e do PDF, que levam o link dela (LG-11).
  await ensurePrivateBucket(LGPD_BUCKET)
  const base = `${client.tenant_id}/${clientId}/${requestId}`
  const linksDosAssinados = await copiarPdfsAssinados(admin, termos ?? [], base, EXPORT_TTL_DAYS * 24 * 60 * 60)
  const linkDoPdfAssinado = (t: { signed_pdf_path: unknown }) => linksDosAssinados.get(t.signed_pdf_path as string) ?? null

  const payload = paraOTitular({
    geradoEm: new Date().toISOString(),
    aviso: 'Documento gerado a pedido do titular, nos termos da Lei 13.709/2018 (LGPD).',
    // A56 da 8ª: e a situação do prontuário por extenso ("pendente de liberação").
    solicitacao: { incluiProntuario: includeMedical, prontuario: prontuarioNaSolicitacao(situacaoDoProntuario, includeMedical, { pelaEquipe }) },
    cadastro: {
      nome: client.name, cpf: client.document,
      // Sem CPF, o passaporte ou o RNE (decisão 1 do Heitor); e o responsável legal
      // da menor, que é dado do cadastro dela (sobra da F29, decisão 2).
      documento: documentoNoPacote(client), responsavelLegal: responsavelNoPacote(client).json,
      email: client.email, telefone: client.phone,
      // D5 da 28ª: o dia, sem hora — o instante à meia-noite UTC virava a véspera no fuso.
      dataNascimento: diaSemHora(client.birth_date), genero: generoNoPacote(client.gender),
      endereco: {
        logradouro: client.address, numero: client.address_number,
        complemento: client.address_complement, bairro: client.neighborhood,
        cidade: client.city, estado: client.state, cep: client.zip_code,
      },
      // Sem "unidade de cadastro": a ficha é da REDE (H16), e o pacote é o da
      // rede inteira — cada atendimento, lançamento e plano diz a SUA unidade
      // (auditoria das regras, 18/11).
      tags: client.tags,
      // IM-20: o da planilha importada, como no PDF; o dia do cadastro vai à parte.
      clienteDesde: diaDeClienteDesde({ clienteDesde: client.cliente_desde, createdAt: client.created_at }, fuso),
      cadastroNoSistema: client.created_at,
      contaNoApp: {
        // A3 da 31ª: é a hora do primeiro acesso, não a da criação.
        primeiroAcesso: client.app_account_created_at,
        ultimoAcesso: client.last_app_login_at,
      },
    },
    // Trocados logo abaixo pelos do fuso da unidade de cada um (FU-02).
    agendamentos: null,
    financeiro: {
      transacoes: (transactions ?? []).map(t => ({
        data:             t.created_at,
        pagoEm:           t.paid_at ?? null,
        tipo:             t.type === 'INCOME' ? 'Receita' : 'Despesa',
        categoria:        t.category ?? null,
        descricao:        t.description ?? null,
        valor:            Number(t.amount ?? 0),
        formaDePagamento: t.payment_method ? rotuloDaForma(t.payment_method as string) : null,
        situacao:         t.is_paid ? 'Pago' : 'Em aberto',
        unidade:          unit(t.branch_id),
      })),
      creditos: (credits ?? []).map(c => ({ data: c.created_at, valor: Number(c.amount ?? 0), descricao: c.description ?? null, unidade: unit(c.branch_id) })),
    },
    // D1 da 75ª (PG-02): com o programa desligado e sem conta que teve lançamento, nem a chave vai.
    ...(secaoDeFidelidadeNoPacote(loyalty, fidelidadeLigada) ? { fidelidade: loyalty ? {
      contaDesde: loyalty.created_at,
      saldo: ((loyalty.loyalty_transactions ?? []) as { points: number }[]).reduce((s, l) => s + Number(l.points), 0),
      lancamentos: ((loyalty.loyalty_transactions ?? []) as unknown as { created_at: string; kind: string; points: number; description: string | null; branches: { name: string } | null }[])
        .map(l => ({ data: l.created_at, tipo: rotuloDoLancamento(l.kind, l.description), pontos: Number(l.points), descricao: l.description, unidade: l.branches?.name ?? null })),
    } : null } : {}),
    pacotes: (packages ?? []).map(p => ({
      pacote:        (p.service_packages as { name?: string } | null)?.name ?? 'Pacote',
      compradoEm:    p.purchased_at,
      validoAte:     p.expires_at ?? null,
      sessoes:       p.total_sessions,
      sessoesUsadas: p.used_sessions,
      canceladoEm:   p.cancelado_em ?? null,
    })),
    procedimentosPrePagos: (prePagos ?? []).map(v => ({
      procedimento:  (v.procedures as { name?: string } | null)?.name ?? 'Procedimento',
      vendidoEm:     v.sold_at,
      validoAte:     v.expires_at ?? null,
      quantidade:    v.quantity,
      precoDeTabela: Number(v.preco_tabela ?? 0),
      desconto:      Number(v.desconto ?? 0),
      valor:         Number(v.price ?? 0),
      unidades: ((v.procedure_sale_units ?? []) as { numero: number; status: string; used_at: string | null; cancelled_at: string | null }[])
        .map(u => ({ numero: u.numero, situacao: SITUACAO_DA_UNIDADE[u.status] ?? u.status, usadaEm: u.used_at, canceladaEm: u.cancelled_at })),
    })),
    documentos: (documents ?? []).map(d => ({
      data: d.created_at, nome: d.name, categoria: CATEGORIA_DO_ANEXO[d.category as string] ?? 'Outro',
      arquivo: d.file_name, apagadoDaFichaEm: d.apagado_em ?? null,
    })),
    // O que o titular assinou: o texto, o hash e as evidências. O PDF assinado
    // de cada um vai junto no pacote, pelo link (`pdfAssinado`).
    termosEContratos: (termos ?? []).map(t => {
      const s = t.document_signatures as unknown as {
        channel?: string; identity_method?: string; signed_at?: string; ip?: string; user_agent?: string; accepted_text?: string
      } | null
      return {
        data:                 t.created_at,
        titulo:               t.title,
        tipo:                 TIPO_DO_DOCUMENTO[t.kind as string] ?? 'Documento',
        situacao:             SITUACAO_DO_DOCUMENTO[t.status as string] ?? String(t.status).toLowerCase(),
        assinadoEm:           t.signed_at ?? null,
        codigoDeVerificacao:  t.verification_code ?? null,
        sha256DoTexto:        t.content_sha256 ?? null,
        sha256DoPdfAssinado:  t.signed_pdf_sha256 ?? null,
        pdfAssinado:          linkDoPdfAssinado(t),
        texto:                t.content_text ?? null,
        motivoDoEncerramento: t.closed_reason ?? null,
        assinatura: s ? {
          canal:         (s.channel && CANAL_DA_ASSINATURA[s.channel]) ?? s.channel ?? null,
          identificacao: (s.identity_method && IDENTIFICACAO[s.identity_method]) ?? s.identity_method ?? null,
          em:            s.signed_at ?? null,
          ip:            s.ip ?? null,
          aparelho:      s.user_agent ?? null,
          aceite:        s.accepted_text ?? null,
        } : null,
      }
    }),
    planosDeTratamento: planos,
    fichasDeSaude,
    campanhasPorWhatsApp: campanhas,
    comunicacoes: (notifications ?? []).map(n => ({ data: n.created_at, titulo: n.title, mensagem: n.body, lida: Boolean(n.is_read) })),
    prontuario:   includeMedical ? prontuarioLegivel(medical) : foraDoPacote.json,
  }, fuso) as Json
  // Depois do `paraOTitular` da rede, que levaria a hora de cada um ao fuso da rede (D3 da 58ª).
  payload.agendamentos = agendamentosDoTitular

  // ─── PDF (leitura) ─────────────────────────────────────────────────────────
  const sections: PdfSection[] = [
    {
      title: 'Dados cadastrais',
      fields: [
        ['Nome', String(client.name ?? '—')],
        ['CPF', client.document ? maskCPF(String(client.document)) : '—'],
        ...(documentoNoPacote(client) ? [['Documento', documentoNoPacote(client)!] as [string, string]] : []),
        ...(responsavelNoPacote(client).linha ? [['Responsável legal', responsavelNoPacote(client).linha!] as [string, string]] : []),
        ['E-mail', String(client.email ?? '—')],
        ['Telefone', client.phone ? maskPhone(String(client.phone)) : '—'],
        ['Data de nascimento', formatDia(client.birth_date) ?? '—'],
        ['Gênero', generoNoPacote(client.gender) ?? '—'],
        ['Endereço', [client.address, client.address_number, client.address_complement, client.neighborhood, client.city, client.state, client.zip_code].filter(Boolean).join(', ') || '—'],
        // D6 da 10ª: o da planilha importada (cliente_desde), senão o cadastro; com os dois, o cadastro também.
        ['Cliente desde', dataDeClienteDesde({ clienteDesde: client.cliente_desde, createdAt: client.created_at }, fuso) ?? '—'],
        ...(client.cliente_desde ? [['Cadastro no sistema', fmtDate(client.created_at)] as [string, string]] : []),
        ...(campanhas ? [['Campanhas por WhatsApp', `${campanhas.situacao} em ${fmtDate(campanhas.em)} (${campanhas.como})`] as [string, string]] : []),
        ['Conta no aplicativo', linhaDaContaNoApp({
          primeiroAcessoEm: client.app_account_created_at ? fmtDate(client.app_account_created_at) : null,
          // D7 da 51ª (LG-11): o último acesso, que só o JSON trazia.
          ultimoAcessoEm: client.last_app_login_at ? fmtDateTime(client.last_app_login_at) : null,
          temLogin: !!client.auth_id,
        })],
      ],
    },
    {
      title: `Agendamentos e atendimentos (${(appointments ?? []).length})`,
      emptyLabel: 'Nenhum agendamento registrado.',
      lines: (appointments ?? []).map(a => {
        const proc = (a.procedures as { name?: string } | null)?.name ?? 'Procedimento'
        const prof = (a.users as { name?: string } | null)?.name ?? '—'
        const st   = STATUS_LABEL[a.status as string] ?? String(a.status)
        return `${horaDoAtendimentoNoPdf(a.scheduled_at, fusoDe(a.branch_id))} — ${proc} — ${st} — ${fmtMoney(a.price)} — profissional: ${prof} — unidade: ${unit(a.branch_id)}`
      }),
    },
    {
      title: `Transações financeiras (${(transactions ?? []).length})`,
      emptyLabel: 'Nenhuma transação registrada.',
      lines: (transactions ?? []).map(t => linhaDaTransacaoNoPdf(t as TransacaoDoPacote, unit(t.branch_id), fmtDate)),
    },
    {
      title: `Créditos internos (${(credits ?? []).length})`,
      emptyLabel: 'Nenhum crédito registrado.',
      lines: (credits ?? []).map(c => `${fmtDate(c.created_at)} — ${fmtMoney(c.amount)} — ${String(c.description ?? '')}`),
    },
    // D1 da 75ª (PG-02): a seção só com o programa ligado ou com a conta que teve lançamento.
    ...(secaoDeFidelidadeNoPacote(loyalty, fidelidadeLigada) ? [{
      title: 'Programa de fidelidade',
      emptyLabel: 'Sem conta de fidelidade.',
      fields: loyalty ? [['Saldo de pontos', String(((loyalty.loyalty_transactions ?? []) as { points: number }[])
        .reduce((soma, l) => soma + Number(l.points), 0))]] : [],
      lines: ((loyalty?.loyalty_transactions ?? []) as unknown as { created_at: string; kind: string; points: number; description: string; branches: { name: string } | null }[])
        .map(t => `${fmtDate(t.created_at)} — ${rotuloDoLancamento(t.kind, t.description)} — ${t.points > 0 ? '+' : ''}${t.points} ${Math.abs(t.points) === 1 ? 'ponto' : 'pontos'} — ${t.description ?? ''}${t.branches?.name ? ` (${t.branches.name})` : ''}`),
    } satisfies PdfSection] : []),
    {
      title: `Pacotes (${(packages ?? []).length})`,
      emptyLabel: 'Nenhum pacote adquirido.',
      lines: (packages ?? []).map(p => {
        const nome = (p.service_packages as { name?: string } | null)?.name ?? 'Pacote'
        return `${fmtDate(p.purchased_at)} — ${nome} — ${p.used_sessions}/${p.total_sessions} sessões usadas${p.cancelado_em ? ` — cancelado em ${fmtDate(p.cancelado_em)}` : ''}`
      }),
    },
    {
      title: `Procedimentos pré-pagos (${(prePagos ?? []).length})`,
      emptyLabel: 'Nenhum procedimento pré-pago.',
      lines: (prePagos ?? []).map(v => {
        const nome = (v.procedures as { name?: string } | null)?.name ?? 'Procedimento'
        const unidades = (v.procedure_sale_units ?? []) as { status: string }[]
        const usadas = unidades.filter(u => u.status === 'USADA').length
        const canceladas = unidades.filter(u => u.status === 'CANCELADA').length
        return `${fmtDate(v.sold_at)} — ${v.quantity}× ${nome} — ${usadas} usada(s)${canceladas ? `, ${canceladas} cancelada(s)` : ''} — R$ ${Number(v.price).toFixed(2).replace('.', ',')}`
      }),
    },
    {
      title: `Documentos anexados (${(documents ?? []).length})`,
      emptyLabel: 'Nenhum documento anexado.',
      lines: (documents ?? []).map(d => `${fmtDate(d.created_at)} — ${String(d.name ?? d.file_name)} (${CATEGORIA_DO_ANEXO[d.category as string] ?? 'Outro'})${d.apagado_em ? ` — apagado da ficha em ${fmtDate(d.apagado_em)}` : ''}`),
    },
    {
      title: `Documentos (${(termos ?? []).length})`,
      emptyLabel: 'Nenhum termo ou contrato.',
      lines: (termos ?? []).flatMap(t => {
        const assinatura = t.document_signatures as unknown as { channel?: string } | null
        const situacao = t.status === 'ASSINADO'
          // A33 da 26ª: o canal e a situação por extenso (era o código, "(clinica)").
          ? `assinado em ${fmtDateTime(t.signed_at as string)}${assinatura?.channel ? ` (${(CANAL_DA_ASSINATURA[assinatura.channel] ?? 'outro canal').toLowerCase()})` : ''} — código ${t.verification_code ?? '—'}`
          : (SITUACAO_DO_DOCUMENTO[t.status as string] ?? String(t.status)).toLowerCase()
        return [
          `${fmtDate(t.created_at as string)} — ${String(t.title)} — ${situacao}`,
          ...(linkDoPdfAssinado(t) ? [`   PDF assinado: ${linkDoPdfAssinado(t)}`] : []),
        ]
      }),
    },
    {
      title: `Fichas de saúde (${fichasDeSaude.length})`,
      emptyLabel: 'Nenhuma ficha de saúde enviada.',
      lines: fichasDeSaude.map(p => `${fmtDate(p.enviadaEm)} — ${p.tipo} — ${p.situacao}`
        + (p.respondidaEm ? ` em ${fmtDateTime(p.respondidaEm)}` : '') + (p.respondidaPor ? ` ${porQuem(p.respondidaPor)}` : '')),
    },
    {
      title: `Planos de tratamento (${planos.length})`,
      emptyLabel: 'Nenhum plano de tratamento.',
      lines: planos.map(p => linhaDoPlano(p, fmtDate)),
    },
    {
      title: `Comunicações recebidas (${(notifications ?? []).length})`,
      emptyLabel: 'Nenhuma comunicação registrada.',
      lines: (notifications ?? []).slice(0, 50).map(n => linhaDaComunicacao(n as { created_at: string; title: string | null }, fuso)),
    },
  ]

  if (includeMedical) {
    const entries = (medical?.atendimentos ?? []) as Record<string, unknown>[]
    // D3 da 33ª (LG-12): a ficha do prontuário (`general_anamnesis`, a que a equipe
    // preenche no atendimento) entra também — ia só ao JSON, e o PDF dizia "Nenhuma".
    const anamnese = medical?.anamneseGeral as Record<string, unknown> | null | undefined
    const fichaDoProntuario: FichaDeSaudeDoPacote | null = anamnese && anamnese.versao === 2
      ? {
          respondidaEm:  (anamnese.respondidoEm as string | null) ?? null,
          respondidaPor: typeof anamnese.origem === 'string' ? QUEM_RESPONDEU[anamnese.origem] ?? null : null,
          ficha:         nomeDaFichaDeSaude((anamnese.ficha as { nome?: string } | null)?.nome),
          respostas:     respostasLegiveis(anamnese.ficha, anamnese.respostas),
        }
      : null
    const fichas = fichasDeSaudeDoProntuario((medical?.fichasDeSaude ?? []) as FichaDeSaudeDoPacote[], fichaDoProntuario)
    sections.push(
      {
        title: `Prontuário — fichas de saúde respondidas (${fichas.length})`,
        emptyLabel: 'Nenhuma ficha de saúde respondida.',
        lines: fichas.flatMap(p => [
          `${fmtDateTime(p.respondidaEm)} — ${p.ficha}${p.respondidaPor ? ` — ${porQuem(p.respondidaPor)}` : ''}`,
          ...p.respostas.map(r => `   ${r.pergunta}: ${r.resposta.replace(/\s+/g, ' ').trim()}`),
        ]),
      },
    )
    sections.push(
      {
        title: `Prontuário — registros de atendimento (${entries.length})`,
        emptyLabel: 'Nenhum registro de atendimento.',
        lines: entries.map(e => {
          const prof = (e.users as { name?: string } | null)?.name ?? '—'
          const fotos = Number(e.fotos_do_atendimento ?? ((e.record_photos ?? []) as unknown[]).length)
          const notas = String(e.notes ?? '').replace(/\s+/g, ' ').trim()
          const inter = String(e.intercurrences ?? '').replace(/\s+/g, ' ').trim()
          const dores = String(e.queixas ?? '').replace(/\s+/g, ' ').trim()
          const insumos = insumosEmTexto((e.insumos_do_estoque ?? []) as InsumoDoAtendimento[])
          const anotacoes = ((e.anotacoes_do_atendimento ?? []) as AnotacaoLida[])
            .map(a => `${fmtDateTime(a.criada_em)}, por ${a.autor_nome}: ${a.texto.replace(/\s+/g, ' ').trim()}`)
          // D1 da 26ª: a ficha do procedimento (e o mapa de aplicação) no PDF.
          const fichaAtual = (e.form_data as { ficha?: unknown } | null)?.ficha ?? null
          // A33 da 26ª: cada versão diz o que AQUELA correção trocou.
          const versoes = linhasDasVersoesNoPdf((e.versoes_do_registro ?? []) as VersaoLida[],
            { evolucao: (e.notes as string | null) ?? null, intercorrencias: (e.intercurrences as string | null) ?? null, ficha: fichaAtual }, fmtDateTime)
          return [
            `${fmtDate(e.created_at as string)} — profissional: ${prof} — fotos: ${fotos}`
               + (dores ? ` — dores relatadas: ${dores}` : '')
               + (notas ? ` — observações: ${notas}` : '')
               + (inter ? ` — intercorrências: ${inter}` : '')
               + (insumos ? ` — insumos: ${insumos}` : ''),
            ...linhasDaFichaNoPdf(fichaDoProcedimentoLegivel(fichaAtual, e.links_das_fotos as ReadonlyMap<string, string> | undefined)),
            ...linhasDasFotosNoPdf((e.fotos_com_link ?? []) as FotoDoPacote[], fmtDateTime),
            ...anotacoes.map(a => `   Anotação de ${a}`),
            ...versoes,
          ]
        }).flat(),
      },
    )
    const fotosDaFicha = (medical?.fotosAnexadasAFicha ?? []) as FotoDoPacote[]
    if (fotosDaFicha.length) {
      sections.push({ title: `Prontuário — fotos anexadas à ficha (${fotosDaFicha.length})`, lines: linhasDasFotosNoPdf(fotosDaFicha, fmtDateTime) })
    }
  } else {
    sections.push({ title: 'Prontuário', lines: foraDoPacote.pdf })
  }

  sections.push({
    title: 'Sobre este documento',
    lines: [
      'Este relatório reúne os dados pessoais que mantemos sobre você, conforme',
      'o direito de acesso previsto no art. 18 da Lei 13.709/2018 (LGPD).',
      'O arquivo JSON que acompanha esta solicitação traz os mesmos dados em',
      'formato estruturado, para portabilidade.',
      `O download fica disponível por ${EXPORT_TTL_DAYS} dias a partir da geração.`,
    ],
  })

  const pdf = buildPdf({
    title:    'Relatório de dados pessoais',
    subtitle: `${client.name} · ${geradoEmDoPacote(new Date(), fuso)}`,
    sections,
    footer:   'BellarisOS — documento gerado automaticamente a pedido do titular.',
  })

  // ─── Armazenamento ─────────────────────────────────────────────────────────
  const jsonPath = `${base}/dados.json`
  const pdfPath  = `${base}/relatorio.pdf`

  const jsonUp = await admin.storage.from(LGPD_BUCKET).upload(
    jsonPath, Buffer.from(JSON.stringify(payload, null, 2), 'utf8'),
    { contentType: 'application/json', upsert: true },
  )
  if (jsonUp.error) throw new Error(`Falha ao gravar o JSON: ${jsonUp.error.message}`)

  const pdfUp = await admin.storage.from(LGPD_BUCKET).upload(
    pdfPath, pdf, { contentType: 'application/pdf', upsert: true },
  )
  if (pdfUp.error) throw new Error(`Falha ao gravar o PDF: ${pdfUp.error.message}`)

  const expiresAt = new Date(Date.now() + EXPORT_TTL_DAYS * 24 * 60 * 60 * 1000)
  return { jsonPath, pdfPath, expiresAt }
}
