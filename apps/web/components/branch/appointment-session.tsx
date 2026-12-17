'use client'

import { useHidratado } from '@/lib/use-hidratado'
import { textoDeQuemMarcaAChegada, textoDeQuemRecebe, textoDeQuemConclui, textoDeQuemRespondeAFicha, textoDeQuemEscreveOClinico } from '@/lib/equipe/textos-de-quem-pode'
import { AcoesDoLancamentoDaFicha } from '@/components/shared/acoes-do-lancamento-da-ficha'
import { textoDasNotas, type NotaNaTela } from '@/lib/avaliacao/notas'
import { Fragment, useActionState, useState, useRef, useMemo, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { enviarSemLimpar } from '@/lib/enviar-sem-limpar'
import { useRouter, usePathname } from 'next/navigation'
import {
  ArrowLeft, Check, X, Loader2, AlertTriangle,
  Plus, Search, Trash2, Pencil, CheckCircle2, Play,
  XCircle, Clock, Lock, LockOpen, Send, Save, CreditCard, ClipboardList, FileText,
  AlertCircle, StickyNote, Syringe, HandCoins,
} from 'lucide-react'
import Link from 'next/link'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { formatDate, idadeEm, iniciaisDoNome } from '@estetica-os/utils'
import {
  checkinAppointment,
  chegarEIniciar,
  startAppointment,
  finishSession,
  cancelAppointmentSession,
  saveDraftNotes,
  reassignProfessional,
  updateAppointmentStatus,
} from '@/actions/appointments'
import { useEncerrarAoDeixarAPagina } from '@/lib/plano-de-tratamento/encerrar-ao-deixar-a-pagina'
import { DocumentosDaJanela } from '@/components/branch/documentos-da-janela'
import { generateEvaluationPlan, aceitarPlano, gravarPlanoDaAvaliacao, encerrarEdicaoDoPlano } from '@/actions/treatment-plans'
import { registrarGravacaoDoPlano, type EstadoDaGravacao } from '@/lib/plano-de-tratamento/gravacao-automatica'
import type { Desconto } from '@/lib/vendas/desconto'
import type { PlanSessionInput } from '@/actions/treatment-plans'
import { PainelPlanejamento } from '@/components/branch/painel-planejamento'
import { textoDaDesistencia } from '@/lib/atendimento/texto-da-desistencia'
import { AnamneseGeralCartao, AnamneseNaAvaliacao, type AnamneseNaAvaliacaoHandle, type AnamneseGeralCartaoHandle } from '@/components/branch/anamnese-geral'
import { alergiasDaAnamnese, anamneseRespondida, type AnamneseGeral, type FichaDePreAtendimento } from '@/lib/anamnese-geral'
import { AlertaDeAlergia } from '@/components/shared/alerta-de-alergia'
import { nomeParaSaudar } from '@/lib/saudacao'
import { AnamnesisFormRenderer, type AnamnesisAnswers, type AnamnesisFormHandle } from '@/components/branch/anamnesis-form-renderer'
import { AttendanceRecordCard } from '@/components/branch/attendance-record-card'
import { AnotacoesDoAtendimento, RegistroEditado } from '@/components/branch/anotacoes-do-atendimento'
import type { AnotacaoDoAtendimento, VersaoDoRegistro } from '@/lib/prontuario/anotacoes-e-versoes'
import { FotosDoAtendimento, type FotoDoAtendimento } from '@/components/branch/fotos-do-atendimento'
import { lerRascunho, gravarRascunho, limparRascunho, type RespostaDaFicha } from '@/lib/atendimento/rascunho'
import { avisoDaFichaNaoRespondida, avisoDaFichaParaOPlano, textoDeQuemPreencheAFicha } from '@/lib/atendimento/obrigatorias'
import { PreAtendimentoDoAgendamento } from '@/components/branch/pre-atendimento-do-agendamento'
import { salvarFichaDoProcedimento } from '@/actions/anamnesis'
import type { AnamnesisRow } from '@/lib/anamnesis'
import { rotaAgenda, rotaNoPortal, rotaDaComanda, rotaDaClienteNoPdv } from '@/lib/rotas'
import { TermosDoCliente, type ItemDeTermo } from '@/components/shared/termos-do-cliente'
import { TreatmentPlanEditor } from '@/components/branch/treatment-plan-editor'
import { ProfissionalDoPlano } from '@/components/branch/profissional-do-plano'
import type { TreatmentProcedure, TreatmentPackage, ExistingPlan, TreatmentPlanEditorRef } from '@/components/branch/treatment-plan-editor'
import { JanelaModal } from '@/components/shared/janela-modal'
import { irAoPrimeiroCampoMarcado } from '@/lib/atendimento/primeiro-campo-marcado'
import { dosesDoMapaDoAtendimento, perguntaDoPlanejamentoVazioDaTela } from '@/actions/injectable-map'
import { conclusaoSemLancar } from '@/lib/atendimento/conclusao-na-tela'
import { divergenciasDaBaixa, totaisQueSeComparam, textoDaDivergencia, formatarDose, type TotalDoMapa, type DivergenciaDaBaixa, type OrigemDoTotal } from '@/lib/injetaveis/dose'
import { assinarEdicoesNaoSalvas, edicoesNaoSalvas, semEdicoesNaoSalvas } from '@/lib/injetaveis/edicao-nao-salva'
import { planejamentosDaFicha } from '@/lib/atendimento/retrato-dos-injetaveis'
import { rotuloDaForma } from '@/lib/financeiro/formas'
import { pagamentoConfirmadoEmTexto, rotuloDaFormaDoPagamento, type FormaDoPagamento } from '@/lib/financeiro/pagamento-do-atendimento'
import { Dica } from '@/components/shared/dica'
import { avisoDoMenor, ehMenorDeIdade, linhaDoResponsavel, type ResponsavelLegal } from '@/lib/clients/menor'
import { textoDoRegistroTravado, TEXTO_DO_CLINICO_SO_LEITURA, fotoDoAtendimentoAbre } from '@/lib/atendimento/registro-travado'
import { TEXTO_DA_SESSAO_NA_DESISTENCIA, TEXTO_DO_PAGO_QUE_VOLTA, insumosDaDesistencia } from '@/lib/atendimento/desistencia'
import { lotesDaBaixa, textoDosLotesDaBaixa, baixaPedeAtencao, type LoteParaBaixa, type ParteDaBaixa } from '@/lib/estoque/fefo'
import { textoDoPlanoDoConcluido } from '@/lib/plano-de-tratamento/textos'
import { mesDeClienteDesde } from '@/lib/clientes/cliente-desde'
import { textoDaSessaoDoPacote, textoDaSessaoDoPrePago } from '@/lib/appointments/sessao-do-pacote'
import { textoDoPagamentoAoFinalizar, textoDoPacoteNoConcluido } from '@/lib/atendimento/pagamento-ao-finalizar'
import { linhaDoInsumo, type UnidadesDoProduto } from '@/lib/estoque/unidade-de-consumo'
import { useAgora } from '@/lib/use-agora'
import { atrasoDoInicio } from '@/lib/appointments/inicio-adiantado'
import { ehODiaDoAgendamento } from '@/lib/agenda/chegada'
import { mostraAFalta, perguntaDaFalta } from '@/lib/agenda/falta'
import { buscaDoReagendar } from '@/components/shared/novo-agendamento-da-url'
import { useFuso, NotaDoFuso } from '@/components/shared/fuso'
import { buscaDeInsumo } from '@/lib/estoque/busca-de-insumo'
import { quantidadeComMedida } from '@/lib/estoque/medidas'


// -- Types ----------------------------------------------------------------------

export interface SessionAppointment {
  id:                  string
  status:              string
  scheduledAt:         string
  startedAt:           string | null
  completedAt:         string | null
  cancelledAt:         string | null
  cancellationReason:  string | null
  price:               number
  durationMin:         number
  clientNotes:         string | null
  procedureName:       string
  procedureCategory:   string
  professionalId:      string
  /** O procedimento do agendamento (o "Reagendar" da falta o leva, AG-38). */
  procedureId?:        string | null
  professionalName:    string
  roomName:            string | null
  savedNotes:          string | null
  savedIntercurrences: string | null
  complaints:          string | null
  /** A observação INTERNA do agendamento (`appointments.notes`) — não é dor do cliente (A17). */
  internalNotes?:      string | null
  /** O horário cai num BLOQUEIO da profissional ou da sala (A31 da 8ª): o aviso, pronto. */
  bloqueioDoHorario?:  string | null
  clientConfirmedAt:   string | null
  /** A cliente tem o app (login): só então se espera a confirmação por ele. */
  clientTemApp?:       boolean
  /** F17-3: as notas que a cliente deu ao confirmar — "Atendimento", e cada procedimento pelo nome. */
  notasDaCliente:      NotaNaTela[]
  clientFeedback:      string | null
}

export interface SessionClient {
  id:        string
  name:      string
  phone:     string | null
  birthDate: string | null
  /** O cadastro no sistema. */
  createdAt: string | null
  /** "Cliente desde" da importação (`clients.cliente_desde`, um dia) — vale antes do cadastro (D6 da 10ª). */
  clienteDesde?: string | null
  tags:      string[]
  notes:     string | null
  document:  string | null
  /** O responsável legal da menor (decisão 2 do Heitor, 2026-11-05). */
  responsavel?: ResponsavelLegal | null
}

export interface SessionProduct {
  productId: string
  name:      string
  unit:      string
  quantity:  number
}

/**
 * Os lotes dos insumos (A11 da 9ª simulação): em aberto, os lotes com saldo da
 * unidade por produto (`prever`, a conta do FEFO na tela) e o rendimento de
 * cada um; concluído, o que saiu de cada lote (`feita`).
 */
export interface LotesDosInsumos {
  prever:  Record<string, LoteParaBaixa[]>
  fatores: Record<string, number>
  feita:   Record<string, ParteDaBaixa[]> | null
  /** A9 da 18ª: a embalagem de cada produto — a linha diz "1 ml · 1 seringa". */
  embalagens?: Record<string, UnidadesDoProduto>
  /**
   * D4 da 54ª: o saldo de cada produto na unidade, na unidade de consumo (o que
   * não está aqui é zero). Com ele, em aberto, a linha diz "falta N no estoque".
   */
  saldos?: Record<string, number>
}

export interface AvailableProduct {
  id:   string
  name: string
  unit: string
  /** O SKU (A6 da 9ª): dois insumos de mesmo nome se distinguem na busca. */
  sku?: string | null
}

export interface SessionProfessional {
  id:   string
  name: string
}

export interface HistoryEntry {
  id:            string
  changedByName: string
  action:        string
  description:   string
  createdAt:     string
}

interface Props {
  appointment:        SessionAppointment
  client:             SessionClient
  /** A anamnese geral da cliente: as perguntas da ficha de pré-atendimento (2026-10-20). */
  anamnesis:          AnamneseGeral | null
  /** A ficha de saúde respondida fora da validade da rede: quando foi (atend-05). */
  fichaDeSaudeVencidaEm?: string | null
  /** A ficha de pré-atendimento ATUAL da rede (para responder ou corrigir). */
  fichaPreAtendimento: FichaDePreAtendimento
  /** A ficha do procedimento — uma só desde 2026-09-25. */
  ficha:              { name: string; rows: AnamnesisRow[] } | null
  respostasDaFicha:   Record<string, unknown>
  products:           SessionProduct[]
  availableProducts:  AvailableProduct[]
  /** De qual lote sai (ou saiu) cada insumo — A11 da 9ª. */
  lotesDosInsumos?:   LotesDosInsumos
  professionals:      SessionProfessional[]
  history:            HistoryEntry[]
  branchId:           string
  slug:               string
  canCheckin:         boolean
  canManage:          boolean
  /** Quem vê é a profissional DESTE atendimento: a chegada e o início são um gesto só (A21). */
  ehDaProfissional?:  boolean
  /** Escrever no prontuário exige o módulo, não só ser o responsável. */
  canEditRecords:     boolean
  /** Ver a evolução (prontuário). Sem o módulo, a tela nem recebe as anotações. */
  canViewRecords?:    boolean
  /** As fotos clínicas deste atendimento (A30). Nulo = quem vê não tem o prontuário. */
  fotosDoAtendimento?: FotoDoAtendimento[] | null
  /** PR2a: as anotações depois do atendimento (nulo = quem não vê o prontuário). */
  anotacoes?:          AnotacaoDoAtendimento[] | null
  /** PR2b: as versões de antes do registro corrigido. */
  versoesDoRegistro?:  VersaoDoRegistro[]
  /** PR2a: o Prontuário em Gerenciar, vendo o prontuário deste atendimento. */
  podeAnotar?:         boolean
  /** O portal do cliente no plano da rede: sem ele, a foto não oferece "Enviar à cliente" (F73). */
  portalNoPlano?:     boolean
  canReassign:        boolean
  canPayment:         boolean
  /** A39: com a bandeira, "Crédito Visa 5x". */
  /** `maquininha`: o NOME, só com mais de uma na rede (A18 da 14ª). */
  paymentTransaction: { id: string; paymentMethod: string; amount: number; cartaoVezes?: number | null; cartaoBandeira?: string | null; maquininha?: string | null } | null
  /** D8 da 39ª: TODAS as formas pagas (a maior primeiro); `paymentTransaction` é a primeira delas. */
  formasDoPagamento?: FormaDoPagamento[]
  /** A7 da 55ª: as formas da COMANDA (o atendimento e os produtos vendidos nela), a mesma forma somada; nulo sem produto. */
  formasDaComanda?: FormaDoPagamento[] | null
  /** O último recebimento ESTORNADO, quando não há outro vivo: a cobrança reabriu (D6, 2026-10-28). */
  pagamentoEstornado?: { paymentMethod: string; amount: number; cartaoVezes?: number | null; cartaoBandeira?: string | null; maquininha?: string | null; motivo: string | null } | null
  /**
   * A comanda aberta do atendimento no PDV (PDV7/CX3, a revisão do Heitor de
   * 2026-11-13): o recebimento é lá — o "Abater do pacote", o desconto, o
   * voucher, os pontos e as formas, tudo no "Receber" da comanda.
   */
  comandaId?:         string | null
  treatmentProcedures:   TreatmentProcedure[]
  treatmentPackages:     TreatmentPackage[]
  existingPlan:          ExistingPlan | null
  procedureProductsMap:  Record<string, { productId: string; name: string; unit: string; quantity: number }[]>
  isPartOfPlan?:         boolean
  /** O plano da rede inclui planos de tratamento? Sem ele, a sessão é a simples. */
  podeMontarPlano?:      boolean
  /**
   * Quem age MONTA o plano nesta unidade (UM3, 2026-11-23): o Atendimento em
   * Gerenciar, com a unidade ao alcance (`montaPlano`). É o que abre o gerar
   * o plano na avaliação aberta, o "Montar um plano" no atendimento concluído
   * e o aceite do proposto; o clínico que vai junto segue pedindo o
   * Prontuário em Gerenciar (`canEditRecords`).
   */
  montaPlanoNaUnidade?:  boolean
  /** E o planejador de injetáveis? Sem ele, o campo da ficha fica só para ver. */
  podeInjetaveis?:       boolean
  /** Sessão de pacote: já paga na venda do pacote — não se cobra de novo (2026-09-27). */
  isPackageSession?:     boolean
  /** O pacote é o trazido de fora (F35): não houve venda — já pago antes do sistema (A15 da 10ª). */
  pacoteDeFora?:         boolean
  /** A7 da 18ª: qual sessão de qual pacote — a faixa "Sessão 1 de 6 do pacote …, já paga". */
  /** D4 da 21ª: e o em aberto do pacote (o valor só a quem recebe). */
  sessaoDoPacote?:       { numero: number; total: number | null; nome: string | null; deFora: boolean; emAberto?: number | null; mostraOValor?: boolean } | null
  /** Procedimento pré-pago: pago na venda, a recepção não cobra de novo. */
  isPrePago?:            boolean
  /** A3 da 37ª: a sessão do pré-pago (a faixa "já paga", como a do pacote). */
  sessaoDoPrePago?:      { numero: number; total: number | null; nome: string | null; emAberto?: number | null; mostraOValor?: boolean } | null
  /**
   * Pode receber (caixa ou financeiro) — quem fecha a venda da avaliação sem
   * mandar a cliente a outra pessoa. O mesmo critério do PDV (`podeReceber`).
   */
  podeReceber?:          boolean
  /**
   * D12 da 25ª: os planos da cliente (o Atendimento em Ver). Sem ele, a sessão
   * não mostra o "Planejamento" (os leitores do plano recusariam).
   */
  podeVerPlanos?:        boolean
  /** D9 da 26ª: mandar a ficha de saúde (o link) é da Agenda em Gerenciar (§9.4, envio manual). */
  podeGerenciarAgenda?:  boolean
  /** A35 da 12ª: quem recebe e não estorna — a quem pedir o estorno (os nomes de quemDesfazNoCaixa). */
  quemEstorna?:          string[] | null
  /**
   * A11 da 19ª: quem não recebe lê, no avulso aguardando o PDV, quem recebe
   * (quemRecebeNaUnidade). A8 da 20ª: e se só quem é da rede recebe; também na
   * janela do "Finalizar". Nulo: não se aplica.
   */
  quemRecebe?:           { nomes: string[]; soDaRede: boolean } | null
  /** A9 da 20ª: quem não conclui (sem o Prontuário em Gerenciar) lê quem conclui (quemConcluiOAtendimento). Nulo: não se aplica. */
  quemConclui?:          string[] | null
  /** A17 da 31ª: quem vê o clínico e não o escreve lê, na falta da ficha de saúde, quem a responde. Nulo: não se aplica. */
  quemRespondeAFicha?:   string[] | null
  /**
   * AT-03/AT-05: a quem conclui sem VER o clínico (sem o Prontuário), o que
   * falta nas fichas — só o nome das perguntas, do servidor — e quem responde.
   * Nulo: quem vê a tela vê o clínico (a conta é a da tela), ou não conclui.
   */
  faltaSemVerOClinico?:  { saude: string[]; ficha: string[]; quem: string[] } | null
  /** A10 da 19ª: quem não marca a chegada lê quem marca (quemMarcaAChegada). Nulo: não se aplica. */
  quemMarcaAChegada?:    string[] | null
  /** A19 da 14ª: quem estorna (o Financeiro em Gerenciar, de todos) vê o "Estornar" ao lado do Recibo — a janela do Financeiro. */
  podeEstornar?:         boolean
  /**
   * Saldo do plano de tratamento ligado a este atendimento. Nulo quando não há
   * plano ou quando não sobrou nada a receber.
   */
  planoEmAberto?:        { planId: string; nome: string | null; emAberto: number; recebido: number; aVencer: number; proximoVencimento: string | null } | null
  /** Termos e contratos deste atendimento. Nulo = sem os Documentos no plano da rede. */
  documentos?:           { itens: ItemDeTermo[]; podeDispensar: boolean; pelaConversa?: boolean; temAcessoAoApp?: boolean } | null
  /**
   * DQ-07: na vista pessoal (quem atende, sem o módulo), a lista dos documentos
   * do agendamento dela, só para ler: o título e a situação, como na janela da agenda.
   */
  documentosDaVista?:    boolean
}

// -- Helpers -------------------------------------------------------------------

function fmtBRL(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function initials(name: string) {
  return iniciaisDoNome(name)
}

function calcAge(birthDate: string | null) {
  return idadeEm(birthDate)
}

function fmtTimer(s: number) {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

function realDurationMin(startedAt: string | null, completedAt: string | null): number | null {
  if (!startedAt || !completedAt) return null
  return Math.round((new Date(completedAt).getTime() - new Date(startedAt).getTime()) / 60000)
}

const STATUS_OVERLINE: Record<string, { label: string; color: string }> = {
  SCHEDULED:   { label: 'Agendado',          color: 'var(--text-muted)' },
  CONFIRMED:   { label: 'Confirmado',         color: 'var(--info)' },
  ARRIVED:     { label: 'Check-in — na espera', color: 'var(--success)' },
  IN_PROGRESS: { label: 'Atendimento em andamento', color: 'var(--brand)' },
  COMPLETED:   { label: 'Concluído',          color: 'var(--success)' },
  CANCELLED:   { label: 'Cancelado',          color: 'var(--warning)' },
  NO_SHOW:     { label: 'Não compareceu',     color: 'var(--text-faint)' },
}

// -- Modais --------------------------------------------------------------------

/** Um grupo do que falta para finalizar: onde (a anamnese, a ficha) e os rótulos. */
interface GrupoQueFalta { onde: string; rotulos: string[] }
const ONDE_NA_SAUDE = 'Na ficha de saúde'
const ONDE_NA_FICHA = 'Na ficha de atendimento'

/**
 * A janela do "Finalizar" com obrigatória em branco (A30 da 6ª simulação): diz
 * TUDO o que falta, de uma vez — a anamnese e a ficha do procedimento —, sem
 * o "Confirmar conclusão" ("tudo que é obrigatório barra"). Os campos já estão
 * marcados na página; "Responder agora" fecha e deixa a tela no primeiro.
 */
function OQueFaltaParaFinalizar({ grupos, onFechar, quemResponde = null, leAFicha = true }: {
  grupos: GrupoQueFalta[]; onFechar: () => void
  /** Quem vê a janela LÊ a ficha de saúde (o Prontuário em Ver)? Sem ele, os nomes vêm do servidor (AT-03). */
  leAFicha?: boolean
  /**
   * A17 da 31ª (princípio 7): quem LÊ o prontuário e não o escreve (sem o
   * Prontuário em Gerenciar) não responde a ficha de saúde — a trava fica, e a
   * janela diz quem responde (os nomes, `quemRespondeAFichaDeSaude`), sem o
   * "Responder agora". Nulo: quem vê a janela é quem responde.
   */
  quemResponde?: string[] | null
}) {
  const total = grupos.reduce((n, g) => n + g.rotulos.length, 0)
  const naoResponde = quemResponde !== null
  // A15 da 35ª: cada ficha diz quem a responde ou preenche, só na falta dela.
  const faltaNaSaude = naoResponde && grupos.some(g => g.onde === ONDE_NA_SAUDE)
  const faltaNaFicha = naoResponde && grupos.some(g => g.onde === ONDE_NA_FICHA)
  return (
    <JanelaModal onFechar={onFechar} rotulo="O que falta para finalizar" largura={460}>
      <div data-o-que-falta>
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertTriangle size={16} style={{ color: 'var(--warning)' }} aria-hidden="true" />
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', flex: 1 }}>
            {total === 1 ? 'Falta 1 resposta obrigatória' : `Faltam ${total} respostas obrigatórias`}
          </h2>
          <button type="button" onClick={onFechar} className="btn-ghost" style={{ padding: '4px 6px' }} aria-label="Fechar"><X size={15} /></button>
        </div>
        <div style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
            {naoResponde
              ? 'O atendimento só se finaliza com elas respondidas.'
              : 'O atendimento só se finaliza com elas respondidas. Os campos estão marcados na página.'}
          </p>
          {faltaNaSaude && (
            <p data-quem-responde-a-ficha role="note" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 'var(--leading-snug)' }}>
              {leAFicha ? 'Você lê a ficha de saúde, mas não a responde. ' : ''}{textoDeQuemRespondeAFicha(quemResponde, { iniciado: true })}
            </p>
          )}
          {faltaNaFicha && (
            <p data-quem-preenche-a-ficha role="note" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 'var(--leading-snug)' }}>
              {textoDeQuemPreencheAFicha(quemResponde)}
            </p>
          )}
          {grupos.map(g => (
            <div key={g.onde}>
              <p className="field-label">{g.onde}</p>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 2 }}>
                {g.rotulos.map(r => <li key={r} style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text)' }}>{r}</li>)}
              </ul>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn-primary" onClick={onFechar}>{naoResponde ? 'Entendi' : 'Responder agora'}</button>
          </div>
        </div>
      </div>
    </JanelaModal>
  )
}

function CancelModal({ appointmentId, slug, onClose, desistencia = null, estoque = [], pagoVolta = false }: {
  appointmentId: string; slug: string; onClose: () => void
  /** D7 da 48ª (AT-21): o cancelado antes de iniciar usa algo já pago (pacote, plano, pré-pago), que volta. */
  pagoVolta?: boolean
  /** Os insumos do estoque da unidade: o produto aplicado no mapa e não marcado entra por eles (A18 da 35ª). */
  estoque?: AvailableProduct[]
  /**
   * A desistência NO MEIO do atendimento (A27 da 8ª simulação), para quem
   * atende (o Atendimento em Gerenciar): baixar o insumo já aplicado (os
   * marcados na tela) e, com o Prontuário em Gerenciar (`registraClinico`),
   * registrar a intercorrência — numa transação com o cancelamento.
   */
  desistencia?: { insumos: SessionProduct[]; registraClinico: boolean } | null
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(cancelAppointmentSession, null)
  const [baixar, setBaixar] = useState(false)
  // A18 da 35ª (princípio 3): "o que já foi aplicado" é a aplicação registrada
  // no mapa deste atendimento, quando há (insumosDaDesistencia).
  const [totaisDoMapa, setTotaisDoMapa] = useState<(TotalDoMapa & { origem?: OrigemDoTotal })[]>([])
  const comDesistencia = !!desistencia
  useEffect(() => {
    if (!comDesistencia) return
    let vivo = true
    dosesDoMapaDoAtendimento(appointmentId).then(r => { if (vivo) setTotaisDoMapa(r.totais) }).catch(() => {})
    return () => { vivo = false }
  }, [appointmentId, comDesistencia])
  const insumosDaBaixa = desistencia ? insumosDaDesistencia(desistencia.insumos, totaisDoMapa, estoque) : []
  // Cancelado, fecha e recarrega — num efeito: chamar onClose DURANTE a
  // renderização mudava o estado do pai no meio dela (o aviso do React, sobra
  // da F37).
  const cancelado = state !== null && !state?.error && !pending
  useEffect(() => {
    if (cancelado) { onClose(); router.refresh() }
  }, [cancelado, onClose, router])
  if (cancelado) return null
  const listaDosInsumos = insumosDaBaixa.map(i => `${i.name} ${formatarDose(i.quantity)} ${i.unit}`).join(', ')
  // O Em atendimento é a desistência por dentro (o insumo, a intercorrência, a
  // sessão paga), mas a tela diz "Cancelar" (o Heitor, 25/11: "Mantem o Cancelar").
  const titulo = 'Cancelar atendimento'
  return (
    <JanelaModal onFechar={onClose} rotulo={titulo} largura={460} travado={pending}>
      <div>
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertTriangle size={16} style={{ color: 'var(--warning)' }} />
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', flex: 1 }}>{titulo}</h2>
          <button type="button" onClick={onClose} className="btn-ghost" style={{ padding: '4px 6px' }}><X size={15} /></button>
        </div>
        <form action={action} onSubmit={enviarSemLimpar(action)} style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <input type="hidden" name="appointment_id" value={appointmentId} />
          <input type="hidden" name="slug" value={slug} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label htmlFor="cancelamento-motivo" className="field-label">Motivo do cancelamento *</label>
            <textarea id="cancelamento-motivo" name="cancellation_reason" required rows={3} placeholder="Descreva o motivo…" className="field" style={{ resize: 'vertical' }} />
            {/* A11 da 25ª (princípio 3): o motivo vai no aviso do cancelamento (textoDoCancelado). */}
            <p data-motivo-vai-a-cliente style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 4 }}>Vai também no aviso à cliente.</p>
          </div>
          {pagoVolta && !desistencia && (
            <p data-pago-volta style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
              {TEXTO_DO_PAGO_QUE_VOLTA}
            </p>
          )}
          {desistencia && (
            <div data-desistencia style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 14px', borderRadius: 'var(--radius-field-token)', background: 'var(--bg-app)', border: '1px solid var(--border)' }}>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                {textoDaDesistencia(desistencia.registraClinico)}
              </p>
              <p data-sessao-paga-conta style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                {TEXTO_DA_SESSAO_NA_DESISTENCIA}
              </p>
              {desistencia.registraClinico && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label htmlFor="cancelamento-intercorrencia" className="field-label">Intercorrência (opcional)</label>
                  <textarea id="cancelamento-intercorrencia" name="intercorrencia" rows={2} placeholder="O que aconteceu — fica no prontuário do atendimento" className="field" style={{ resize: 'vertical' }} />
                </div>
              )}
              {insumosDaBaixa.length > 0 && (
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
                  <input type="checkbox" checked={baixar} onChange={e => setBaixar(e.target.checked)} style={{ marginTop: 3 }} />
                  <span>Baixar do estoque o que já foi aplicado: {listaDosInsumos}</span>
                </label>
              )}
              {baixar && <input type="hidden" name="products_used" value={JSON.stringify(insumosDaBaixa)} />}
              <input type="hidden" name="desistencia" value="1" />
            </div>
          )}
          {state?.error && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>{state.error}</p>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} className="btn-secondary"><X size={13} /> Voltar</button>
            <button type="submit" disabled={pending} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 18px', borderRadius: 8, border: 'none', background: 'var(--warning)', color: 'var(--surface)', fontWeight: 700, fontSize: 'var(--text-base-sz)', cursor: 'pointer' }}>
              {pending ? <Loader2 size={13} className="animate-spin" /> : <XCircle size={13} />}
              {pending ? 'Cancelando…' : 'Confirmar cancelamento'}
            </button>
          </div>
        </form>
      </div>
    </JanelaModal>
  )
}

// Modal 1: Profissional confirma conclusão clínica (sem pagamento)
function FinishModal({ appointmentId, slug, initialNotes, initialIntercurrences, insumos, insumosDoCartao = insumos, queixas, anamnese = null, ficha = null, pagamento, onClose, planejamentos = [], planejamentosDaSessao = [], estoque = [], onAjustarInsumo, registraClinico = true }: {
  appointmentId: string; slug: string
  /**
   * Escreve o clínico (o Prontuário em Gerenciar)? Sem ele, conclui sem a
   * evolução e as intercorrências (o Atendimento em Gerenciar conclui — o
   * Heitor, 2026-11-18; o clínico segue do Prontuário).
   */
  registraClinico?: boolean
  /** Os planejamentos de injetáveis que a ficha da tela usa (A36: a dose do mapa × a baixa). */
  planejamentos?: string[]
  /**
   * D1 da 73ª (PT-17): os planejamentos abertos na aba Planejamento → Injetáveis
   * deste atendimento. Entram só na pergunta do planejamento sem ponto (a dose
   * do mapa × a baixa segue a da ficha).
   */
  planejamentosDaSessao?: string[]
  /** Os insumos do estoque da unidade (para incluir na baixa o produto do mapa). */
  estoque?: AvailableProduct[]
  /**
   * Todos os insumos do cartão, marcados ou não (A1 da 33ª): o planejamento sem
   * aplicação só se compara com o produto que este atendimento usa.
   */
  insumosDoCartao?: SessionProduct[]
  /** Leva a dose do mapa para a baixa (o cartão de insumos da tela). */
  onAjustarInsumo?: (d: DivergenciaDaBaixa) => void
  /** De onde vem o pagamento deste atendimento (J-40). */
  pagamento: string
  initialNotes: string | null; initialIntercurrences: string | null
  insumos: SessionProduct[]
  /** As dores da tela (D3): `undefined` = a tela não tem o campo, e nada muda. */
  queixas?: string
  /** A anamnese digitada na tela (D3); nula quando ninguém mexeu. */
  anamnese?: Record<string, unknown> | null
  /** As respostas da ficha do procedimento na tela (D1, 2026-10-29); nulas quando ninguém mexeu. */
  ficha?: Record<string, unknown> | null
  onClose: () => void
}) {
  const router = useRouter()
  // D8 da 68ª: a chamada que falha antes da resposta vira a recusa na janela
  // (era "Algo deu errado"), e o sucesso fecha quando a resposta chega, não
  // no meio do desenho.
  const [state, action, pending] = useActionState(conclusaoSemLancar(finishSession, r => {
    if (!r?.error && !(r?.avisos?.length)) { onClose(); router.refresh() }
  }), null)
  // A dose do mapa de injetáveis × a baixa (A36): o mapa gravava 0,5 ml e o
  // estoque baixava 1 ml, sem aviso. A janela compara e oferece a do mapa.
  const [totaisDoMapa, setTotaisDoMapa] = useState<(TotalDoMapa & { origem?: OrigemDoTotal })[]>([])
  const chaveDosPlanejamentos = planejamentos.join(',')
  // D9 da 37ª (PT-15): o planejamento com ponto não salvo não entra no retrato
  // da ficha — a janela diz qual e oferece salvar ali.
  const naoSalvas = useSyncExternalStore(assinarEdicoesNaoSalvas, edicoesNaoSalvas, semEdicoesNaoSalvas)
  const [salvandoMapa, setSalvandoMapa] = useState<string | null>(null)
  const [erroDoMapa, setErroDoMapa] = useState<string | null>(null)
  const [mapasSalvos, setMapasSalvos] = useState(0)
  useEffect(() => {
    let vivo = true
    dosesDoMapaDoAtendimento(appointmentId, chaveDosPlanejamentos ? chaveDosPlanejamentos.split(',') : [])
      .then(r => { if (vivo) setTotaisDoMapa(r.totais) }).catch(() => {})
    return () => { vivo = false }
  }, [appointmentId, chaveDosPlanejamentos, mapasSalvos])
  // A8 da 67ª (PT-17: "pergunta no Finalizar"): o planejamento sem ponto
  // pergunta ao abrir a janela, e não só depois do "Confirmar conclusão". O
  // servidor lê o planejamento gravado; a recusa do `finishSession` fica.
  const [perguntaAntes, setPerguntaAntes] = useState<string | null>(null)
  // D3 da 68ª: com a ficha que vai na conclusão (a da tela; sem ela, o
  // servidor lê a salva), para a pergunta ler o mesmo que o `finishSession`.
  const fichaDaPergunta = ficha ? JSON.stringify(ficha) : ''
  const chaveDaSessao = planejamentosDaSessao.join(',')
  useEffect(() => {
    let vivo = true
    const planejamentos = [...new Set([
      ...(chaveDosPlanejamentos ? chaveDosPlanejamentos.split(',') : []), ...(chaveDaSessao ? chaveDaSessao.split(',') : []),
    ])]
    perguntaDoPlanejamentoVazioDaTela(appointmentId, planejamentos, fichaDaPergunta ? JSON.parse(fichaDaPergunta) : null)
      .then(p => { if (vivo) setPerguntaAntes(p) }).catch(() => {})
    return () => { vivo = false }
  }, [appointmentId, chaveDosPlanejamentos, chaveDaSessao, fichaDaPergunta, mapasSalvos])
  const perguntaVazio = state?.confirmarPlanejamentoVazio ? state.error : perguntaAntes
  // A1 da 33ª (Decisão A, princípio 5): o planejamento para outro dia não é consumo.
  const divergencias = onAjustarInsumo ? divergenciasDaBaixa(totaisQueSeComparam(totaisDoMapa, insumosDoCartao), insumos, estoque) : []
  // Concluiu, mas faltou insumo (o saldo ficou negativo): o modal não some
  // calado — mostra o que faltou e a pessoa fecha. Decisão de 2026-09-27:
  // avisar e deixar concluir.
  const avisos = state !== null && !state?.error ? state.avisos ?? [] : []
  if (state !== null && !state?.error && !pending && avisos.length === 0) return null
  if (avisos.length > 0 && !pending) {
    return (
      <JanelaModal onFechar={() => { onClose(); router.refresh() }} rotulo="Atendimento concluído — faltou insumo" papel="alertdialog" largura={500} fechaNoFundo={false}>
        <div style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} style={{ color: 'var(--warning)' }} />
            <h2 id="titulo-falta-insumo" style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>
              Atendimento concluído — faltou insumo
            </h2>
          </div>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
            O estoque da unidade não cobria o que foi usado. O saldo ficou negativo para a falta aparecer no estoque:
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {avisos.map(a => (
              <li key={a} style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>{a}</li>
            ))}
          </ul>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn-primary" onClick={() => { onClose(); router.refresh() }}>Entendi</button>
          </div>
        </div>
      </JanelaModal>
    )
  }
  return (
    <JanelaModal onFechar={onClose} rotulo="Finalizar atendimento" largura={500} travado={pending}>
      <div>
        <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
          <div style={{ flex: 1 }}>
            <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>Finalizar atendimento</h2>
            <p data-pagamento-ao-finalizar style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', marginTop: 1 }}>{pagamento}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost" style={{ padding: '4px 6px' }}><X size={15} /></button>
        </div>
        <form action={action} onSubmit={enviarSemLimpar(action)} style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <input type="hidden" name="appointment_id" value={appointmentId} />
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="products_used" value={JSON.stringify(insumos)} />
          {/* As dores e a anamnese da tela vão NA MESMA conclusão (D3, 2026-10-28). */}
          {queixas !== undefined && <input type="hidden" name="queixas" value={queixas} />}
          {anamnese && <input type="hidden" name="anamnese" value={JSON.stringify(anamnese)} />}
          {/* E a ficha do procedimento, também na mesma conclusão (D1, 2026-10-29). */}
          {ficha && <input type="hidden" name="ficha" value={JSON.stringify(ficha)} />}
          <div style={{ padding: '12px 16px', borderRadius: 10, background: 'var(--success-bg)', border: '1px solid var(--success-border)' }}>
            <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--success)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              {/* A23 da 23ª: era a pergunta "…foi realizado com sucesso?", sem resposta. */}
              <span>Confirme que o procedimento foi feito.</span>
              {/* O subtítulo mora na dica (2026-11-16, "A explicação mora na dica"). */}
              <Dica rotulo="Sobre a conclusão">{registraClinico
                ? 'Concluir grava o atendimento no prontuário e libera a cliente. Se algo saiu do esperado, anote nas intercorrências.'
                : 'Concluir encerra o atendimento, baixa os insumos e libera a cliente. A evolução e as intercorrências são de quem tem o Prontuário em Gerenciar.'}</Dica>
            </p>
          </div>
          {/* A29 da 8ª simulação: o que já foi escrito NA TELA não se repete aqui
              como campo — a janela mostra o que vai ao prontuário (para mudar, é
              na tela). Só o que está em branco vira campo, para escrever agora. */}
          {registraClinico && (initialNotes?.trim() || initialIntercurrences?.trim()) && (
            <div data-evolucao-da-tela style={{ padding: '10px 14px', borderRadius: 'var(--radius-field-token)', background: 'var(--bg-app)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {initialNotes?.trim() && (
                <div>
                  <p className="field-label">Evolução</p>
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{initialNotes.trim()}</p>
                  <input type="hidden" name="notes" value={initialNotes} />
                </div>
              )}
              {initialIntercurrences?.trim() && (
                <div>
                  <p className="field-label">Intercorrências</p>
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{initialIntercurrences.trim()}</p>
                  <input type="hidden" name="intercurrences" value={initialIntercurrences} />
                </div>
              )}
              <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>Vai ao prontuário como está na tela. Para mudar, volte e edite na tela.</p>
            </div>
          )}
          {registraClinico && !initialNotes?.trim() && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {/* A42: a evolução tem UM nome em toda a tela (era "Anotações clínicas", "O que foi realizado" e "Observações finais"). */}
              <label htmlFor="conclusao-evolucao" className="field-label">Evolução <span style={{ fontWeight: 400, color: 'var(--text-faint)' }}>(opcional)</span></label>
              <textarea id="conclusao-evolucao" name="notes" rows={3} defaultValue="" placeholder="Técnicas, áreas tratadas, produtos utilizados…" className="field" style={{ resize: 'vertical' }} />
            </div>
          )}
          {registraClinico && !initialIntercurrences?.trim() && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label htmlFor="conclusao-intercorrencias" className="field-label">Intercorrências <span style={{ fontWeight: 400, color: 'var(--text-faint)' }}>(opcional)</span></label>
              <textarea id="conclusao-intercorrencias" name="intercurrences" rows={2} defaultValue="" placeholder="Reações ou observações…" className="field" style={{ resize: 'vertical' }} />
            </div>
          )}
          {naoSalvas.map(e => (
            <div key={e.mapId} data-mapa-nao-salvo role="alert" style={{ padding: '10px 12px', borderRadius: 'var(--radius-field-token)', background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 700, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertTriangle size={15} aria-hidden="true" style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 1 }} />
                {`O planejamento "${e.nome || 'sem nome'}" tem pontos não salvos: eles não entram na ficha.`}
              </p>
              {erroDoMapa && salvandoMapa === null && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>{erroDoMapa}</p>}
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn-secondary" disabled={salvandoMapa !== null} onClick={async () => {
                  setSalvandoMapa(e.mapId); setErroDoMapa(null)
                  const r = await e.salvar()
                  setSalvandoMapa(null)
                  if (r.error) { setErroDoMapa(r.error); return }
                  setMapasSalvos(n => n + 1)
                }}>
                  {salvandoMapa === e.mapId ? 'Salvando…' : 'Salvar planejamento'}
                </button>
              </div>
            </div>
          ))}
          {divergencias.map(d => (
            <div key={d.productId} data-dose-do-mapa style={{ padding: '10px 12px', borderRadius: 'var(--radius-field-token)', background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 700, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertTriangle size={15} aria-hidden="true" style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 1 }} />
                {textoDaDivergencia(d)}
              </p>
              {/* D10 da 31ª: em outra medida (30 UI no mapa, o frasco no estoque), sem botão — a dose não se converte (princípio 4). */}
              {!d.medidaDoMapa && (
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn-secondary" onClick={() => onAjustarInsumo?.(d)}>
                    {d.naBaixa === null
                      ? `Incluir ${formatarDose(d.doMapa)} ${d.unidade} na baixa`
                      : `Baixar ${formatarDose(d.doMapa)} ${d.unidade}, a dose do mapa`}
                  </button>
                </div>
              )}
            </div>
          ))}
          {state?.error && !state.confirmarPlanejamentoVazio && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>{state.error}</p>}
          {/* O planejamento sem ponto (atend-12): o servidor pergunta, e só a resposta conclui. */}
          {perguntaVazio && !pending && (
            <div data-planejamento-vazio role="alert" style={{ padding: '12px 14px', borderRadius: 'var(--radius-field-token)', background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 700, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertTriangle size={15} aria-hidden="true" style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 1 }} />
                {perguntaVazio}
              </p>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Sem pontos, a ficha não registra onde nem quanto foi aplicado.</p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="submit" name="confirmar_planejamento_vazio" value="1" className="btn-primary">Continuar sem pontos</button>
              </div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 }}>
            <button type="button" onClick={onClose} className="btn-secondary"><X size={13} /> Voltar</button>
            <button type="submit" disabled={pending} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 22px', borderRadius: 9, border: 'none', background: 'var(--success)', color: 'var(--surface)', fontWeight: 700, fontSize: 'var(--text-base-sz)', cursor: 'pointer', minWidth: 180, justifyContent: 'center' }}>
              {pending ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
              {pending ? 'Finalizando…' : 'Confirmar conclusão'}
            </button>
          </div>
        </form>
      </div>
    </JanelaModal>
  )
}

// -- Plano em aberto: o saldo, e o caminho ao PDV ------------------------------

/**
 * O saldo do plano de tratamento na tela do atendimento: só a quem recebe, e
 * só para dizer. A tela do atendimento não recebe nada (AT-13, PV-13): o
 * plano se recebe na comanda dele no PDV, e a parcela que venceu aparece no PDV
 * da cliente ("Receber esta parcela", CR-06; DP-06). Até a 28ª ela tinha a
 * própria janela de receber o plano, um caminho que o PDV não via.
 */
function PlanoEmAbertoBanner({ plano, clienteId, branchId, slug, podeReceber }: {
  plano:     { planId: string; nome: string | null; emAberto: number; recebido: number; aVencer: number; proximoVencimento: string | null }
  clienteId: string
  branchId:  string
  slug:      string
  podeReceber: boolean
}) {
  const pathname = usePathname()
  return (
    <div data-plano-em-aberto style={{
      padding: '12px 20px', borderRadius: 'var(--radius-field-token)', background: 'var(--brand-soft)',
      border: '1.5px solid var(--brand-soft-border)',
      display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
    }}>
      <div style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CreditCard size={15} style={{ color: 'var(--brand)' }} />
      </div>
      <div style={{ flex: 1, minWidth: 180 }}>
        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>
          {plano.nome ?? 'Plano de tratamento'} · {plano.emAberto > 0
            ? <>em aberto {fmtBRL(plano.emAberto)}</>
            : <>{fmtBRL(plano.aVencer)} a vencer</>}
        </p>
        <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
          {plano.emAberto > 0
            ? `${plano.recebido > 0 ? `Já recebido: ${fmtBRL(plano.recebido)}. ` : ''}O que venceu se recebe no PDV, na venda da cliente.`
            : `Parcelas combinadas${plano.proximoVencimento ? ` — a próxima vence em ${formatDate(plano.proximoVencimento)}` : ''}. Nada a receber agora.`}
          {plano.emAberto > 0 && plano.aVencer > 0 && ` Mais ${fmtBRL(plano.aVencer)} a vencer.`}
        </p>
      </div>
      {podeReceber && plano.emAberto > 0 && (
        <Link href={rotaDaClienteNoPdv(pathname, slug, branchId, clienteId)} className="btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 20px', fontSize: 'var(--text-base-sz)', textDecoration: 'none' }}>
          <CreditCard size={14} /> Receber no PDV
        </Link>
      )}
    </div>
  )
}

// -- Insumos -------------------------------------------------------------------

function InsumoCard({ items, available, lotes, concluidoEm, checkedIds, onToggle, onChangeQty, onAdd, onRemove, readonly, embedded, slug }: {
  items:       SessionProduct[]
  available:   AvailableProduct[]
  /** De qual lote sai cada insumo (A11 da 9ª): a conta do FEFO, ou a baixa que houve. */
  lotes?:      LotesDosInsumos
  /** D4 da 54ª: o dia da baixa que houve — o lote vencido naquele dia diz "venceu". */
  concluidoEm?: string | null
  checkedIds:  Set<string>
  onToggle:    (id: string) => void
  onChangeQty: (id: string, qty: number) => void
  onAdd:       (p: AvailableProduct) => void
  onRemove:    (id: string) => void
  readonly:    boolean
  embedded?:   boolean
  /** A unidade do atendimento: o caminho do Estoque, quando não há insumo a escolher (A38). */
  slug?:       string
}) {
  const pathname = usePathname()
  // O lote vencido pelo dia da unidade (F62b), como o FEFO do banco.
  const fuso = useFuso()
  const [adding,  setAdding]  = useState(false)
  const [search,  setSearch]  = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const alreadyIn = useMemo(() => new Set(items.map(i => i.productId)), [items])
  const { achados: filtered, jaNaLista } = useMemo(() => buscaDeInsumo(available, alreadyIn, search), [available, search, alreadyIn])

  return (
    <div className={embedded ? '' : 'card'} style={embedded ? { position: 'relative' } : { padding: 0, overflow: 'hidden' }}>
      {embedded ? (
        <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginBottom: 4 }}>Baixa automática no estoque</p>
      ) : (
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--hairline)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Insumos utilizados</h3>
          <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', fontWeight: 500 }}>Baixa automática no estoque</span>
        </div>
      )}

      {adding && !readonly && (
        <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--hairline)', position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1.5px solid var(--brand)', borderRadius: 8, padding: '6px 10px', background: 'var(--surface)' }}>
            <Search size={13} style={{ color: 'var(--text-faint)', flexShrink: 0 }} />
            <input ref={searchRef} type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Buscar produto…"
              style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: 'var(--text-base-sz)', color: 'var(--text)', width: '100%' }} />
            <button type="button" onClick={() => { setAdding(false); setSearch('') }}
              style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-faint)', display: 'flex', padding: 0 }}>
              <X size={13} />
            </button>
          </div>
          {/* A38 da 7ª simulação: numa rede sem produtos a busca voltava vazia, calada. */}
          {filtered.length === 0 && (
            <p data-busca-de-insumo-vazia role="status" style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 8 }}>
              {available.length === 0
                ? <>Nenhum produto cadastrado como insumo nesta rede. Os insumos se cadastram em{' '}
                    <Link href={rotaNoPortal(pathname, slug, '/estoque')} style={{ color: 'var(--brand)', fontWeight: 700 }}>Estoque</Link>
                    {' '}(Novo produto, uso “Insumo”).</>
                : jaNaLista.length > 0
                  // Item 5 da Aurora (princípio 3): o que casa e já está na lista não é "nenhum insumo".
                  ? (jaNaLista.length === 1 ? `“${jaNaLista[0]}” já está na lista.` : `${jaNaLista.map(n => `“${n}”`).join(', ')} já estão na lista.`)
                : search.trim()
                  ? <>Nenhum insumo com “{search.trim()}”. O que falta se cadastra em{' '}
                      <Link href={rotaNoPortal(pathname, slug, '/estoque')} style={{ color: 'var(--brand)', fontWeight: 700 }}>Estoque</Link>.</>
                  : 'Todos os insumos já estão na lista.'}
            </p>
          )}
          {filtered.length > 0 && (
            <div style={{ position: 'absolute', top: 'calc(100% - 2px)', left: 16, right: 16, zIndex: 30, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, boxShadow: 'var(--shadow-popover)', maxHeight: 200, overflowY: 'auto' }}>
              {filtered.map((p, i) => (
                <button key={p.id} type="button" onMouseDown={() => { onAdd(p); setSearch(''); setAdding(false) }}
                  style={{ width: '100%', textAlign: 'left', padding: '9px 14px', background: 'none', border: 'none', cursor: 'pointer', borderBottom: i < filtered.length - 1 ? '1px solid var(--hairline)' : 'none', display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-base-sz)', color: 'var(--text)' }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'none')}>
                  <span style={{ flex: 1 }}>{p.name}{p.sku && <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}> · {p.sku}</span>}</span>
                  <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>{p.unit}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ padding: items.length === 0 ? '20px' : '0 0 4px' }}>
        {items.length === 0 ? (
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', textAlign: 'center' }}>Nenhum insumo registrado.</p>
        ) : items.map((item, i) => {
          const checked = checkedIds.has(item.productId)
          return (
            <div key={item.productId} data-insumo={item.productId} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 20px', borderBottom: i < items.length - 1 ? '1px solid var(--hairline)' : 'none' }}>
              {/* Checkbox */}
              <div
                onClick={() => !readonly && onToggle(item.productId)}
                style={{
                  width: 20, height: 20, borderRadius: 6, flexShrink: 0,
                  border: `2px solid ${checked ? 'var(--brand)' : 'var(--border)'}`,
                  background: checked ? 'var(--brand)' : 'var(--surface)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: readonly ? 'default' : 'pointer', transition: 'all 0.15s',
                }}
              >
                {checked && <Check size={11} color="var(--surface)" strokeWidth={3} />}
              </div>
              {/* Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: checked ? 'var(--text)' : 'var(--text-faint)', lineHeight: 1.3 }}>{item.name}</p>
                {/* A9 da 18ª (princípio 3): a quantidade e a parte da embalagem ("1 ml · 1 seringa"), não a unidade solta. */}
                <p data-linha-do-insumo style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 1 }}>{linhaDoInsumo(item.quantity, item.unit, lotes?.embalagens?.[item.productId])}</p>
                {(() => {
                  // A11 da 9ª: o lote (e a validade) de onde sai o insumo — o FEFO do gatilho.
                  if (!lotes || (!lotes.feita && !checked)) return null
                  // D4 da 54ª (ES-24, AT-15): o lote vencido diz "venceu" e a falta aparece antes de concluir.
                  let texto: string | null, atencao: boolean
                  if (lotes.feita) {
                    const feitas = lotes.feita[item.productId] ?? []
                    const aviso = { hoje: concluidoEm ? new Date(concluidoEm) : undefined, fuso }
                    texto   = textoDosLotesDaBaixa(feitas, item.unit, item.quantity, true, aviso)
                    atencao = baixaPedeAtencao(feitas, item.quantity, aviso)
                  } else {
                    const agora = new Date()
                    const previstas = lotesDaBaixa(lotes.prever[item.productId] ?? [], item.quantity, lotes.fatores[item.productId] ?? 1, agora, fuso)
                    const aviso = { hoje: agora, fuso, saldo: lotes.saldos ? (lotes.saldos[item.productId] ?? 0) : null }
                    texto   = textoDosLotesDaBaixa(previstas, item.unit, item.quantity, false, aviso)
                    atencao = baixaPedeAtencao(previstas, item.quantity, aviso)
                  }
                  if (!texto) return null
                  return (
                    <p data-lote-do-insumo data-lote-pede-atencao={atencao ? '' : undefined} role={atencao ? 'status' : undefined}
                      style={{ fontSize: 'var(--text-2xs)', color: atencao ? 'var(--warning)' : 'var(--text-muted)', fontWeight: atencao ? 'var(--weight-semibold)' : undefined, marginTop: 2 }}>
                      {texto}
                    </p>
                  )
                })()}
              </div>
              {/* Qty */}
              {readonly || !checked ? (
                <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: checked ? 'var(--text-muted)' : 'var(--text-faint)', whiteSpace: 'nowrap' }}>
                  {/* A19 da 10ª: "0,2 un", com vírgula (era "0.2 un" — design.md: pt-BR). */}
                  {quantidadeComMedida(item.quantity, item.unit, 4)}
                </span>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="number" step="0.001" min="0" defaultValue={item.quantity}
                    // A dose vale ao digitar (o rascunho a guarda já), não só ao sair do campo (D3).
                    onChange={e => {
                      const v = parseFloat(e.target.value.replace(',', '.'))
                      if (!isNaN(v) && v >= 0) onChangeQty(item.productId, v)
                    }}
                    onBlur={e => {
                      const v = parseFloat(e.target.value.replace(',', '.'))
                      if (!isNaN(v) && v >= 0) onChangeQty(item.productId, v)
                    }}
                    style={{ width: 68, textAlign: 'right', fontSize: 'var(--text-base-sz)', fontWeight: 700, border: '1px solid var(--border)', borderRadius: 7, padding: '4px 8px', background: 'var(--surface)', color: 'var(--text)', outline: 'none' }}
                    onFocus={e => e.target.select()} />
                  <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', minWidth: 24 }}>{item.unit}</span>
                  <button type="button" onClick={() => onRemove(item.productId)} aria-label="Tirar o insumo" title="Tirar o insumo"
                    style={{ width: 26, height: 26, borderRadius: 6, flexShrink: 0, border: '1px solid var(--border)', background: 'none', color: 'var(--text-faint)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    onMouseEnter={e => { e.currentTarget.style.color = 'var(--danger)'; e.currentTarget.style.borderColor = 'var(--danger)' }}
                    onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-faint)'; e.currentTarget.style.borderColor = 'var(--border)' }}>
                    <Trash2 size={12} />
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {!readonly && (
        <div style={{ padding: '10px 20px', borderTop: items.length > 0 ? '1px solid var(--hairline)' : 'none' }}>
          <button type="button"
            onClick={() => { setAdding(v => !v); setTimeout(() => searchRef.current?.focus(), 50) }}
            style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--brand)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
            <Plus size={13} /> Adicionar insumo
          </button>
        </div>
      )}
    </div>
  )
}

// -- Observações ---------------------------------------------------------------

/**
 * O campo que só se LÊ (o registro concluído, ou quem não escreve o clínico):
 * o fundo do app e sem a alça de redimensionar — com a cara de editável, a
 * evolução concluída parecia aberta (A30: "a evolução só se lê"; o que se faz
 * depois é "Editar registro" ou "Acrescentar anotação" — PR2a/PR2b).
 */
const CAMPO_SO_LEITURA = { resize: 'none', background: 'var(--bg-app)', cursor: 'default' } as const

/**
 * O "Salvar evolução" do atendimento em andamento (D4 da 41ª; AT-03, UM4): quem
 * escreve o clínico grava a evolução e a intercorrência ali mesmo, sem
 * depender do "Finalizar" de quem conclui.
 */
interface SalvarDaEvolucao {
  onSalvar: () => void
  salvando: boolean
  salvo: boolean
  erro: string | null
}

function BotaoSalvarEvolucao({ salvar }: { salvar: SalvarDaEvolucao }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <button type="button" data-salvar-evolucao onClick={salvar.onSalvar} disabled={salvar.salvando} className="btn-primary" style={{ fontSize: 'var(--text-base-sz)' }}>
        {salvar.salvando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
        {salvar.salvando ? 'Salvando…' : 'Salvar evolução'}
      </button>
      {salvar.salvo && !salvar.salvando && (
        <span data-evolucao-salva role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-sm-sz)', color: 'var(--success)', fontWeight: 700 }}>
          <CheckCircle2 size={13} aria-hidden="true" /> Salvo
        </span>
      )}
      {salvar.erro && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--text-sm-sz)', fontWeight: 600 }}>{salvar.erro}</p>}
    </div>
  )
}

function ObservacoesCard({ notes, intercurrences, onNotesChange, onIntercurrencesChange, readonly, salvar }: {
  notes: string; intercurrences: string
  onNotesChange: (v: string) => void; onIntercurrencesChange: (v: string) => void
  readonly: boolean
  /** O "Salvar evolução" (D4 da 41ª); sem ele, o cartão não tem botão (o "Salvar" de fora, ou o "Finalizar"). */
  salvar?: SalvarDaEvolucao | null
}) {
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--hairline)' }}>
        <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Observações do atendimento</h3>
      </div>
      <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="atendimento-evolucao" className="field-label">Evolução</label>
          <textarea id="atendimento-evolucao" rows={4} value={notes} onChange={e => onNotesChange(e.target.value)} readOnly={readonly}
            placeholder={readonly ? '—' : 'Descreva técnicas, áreas tratadas, produtos utilizados…'}
            className="field" style={readonly ? CAMPO_SO_LEITURA : { resize: 'vertical' }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="atendimento-intercorrencias" className="field-label">Intercorrências</label>
          <textarea id="atendimento-intercorrencias" rows={2} value={intercurrences} onChange={e => onIntercurrencesChange(e.target.value)} readOnly={readonly}
            placeholder={readonly ? '—' : 'Reações, intercorrências ou observações…'}
            className="field" style={readonly ? CAMPO_SO_LEITURA : { resize: 'vertical' }} />
        </div>
        {salvar && !readonly && <BotaoSalvarEvolucao salvar={salvar} />}
      </div>
    </div>
  )
}

// -- Dores / Queixas do cliente (controlado pelo pai) --------------------------

/** O que falta quando a avaliação gera o plano sem as dores (a mesma frase do servidor). */
const FALTAM_AS_DORES = 'Registre as dores/queixas do cliente.'

function DorasCard({ value, onChange, readonly, erro }: {
  value:    string
  onChange: (v: string) => void
  readonly: boolean
  /** A35 da 5ª simulação: o erro junto do campo (era só acima do botão, no fim da página). */
  erro?:    string | null
}) {
  const campo = useRef<HTMLTextAreaElement>(null)
  // Apontado, o campo vem à vista e ganha o foco (a regra da obrigatória da ficha).
  useEffect(() => {
    if (!erro) return
    campo.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    campo.current?.focus({ preventScroll: true })
  }, [erro])
  return (
    <div className="card" data-campo="dores" data-invalido={erro ? 'true' : undefined}
      style={{ padding: 0, overflow: 'hidden', ...(erro ? { borderLeft: '3px solid var(--danger)' } : {}) }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--hairline)' }}>
        <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
          {/* O id fica no texto: o campo se rotula só pelo título, sem a dica. */}
          <span id="titulo-dores">Queixas e dores</span>
          {/* O subtítulo mora na dica (2026-11-16, "A explicação mora na dica"). */}
          <Dica rotulo="Sobre as queixas e dores">
            Queixas e necessidades relatadas na consulta — pedidas só para gerar um plano; sem plano, são opcionais.
          </Dica>
          {/* A18 da 22ª (princípio 3): o campo diz antes, não só ao gerar o plano. */}
          {!readonly && (
            <span data-obrigatorio-para-o-plano style={{ fontSize: 'var(--text-2xs)', fontWeight: 600, color: 'var(--text-muted)' }}>
              · obrigatório para gerar o plano
            </span>
          )}
        </h3>
      </div>
      <div style={{ padding: '18px 20px' }}>
        {erro && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--text-sm-sz)', fontWeight: 600, marginBottom: 6 }}>{erro}</p>}
        <textarea
          id="campo-dores" ref={campo} aria-labelledby="titulo-dores"
          rows={4} value={value} readOnly={readonly}
          onChange={e => onChange(e.target.value)}
          placeholder={readonly ? '—' : 'Anote o que o cliente relatou: queixas estéticas, objetivos, histórico de tratamentos anteriores…'}
          className="field" style={{ resize: 'vertical', background: readonly ? 'var(--bg-app)' : undefined }}
        />
      </div>
    </div>
  )
}

// -- Linha de anamnese ---------------------------------------------------------

// -- Main component ------------------------------------------------------------

export function AppointmentSession({
  appointment, client, anamnesis, fichaDeSaudeVencidaEm = null, fichaPreAtendimento, ficha, respostasDaFicha, products, availableProducts, lotesDosInsumos,
  professionals, history, branchId, slug,
  canCheckin, canManage, ehDaProfissional = false, canEditRecords, canViewRecords = true, fotosDoAtendimento = null, anotacoes = null, versoesDoRegistro = [], podeAnotar = false, portalNoPlano = false, canReassign, canPayment, paymentTransaction, formasDoPagamento: formasRecebidas, formasDaComanda = null, pagamentoEstornado = null, comandaId = null,
  treatmentProcedures, treatmentPackages, existingPlan, procedureProductsMap,
  isPartOfPlan = false, isPackageSession = false, pacoteDeFora = false, sessaoDoPacote = null, isPrePago = false, sessaoDoPrePago = null, podeReceber = false, quemEstorna = null, quemRecebe = null, quemConclui = null, quemRespondeAFicha = null, faltaSemVerOClinico = null, quemMarcaAChegada = null, podeEstornar = false, planoEmAberto = null, documentos = null, documentosDaVista = false, podeMontarPlano = true, montaPlanoNaUnidade = false, podeInjetaveis = true, podeVerPlanos = false, podeGerenciarAgenda = false,
}: Props) {
  const router   = useRouter()
  // Portal de onde se está vendo o atendimento — `slug` é o endereço da
  // UNIDADE dele, usado pelas actions; a volta tem de respeitar quem veio de
  // /admin, senão a rede é trocada pela unidade no meio do caminho.
  const pathname = usePathname()

  const [showCancel,    setShowCancel]    = useState(false)
  // A8 da 34ª: a falta também daqui (a pergunta, como na janela da agenda).
  const [confirmandoFalta, setConfirmandoFalta] = useState(false)
  const [marcandoFalta, setMarcandoFalta]       = useState(false)
  const [erroDaFalta, setErroDaFalta]           = useState<string | null>(null)
  const [showFinish,    setShowFinish]    = useState(false)
  // O que falta para finalizar, a lista inteira (A30): a janela diz, a página marca.
  const [oQueFalta,     setOQueFalta]     = useState<GrupoQueFalta[] | null>(null)
  // O concluído a receber, para quem recebe (o PDV em Gerenciar,
  // PV-04): o "Receber no PDV" leva à comanda dele. A tela do atendimento
  // não tem mais janela de pagamento própria (PDV7, a revisão do Heitor de
  // 2026-11-13: "Sai a cobrança da conclusão do atendimento como porta
  // própria (vira a comanda)").
  // D8 da 39ª: as formas do "Pagamento confirmado" (sem a lista, a forma única de antes).
  const formasDoPagamento: FormaDoPagamento[] = formasRecebidas ?? (paymentTransaction ? [{
    id: paymentTransaction.id, paymentMethod: paymentTransaction.paymentMethod, amount: paymentTransaction.amount,
    cartaoVezes: paymentTransaction.cartaoVezes ?? null, cartaoBandeira: paymentTransaction.cartaoBandeira ?? null, maquininha: paymentTransaction.maquininha ?? null,
  }] : [])
  const aReceber = appointment.status === 'COMPLETED' && !paymentTransaction && podeReceber
    && !isPartOfPlan && !isPackageSession && !isPrePago && appointment.price > 0
  // Atendimento de R$ 0 (a avaliação) não tem o que receber (D9, 2026-10-27).
  const semCobranca = !(appointment.price > 0) && !isPartOfPlan && !isPackageSession && !isPrePago
  // A16 da 20ª (princípio 7): o avulso concluído esperando o pagamento — a ação dele é
  // receber no PDV; o "Aceitar plano" (opcional) não vem como a ação grande.
  const aguardaOPagamento = appointment.status === 'COMPLETED' && !paymentTransaction && !isPartOfPlan && !isPackageSession && !isPrePago && !semCobranca
  // A21 da 22ª (princípio 3): antes de iniciar, o plano é opcional — o "Aceitar
  // plano" grande, numa Drenagem avulsa agendada, parecia o passo seguinte.
  const planoAntesDeIniciar = !isPackageSession && ['SCHEDULED', 'CONFIRMED', 'ARRIVED'].includes(appointment.status)
  // A25 da 23ª (princípio 7): durante o atendimento avulso o plano segue opcional —
  // ao iniciar, o "Aceitar plano" grande virava o passo seguinte, acima do "basta Finalizar".
  const planoDuranteOAtendimento = !isPackageSession && appointment.status === 'IN_PROGRESS'
  const planoSecundario = isPackageSession || aguardaOPagamento || planoAntesDeIniciar || planoDuranteOAtendimento
  const [starting,      setStarting]      = useState(false)
  const [erroAoIniciar, setErroAoIniciar] = useState<string | null>(null)
  const [checkingIn,    setCheckingIn]    = useState(false)
  const [insumos,       setInsumos]       = useState<SessionProduct[]>(products)
  const [checkedIds,    setCheckedIds]    = useState<Set<string>>(() => new Set(products.map(p => p.productId)))
  // Os insumos entram no rascunho só depois que alguém mexe neles (D3); a
  // versão remonta o cartão quando o rascunho os devolve (a dose é um campo
  // que só lê o valor ao nascer).
  const [insumosAlterados, setInsumosAlterados] = useState(false)
  const [versaoDosInsumos, setVersaoDosInsumos] = useState(0)
  const [editingProf,   setEditingProf]   = useState(false)
  const [savingProf,    setSavingProf]    = useState(false)
  const [selectedProfId, setSelectedProfId] = useState(appointment.professionalId)
  const [elapsed,        setElapsed]       = useState(0)
  const [isUnlocked,     setIsUnlocked]    = useState(false)

  // Estado do formulário unificado de avaliação
  const [evalComplaints,         setEvalComplaints]         = useState(appointment.complaints ?? '')
  // A anamnese da avaliação: a ficha de pré-atendimento, colhida ao gerar o plano.
  const anamneseDaAvaliacao = useRef<AnamneseNaAvaliacaoHandle>(null)
  // A anamnese dos outros formatos da tela (o cartão da ficha de atendimento).
  const anamneseDoCartao = useRef<AnamneseGeralCartaoHandle>(null)
  // A anamnese DIGITADA na tela (nula enquanto ninguém mexe): vai na conclusão
  // e no rascunho (D3 da simulação de 2026-10-28). A do rascunho remonta o
  // formulário com ela, que só lê o valor inicial ao nascer.
  const [anamneseDigitada,   setAnamneseDigitada]   = useState<Record<string, unknown> | null>(null)
  const [anamneseDoRascunho, setAnamneseDoRascunho] = useState<Record<string, unknown> | null>(null)
  // O mapa de injetáveis da ficha oferece os insumos do estoque (A36), como o Planejamento.
  const produtosDoMapa = useMemo(() => availableProducts.map(p => ({ name: p.name, unit: p.unit })), [availableProducts])
  // A faixa da alergia acompanha o que está NA TELA (A34 da 5ª simulação): a
  // alergia digitada só virava faixa depois de concluir, porque a faixa lia a
  // anamnese salva. Com a anamnese mexida, valem as respostas da tela, contra
  // a ficha atual da rede.
  const anamneseNaTela: AnamneseGeral | null = anamneseDigitada
    ? {
        versao: 2, respondidoEm: anamnesis?.respondidoEm ?? null, origem: anamnesis?.origem ?? 'EQUIPE', respondidoPor: anamnesis?.respondidoPor ?? null,
        ficha: fichaPreAtendimento, respostas: anamneseDigitada as AnamneseGeral['respostas'],
      }
    : anamnesis
  // As respostas da ficha do PROCEDIMENTO na tela (nulas enquanto ninguém
  // mexe): o "Finalizar" as leva na conclusão (D1 da simulação de 2026-10-29).
  const [fichaDigitada, setFichaDigitada] = useState<Record<string, unknown> | null>(null)
  // A ficha também vai ao rascunho (revisão do Heitor, 2026-10-29): a do
  // rascunho remonta o formulário com ela, como a anamnese.
  const [fichaDoRascunho, setFichaDoRascunho] = useState<Record<string, unknown> | null>(null)
  // Salvar a ficha no servidor tira a ficha do rascunho: o "Finalizar" leva a salva.
  const salvarFicha: typeof salvarFichaDoProcedimento = async args => {
    const r = await salvarFichaDoProcedimento(args)
    if (!r.error) setFichaDigitada(null)
    return r
  }
  const [evalPlanNotes,          setEvalPlanNotes]          = useState(existingPlan?.notes ?? '')
  // A evolução e a intercorrência são UM estado só na tela (D8 da 6ª simulação,
  // e A29): o formulário da avaliação e o de sempre (o do plano gerado) eram dois
  // estados para o mesmo campo, e depois de "Gerar plano e enviar" a tela trocava
  // para o segundo — vazio — e o "Finalizar" levava o vazio ao prontuário.
  const [notes,          setNotes]          = useState(appointment.savedNotes ?? '')
  const [intercurrences, setIntercurrences] = useState(appointment.savedIntercurrences ?? '')
  // D4 da 41ª (AT-16; decisão do Claude, 28/11): quem tem o Prontuário em
  // Gerenciar e não conclui salva a evolução no andamento, e a tela de quem
  // conclui recarrega pelo sinal do prontuário. O campo que ESTA tela não mexeu
  // passa a mostrar o gravado; o que ela mexeu fica (o "Finalizar" leva o que
  // está na tela de quem conclui).
  const [notasGravadas, setNotasGravadas] = useState(appointment.savedNotes ?? '')
  const [intercorrenciasGravadas, setIntercorrenciasGravadas] = useState(appointment.savedIntercurrences ?? '')
  if ((appointment.savedNotes ?? '') !== notasGravadas) {
    setNotasGravadas(appointment.savedNotes ?? '')
    if (notes === notasGravadas) setNotes(appointment.savedNotes ?? '')
  }
  if ((appointment.savedIntercurrences ?? '') !== intercorrenciasGravadas) {
    setIntercorrenciasGravadas(appointment.savedIntercurrences ?? '')
    if (intercurrences === intercorrenciasGravadas) setIntercurrences(appointment.savedIntercurrences ?? '')
  }
  const evalSessionNotes  = notes
  const evalSessionInterc = intercurrences
  const setEvalSessionNotes  = setNotes
  const setEvalSessionInterc = setIntercurrences
  const [generating,             setGenerating]             = useState(false)
  const [genError,               setGenError]               = useState<string | null>(null)
  const [erroDasDores,           setErroDasDores]           = useState<string | null>(null)
  const [perguntaDoPlano,        setPerguntaDoPlano]        = useState<{ texto: string; fecharAgora: boolean } | null>(null)
  const evalEditorRef = useRef<TreatmentPlanEditorRef>(null)

  /**
   * O cartão "Tratamento" da avaliação grava sozinho (o Heitor, 02/12: "sim, o
   * cartão da avaliação também grava sozinho"): cada mudança grava o rascunho do
   * plano da avaliação pela fila do editor (`gravarPlanoDaAvaliacao`, a trava de
   * quem monta), sem emitir documentos a cada pausa. Ao sair do editor, os
   * documentos acompanham o que ficou gravado (`encerrarEdicaoDoPlano`); gerar o
   * plano também os emite (achado 3 da revisão da R78). O rascunho da avaliação
   * é um por avaliação (o banco o cria ou o reabre pelo agendamento): a resposta
   * perdida não cria um segundo (achado 5a).
   */
  const planoDaAvaliacao = useRef<string | null>(existingPlan?.id || null)
  // R109: o campo da profissional aparece quando o plano da avaliação existe.
  const [idDoPlano, setIdDoPlano] = useState<string | null>(existingPlan?.id || null)
  const avaliacaoAEmitir = useRef(false)
  async function gravarDaAvaliacao(sessions: PlanSessionInput[], notes: string, desconto: Desconto | null): Promise<string | null> {
    const res = await gravarPlanoDaAvaliacao(appointment.id, sessions, notes, desconto)
    if (res.error) return res.error
    if (res.planId) { planoDaAvaliacao.current = res.planId; avaliacaoAEmitir.current = true; setIdDoPlano(res.planId) }
    return null
  }
  function aoSairDaAvaliacao(fim: Promise<EstadoDaGravacao>) {
    const pronto = fim.then(async () => {
      const id = planoDaAvaliacao.current
      if (id && avaliacaoAEmitir.current) { avaliacaoAEmitir.current = false; await encerrarEdicaoDoPlano(id) }
    })
    // Achado 4: o Planejamento que abrir este plano espera esta gravação.
    if (planoDaAvaliacao.current) registrarGravacaoDoPlano(planoDaAvaliacao.current, pronto)
  }
  // Trocar de endereço ou fechar a aba também é sair do editor (DE-07).
  useEncerrarAoDeixarAPagina(() => {
    const id = planoDaAvaliacao.current
    if (!id || !avaliacaoAEmitir.current) return []
    avaliacaoAEmitir.current = false
    return [id]
  })

  // Aberto em qual aba: o "Planejamento" abre no plano de tratamento, e o "Mapa
  // de injetáveis" direto nos injetáveis (A10 da 9ª simulação).
  const [planejamentoAberto, setPlanejamentoAberto] = useState<false | 'tratamento' | 'injetaveis'>(false)
  // D1 da 73ª (PT-17): os planejamentos de injetáveis abertos na aba Planejamento deste atendimento.
  const [injetaveisDaSessao, setInjetaveisDaSessao] = useState<string[]>([])
  // O Planejamento aberto por cima lista o rascunho desta avaliação: o cartão grava antes o
  // que está nele, e abrir esse plano lá espera a gravação (achado 4 da revisão da R78).
  useEffect(() => {
    if (planejamentoAberto !== 'tratamento') return
    const fim = evalEditorRef.current?.gravarAgora()
    if (fim && planoDaAvaliacao.current) registrarGravacaoDoPlano(planoDaAvaliacao.current, fim)
  }, [planejamentoAberto])

  /** Total do plano — some os preços das sessões, como o checkout faz. */
  const totalDoPlano = (existingPlan?.sessions ?? []).reduce(
    (soma, s) => soma + s.procedures.reduce((t, p) => t + Number(p.price || 0), 0),
    0,
  )

  /**
   * Salva a avaliação inteira e decide o que fazer com o plano.
   *
   * `fecharAgora`: a cliente quer fazer — o plano é ACEITO aqui mesmo, e a
   * comanda dele vai ao PDV, onde ela assina o contrato e paga (PT1b, a
   * revisão do Heitor de 2026-11-13: o aceite não pergunta de dinheiro). Sem
   * ele, o plano fica `PROPOSED` ("a cliente vai pensar").
   */
  async function gerarPlano(fecharAgora: boolean, confirmarPlanejamentoVazio = false) {
    setGenError(null)
    setPerguntaDoPlano(null)
    // A avaliação CONCLUÍDA também gera o plano (revisão do Heitor, 2026-10-29:
    // "é preciso avaliar primeiro pra depois decidir o que fazer") — só o
    // plano: o registro daquele dia está travado e nada dele vai junto (o
    // servidor também não o regrava). As obrigatórias já passaram no "Finalizar".
    const concluida = appointment.status === 'COMPLETED'
    // As dores primeiro — é a ordem da página (A35): o aviso vai junto do campo.
    // As dores são clínicas: só quem as escreve (o Prontuário em Gerenciar) as deve.
    if (!concluida && canEditRecords && !evalComplaints.trim()) {
      setErroDasDores(FALTAM_AS_DORES); setGenError(FALTAM_AS_DORES)
      return
    }
    // A obrigatória sem resposta barra o plano (revisão do Heitor, 2026-10-29).
    const falta = concluida ? null : conferirObrigatorias()
    if (falta) { setGenError(falta.mensagem); return }
    setGenerating(true)
    // O cartão grava sozinho: gerar (aceitar ou "a cliente vai pensar") espera a gravação
    // do que está na tela, e a recusa ou a sessão sem procedimento param o gesto.
    const gravacao = await evalEditorRef.current?.gravarAgora()
    // A mensagem já está no aviso da gravação do cartão (`[data-gravacao-do-plano]`): repetir embaixo do
    // botão punha a mesma frase duas vezes na tela (completa da R78).
    if (gravacao?.tipo === 'erro' || gravacao?.tipo === 'espera') { setGenerating(false); return }
    const currentSessions = evalEditorRef.current?.getSessions() ?? []
    const currentNotes    = evalEditorRef.current?.getNotes()    ?? evalPlanNotes
    // 22ª A20: o desconto do plano do editor; sem o editor na tela, não mexe.
    const currentDesconto = evalEditorRef.current ? evalEditorRef.current.getDesconto() : undefined
    const anamnese = concluida ? null : await anamneseDaAvaliacao.current?.coletar()
    if (anamnese?.error) { setGenerating(false); setGenError(anamnese.error); return }
    // A ficha do procedimento vai NA MESMA gravação do plano (revisão do
    // Heitor, 2026-10-29): era salva antes, numa action à parte, e o plano que
    // falhava a deixava gravada pela metade. Sem mexer nela, a salva fica.
    const res = concluida
      ? await generateEvaluationPlan(appointment.id, '', null, currentSessions, currentNotes, '', '', slug, null, { descontoDoPlano: currentDesconto })
      : await generateEvaluationPlan(
          appointment.id, evalComplaints, anamnese?.respostas ?? null, currentSessions, currentNotes,
          evalSessionNotes, evalSessionInterc, slug, fichaDigitada, { confirmarPlanejamentoVazio, descontoDoPlano: currentDesconto },
        )
    // O planejamento sem ponto (atend-12): o servidor pergunta; a resposta gera de novo.
    if (res.confirmarPlanejamentoVazio && res.error) {
      setGenerating(false)
      setPerguntaDoPlano({ texto: res.error, fecharAgora })
      return
    }
    if (res.error || !res.planId) {
      setGenerating(false)
      setGenError(res.error ?? 'Não foi possível gerar o plano.')
      if (res.error === FALTAM_AS_DORES) setErroDasDores(res.error)
      return
    }
    // Gerar o plano emitiu os documentos do que ficou gravado (achado 3 da revisão da R78).
    planoDaAvaliacao.current = res.planId
    avaliacaoAEmitir.current = false
    // A evolução e a ficha da avaliação foram gravadas junto: o rascunho não serve mais.
    limparRascunho(appointment.id)
    setAnamneseDigitada(null)
    setFichaDigitada(null)
    if (!fecharAgora) {
      setGenerating(false)
      router.refresh()
      return
    }
    const aceite = await aceitarPlano(res.planId)
    setGenerating(false)
    if (aceite.error) setGenError(`Plano gerado, mas não foi aceito: ${aceite.error}`)
    router.refresh()
  }

  /** Aceita o plano que estava esperando a cliente decidir. */
  async function aceitarOPlano(planId: string) {
    setGenError(null)
    setGenerating(true)
    const aceite = await aceitarPlano(planId)
    setGenerating(false)
    if (aceite.error) { setGenError(aceite.error); return }
    router.refresh()
  }

  const selectedProfName = professionals.find(p => p.id === selectedProfId)?.name ?? appointment.professionalName

  const status    = appointment.status
  // A25 da 11ª: o relógio do navegador (sem erro de hidratação), para o atraso antes de iniciar.
  const agoraMs   = useAgora()
  // O horário marcado no relógio da unidade (F62b).
  const fuso      = useFuso()
  const [abertaEm] = useState(() => Date.now())
  const atrasoAgora = !appointment.startedAt && ['SCHEDULED', 'CONFIRMED', 'ARRIVED'].includes(status) && agoraMs != null
    ? atrasoDoInicio(appointment.scheduledAt, new Date(agoraMs), fuso) : null
  const overline  = STATUS_OVERLINE[status] ?? STATUS_OVERLINE['SCHEDULED']!
  const isActive  = ['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS'].includes(status)
  // As ações principais do topo (uma por estado) — no celular, a barra do rodapé (D1 da 10ª).
  const aChegar              = status === 'SCHEDULED' || status === 'CONFIRMED'
  // A chegada só se marca no dia do agendamento (A18; D2 da 28ª): o servidor
  // recusa fora dele, e a tela não oferece o que ele recusaria.
  const ehODia               = ehODiaDoAgendamento(appointment.scheduledAt, new Date(abertaEm), fuso)
  const mostraChegarEIniciar = aChegar && ehODia && canCheckin && canManage && ehDaProfissional
  const mostraCheckin        = aChegar && ehODia && canCheckin && !(canManage && ehDaProfissional)
  const mostraIniciar        = (status === 'ARRIVED' || (status === 'CONFIRMED' && !(canCheckin && ehDaProfissional))) && canManage
  // Finalizar é do Atendimento em Gerenciar (o Heitor, 2026-11-18); o clínico
  // dentro dele (a evolução, a ficha) segue do Prontuário (`canEditRecords`).
  const mostraFinalizar      = status === 'IN_PROGRESS' && canManage
  const temAcaoPrincipal     = mostraChegarEIniciar || mostraCheckin || mostraIniciar || mostraFinalizar || aReceber
  // A8 da 34ª (AG-32, AG-36): o "Não compareceu" onde a pessoa está — a mesma regra da janela da agenda.
  const mostraFalta = mostraAFalta({ status, inicio: appointment.scheduledAt, agoraMs, podeMarcar: canCheckin })
  const isDone    = ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(status)
  // 15ª A7: a ficha de saúde nunca respondida (só para quem vê o clínico, antes de concluir).
  const avisoDaFichaNao = canViewRecords && !isDone ? avisoDaFichaNaoRespondida(nomeParaSaudar(client.name), anamnesis, fichaPreAtendimento.rows, anamneseDigitada) : null
  // A36 da 24ª: o bloco do plano diz, antes do clique, o que falta na ficha de saúde.
  const avisoDoPlanoPelaFicha = canViewRecords && appointment.status !== 'COMPLETED'
    ? avisoDaFichaParaOPlano(fichaPreAtendimento.rows, anamneseNaTela?.respostas ?? {})
    : null
  const [linkDaFichaAberto, setLinkDaFichaAberto] = useState(false)
  const age       = calcAge(client.birthDate)
  // Somente BRANCH_ADMIN e NETWORK_ADMIN podem desbloquear edição pós-conclusão
  const editLocked = isDone && !isUnlocked
  // A3 da 26ª (princípio 3): digitando, o campo do planejador guarda só a ligação
  // ({ planejamento: { id, nome: '' }, points: [] }); o retrato (o nome e os pontos)
  // o servidor tira ao concluir. Sem remontar, a ficha lida mostrava o estado
  // digitado — "Planejamento sem nome / Nenhum ponto marcado" — até recarregar.
  // Concluído, ela remonta com o que foi gravado, e o rascunho não vale mais.
  const chaveDaFicha = !isDone && fichaDoRascunho ? 'rascunho' : `gravada-${status}`
  const respostasIniciaisDaFicha = !isDone && fichaDoRascunho ? fichaDoRascunho : respostasDaFicha
  // Corrigir o concluído: o Prontuário em Gerenciar (`canEditRecords`).
  const registroTravado = textoDoRegistroTravado(status, canEditRecords)
  // O Heitor, 17/12, fora da lista: no cancelado nada se edita (e na falta, que a faixa
  // também diz "não há registro a editar"). A foto, só no iniciado ou no concluído.
  const semAtendimento = status === 'CANCELLED' || status === 'NO_SHOW'

  // Observações (controladas, o estado acima) + salvar unificado da ficha
  const fichaRef = useRef<AnamnesisFormHandle>(null)

  /**
   * "Tudo que for obrigatório é obrigatório e barra qualquer progressão"
   * (revisão do Heitor, 2026-10-29): antes de abrir o "Finalizar" ou de gerar
   * o plano, a tela aponta a primeira obrigatória vazia — a anamnese, depois a
   * ficha do procedimento (a ordem da página) — e não segue. O servidor
   * confere de novo. Quem não vê o clínico não tem os campos na tela: aí quem
   * decide é o servidor, e a recusa dele aparece na janela.
   */
  function conferirObrigatorias(): { mensagem: string; grupos: GrupoQueFalta[] } | null {
    // AT-03/AT-05: quem não vê o clínico não tem os campos na tela — o que
    // falta vem do servidor (só o nome das perguntas), e a janela diz antes do
    // "Confirmar conclusão", com quem responde. A recusa do servidor fica.
    if (!canViewRecords) {
      const f = faltaSemVerOClinico
      if (!f || (!f.saude.length && !f.ficha.length)) return null
      const grupos: GrupoQueFalta[] = []
      if (f.saude.length) grupos.push({ onde: ONDE_NA_SAUDE, rotulos: f.saude })
      if (f.ficha.length) grupos.push({ onde: ONDE_NA_FICHA, rotulos: f.ficha })
      const mensagem = grupos.map(g => `${g.onde.toLowerCase()}: ${g.rotulos.map(r => `"${r}"`).join(', ')}`).join('; ')
      const quem = f.saude.length ? ` ${textoDeQuemRespondeAFicha(f.quem, { iniciado: true })}` : ''
      return { mensagem: `Falta responder ${mensagem}.${quem}`, grupos }
    }
    // TODAS de uma vez (A30 da 6ª simulação: era uma por clique). A tela rola
    // até a primeira da página — a anamnese, se faltar algo nela.
    const anamnese = (anamneseDaAvaliacao.current ?? anamneseDoCartao.current)?.validar()
    const daFicha = fichaRef.current?.validar({ rolar: !anamnese?.error })
    if (!anamnese?.error && !daFicha?.error) return null
    const grupos: GrupoQueFalta[] = []
    if (anamnese?.error) grupos.push({ onde: ONDE_NA_SAUDE, rotulos: anamnese.faltam ?? [] })
    if (daFicha?.error) grupos.push({ onde: ONDE_NA_FICHA, rotulos: daFicha.faltam ?? [] })
    const mensagem = grupos.map(g => `${g.onde.toLowerCase()}: ${g.rotulos.map(r => `"${r}"`).join(', ')}`).join('; ')
    return { mensagem: `Falta responder ${mensagem}.`, grupos }
  }

  // Fechada a janela do que falta ("Responder agora", Esc), a página vai ao primeiro campo marcado (o
  // Heitor, 17/12, fora da lista da Conferência 2: "Corrigir"). A rolagem pedida ao marcar acontecia com
  // a janela aberta, e a página ficava num ponto em que os campos não aparecem.
  function fecharOQueFalta() {
    setOQueFalta(null)
    requestAnimationFrame(() => irAoPrimeiroCampoMarcado())
  }

  // O rascunho das anotações (A31, 2026-10-27): recarregar a página perdia o
  // que a profissional escreveu antes de finalizar. Vai para o
  // sessionStorage, por agendamento — morre com a aba, não fica na máquina
  // da recepção — e some ao encerrar ou salvar no servidor.
  const podeRascunhar  = !editLocked && canEditRecords
  const rascunhoPronto = useRef(false)
  useEffect(() => {
    if (!podeRascunhar) return
    const r = lerRascunho(appointment.id)
    /* eslint-disable react-hooks/set-state-in-effect -- o sessionStorage só existe no navegador: ler na renderização desencontraria a hidratação */
    // Um campo só (D8): o rascunho de antes podia ter os dois — vale o que tem texto.
    const notasDoRascunho  = r?.notes || r?.evalNotes
    const intercDoRascunho = r?.intercurrences || r?.evalInterc
    if (notasDoRascunho !== undefined)  setNotes(notasDoRascunho)
    if (intercDoRascunho !== undefined) setIntercurrences(intercDoRascunho)
    if (r?.queixas !== undefined)        setEvalComplaints(r.queixas)
    if (r?.anamnese) { setAnamneseDoRascunho(r.anamnese); setAnamneseDigitada(r.anamnese) }
    if (r?.ficha)    { setFichaDoRascunho(r.ficha); setFichaDigitada(r.ficha) }
    if (r?.insumos) {
      setInsumos(r.insumos.map(i => ({ productId: i.productId, name: i.name, unit: i.unit, quantity: i.quantity })))
      setCheckedIds(new Set(r.insumos.filter(i => i.marcado).map(i => i.productId)))
      setInsumosAlterados(true)
      setVersaoDosInsumos(v => v + 1)
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    rascunhoPronto.current = true
  }, [appointment.id, podeRascunhar])
  useEffect(() => {
    if (!rascunhoPronto.current || !podeRascunhar) return
    gravarRascunho(appointment.id, {
      notes, intercurrences,
      // As dores, a anamnese e os insumos também (D3): recarregar apagava os três.
      ...(evalComplaints !== (appointment.complaints ?? '') ? { queixas: evalComplaints } : {}),
      ...(anamneseDigitada ? { anamnese: anamneseDigitada as Record<string, string | string[]> } : {}),
      ...(insumosAlterados ? { insumos: insumos.map(i => ({ ...i, marcado: checkedIds.has(i.productId) })) } : {}),
      // E a ficha do procedimento (2026-10-29), com o planejamento escolhido no planejador.
      ...(fichaDigitada ? { ficha: fichaDigitada as Record<string, RespostaDaFicha> } : {}),
    })
  }, [appointment.id, appointment.complaints, podeRascunhar, notes, intercurrences,
      evalComplaints, anamneseDigitada, insumosAlterados, insumos, checkedIds, fichaDigitada])
  useEffect(() => { if (isDone) limparRascunho(appointment.id) }, [isDone, appointment.id])

  const [savingAll,   setSavingAll]   = useState(false)
  const [saveAllError, setSaveAllError] = useState<string | null>(null)
  const [savedAllAt,  setSavedAllAt]  = useState<number | null>(null)

  async function handleSaveAll() {
    setSavingAll(true); setSaveAllError(null)
    const fd = new FormData()
    fd.set('appointment_id', appointment.id)
    fd.set('notes', notes)
    fd.set('intercurrences', intercurrences)
    const results = await Promise.all([
      fichaRef.current?.save() ?? Promise.resolve({ error: undefined }),
      saveDraftNotes(null, fd),
    ])
    setSavingAll(false)
    const err = results.find(r => (r as { error?: string })?.error) as { error?: string } | undefined
    if (err?.error) { setSaveAllError(err.error); return }
    limparRascunho(appointment.id)
    setSavedAllAt(Date.now())
    router.refresh()
  }

  // D4 da 41ª (AT-03, UM4): a evolução e a intercorrência se salvam no
  // andamento, pela action da evolução (o Prontuário em Gerenciar e o alcance).
  const [salvandoEvolucao, setSalvandoEvolucao] = useState(false)
  const [evolucaoSalva,    setEvolucaoSalva]    = useState(false)
  const [erroDaEvolucao,   setErroDaEvolucao]   = useState<string | null>(null)
  async function salvarEvolucao() {
    setSalvandoEvolucao(true); setErroDaEvolucao(null); setEvolucaoSalva(false)
    const fd = new FormData()
    fd.set('appointment_id', appointment.id)
    fd.set('notes', notes)
    fd.set('intercurrences', intercurrences)
    const r = await saveDraftNotes(null, fd)
    setSalvandoEvolucao(false)
    if (r?.error) { setErroDaEvolucao(r.error); return }
    // O gravado agora é o da tela: o recarregar não o troca.
    setNotasGravadas(notes.trim()); setIntercorrenciasGravadas(intercurrences.trim())
    setEvolucaoSalva(true)
    router.refresh()
  }
  // O formulário da avaliação e o do plano gerado não têm o "Salvar" de fora:
  // quem escreve o clínico salva a evolução no cartão dela, antes de concluir.
  const salvarDaEvolucao = !isDone && canEditRecords
    ? {
        onSalvar: salvarEvolucao, salvando: salvandoEvolucao, erro: erroDaEvolucao,
        // "Salvo" enquanto a tela for o que se gravou.
        salvo: evolucaoSalva && notes.trim() === notasGravadas && intercurrences.trim() === intercorrenciasGravadas,
      }
    : null

  // Qual formulário de evolução está à vista (o mesmo critério do corpo da página).
  const usaFormularioDaAvaliacao = !isPartOfPlan && podeMontarPlano
    && !['PROPOSED', 'ACCEPTED', 'COMPLETED'].includes(existingPlan?.status ?? '')
  // A21 da 23ª: as dores em branco barram o plano (a mesma conta do `gerarPlano`).
  const faltamAsDores = usaFormularioDaAvaliacao && status !== 'COMPLETED' && canViewRecords && !evalComplaints.trim()

  const confirmedInsumos = useMemo(
    () => insumos.filter(i => checkedIds.has(i.productId)),
    [insumos, checkedIds],
  )

  // Live timer
  useEffect(() => {
    if (status !== 'IN_PROGRESS' || !appointment.startedAt) return
    const startMs = new Date(appointment.startedAt).getTime()
    const tick = () => setElapsed(Math.floor((Date.now() - startMs) / 1000))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [status, appointment.startedAt])

  async function marcarFalta() {
    setMarcandoFalta(true)
    setErroDaFalta(null)
    const r = await updateAppointmentStatus(appointment.id, 'NO_SHOW', slug)
    setMarcandoFalta(false)
    // A recusa do servidor aparece (CLAUDE.md §14: o { error } nunca se descarta).
    if (r?.error) { setErroDaFalta(r.error); return }
    setConfirmandoFalta(false)
    router.refresh()
  }

  async function handleCheckin() {
    setCheckingIn(true)
    setErroAoIniciar(null)
    const r = await checkinAppointment(appointment.id, slug)
    setCheckingIn(false)
    // A recusa do servidor aparece (CLAUDE.md §14: o { error } nunca se descarta).
    if (r?.error) { setErroAoIniciar(r.error); return }
    router.refresh()
  }

  // A profissional no agendamento que ainda não chegou: o mesmo check-in e o
  // mesmo início, num clique (A21, 2026-10-27).
  // O início muito antes do horário pergunta (A32): o servidor recusa sem a
  // resposta e devolve a frase; "Iniciar mesmo assim" manda de novo, confirmado.
  const [perguntaDoInicio, setPerguntaDoInicio] = useState<{ texto: string; chegar: boolean } | null>(null)

  // Até hidratar, o clique num botão da ação principal se perderia calado.
  const hidratado = useHidratado()

  async function handleChegarEIniciar(confirmado = false) {
    setStarting(true)
    setErroAoIniciar(null)
    setPerguntaDoInicio(null)
    const r: { error?: string; confirmarInicioAdiantado?: boolean } = await chegarEIniciar(appointment.id, slug, { inicioAdiantadoConfirmado: confirmado })
      .catch(() => ({ error: 'Não foi possível fazer o check-in.' }))
    if (r?.confirmarInicioAdiantado && r.error) { setPerguntaDoInicio({ texto: r.error, chegar: true }); setStarting(false); return }
    if (r?.error) setErroAoIniciar(r.error)
    router.refresh()
    setStarting(false)
  }

  async function handleStart(confirmado = false) {
    setStarting(true)
    setErroAoIniciar(null)
    setPerguntaDoInicio(null)
    // A recusa ("Falta assinar: …", ou o check-in que faltou) tem de aparecer:
    // antes o `{ error }` era descartado e o botão só voltava ao normal.
    const r = await startAppointment(appointment.id, slug, { inicioAdiantadoConfirmado: confirmado })
    if (r?.confirmarInicioAdiantado && r.error) { setPerguntaDoInicio({ texto: r.error, chegar: false }); setStarting(false); return }
    if (r?.error) setErroAoIniciar(r.error)
    router.refresh()
    setStarting(false)
  }

  // O que BLOQUEIA o início sem assinatura. O banco recusa de qualquer jeito
  // (gatilho); aqui é para o botão já dizer o porquê.
  const documentosQueBloqueiam = (documentos?.itens ?? []).filter(d =>
    d.exigencia === 'BLOQUEIA' && (d.status === 'A_GERAR' || d.status === 'PENDENTE' || d.status === 'INCOMPLETO'))
  // A7 da 45ª: o Iniciar desligado diz o motivo à vista, não só no `title`.
  const faltaAssinarNoBotao = documentosQueBloqueiam.length ? `Falta assinar: ${documentosQueBloqueiam.map(d => d.titulo).join(', ')}` : null
  // A5 da 45ª (FI-07): quem não vê o clínico sabe antes do "Iniciar" que a
  // ficha de saúde tem obrigatória em branco — o "Finalizar" a barraria.
  const fichaPendenteSemVer = !canViewRecords && (faltaSemVerOClinico?.saude.length ?? 0) > 0

  // Bloco "Dados do procedimento" (profissional com reassign, horários, sala/valor, duração).
  const procedureNode = (
    <div className="form-2col">
      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Profissional</p>
        {editingProf && canReassign ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <select value={selectedProfId} onChange={e => setSelectedProfId(e.target.value)} className="field" style={{ fontSize: 'var(--text-sm-sz)', padding: '4px 8px', height: 30 }} autoFocus>
              {professionals.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button type="button" disabled={savingProf}
              onClick={async () => { setSavingProf(true); await reassignProfessional(appointment.id, selectedProfId, slug); setSavingProf(false); setEditingProf(false); router.refresh() }}
              style={{ height: 30, padding: '0 10px', borderRadius: 6, border: 'none', background: 'var(--brand)', color: 'var(--surface)', fontSize: 'var(--text-xs-sz)', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
              {savingProf ? <Loader2 size={11} className="animate-spin" /> : 'Salvar'}
            </button>
            <button type="button" onClick={() => { setEditingProf(false); setSelectedProfId(appointment.professionalId) }}
              style={{ height: 30, width: 30, borderRadius: 6, border: '1px solid var(--border)', background: 'none', color: 'var(--text-faint)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <X size={12} />
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{selectedProfName}</p>
            {canReassign && !isDone && professionals.length > 1 && (
              <button type="button" onClick={() => setEditingProf(true)}
                style={{ width: 22, height: 22, borderRadius: 5, border: '1px solid var(--border)', background: 'var(--bg-app)', color: 'var(--text-faint)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Pencil size={10} />
              </button>
            )}
          </div>
        )}
      </div>
      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Procedimento</p>
        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{appointment.procedureName}{appointment.procedureCategory ? ` · ${appointment.procedureCategory}` : ''}</p>
      </div>

      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Agendado para</p>
        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
          {formatarNoFuso(appointment.scheduledAt, "dd/MM 'às' HH:mm", fuso)}
          {/* A1 da 56ª (FU-04): fora de Brasília, o relógio da unidade. */}
          <NotaDoFuso fuso={fuso} prefixo=" · " />
        </p>
      </div>

      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Duração prevista</p>
        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 5 }}>
          <Clock size={12} style={{ color: 'var(--text-faint)' }} /> {appointment.durationMin} min
        </p>
      </div>

      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{appointment.roomName ? 'Sala / Cabine' : 'Valor'}</p>
        {appointment.roomName ? (
          <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{appointment.roomName}</p>
        ) : (
          <p style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em' }}>{fmtBRL(appointment.price)}</p>
        )}
      </div>


      {appointment.startedAt && (
        <div>
          <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Início real</p>
          <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{formatarNoFuso(appointment.startedAt, 'HH:mm', fuso)}</p>

        </div>
      )}
      {appointment.completedAt && (
        <div>
          <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Término</p>
          <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{formatarNoFuso(appointment.completedAt, 'HH:mm', fuso)}</p>
        </div>
      )}
      {(() => {
        const real = realDurationMin(appointment.startedAt, appointment.completedAt)
        if (real === null) return null
        const delta = real - appointment.durationMin
        return (
          <div style={{ gridColumn: 'span 2' }}>
            <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Duração real</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Clock size={13} style={{ color: 'var(--brand)' }} /> {real} min
              </p>
              <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--radius-chip-token)',
                background: delta <= 0 ? 'var(--success-soft)' : delta <= 10 ? 'var(--warning-soft)' : 'var(--danger-soft)',
                color:      delta <= 0 ? 'var(--success)' : delta <= 10 ? 'var(--warning)' : 'var(--danger)' }}>
                {delta === 0 ? '= previsto' : delta > 0 ? `▲ ${delta} min vs previsto` : `▼ ${Math.abs(delta)} min vs previsto`}
              </span>
            </div>
          </div>
        )
      })()}
    </div>
  )

  // Documento único: Dados do cliente (+ anamnese geral do cliente), Dados do
  // procedimento (com insumos) e a Ficha do procedimento (construtor).
  //
  // A "anamnese geral" aqui é o questionário de saúde do CLIENTE, preenchido
  // uma vez — outra coisa da ficha por procedimento, que era duplicada em
  // "anamnese" e "atendimento" até 2026-09-25.
  //
  // unified = botão único "Salvar" externo salva a ficha (oculta o interno).
  const renderFichaCard = (insumosNode?: ReactNode, unified = false) => (
    <AttendanceRecordCard
      client={{ name: client.name, document: client.document, birthDate: client.birthDate, phone: client.phone }}
      generalAnamnesis={canViewRecords ? (
        <AnamneseGeralCartao ref={anamneseDoCartao} embedded anamnese={anamnesis} fichaAtual={fichaPreAtendimento} clientId={client.id} canEdit={canEditRecords && !semAtendimento}
          key={anamneseDoRascunho ? 'rascunho' : 'gravada'} rascunho={anamneseDoRascunho} onMudou={setAnamneseDigitada} semPendencia={isDone} />
      ) : null}
      procedureNode={procedureNode}
      insumos={insumosNode ?? null}
      ficha={ficha && ficha.rows.length > 0 ? {
        name: ficha.name,
        node: (
          <AnamnesisFormRenderer
            ref={fichaRef}
            appointmentId={appointment.id} slug={slug}
            formName={ficha.name} rows={ficha.rows}
            key={chaveDaFicha}
            initial={respostasIniciaisDaFicha as AnamnesisAnswers} canEdit={canEditRecords && !semAtendimento}
            saveAction={salvarFicha}
            // A5 da 34ª: o botão diz qual ficha salva (ao lado, a ficha de saúde vai no "Finalizar").
            rotuloSalvar="Salvar ficha de atendimento"
            hideSaveButton={unified}
            semInjetaveis={!podeInjetaveis}
            onAnswersChange={setFichaDigitada}
            injetaveis={{ clientId: client.id, branchId, produtos: produtosDoMapa, podeEditar: canManage && canViewRecords }}
            planejadorAoVivo={!editLocked}
          />
        ),
      } : null}
    />
  )

  // A ficha própria do procedimento no formulário da avaliação (D1 da simulação
  // de 2026-10-29): todo atendimento fora de plano, na rede que monta plano,
  // abre neste formulário — e ele nunca mostrou a ficha. A profissional
  // concluía sem ela ser pedida. Cartão próprio: a anamnese e os insumos já
  // têm os deles aqui. O "Finalizar" leva as respostas (fichaDigitada); o
  // "Salvar ficha" e o "Enviar para a recepção" a gravam pela action dela.
  const fichaNaAvaliacao = ficha && ficha.rows.length > 0 ? (
    <section data-ficha-do-procedimento aria-label="Ficha de atendimento" className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--hairline)' }}>
        <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Ficha de atendimento</h3>
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', marginTop: 2 }}>{ficha.name}</p>
      </div>
      <div style={{ padding: '18px 20px' }}>
        <AnamnesisFormRenderer
          ref={fichaRef}
          appointmentId={appointment.id} slug={slug}
          formName={ficha.name} rows={ficha.rows}
          key={chaveDaFicha}
          initial={respostasIniciaisDaFicha as AnamnesisAnswers} canEdit={canEditRecords && !editLocked}
          saveAction={salvarFicha}
          rotuloSalvar="Salvar ficha de atendimento"
          semInjetaveis={!podeInjetaveis}
          onAnswersChange={setFichaDigitada}
          injetaveis={{ clientId: client.id, branchId, produtos: produtosDoMapa, podeEditar: canManage && canViewRecords }}
            planejadorAoVivo={!editLocked}
        />
      </div>
    </section>
  ) : null

  // Mexer nos insumos os põe no rascunho (D3): a dose ajustada sobrevive ao recarregar.
  const insumoProps = {
    slug,
    items:       insumos,
    available:   availableProducts,
    lotes:       lotesDosInsumos,
    concluidoEm: appointment.completedAt,
    checkedIds,
    readonly:    isDone,
    onToggle:    (id: string) => {
      setInsumosAlterados(true)
      setCheckedIds(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
    },
    onChangeQty: (id: string, qty: number) => {
      setInsumosAlterados(true)
      setInsumos(prev => prev.map(i => i.productId === id ? { ...i, quantity: qty } : i))
    },
    // O adicionado já entra MARCADO: só o marcado baixa, e adicionar é dizer
    // "usei" — desmarcado, ele sumia da conclusão sem ninguém perceber.
    onAdd:       (p: AvailableProduct) => {
      setInsumosAlterados(true)
      setInsumos(prev => [...prev, { productId: p.id, name: p.name, unit: p.unit, quantity: 1 }])
      setCheckedIds(prev => new Set(prev).add(p.id))
    },
    onRemove:    (id: string) => {
      setInsumosAlterados(true)
      setInsumos(prev => prev.filter(i => i.productId !== id)); setCheckedIds(prev => { const n = new Set(prev); n.delete(id); return n })
    },
  }
  const insumosSection = <InsumoCard key={versaoDosInsumos} embedded {...insumoProps} />
  // A3 da 41ª (decisão do Claude, 28/11): no cancelado e na falta, o cartão é o registro da baixa
  // que houve (a desistência, AT-20); sem baixa, não há o que dizer nem o que mexer.
  const mostraOsInsumos = canManage && !(isDone && status !== 'COMPLETED' && insumos.length === 0)

  return (
    <>
      {/* Planejamento do cliente aberto sobre o atendimento.
          O plano é do CLIENTE, não deste atendimento: aqui ele só é aberto —
          e o atendimento fica registrado como a origem de um plano novo. */}
      {planejamentoAberto && (
        <JanelaModal onFechar={() => setPlanejamentoAberto(false)} rotulo={planejamentoAberto === 'injetaveis' ? 'Mapa de injetáveis' : 'Planejamento de tratamento'} largura={760}>
          <div style={{ padding: '22px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <div>
                <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {client.name}
                </p>
                <h3 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>{planejamentoAberto === 'injetaveis' ? 'Mapa de injetáveis' : 'Planejamento de tratamento'}</h3>
              </div>
              <button type="button" onClick={() => setPlanejamentoAberto(false)} className="btn-ghost" style={{ padding: '6px 10px' }}>
                Fechar
              </button>
            </div>
            <PainelPlanejamento
              clientId={client.id}
              branchId={branchId}
              slug={slug}
              appointmentId={appointment.id}
              procedures={treatmentProcedures}
              availableProducts={availableProducts}
              // O mapa de injetáveis é de quem realiza o atendimento: o
              // Atendimento em Gerenciar (o Heitor, 2026-11-23); ver, o Prontuário em Ver.
              podeEditarInjetaveis={canManage && canViewRecords}
              podeMontarPlano={montaPlanoNaUnidade}
              podeAnotarNoPlano={canEditRecords}
              podeVerInjetaveis={canViewRecords}
              podeVerPlanos={podeVerPlanos}
              podeReceber={podeReceber}
              abaInicial={planejamentoAberto === 'injetaveis' ? 'injetaveis' : 'tratamento'}
              onAbrirInjetavel={id => setInjetaveisDaSessao(xs => xs.includes(id) ? xs : [...xs, id])}
              // Registro bloqueado: a avaliação não monta mais o plano na tela
              // (A30), então o "Novo plano" volta a ser o caminho.
              // A avaliação concluída voltou a montar o plano na tela (2026-10-29).
              planoNaTela={!isPartOfPlan && podeMontarPlano && (status === 'COMPLETED' || !isDone) && !['PROPOSED', 'ACCEPTED', 'COMPLETED'].includes(existingPlan?.status ?? '')}
              // A21 da 23ª: com as dores em branco, a janela diz o passo delas primeiro.
              faltamAsDores={faltamAsDores}
              // A14 da 21ª: fecha a janela e leva ao cartão "Tratamento" da tela.
              // A21 da 23ª: com as dores em branco, leva a elas (é o que barra o plano).
              onIrAoTratamento={() => {
                setPlanejamentoAberto(false)
                requestAnimationFrame(() => {
                  if (faltamAsDores) {
                    document.querySelector('[data-campo="dores"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    document.querySelector<HTMLElement>('#campo-dores')?.focus({ preventScroll: true })
                    return
                  }
                  document.querySelector('[data-editor-do-tratamento]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  // A19 da 22ª: o primeiro passo ("Nova sessão") já com o foco.
                  document.querySelector<HTMLElement>('[data-editor-do-tratamento] [data-nova-sessao]')?.focus({ preventScroll: true })
                })
              }}
            />
          </div>
        </JanelaModal>
      )}

      {/* O planejamento escolhido sem ponto, ao gerar o plano (atend-12). */}
      {perguntaDoPlano && (
        <JanelaModal onFechar={() => setPerguntaDoPlano(null)} rotulo="Planejamento sem pontos" papel="alertdialog" largura={460}>
          <div data-planejamento-vazio style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text)', fontWeight: 700, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <AlertTriangle size={16} aria-hidden="true" style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 2 }} />
              {perguntaDoPlano.texto}
            </p>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Sem pontos, a ficha não registra onde nem quanto foi aplicado.</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-secondary" onClick={() => setPerguntaDoPlano(null)}>Voltar</button>
              <button type="button" className="btn-primary" onClick={() => gerarPlano(perguntaDoPlano.fecharAgora, true)}>Continuar sem pontos</button>
            </div>
          </div>
        </JanelaModal>
      )}

      {showCancel  && (
        <CancelModal appointmentId={appointment.id} slug={slug} onClose={() => setShowCancel(false)}
          desistencia={status === 'IN_PROGRESS' && canManage ? { insumos: confirmedInsumos, registraClinico: canEditRecords } : null}
          estoque={availableProducts}
          pagoVolta={status !== 'IN_PROGRESS' && (isPartOfPlan || isPackageSession || isPrePago)} />
      )}
      {oQueFalta   && <OQueFaltaParaFinalizar grupos={oQueFalta} onFechar={fecharOQueFalta} quemResponde={canEditRecords ? null : quemRespondeAFicha ?? faltaSemVerOClinico?.quem ?? []} leAFicha={canViewRecords} />}
      {showFinish  && (
        <FinishModal
          appointmentId={appointment.id} slug={slug}
          // O que está NA TELA, não o que foi gravado: a evolução escrita na
          // página sem "Salvar" se perdia ao finalizar (simulação de 2026-10-20).
          // Um estado só para a evolução e a intercorrência, nos dois formulários (D8).
          initialNotes={notes}
          initialIntercurrences={intercurrences}
          registraClinico={canEditRecords}
          insumos={confirmedInsumos}
          insumosDoCartao={insumos}
          // As dores e a anamnese da tela vão na conclusão (D3, 2026-10-28). As
          // dores só existem no formulário da avaliação; a anamnese, onde foi digitada.
          queixas={usaFormularioDaAvaliacao && canViewRecords ? evalComplaints : undefined}
          anamnese={anamneseDigitada}
          ficha={fichaDigitada}
          // A8 da 20ª: a quem não recebe, a janela diz também quem recebe (e se é só a rede).
          pagamento={textoDoPagamentoAoFinalizar({ plano: isPartOfPlan, pacote: isPackageSession, pacoteDeFora, prePago: isPrePago, semCobranca, pacoteEmAberto: sessaoDoPacote?.emAberto })
            + (quemRecebe && !isPartOfPlan && !isPackageSession && !isPrePago && !semCobranca ? ` ${textoDeQuemRecebe(quemRecebe.nomes, { soDaRede: quemRecebe.soDaRede })}` : '')}
          onClose={() => setShowFinish(false)}
          // A36: a dose do mapa de injetáveis (o da ficha, na tela ou salvo) × a baixa.
          planejamentos={ficha ? planejamentosDaFicha(ficha.rows, (fichaDigitada ?? respostasDaFicha) as Record<string, unknown>) : []}
          planejamentosDaSessao={injetaveisDaSessao}
          estoque={availableProducts}
          onAjustarInsumo={d => {
            setInsumosAlterados(true)
            setInsumos(prev => prev.some(i => i.productId === d.productId)
              ? prev.map(i => i.productId === d.productId ? { ...i, quantity: d.doMapa } : i)
              : [...prev, { productId: d.productId, name: d.nome, unit: d.unidade, quantity: d.doMapa }])
            setCheckedIds(prev => new Set(prev).add(d.productId))
            setVersaoDosInsumos(v => v + 1)
          }}
        />
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

        {/* -- Top bar --------------------------------------------------- */}
        {/* D1 e A3 da 10ª simulação: no celular a linha das ações media 744 px
            numa tela de 412 — o "Finalizar" ficava fora, e o título, espremido,
            quebrava uma palavra por linha. O topo quebra linha (o título em
            cima, as ações embaixo) e a ação principal vira uma barra presa no
            rodapé (`.sessao-acao-principal`, globals.css). */}
        <div className="sessao-topo">
          <Link href={rotaAgenda(pathname, slug)} aria-label="Voltar à agenda" style={{ display: 'flex', alignItems: 'center', marginTop: 6, color: 'var(--text-faint)', textDecoration: 'none', flexShrink: 0 }}>
            <ArrowLeft size={18} />
          </Link>

          <div className="sessao-titulo">
            <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: overline.color, marginBottom: 3 }}>
              {overline.label}
            </p>
            <h1 style={{ fontSize: 'var(--text-name)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
              {appointment.procedureName}
            </h1>
            {/* A25 da 11ª: o atraso se diz — antes de iniciar (o relógio do
                navegador) e, iniciado, fica marcado. Antes da hora, a tela pergunta. */}
            {atrasoAgora && (
              <p data-atraso-antes-de-iniciar style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--warning)', marginTop: 4 }}>
                Atrasado: {atrasoAgora}.
              </p>
            )}
            {atrasoDoInicio(appointment.scheduledAt, appointment.startedAt, fuso) && (
              <p data-atraso-do-inicio style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 600, color: 'var(--text-muted)', marginTop: 4 }}>
                Iniciado {atrasoDoInicio(appointment.scheduledAt, appointment.startedAt, fuso)}.
              </p>
            )}
          </div>

          {/* Ações do topo */}
          <div className="sessao-acoes">
            {/* Timer IN_PROGRESS */}
            {status === 'IN_PROGRESS' && (
              <div data-cronometro style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--brand)', letterSpacing: '-0.01em' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--brand)', display: 'inline-block', animation: 'pulse 1.4s ease-in-out infinite' }} />
                {fmtTimer(elapsed)}
              </div>
            )}

            {/* Check-in (SCHEDULED + canCheckin) */}
            {/* O planejamento é do cliente e abre de qualquer atendimento —
                não só da consulta de avaliação, como era antes. */}
            {/* D12 da 25ª: só para quem vê os planos (o Atendimento em Ver). */}
            {podeVerPlanos && (
              <button type="button" onClick={() => setPlanejamentoAberto('tratamento')} className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', fontSize: 'var(--text-base-sz)' }}>
                <ClipboardList size={14} /> Planejamento
              </button>
            )}
            {/* A10 da 9ª simulação: o mapa de injetáveis da cliente abre (e se
                cria) daqui, sem ir ao menu Injetáveis e voltar. É prontuário:
                só para quem vê o clínico, no plano que tem o recurso. */}
            {podeInjetaveis && canViewRecords && (
              <button type="button" onClick={() => setPlanejamentoAberto('injetaveis')} className="btn-ghost"
                style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', fontSize: 'var(--text-base-sz)' }}>
                <Syringe size={14} /> Mapa de injetáveis
              </button>
            )}

            {/* Sem o check-in no cargo, a tela diz quem marca a chegada. */}
            {status === 'SCHEDULED' && !canCheckin && canManage && (
              <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', fontWeight: 600 }}>
                {textoDeQuemMarcaAChegada(quemMarcaAChegada)}
              </span>
            )}
            {/* Concluir grava a evolução no prontuário: sem o módulo, a tela diz quem conclui. */}
            {/* A20 da 10ª: dito ANTES de iniciar também — quem iniciava só
                depois lia que não ia concluir. A9 da 20ª: a permissão e os nomes
                (dizia que quem conclui é "o profissional", nome de cargo). */}
            {/* A12 da 21ª: era um texto cinza pequeno, lido só depois de iniciar.
                Trava o fim do atendimento — fica à vista, como aviso, antes do botão. */}
            {/* Desde 2026-11-18 é o Atendimento em Gerenciar que inicia e conclui. */}
            {['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS'].includes(status) && !canManage && quemConclui !== null && (
              <span data-quem-conclui role="note" style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 'var(--radius-field-token)',
                background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', color: 'var(--warning)',
                fontSize: 'var(--text-sm-sz)', fontWeight: 700,
              }}>
                <Lock size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span><strong>Você não inicia nem conclui este atendimento.</strong> <span>{textoDeQuemConclui(quemConclui)}</span></span>
              </span>
            )}

            {/* A5 da 45ª: a ficha de saúde em branco, dita ANTES do Finalizar.
                Fora da barra do rodapé do celular (lá cada item estica). */}
            {fichaPendenteSemVer && (mostraChegarEIniciar || mostraIniciar || mostraFinalizar) && (
              <span data-ficha-de-saude-pendente-no-inicio className="chip chip-warning" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <ClipboardList size={12} aria-hidden="true" /> Ficha de saúde pendente
              </span>
            )}
            {/* A7 da 45ª: o Iniciar desligado diz o motivo à vista. */}
            {(mostraChegarEIniciar || mostraIniciar) && faltaAssinarNoBotao && (
              <span data-motivo-do-iniciar style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', fontWeight: 'var(--weight-semibold)' }}>
                {faltaAssinarNoBotao}
              </span>
            )}

            {/* A ação principal: no computador, na linha; no celular, a barra do
                rodapé, sempre à vista (D1 da 10ª). */}
            {temAcaoPrincipal && <div className="sessao-acao-principal" data-acao-principal>
            {/* A profissional deste atendimento: chegada e início num gesto só (A21). */}
            {mostraChegarEIniciar && (
              <button type="button" onClick={() => handleChegarEIniciar()} disabled={starting || documentosQueBloqueiam.length > 0 || !hidratado} className="btn-primary"
                title={faltaAssinarNoBotao ?? undefined}
                style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 18px', borderRadius: 9, fontSize: 'var(--text-base-sz)' }}>
                {starting ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {starting ? 'Iniciando…' : 'Check-in e iniciar'}
              </button>
            )}

            {mostraCheckin && (
              <button type="button" onClick={handleCheckin} disabled={checkingIn || !hidratado}
                style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 18px', borderRadius: 9, border: 'none', background: 'var(--success)', color: 'var(--surface)', fontWeight: 700, fontSize: 'var(--text-base-sz)', cursor: 'pointer' }}>
                {checkingIn ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                {checkingIn ? 'Registrando…' : 'Check-in'}
              </button>
            )}

            {/* Iniciar (Confirmado ou Chegou + canManage) */}
            {mostraIniciar && (
              <button type="button" onClick={() => handleStart()} disabled={starting || documentosQueBloqueiam.length > 0 || !hidratado} className="btn-primary"
                title={faltaAssinarNoBotao ?? undefined}
                style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 18px', borderRadius: 9, fontSize: 'var(--text-base-sz)' }}>
                {starting ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {starting ? 'Iniciando…' : 'Iniciar atendimento'}
              </button>
            )}

            {/* Finalizar (IN_PROGRESS + o Atendimento em Gerenciar). */}
            {mostraFinalizar && (
              <button type="button" onClick={() => {
                const falta = conferirObrigatorias()
                if (falta) setOQueFalta(falta.grupos)
                else setShowFinish(true)
              }} disabled={!hidratado}
                style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 20px', borderRadius: 9, border: 'none', background: 'var(--brand)', color: 'var(--surface)', fontWeight: 700, fontSize: 'var(--text-base-sz)', cursor: 'pointer', boxShadow: 'var(--shadow-brand-btn)' }}>
                <CheckCircle2 size={14} /> Finalizar atendimento
              </button>
            )}

            {/* O concluído a receber (oculto para sessões de plano, de pacote e
                pré-pagas, e no de R$ 0): o recebimento é na comanda do PDV
                (PDV7/CX3) — com o "Abater do pacote", o desconto, o voucher,
                os pontos e as formas de lá. */}
            {aReceber && (
              <Link href={rotaDaComanda(pathname, slug, branchId, comandaId)}
                style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 20px', borderRadius: 9, border: 'none', background: 'var(--brand)', color: 'var(--surface)', fontWeight: 700, fontSize: 'var(--text-base-sz)', textDecoration: 'none', boxShadow: 'var(--shadow-brand-btn)' }}>
                <HandCoins size={14} aria-hidden />
                Receber no PDV
              </Link>
            )}
            </div>}

            {/* Pagamento confirmado — badge informativo */}
            {status === 'COMPLETED' && paymentTransaction && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 9, background: 'var(--success-bg)', border: '1px solid var(--success-border)' }}>
                <CheckCircle2 size={14} style={{ color: 'var(--success)' }} />
                <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--success)' }}>Pago</span>
              </div>
            )}

            {mostraFalta && (
              <button type="button" onClick={() => { setConfirmandoFalta(true); setErroDaFalta(null) }} disabled={!hidratado}
                className="btn-secondary" style={{ padding: '9px 14px', fontSize: 'var(--text-base-sz)', gap: 5 }}>
                <AlertCircle size={14} /> Não compareceu
              </button>
            )}

            {/* Cancelar: a Agenda em Gerenciar (F65); o Em atendimento é DESISTIR, do
                Atendimento em Gerenciar com o escopo dele (canManage — recusaDoCancelar). */}
            {isActive && (status === 'IN_PROGRESS' ? canManage : canCheckin) && (
              <button type="button" onClick={() => setShowCancel(true)} disabled={!hidratado}
                className="btn-ghost" style={{ padding: '9px 14px', fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)', gap: 5 }}>
                <XCircle size={14} /> Cancelar
              </button>
            )}
          </div>
        </div>

        {confirmandoFalta && mostraFalta && (
          <div data-confirmar-falta role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', background: 'var(--warning-soft)', borderRadius: 'var(--radius-field-token)', border: '1px solid var(--warning-border)' }}>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 'var(--weight-bold)', lineHeight: 1.5 }}>
              {perguntaDaFalta(client.name, formatarNoFuso(appointment.scheduledAt, 'HH:mm', fuso))}
            </p>
            {erroDaFalta && <p role="status" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erroDaFalta}</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" disabled={marcandoFalta} onClick={() => setConfirmandoFalta(false)}>Voltar</button>
              <button type="button" className="btn-primary" disabled={marcandoFalta} onClick={marcarFalta}>
                {marcandoFalta ? 'Marcando…' : 'Confirmar a falta'}
              </button>
            </div>
          </div>
        )}

        {/* A alergia em destaque, acima de tudo (só com o prontuário à vista). */}
        <AlertaDeAlergia alergias={alergiasDaAnamnese(anamneseNaTela)} />

        {/* A31 da 8ª simulação: o horário cai num bloqueio da profissional (ou da
            sala) — as férias da Débora não avisavam ao iniciar. Só aviso: o
            atendimento segue (o encaixe no bloqueado é permitido, princípio 2). */}
        {isActive && appointment.bloqueioDoHorario && (
          <div data-aviso-do-bloqueio role="note" style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 'var(--radius-field-token)',
            background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', color: 'var(--warning)',
            fontSize: 'var(--text-sm-sz)', fontWeight: 700,
          }}>
            <Lock size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{appointment.bloqueioDoHorario}</span>
          </div>
        )}

        {/* A26 da 8ª simulação: nada do que se digita aqui fica no servidor antes
            de finalizar (o rascunho é da aba — decisão do Heitor, A31 de 27/10).
            A tela diz isso, em vez de a profissional descobrir ao trocar de aparelho. */}
        {status === 'IN_PROGRESS' && podeRascunhar && (
          <p data-aviso-do-rascunho role="note" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
            {/* A14 da 21ª: o aviso diz o que se perde, não só onde fica. A dica
                que explicava a tela saiu (28/11: intuitivo não é explicativo, e
                ela ficou errada com o "Salvar evolução"). */}
            <span>Fica só nesta aba: fechar a aba antes do “Finalizar atendimento” perde o que foi digitado.</span>
          </p>
        )}

        {/* A28 da 8ª simulação: as anotações da ficha da cliente (a alergia que
            veio da planilha) aparecem junto da anamnese — como estão escritas,
            sem interpretar o texto (atend-15). Só a quem vê o prontuário. */}
        {canViewRecords && client.notes?.trim() && (
          <div data-anotacoes-da-ficha role="note" style={{
            display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 14px', borderRadius: 'var(--radius-field-token)',
            background: 'var(--info-soft)', border: '1px solid var(--border)', fontSize: 'var(--text-sm-sz)', color: 'var(--text)',
          }}>
            <StickyNote size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1, color: 'var(--info)' }} />
            <span><strong>Anotações da ficha da cliente:</strong> {client.notes.trim()}</span>
          </div>
        )}

        {/* A menor de idade: quem a acompanha, ou o aviso de que falta (decisão 2 do Heitor — avisar, não barrar). */}
        {ehMenorDeIdade(client.birthDate) && (client.responsavel
          ? <p data-responsavel-do-agendamento style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Menor de idade. {linhaDoResponsavel(client.responsavel)}</p>
          : (
            <div data-aviso-do-menor role="note" style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 'var(--radius-field-token)',
              background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', color: 'var(--warning)',
              fontSize: 'var(--text-sm-sz)', fontWeight: 700,
            }}>
              <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>{avisoDoMenor({ nascimento: client.birthDate, responsavel: null })}</span>
            </div>
          ))}

        {/* A ficha de saúde vencida continua valendo — o aviso é para pedir a atualização (atend-05). */}
        {fichaDeSaudeVencidaEm && (
          <div data-ficha-vencida role="note" style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 'var(--radius-field-token)',
            background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', color: 'var(--warning)',
            fontSize: 'var(--text-sm-sz)', fontWeight: 700,
          }}>
            <ClipboardList size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>
              A ficha de saúde de {nomeParaSaudar(client.name) || 'quem está sendo atendido'} está vencida (respondida em {new Date(fichaDeSaudeVencidaEm).toLocaleDateString('pt-BR', { timeZone: fuso })}).
              <span style={{ fontWeight: 600 }}> Ela continua valendo; peça a atualização.</span>
            </span>
          </div>
        )}

        {/* 15ª A7 (princípios 3 e 7): a ficha de saúde NUNCA respondida — o
            "Finalizar" barra pelas obrigatórias dela. Avisa antes, com os dois
            caminhos: responder aqui ou mandar o link à cliente. */}
        {avisoDaFichaNao && (
          <div data-ficha-nao-respondida role="note" style={{
            display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px', borderRadius: 'var(--radius-field-token)',
            background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', color: 'var(--warning)', fontSize: 'var(--text-sm-sz)', fontWeight: 700 }}>
              <ClipboardList size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span style={{ flex: '1 1 220px' }}>{avisoDaFichaNao}</span>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {canEditRecords && (
                  <button type="button" data-responder-a-ficha className="btn-secondary" style={{ fontSize: 'var(--text-sm-sz)' }}
                    onClick={() => document.querySelector('[data-anamnese-geral]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                    Responder aqui
                  </button>
                )}
                {podeGerenciarAgenda && (
                  <button type="button" data-enviar-o-link-da-ficha className="btn-secondary" style={{ fontSize: 'var(--text-sm-sz)' }}
                    aria-expanded={linkDaFichaAberto} onClick={() => setLinkDaFichaAberto(v => !v)}>
                    Enviar o link
                  </button>
                )}
              </span>
            </div>
            {linkDaFichaAberto && <PreAtendimentoDoAgendamento appointmentId={appointment.id} slug={slug} podeMandar={podeGerenciarAgenda} />}
          </div>
        )}

        {/* A7 da 18ª (princípio 3): a sessão do pacote diz, à vista, que já está paga. */}
        {isPackageSession && sessaoDoPacote && (
          <div data-sessao-do-pacote role="note" style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 'var(--radius-field-token)',
            background: 'var(--success-bg)', border: '1px solid var(--success-border)', color: 'var(--success)',
            fontSize: 'var(--text-sm-sz)', fontWeight: 700,
          }}>
            <CheckCircle2 size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{textoDaSessaoDoPacote(sessaoDoPacote)}</span>
          </div>
        )}
        {/* A3 da 37ª (AG-56): a do pré-pago, igual. */}
        {isPrePago && sessaoDoPrePago && (
          <div data-sessao-do-pre-pago role="note" style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 'var(--radius-field-token)',
            background: 'var(--success-bg)', border: '1px solid var(--success-border)', color: 'var(--success)',
            fontSize: 'var(--text-sm-sz)', fontWeight: 700,
          }}>
            <CheckCircle2 size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{textoDaSessaoDoPrePago(sessaoDoPrePago)}</span>
          </div>
        )}

        {erroAoIniciar && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p role="status" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erroAoIniciar}</p>
            {/* A8 da 18ª (princípio 7): o bloqueio "Falta assinar" traz a ação ao
                lado — colher no aparelho da unidade (DC3), ou os documentos,
                com o link e o pedido pelo app. */}
            {erroAoIniciar.includes('Falta assinar') && (
              <div data-acao-da-assinatura style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {documentos && documentosQueBloqueiam[0] && documentosQueBloqueiam[0].status !== 'INCOMPLETO' && (
                  <Link className="btn-primary" style={{ textDecoration: 'none' }}
                    href={rotaNoPortal(pathname, slug, `/documentos/${documentosQueBloqueiam[0].id}/assinar?voltar=${encodeURIComponent(pathname)}`)}>
                    Colher assinatura neste aparelho
                  </Link>
                )}
                {documentos && documentos.itens.length > 0 && (
                  <button type="button" className="btn-secondary"
                    onClick={() => document.getElementById('documentos-do-atendimento')?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
                    Ver os documentos
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {perguntaDoInicio && (
          <div data-inicio-adiantado role="alert" style={{ padding: '12px 14px', borderRadius: 'var(--radius-field-token)', background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 700, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <Clock size={15} aria-hidden="true" style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 1 }} />
              {perguntaDoInicio.texto}
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" onClick={() => setPerguntaDoInicio(null)}>Agora não</button>
              <button type="button" className="btn-primary" onClick={() => (perguntaDoInicio.chegar ? handleChegarEIniciar(true) : handleStart(true))}>Iniciar mesmo assim</button>
            </div>
          </div>
        )}

        {/* -- Termos e contratos do atendimento ----------------------------- */}
        {documentos && documentos.itens.length > 0 && (
          <section id="documentos-do-atendimento" aria-label="Documentos do atendimento" className="card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <p className="overline">Documentos</p>
              {documentosQueBloqueiam.length > 0 && status !== 'IN_PROGRESS' && status !== 'COMPLETED' && (
                <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--brand)', fontWeight: 'var(--weight-bold)' }}>
                  O atendimento só começa depois da assinatura
                </span>
              )}
            </div>
            <TermosDoCliente itens={documentos.itens} slug={slug} podeDispensar={documentos.podeDispensar} pelaConversa={documentos.pelaConversa} temAcessoAoApp={documentos.temAcessoAoApp} compacto />
          </section>
        )}
        {!documentos && documentosDaVista && (
          <section aria-label="Documentos do atendimento" className="card" style={{ padding: '16px 18px' }}>
            <DocumentosDaJanela appointmentId={appointment.id} slug={slug} concluido={status === 'COMPLETED'} />
          </section>
        )}

        {/* -- Client strip ----------------------------------------------- */}
        <div className="card" style={{ padding: '16px 20px' }}>
          {/* A6 da 39ª: a 375 px os selos da direita espremiam o nome (uma
              palavra por linha): sem lugar, eles descem para a linha de baixo. */}
          <div data-faixa-da-cliente style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 16, rowGap: 10 }}>
            {/* Avatar */}
            <div style={{ width: 48, height: 48, borderRadius: 'var(--radius-squircle)', background: 'var(--brand)', color: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 'var(--text-card-title)', fontWeight: 800, flexShrink: 0 }}>
              {initials(client.name)}
            </div>

            {/* Nome + info */}
            <div data-nome-da-faixa style={{ flex: '1 1 160px', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 3 }}>
                <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.01em' }}>{client.name}</span>
                {/* A menor de idade (decisão 2 do Heitor, 2026-11-05). */}
                {ehMenorDeIdade(client.birthDate) && <span data-menor className="chip chip-brand">Menor de idade</span>}
                {client.tags.map(tag => (
                  <span key={tag} style={{
                    fontSize: 'var(--text-overline)', fontWeight: 700, padding: '2px 8px', borderRadius: 10,
                    // Toda tag com a mesma aparência: nenhum nome tem sentido para o sistema (TG-01; D3 da 40ª).
                    background: 'var(--warning-soft)', color: 'var(--warning)', border: '1px solid var(--warning-border)',
                  }}>{tag}</span>
                ))}
              </div>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                {[
                  age ? `${age} anos` : null,
                  typeof anamnesis?.respostas.skinType === 'string' ? `Pele ${anamnesis.respostas.skinType}` : null,
                  // Desde quando é CLIENTE (o cadastro) — mostrava o mês de nascimento.
                  mesDeClienteDesde(client, fuso) ? `Cliente desde ${mesDeClienteDesde(client, fuso)}` : null,
                ].filter(Boolean).join(' · ')}
              </p>
            </div>

            {/* Right badges */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
              {/* Só com resposta: a ficha gravada vazia não é "revisada" (D2, 2026-10-28). */}
              {anamneseRespondida(anamnesis) && (
                <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--radius-chip-token)', background: 'var(--success-soft)', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Check size={11} strokeWidth={3} /> Ficha de saúde revisada
                </span>
              )}
              {appointment.clientNotes && (
                <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--radius-chip-token)', background: 'var(--brand-soft)', color: 'var(--brand)' }}>
                  Obs. da cliente
                </span>
              )}
            </div>
          </div>

          {appointment.clientNotes && (
            <>
              <div style={{ height: 1, background: 'var(--hairline)', margin: '12px 0' }} />
              <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--brand)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Solicitação da cliente</p>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 1.55 }}>{appointment.clientNotes}</p>
            </>
          )}

          {/* A observação interna do agendamento, à mostra como observação —
              ela aparecia como "Dores do cliente" (A17 da simulação de 2026-10-28). */}
          {appointment.internalNotes && (
            <div data-observacao-do-agendamento>
              <div style={{ height: 1, background: 'var(--hairline)', margin: '12px 0' }} />
              <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>Observação do agendamento</p>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{appointment.internalNotes}</p>
            </div>
          )}
        </div>

        {/* -- Plano em aberto: o saldo, recebido no PDV ------------------- */}
        {planoEmAberto && (planoEmAberto.emAberto > 0 || planoEmAberto.aVencer > 0) && (
          <PlanoEmAbertoBanner
            plano={planoEmAberto}
            clienteId={client.id}
            branchId={branchId}
            slug={slug}
            // O PDV recebe (PV-04): o mesmo critério do resto da tela.
            podeReceber={podeReceber}
          />
        )}

        {/* -- Banner de bloqueio / edição -------------------------------- */}
        {isDone && (
          // A6 da 39ª: a 375 px o botão espremia o texto; sem lugar, ele desce.
          <div data-faixa-do-registro style={{
            padding: '12px 20px', borderRadius: 'var(--radius-field-token)',
            background: isUnlocked ? 'var(--warning-soft)' : 'var(--surface)',
            border: `1.5px solid ${isUnlocked ? 'var(--warning-border)' : 'var(--border)'}`,
            display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12,
          }}>
            <div style={{
              width: 32, height: 32, borderRadius: 8, flexShrink: 0,
              background: isUnlocked ? 'var(--warning-soft)' : 'var(--bg-app)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {isUnlocked
                ? <LockOpen size={15} style={{ color: 'var(--warning)' }} />
                : <Lock     size={15} style={{ color: 'var(--text-faint)' }} />}
            </div>
            <div data-texto-da-faixa-do-registro style={{ flex: '1 1 160px', minWidth: 0 }}>
              <p data-registro-travado={status} style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: isUnlocked ? 'var(--warning)' : 'var(--text-muted)' }}>
                {isUnlocked ? 'Editando registro finalizado' : registroTravado.titulo}
              </p>
              <p style={{ fontSize: 'var(--text-xs-sz)', color: isUnlocked ? 'var(--warning)' : 'var(--text-faint)', marginTop: 2 }}>
                {isUnlocked
                  ? 'Todas as alterações serão registradas no histórico do atendimento.'
                  // D11 da 8ª: o cancelado e a falta não dizem "Atendimento concluído".
                  : registroTravado.texto}
              </p>
            </div>
            {/* Desbloquear é para editar o prontuário: o Prontuário em
                Gerenciar (UM4), e só no concluído (D11: o cancelado não tem
                registro a editar). */}
            {registroTravado.podeEditar && (
              isUnlocked ? (
                <button type="button" onClick={() => setIsUnlocked(false)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', padding: '7px 14px', borderRadius: 8, border: '1.5px solid var(--warning-border)', background: 'transparent', color: 'var(--warning)', fontWeight: 700, fontSize: 'var(--text-sm-sz)', cursor: 'pointer' }}>
                  <Lock size={13} /> Bloquear
                </button>
              ) : (
                <button type="button" onClick={() => setIsUnlocked(true)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', padding: '7px 14px', borderRadius: 8, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontWeight: 700, fontSize: 'var(--text-sm-sz)', cursor: 'pointer' }}>
                  <LockOpen size={13} /> Editar registro
                </button>
              )
            )}
          </div>
        )}
        {/* PR2b: a correção guardou a versão de antes — quem corrigiu, quando, e o que estava. */}
        {isDone && canViewRecords && versoesDoRegistro.length > 0 && (
          <div className="card" style={{ padding: '12px 20px' }}>
            <RegistroEditado versoes={versoesDoRegistro} appointmentId={appointment.id} slug={slug} />
          </div>
        )}

        {/* -- Concluído / Cancelado banner ------------------------------- */}
        {isDone && (
          <div style={{
            padding: '14px 20px', borderRadius: 'var(--radius-field-token)',
            background: status === 'COMPLETED' ? 'var(--success-bg)' : 'var(--bg-app)',
            border: `1.5px solid ${status === 'COMPLETED' ? 'var(--success-border)' : 'var(--brand-soft-border)'}`,
          }}>
            {status === 'COMPLETED' && appointment.completedAt && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {/* A5 da 65ª (FU-04): fora de Brasília, cada hora do aviso diz o relógio da unidade, como o Histórico. */}
                <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--success)', fontWeight: 600 }}>
                  ✓ Atendimento concluído em {formatarNoFuso(appointment.completedAt, "dd/MM/yyyy 'às' HH:mm", fuso)}
                  <NotaDoFuso fuso={fuso} prefixo=" · " />
                </p>
                {paymentTransaction ? (
                  <div style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    {/* D8 da 39ª (princípio 3): todas as formas — "Pix · R$ 100,00 + Débito · R$ 62,00"; A7 da 55ª: as da comanda, com os produtos. */}
                    <span>Pagamento confirmado — {pagamentoConfirmadoEmTexto(formasDaComanda ?? formasDoPagamento)}</span>
                    {formasDoPagamento.map(f => {
                      // Com mais de uma forma, cada recibo e cada estorno diz a sua ("Recibo (Pix)").
                      const daForma = formasDoPagamento.length > 1 ? rotuloDaFormaDoPagamento(f) : undefined
                      return (
                        <Fragment key={f.id}>
                          {/* r2-ven-13: o recibo do pagamento (PDF), para quem recebe. */}
                          {canPayment && (
                            <a href={`/api/recibos/${f.id}`} target="_blank" rel="noopener" title="Recibo (PDF): imprimir ou baixar"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none' }}>
                              <FileText size={12} aria-hidden /> {daForma ? `Recibo (${daForma})` : 'Recibo'}
                            </a>
                          )}
                          {/* A19 da 14ª: quem estorna, estorna daqui — a mesma janela do Financeiro e da ficha. */}
                          {podeEstornar && (
                            <AcoesDoLancamentoDaFicha slug={slug} podeEstornar podeReceber={false} forma={daForma}
                              lancamento={{ id: f.id, descricao: 'Atendimento concluído', valor: f.amount, pago: true, metodo: f.paymentMethod, doAtendimento: true }} />
                          )}
                        </Fragment>
                      )
                    })}
                    {/* A35 da 12ª: a recepção não estorna, e a página não dizia a quem pedir (a ficha dizia). */}
                    {/* Na dica desde 2026-11-16 ("isto é de quem tem tal permissão"). */}
                    {quemEstorna && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', color: 'var(--text-muted)' }}>
                        <Dica rotulo="Quem estorna este pagamento">
                          <span data-quem-estorna>
                            Estornar este pagamento é de quem tem o Financeiro em Gerenciar
                            {quemEstorna.length > 0 ? `: ${quemEstorna.join(', ')}.` : ' (ninguém na equipe tem hoje: veja em Configurações → Cargos).'}
                          </span>
                        </Dica>
                      </span>
                    )}
                  </div>
                ) : isPartOfPlan ? (
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)' }}>
                    O pagamento é o do plano de tratamento, na comanda do plano no PDV.
                  </p>
                ) : isPackageSession ? (
                  <p data-pagamento-do-pacote style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)' }}>
                    {textoDoPacoteNoConcluido({ deFora: pacoteDeFora, emAberto: sessaoDoPacote?.emAberto })}
                  </p>
                ) : isPrePago ? (
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)' }}>
                    Procedimento pré-pago — pago na venda.
                  </p>
                ) : semCobranca ? (
                  // R$ 0: nada a confirmar (D9). Ficava "aguardando" para sempre.
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)' }}>
                    Sem cobrança — atendimento de R$ 0,00, não há o que receber.
                  </p>
                ) : (
                  <>
                    {pagamentoEstornado && (
                      // O estorno reabre a cobrança (D6, 2026-10-28): diz o que
                      // foi estornado, e a comanda volta a abrir no PDV.
                      <p data-pagamento-estornado style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                        Pagamento estornado — {rotuloDaForma(pagamentoEstornado.paymentMethod, pagamentoEstornado.cartaoVezes, { bandeira: pagamentoEstornado.cartaoBandeira, maquininha: pagamentoEstornado.maquininha })} · {fmtBRL(pagamentoEstornado.amount)}
                        {pagamentoEstornado.motivo ? ` (${pagamentoEstornado.motivo})` : ''}. O atendimento voltou a receber.
                      </p>
                    )}
                    <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>
                      ⏳ Aguardando o pagamento no PDV
                    </p>
                    {/* A11 da 19ª: quem não recebe lê quem recebe. */}
                    {quemRecebe && (
                      <p data-quem-recebe style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
                        {textoDeQuemRecebe(quemRecebe.nomes, { soDaRede: quemRecebe.soDaRede })}
                      </p>
                    )}
                  </>
                )}

                {/* Confirmação do cliente pelo app (prova que substitui a ficha de papel) */}
                {appointment.clientConfirmedAt ? (
                  <div style={{ marginTop: 6, paddingTop: 8, borderTop: '1px solid var(--success-border)' }}>
                    <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)', fontWeight: 700 }}>
                      ✓ Confirmado pelo cliente em {formatarNoFuso(appointment.clientConfirmedAt, "dd/MM/yyyy 'às' HH:mm", fuso)}
                      <NotaDoFuso fuso={fuso} prefixo=" · " />
                    </p>
                    {appointment.notasDaCliente.length > 0 && (
                      <p data-avaliacao-da-cliente style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)', marginTop: 2 }}>
                        {textoDasNotas(appointment.notasDaCliente)}
                      </p>
                    )}
                    {appointment.clientFeedback && (
                      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)', marginTop: 2, fontStyle: 'italic' }}>
                        “{appointment.clientFeedback}”
                      </p>
                    )}
                  </div>
                ) : appointment.clientTemApp ? (
                  // A49 (5ª simulação): era "⏳ Aguardando confirmação do cliente
                  // pelo app", em alerta — e quem lia achava que faltava o
                  // pagamento. A confirmação e a avaliação são da cliente, e
                  // opcionais: nada fica pendente na clínica por elas.
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 6, paddingTop: 8, borderTop: '1px solid var(--success-border)' }}>
                    A cliente ainda não confirmou nem avaliou pelo app (opcional).
                  </p>
                ) : (
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 6, paddingTop: 8, borderTop: '1px solid var(--success-border)' }}>
                    Cliente sem o app: a confirmação pelo app não se aplica.
                  </p>
                )}
              </div>
            )}
            {status === 'CANCELLED' && (
              <>
                <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--warning)', fontWeight: 700 }}>Atendimento cancelado</p>
                {appointment.cancellationReason && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 4 }}>Motivo: {appointment.cancellationReason}</p>}
                {/* A25 da 9ª: a intercorrência da desistência no meio (A27 da 8ª)
                    ia ao prontuário e não aparecia aqui. É clínico: só chega
                    à tela com o prontuário (savedIntercurrences). */}
                {appointment.savedIntercurrences && (
                  <p data-intercorrencia-do-cancelado style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 4, whiteSpace: 'pre-wrap' }}>
                    Intercorrência: {appointment.savedIntercurrences}
                  </p>
                )}
              </>
            )}
            {status === 'NO_SHOW' && <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)', fontWeight: 600 }}>Cliente não compareceu.</p>}
            {/* AG-38 e princípio 7: o próximo passo da falta, ali (decisão do Claude, 28/11). */}
            {status === 'NO_SHOW' && canCheckin && (
              <Link data-reagendar-da-falta className="btn-secondary" style={{ alignSelf: 'flex-start', marginTop: 8, textDecoration: 'none' }}
                href={`${rotaAgenda(pathname, slug)}?${buscaDoReagendar('', { cliente: client.id, procedimento: appointment.procedureId, profissional: appointment.professionalId || null })}`}>
                Reagendar
              </Link>
            )}
          </div>
        )}

        {/* -- Conteúdo do atendimento (coluna única) --------------------- */}
        <div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>


            {/* Montar plano de tratamento durante o atendimento.
                Era o fluxo EXCLUSIVO da avaliação, que deixou de existir como
                entidade em 2026-09-25. A condição que sobrou é a que sempre
                importou de verdade: não se propõe um plano novo dentro de uma
                sessão que já pertence a um plano. */}
            {!isPartOfPlan && podeMontarPlano ? (() => {
              // Plano já gerado e enviado para recepção → modo leitura
              const planGenerated = ['PROPOSED', 'ACCEPTED', 'COMPLETED'].includes(existingPlan?.status ?? '')
              if (planGenerated) return (
                <>
                  {/* A33 da 7ª simulação: gerar o plano não conclui a avaliação (a
                      regra fica — quem conclui é o "Finalizar"), e a avaliação da
                      Sophie ficou "Em atendimento" sem nada dizer que faltava. */}
                  {!isDone && (
                    <div data-falta-finalizar role="note" className="card" style={{ padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 12, background: 'var(--warning-soft)', borderColor: 'var(--warning-border)' }}>
                      <AlertCircle size={18} aria-hidden="true" style={{ color: 'var(--warning)', flexShrink: 0 }} />
                      <div>
                        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Falta finalizar a avaliação</p>
                        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
                          {canManage
                            ? <>O plano foi enviado, mas o atendimento segue em aberto: use “Finalizar atendimento”, <OndeEstaOFinalizar />, para registrar a avaliação no prontuário.</>
                            : 'O plano foi enviado, mas o atendimento segue em aberto: quem atende conclui pelo “Finalizar atendimento”.'}
                        </p>
                      </div>
                    </div>
                  )}
                  {/* Plano aceito: a venda saiu, e o dinheiro é no PDV (PT1b) —
                      não convida a aceitar de novo. */}
                  {existingPlan?.status === 'ACCEPTED' && (
                    <div data-plano-aceito className="card" style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: 'var(--success-bg)', borderColor: 'var(--success-border)' }}>
                      <CheckCircle2 size={18} style={{ color: 'var(--success)', flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 220 }}>
                        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--success)' }}>
                          Plano aceito · {fmtBRL(totalDoPlano)}
                        </p>
                        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)', marginTop: 2 }}>
                          {/* D8 da 28ª (princípio 3): o plano já recebido não manda pagar de novo. */}
                          {existingPlan.recebido
                            ? 'O plano já foi recebido no PDV. As sessões se agendam pelo plano ou pela agenda.'
                            : 'A comanda do plano está no PDV: lá a cliente assina o contrato e paga.'}
                        </p>
                      </div>
                      {podeReceber && !existingPlan.recebido && (
                        <Link href={`${rotaNoPortal(pathname, slug, '/pdv')}?unidade=${branchId}`} className="btn-secondary" style={{ textDecoration: 'none' }}>
                          Abrir o PDV
                        </Link>
                      )}
                    </div>
                  )}

                  {/* A cliente ia pensar e decidiu: quem monta o plano ou quem
                      recebe o aceita daqui. */}
                  {(podeReceber || montaPlanoNaUnidade) && existingPlan?.status === 'PROPOSED' && (
                    <div data-plano-proposto className="card" style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                      <div>
                        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>A cliente vai pensar</span>
                          <Dica rotulo="Sobre o plano proposto">Quando ela quiser fazer, aceite o plano: a comanda dele vai ao PDV.</Dica>
                        </p>
                      </div>
                      <button type="button" className="btn-primary" disabled={generating} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-base-sz)' }}
                        onClick={() => aceitarOPlano(existingPlan.id)}>
                        {generating ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Aceitar plano
                      </button>
                    </div>
                  )}

                  {genError && (
                    <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600, padding: '8px 12px', background: 'var(--danger-soft)', borderRadius: 8 }}>
                      {genError}
                    </p>
                  )}

                  {appointment.complaints && (
                    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--hairline)' }}>
                        <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Queixas e dores</h3>
                      </div>
                      <div style={{ padding: '16px 20px' }}>
                        <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{appointment.complaints}</p>
                      </div>
                    </div>
                  )}
                  {renderFichaCard()}
                  {/* D10 da 26ª: o plano só existe para quem tem o Atendimento (§9.4, PT2). */}
                  {podeVerPlanos && existingPlan && <ProfissionalDoPlano key={`${existingPlan.id}-${existingPlan.status}`} planId={existingPlan.id} />}
                  {podeVerPlanos && <TreatmentPlanEditor
                    appointmentId={appointment.id} slug={slug}
                    procedures={treatmentProcedures} servicePackages={treatmentPackages}
                    existingPlan={existingPlan} procedureProductsMap={procedureProductsMap}
                    availableProducts={availableProducts}
                    podeEditar={montaPlanoNaUnidade}
                  />}
                  {/* Os insumos de HOJE continuam até concluir (D8): gerar o plano não
                      encerra o atendimento, e quem usou outra dose corrige aqui. */}
                  {mostraOsInsumos && <InsumoCard key={versaoDosInsumos} {...insumoProps} />}
                  {/* D8 da 26ª: a evolução é prontuário — só com ele, e escrita só por quem escreve o clínico. */}
                  {canViewRecords && <ObservacoesCard
                    notes={notes}
                    intercurrences={intercurrences}
                    onNotesChange={setNotes}
                    onIntercurrencesChange={setIntercurrences}
                    readonly={editLocked || !canEditRecords}
                    salvar={salvarDaEvolucao}
                  />}
                </>
              )

              // Plano ainda não gerado → formulário unificado
              return (
                <>
                  {/* D8 da 26ª: quem vê o prontuário e não o escreve lê — e a tela diz por quê. */}
                  {canViewRecords && !canEditRecords && !editLocked && (
                    <p data-clinico-so-leitura role="note" style={{
                      display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 12px', borderRadius: 'var(--radius-field-token)',
                      background: 'var(--bg-app)', border: '1px solid var(--hairline)', color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)',
                    }}>
                      <Lock size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                      {/* A1 da 41ª (AT-05): com os nomes de quem escreve. */}
                      <span>{TEXTO_DO_CLINICO_SO_LEITURA}{textoDeQuemEscreveOClinico(quemRespondeAFicha) ? ` ${textoDeQuemEscreveOClinico(quemRespondeAFicha)}` : ''}</span>
                    </p>
                  )}
                  {/* As dores são prontuário (D3): sem o módulo, nem aparecem. */}
                  {canViewRecords && <DorasCard
                    value={evalComplaints}
                    onChange={v => { setEvalComplaints(v); if (v.trim()) setErroDasDores(null) }}
                    readonly={editLocked || !canEditRecords}
                    erro={erroDasDores}
                  />}

                  {/* Registro bloqueado (concluído): a anamnese se LÊ, não abre
                      em branco com as obrigatórias marcadas (A30). */}
                  {/* D8 da 26ª: sem escrever o clínico, também se LÊ (era o formulário editável, e o digitado se perdia). */}
                  {(editLocked || !canEditRecords) ? (
                    canViewRecords && <AnamneseGeralCartao ref={anamneseDoCartao} anamnese={anamnesis} fichaAtual={fichaPreAtendimento} clientId={client.id} canEdit={false} semPendencia={isDone} />
                  ) : isDone ? (
                    // Concluída, a ficha de saúde também se LÊ no "Editar registro": a correção do registro não a
                    // grava (`generateEvaluationPlan` concluída não leva a anamnese), e o "Salvar" dela ao lado do
                    // "Salvar" do registro eram dois "Salvar" na mesma tela (e2e/prontuario-anotacoes-e-versoes).
                    canViewRecords && <AnamneseGeralCartao ref={anamneseDoCartao} anamnese={anamnesis} fichaAtual={fichaPreAtendimento} clientId={client.id} canEdit={false} semPendencia={isDone} />
                  ) : (
                    // A31 da 6ª simulação: sem o prontuário a anamnese nem é lida
                    // (`anamnesis` vem nula) — e a recepção recebia o formulário
                    // inteiro em branco, como se a cliente nunca tivesse respondido.
                    canViewRecords && <AnamneseNaAvaliacao ref={anamneseDaAvaliacao} anamnese={anamnesis} fichaAtual={fichaPreAtendimento} clientId={client.id}
                      key={anamneseDoRascunho ? 'rascunho' : 'gravada'} rascunho={anamneseDoRascunho} onMudou={setAnamneseDigitada} />
                  )}

                  {fichaNaAvaliacao}

                  {/* D10 da 26ª: o editor do plano só com o Atendimento ao menos em Ver (§9.4: o plano só existe para quem o tem).
                      UM3: monta quem tem o Atendimento em Gerenciar na unidade; com ele só em Ver, o
                      cartão só se LÊ — sem "Nova sessão" nem "Adicionar procedimento" (CLAUDE.md §14). */}
                  {/* A3 da 41ª: o cancelado e a falta não geram plano (gerar_plano_da_avaliacao recusa): sem o editor. */}
                  {(status === 'COMPLETED' || !isDone) && podeVerPlanos && idDoPlano && <ProfissionalDoPlano key={idDoPlano} planId={idDoPlano} />}
                  {(status === 'COMPLETED' || !isDone) && podeVerPlanos && <TreatmentPlanEditor
                    appointmentId={appointment.id} slug={slug}
                    ref={evalEditorRef}
                    podeEditar={montaPlanoNaUnidade}
                    branchId={branchId}
                    procedures={treatmentProcedures} servicePackages={treatmentPackages}
                    existingPlan={existingPlan} procedureProductsMap={procedureProductsMap}
                    availableProducts={availableProducts}
                    hideActions={true}
                    opcional={!isDone}
                    // A9 da 20ª: sem o "Finalizar" (sem o Atendimento em Gerenciar), a dica diz quem finaliza.
                    quemFinaliza={canManage ? null : quemConclui ?? []}
                    // A anotação clínica do plano é do Prontuário (PT2).
                    podeAnotar={canEditRecords}
                    onPlanChange={(_items, notes) => setEvalPlanNotes(notes)}
                    // O cartão grava sozinho (o Heitor, 02/12: "sim, o cartão da avaliação também grava sozinho").
                    onSalvarPorPlano={montaPlanoNaUnidade ? gravarDaAvaliacao : undefined}
                    aoSair={aoSairDaAvaliacao}
                  />}

                  {/* O que foi USADO hoje. O formulário da avaliação não tinha
                      onde lançar: a profissional lançava no editor do plano e o
                      estoque nunca baixava (simulação de 2026-10-20). */}
                  {mostraOsInsumos && <InsumoCard key={versaoDosInsumos} {...insumoProps} />}

                  {/* Observações do atendimento — controladas, sem save individual.
                      São prontuário: lê quem tem o Prontuário em Ver, escreve quem o tem em
                      Gerenciar (D2 da 34ª; PT-02 — era só canEditRecords, e a avaliação
                      concluída escondia a evolução de quem lê o prontuário). */}
                  {canViewRecords && <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                    <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--hairline)' }}>
                      <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Observações do atendimento</h3>
                    </div>
                    <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <label htmlFor="avaliacao-evolucao" className="field-label">Evolução</label>
                        <textarea
                          id="avaliacao-evolucao"
                          rows={4} value={evalSessionNotes} readOnly={editLocked || !canEditRecords}
                          onChange={e => setEvalSessionNotes(e.target.value)}
                          placeholder="Técnicas utilizadas, regiões tratadas, evolução do cliente…"
                          className="field" style={!canEditRecords || editLocked ? CAMPO_SO_LEITURA : { resize: 'vertical' }}
                        />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <label htmlFor="avaliacao-intercorrencias" className="field-label">Intercorrências</label>
                        <textarea
                          id="avaliacao-intercorrencias"
                          rows={2} value={evalSessionInterc} readOnly={editLocked || !canEditRecords}
                          onChange={e => setEvalSessionInterc(e.target.value)}
                          placeholder="Reações, intercorrências ou observações…"
                          className="field" style={!canEditRecords || editLocked ? CAMPO_SO_LEITURA : { resize: 'vertical' }}
                        />
                      </div>
                      {salvarDaEvolucao && <BotaoSalvarEvolucao salvar={salvarDaEvolucao} />}
                    </div>
                  </div>}

                  {/* PR2b: o registro concluído destravado ("Editar registro")
                      se salva aqui — a correção guarda a versão de antes. A
                      avaliação não tinha o "Salvar": o destravar não gravava nada. */}
                  {isDone && !editLocked && canEditRecords && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <button type="button" onClick={handleSaveAll} disabled={savingAll} className="btn-primary" style={{ gap: 7, fontSize: 'var(--text-base-sz)', padding: '10px 22px' }}>
                        {savingAll ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                        {savingAll ? 'Salvando…' : 'Salvar'}
                      </button>
                      {savedAllAt && !savingAll && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'var(--text-base-sz)', color: 'var(--success)', fontWeight: 700 }}>
                          <CheckCircle2 size={15} /> Tudo salvo
                        </span>
                      )}
                      {saveAllError && <span style={{ fontSize: 'var(--text-base-sz)', color: 'var(--warning)', fontWeight: 600 }}>{saveAllError}</span>}
                    </div>
                  )}

                  {/* Fim da avaliação.
                      Quem pode receber fecha a venda aqui mesmo, com o cliente
                      na sala — antes o plano saía da tela e ficava esperando a
                      recepção, mesmo quando era a mesma pessoa.
                      Também na avaliação CONCLUÍDA (revisão do Heitor,
                      2026-10-29: "é preciso avaliar primeiro pra depois decidir
                      o que fazer"): o A30 tirou os botões porque gerar o plano
                      regravava o registro fechado — agora o plano nasce sozinho,
                      ligado a ela, e o registro fica como está. */}
                  {/* Gerar o plano grava a avaliação no prontuário (generateEvaluationPlan
                      pede o prontuário em Gerenciar): com ele só em Ver, "Fechar agora"
                      respondia "Seu cargo não libera" e a dica mandava a um
                      "Finalizar" que não existe para ela (D9, 2026-11-01). */}
                  {/* Na avaliação CONCLUÍDA só o plano nasce — "a dra pode
                      realizar a avaliação e depois com calma montar o plano".
                      Na aberta e na concluída, monta quem tem o Atendimento em
                      Gerenciar na unidade (UM3, `montaPlano`, como
                      generateEvaluationPlan); o clínico que vai junto, só com o
                      Prontuário. */}
                  {montaPlanoNaUnidade && (status === 'COMPLETED' || !isDone) && (
                    <div className="card" style={{ padding: '20px 24px' }}>
                      {status === 'COMPLETED' && (
                        <div data-montar-plano-da-avaliacao style={{ marginBottom: 12 }}>
                          {/* A21 da 22ª: o concluído pode ser uma drenagem — o título não diz "desta avaliação". */}
                          <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>Montar um plano</h3>
                          <p data-plano-da-avaliacao-concluida style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                            {textoDoPlanoDoConcluido()}
                          </p>
                        </div>
                      )}
                      {/* A7 da 18ª (princípio 7): na sessão do pacote, já paga, o
                          plano é um tratamento NOVO e opcional — o "Aceitar plano"
                          não vem como a ação grande, que parecia uma proposta. */}
                      {isPackageSession && status !== 'COMPLETED' && (
                        <div data-plano-novo-na-sessao-do-pacote style={{ marginBottom: 12 }}>
                          <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>Propor um plano novo (opcional)</span>
                            <Dica rotulo="Sobre o plano na sessão do pacote">
                              Esta sessão já está paga pelo pacote. Monte um plano só se a cliente quiser um tratamento novo; para encerrar, basta o &quot;Finalizar atendimento&quot;.
                            </Dica>
                          </h3>
                        </div>
                      )}
                      {planoAntesDeIniciar && (
                        <div data-plano-antes-de-iniciar style={{ marginBottom: 12 }}>
                          <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>Propor um plano (opcional)</span>
                            <Dica rotulo="Sobre o plano antes de iniciar">
                              Monte um plano só se a cliente quiser um tratamento. Para atender, inicie o atendimento; o plano também pode ser montado durante ou depois dele.
                            </Dica>
                          </h3>
                        </div>
                      )}
                      {planoDuranteOAtendimento && (
                        <div data-plano-durante-o-atendimento style={{ marginBottom: 12 }}>
                          <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>Propor um plano (opcional)</span>
                            <Dica rotulo="Sobre o plano durante o atendimento">
                              Monte um plano só se a cliente quiser um tratamento. Ele também pode ser montado depois de concluir.
                            </Dica>
                          </h3>
                        </div>
                      )}
                      {/* A7 da 45ª: com a faixa do topo na tela (a ficha nunca respondida, com o "Responder aqui"), o bloco do plano não a repete. */}
                      {avisoDoPlanoPelaFicha && !avisoDaFichaNao && !genError && (
                        <div data-ficha-antes-do-plano role="note" style={{
                          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12, padding: '10px 14px',
                          borderRadius: 'var(--radius-field-token)', background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
                          color: 'var(--warning)', fontSize: 'var(--text-sm-sz)', fontWeight: 700,
                        }}>
                          <ClipboardList size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
                          <span style={{ flex: '1 1 220px' }}>{avisoDoPlanoPelaFicha}</span>
                          {canEditRecords && (
                            <button type="button" className="btn-secondary" style={{ fontSize: 'var(--text-sm-sz)' }}
                              onClick={() => document.querySelector('[data-anamnese-geral]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                              Responder aqui
                            </button>
                          )}
                        </div>
                      )}
                      {genError && (
                        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600, marginBottom: 12, padding: '8px 12px', background: 'var(--danger-soft)', borderRadius: 8 }}>
                          {genError}
                        </p>
                      )}

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {/* "Aceitar plano": a cliente quer fazer. Sem dinheiro aqui — a
                            comanda do plano vai ao PDV (PT1b). */}
                        {(
                          <button
                            data-aceitar-plano
                            type="button"
                            disabled={generating}
                            onClick={() => gerarPlano(true)}
                            className={planoSecundario ? 'btn-secondary' : undefined}
                            style={planoSecundario ? { width: '100%', justifyContent: 'center', gap: 8 } : {
                              width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                              padding: '14px 20px', borderRadius: 'var(--radius-field-token)', fontSize: 'var(--text-base-sz)', fontWeight: 800,
                              background: generating ? 'var(--bg-app)' : 'var(--brand)',
                              color:      generating ? 'var(--text-faint)' : 'var(--on-brand)',
                              border:     generating ? '1px solid var(--border)' : 'none',
                              cursor:     generating ? 'wait' : 'pointer',
                              boxShadow:  generating ? 'none' : '0 2px 12px rgba(195,77,107,0.3)',
                              letterSpacing: '-0.01em',
                            }}
                          >
                            {generating
                              ? <><Loader2 size={16} className="animate-spin" /> Preparando…</>
                              : <><CheckCircle2 size={16} /> Aceitar plano</>}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={generating}
                          onClick={() => gerarPlano(false)}
                          className="btn-ghost"
                          style={{
                            width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                            padding: '12px 20px', fontSize: 'var(--text-base-sz)', fontWeight: 700,
                          }}
                        >
                          {generating
                            ? <><Loader2 size={16} className="animate-spin" /> Gerando plano…</>
                            : <><Send size={16} /> Gerar plano · a cliente vai pensar</>}
                        </button>
                      </div>

                      {/* J-35: o "Gerar plano…" parecia um segundo "concluir".
                          Sem plano, o avulso termina no "Finalizar". */}
                      {status !== 'COMPLETED' && (
                        <p data-dica-do-avulso style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', textAlign: 'center', marginTop: 10 }}>
                          Sem plano a propor? Para encerrar este atendimento, basta o &quot;Finalizar atendimento&quot;, <OndeEstaOFinalizar />.
                        </p>
                      )}
                      <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        <span>{status === 'COMPLETED' ? 'Salva o plano.' : 'Salva a avaliação e o plano.'}</span>
                        {/* A legenda dos botões mora na dica (2026-11-16). */}
                        <Dica rotulo="O que cada botão do plano faz">
                          “Aceitar plano” manda a comanda ao PDV, onde a cliente assina o contrato e paga; “a cliente vai pensar” deixa o plano proposto, para aceitar depois.
                        </Dica>
                      </p>
                    </div>
                  )}
                </>
              )
            })() : (
              <>
                {renderFichaCard(insumosSection, true)}

                {/* A evolução é prontuário: sem o módulo, nem aparece (vazia e
                    editável, daria a entender que não há evolução). */}
                {canViewRecords && (
                  <ObservacoesCard
                    notes={notes}
                    intercurrences={intercurrences}
                    onNotesChange={setNotes}
                    onIntercurrencesChange={setIntercurrences}
                    readonly={editLocked || !canEditRecords}
                  />
                )}

                {/* Salvar tudo de uma vez */}
                {!editLocked && canEditRecords && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <button type="button" onClick={handleSaveAll} disabled={savingAll} className="btn-primary" style={{ gap: 7, fontSize: 'var(--text-base-sz)', padding: '10px 22px' }}>
                      {savingAll ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                      {savingAll ? 'Salvando…' : 'Salvar'}
                    </button>
                    {savedAllAt && !savingAll && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'var(--text-base-sz)', color: 'var(--success)', fontWeight: 700 }}>
                        <CheckCircle2 size={15} /> Tudo salvo
                      </span>
                    )}
                    {saveAllError && <span style={{ fontSize: 'var(--text-base-sz)', color: 'var(--warning)', fontWeight: 600 }}>{saveAllError}</span>}
                  </div>
                )}
              </>
            )}

            {/* PR2a: no concluído, o que vem depois é anotação datada, que não
                se edita nem se apaga. */}
            {status === 'COMPLETED' && anotacoes && (podeAnotar || anotacoes.length > 0) && (
              <div className="card" style={{ padding: '16px 20px' }}>
                <AnotacoesDoAtendimento appointmentId={appointment.id} anotacoes={anotacoes} podeAnotar={podeAnotar} />
              </div>
            )}

            {/* As fotos clínicas DESTE atendimento (A30, 2026-10-27): antes só
                entravam pela ficha, sem saber de qual atendimento eram. */}
            {fotosDoAtendimento && (
              <FotosDoAtendimento
                fotos={fotosDoAtendimento}
                clientId={client.id}
                branchId={branchId}
                slug={slug}
                appointmentId={appointment.id}
                podeAnexar={canEditRecords && fotoDoAtendimentoAbre(status)}
                portalNoPlano={portalNoPlano}
              />
            )}

            {/* Histórico */}
            <div data-historico-do-atendimento className="card" style={{ padding: '18px 20px' }}>
              {/* A1 da 56ª (FU-04): fora de Brasília, o relógio das horas do histórico, como o da janela do agendamento. */}
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 16 }}>
                <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Histórico
                </p>
                <NotaDoFuso fuso={fuso} />
              </div>
              {history.length === 0 ? (
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', fontStyle: 'italic' }}>Nenhum registro ainda.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                  {history.map((entry, idx) => {
                    const dt = new Date(entry.createdAt)
                    return (
                      <div key={entry.id} style={{ display: 'flex', gap: 14, paddingBottom: idx < history.length - 1 ? 14 : 0 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, width: 18 }}>
                          <div style={{ width: 8, height: 8, borderRadius: '50%', marginTop: 3, background: entry.action === 'COMPLETED' ? 'var(--success)' : 'var(--brand)' }} />
                          {idx < history.length - 1 && <div style={{ width: 1, flex: 1, background: 'var(--border)', marginTop: 4 }} />}
                        </div>
                        <div style={{ flex: 1, paddingBottom: 2 }}>
                          <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--text)', marginBottom: 1 }}>{entry.description}</p>
                          <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
                            {entry.changedByName} · {dt.toLocaleDateString('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit' })} às {dt.toLocaleTimeString('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

        </div>
        {/* No celular, o fim da página não fica por baixo da barra da ação principal. */}
        {temAcaoPrincipal && <div className="sessao-espaco-da-barra" aria-hidden="true" />}
      </div>
    </>
  )
}

/**
 * Onde está o "Finalizar atendimento" (A31 da 11ª simulação): no computador,
 * no alto da tela; no celular, a barra presa no rodapé (`.sessao-acao-principal`,
 * D1 da 10ª). O CSS mostra uma das duas, pela mesma largura da barra.
 */
function OndeEstaOFinalizar() {
  return (
    <>
      <span className="onde-no-computador">no alto da tela</span>
      <span className="onde-no-celular">na barra do rodapé</span>
    </>
  )
}
