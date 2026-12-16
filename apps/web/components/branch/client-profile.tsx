'use client'

import React, { useActionState, useEffect, useEffectEvent, useState, useRef } from 'react'
import { enviarSemLimpar } from '@/lib/enviar-sem-limpar'
import Link from 'next/link'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { Phone, Mail, Calendar, ChevronLeft, ChevronRight, MoreHorizontal, Stethoscope, Plus, X, Loader2, Clock, CheckCircle2, Receipt, Check, UserPlus, Smartphone, Star, CalendarPlus, CalendarCheck, CalendarClock, DoorOpen, XCircle, AlertCircle, CreditCard, ClipboardList, ClipboardCheck, Package, FileCheck, FileText, FileDown, ShieldCheck, type LucideIcon } from 'lucide-react'
import { grantInternalCredit, updateClientContactData, lookupClientByCpf, toggleClientStatus, darAcessoAoApp } from '@/actions/clients'
import { avisoDoAcessoCriado, avisoDosAgendamentosAoArquivar } from '@/lib/clients/textos-do-cadastro'
import { BotaoComConfirmacao } from '@/components/shared/botao-com-confirmacao'
import { useEnvioUnico } from '@/lib/use-envio-unico'
import { TreatmentFileModal } from './treatment-file-modal'
import { CancelarPacote, CancelarPlano } from '@/components/shared/cancelar-pacote'
import { ClientDocumentsTab } from './client-documents-tab'
import type { ClientDocumentItem } from './client-documents-tab'
import { TermosDoCliente, type ItemDeTermo } from '@/components/shared/termos-do-cliente'
import { AnamnesisFormRenderer, type AnamnesisAnswers } from './anamnesis-form-renderer'
import { AttendanceRecordCard } from './attendance-record-card'
import { AnexosClinicos } from './anexos-clinicos'
import { AnotacoesDoAtendimento, RegistroEditado } from './anotacoes-do-atendimento'
import { CorrecaoDoRegistro } from './correcao-do-registro'
import { RegistroEmAndamento } from './registro-em-andamento'
import { FotosDoAtendimento, type FotoDoAtendimento } from './fotos-do-atendimento'
import type { AnotacoesEVersoes } from '@/lib/prontuario/anotacoes-e-versoes'
import type { AnotacaoDoPlano } from '@/lib/prontuario/anotacoes-dos-planos'
import { ExportarLgpdDaFicha } from './exportar-lgpd-da-ficha'
import { AnamneseGeralCartao } from './anamnese-geral'
import { alergiasDaAnamnese, type AnamneseGeral, type FichaDePreAtendimento } from '@/lib/anamnese-geral'
import { AlertaDeAlergia } from '@/components/shared/alerta-de-alergia'
import type { AnamnesisRow } from '@/lib/anamnesis'
import { TagBadge } from '@/components/shared/tag-badge'
import { LeadTimeline } from './lead-timeline'
import { PainelPlanejamento } from '@/components/branch/painel-planejamento'
import { rotaAgenda, rotaClientes, rotaCliente, rotaNoPortal } from '@/lib/rotas'
import type { LoteDoAtendimento } from '@/lib/prontuario/lotes-dos-atendimentos'
import { CampoIndicadaPor, type FichaQueIndicou } from '@/components/shared/campo-indicada-por'
import { CamposDeEndereco, mascaraDoCep, type EnderecoNaTela } from '@/components/shared/campos-de-endereco'
import type { IndicacaoDaFicha } from '@/lib/clientes/indicacao-da-ficha'
import { rotaComParams } from '@/lib/query-params'
import { iniciaisDoNome, maskPhone, TIPOS_DE_DOCUMENTO, formatDia } from '@estetica-os/utils'
import { dayKeyTZ } from '@/lib/datetime'
import { useTagsDaRede } from '@/components/shared/use-tags-da-rede'
import { alternarTag, opcoesDeTag, temTag } from '@/lib/tags/escolha'
import { formatarNoFuso, diaRelativo } from '@/lib/formatar-no-fuso'
import { quandoNaFicha, diaNaFicha, relogioDaLinhaDoTempo } from '@/lib/clientes/hora-na-ficha'
import { FidelidadeDoCliente } from '@/components/branch/fidelidade-do-cliente'
import { fichaArquivadaSoParaLer } from '@/lib/clientes/ficha-arquivada'
import type { FidelidadeDoPerfil } from '@/lib/fidelidade/leitura'
import { ProcedimentosPagos } from '@/components/shared/procedimentos-pagos'
import type { PrePagoDoCliente } from '@/lib/pre-pago/leitura'
import { AcessosAoProntuario, type AcessoNaFicha } from '@/components/branch/acessos-ao-prontuario'
import { ComandasAbertasDaFicha } from '@/components/shared/comandas-abertas-da-ficha'
import type { PlanoNaoRecebido } from '@/lib/clientes/financeiro-da-ficha'
import type { ListaAReceber } from '@/lib/metrics/a-receber'
import { rotuloDaForma } from '@/lib/financeiro/formas'
import { Dica } from '@/components/shared/dica'
import { textoDeQuemCompletaOCadastro } from '@/lib/equipe/textos-de-quem-pode'
import { DEFINICOES } from '@/lib/metrics/definicoes'
import { textoDasRestantes } from '@/lib/pre-pago/contagem'
import { TrazerPacoteDeFora } from '@/components/shared/trazer-pacote-de-fora'
import { contagemDoPacoteDeFora } from '@/lib/pacotes/de-fora'
import { ResponsavelLegal, RESPONSAVEL_VAZIO } from '@/components/shared/responsavel-legal'
import { avisoDoMenor, ehMenorDeIdade, linhaDoResponsavel, type ResponsavelLegal as ResponsavelDaFicha } from '@/lib/clients/menor'
import { documentoDoAcesso } from '@/lib/clients/documento-do-acesso'
import { SituacaoDoEmAberto } from '@/components/shared/situacao-do-em-aberto'
import { RemarcarVencimento, VencimentoRemarcado, type RemarcacaoDoVencimento } from '@/components/shared/remarcar-vencimento'
import { AcoesDoLancamentoDaFicha } from '@/components/shared/acoes-do-lancamento-da-ficha'
import { textoDaOrigemDoCredito, rotuloDaOrigemDoCredito } from '@/lib/creditos/origem'
import { mesDeClienteDesde } from '@/lib/clientes/cliente-desde'
import { isoDaLinha } from '@/lib/clientes/ordem-das-transacoes'
import { emAbertoSemVencimento, SEM_VENCIMENTO } from '@/lib/financeiro/vencimentos'
import { AvisoDoPacoteEmAberto } from '@/components/shared/aviso-do-pacote-em-aberto'
import type { PacoteVencidoDaFicha } from '@/lib/pacotes/regras'
import { useFuso, NotaDoFuso } from '@/components/shared/fuso'
import { avisoDaAbaFechada, avisoDaAbaQueNaoExiste } from '@/lib/clients/aba-fechada'
import { chaveDaAbaPedida } from '@/lib/clientes/aba-da-ficha'
import { SOBRE_O_PACOTE_VENCIDO } from '@/lib/clientes/pacotes-da-ficha'
import { unidadeNaFicha } from '@/lib/clientes/unidade-na-ficha'
import { anotacoesParaLer } from '@/lib/clientes/anotacoes'

// -- Types --------------------------------------------------------------------

export interface ProfileClient {
  id:                 string
  name:               string
  phone:              string
  email:              string | null
  document:           string | null
  /** O documento de quem não tem CPF (D-11): o tipo e o número. Nulo = o documento é o CPF. */
  documentoTipo?:     'PASSAPORTE' | 'RNE' | null
  documentoNumero?:   string | null
  birthDate:          string | null
  gender:             string | null
  tags:               string[]
  notes:              string | null
  isActive:           boolean
  createdAt:          string
  /** "Cliente desde" da importação (clients.cliente_desde) — vale antes do cadastro (D6 da 10ª). */
  clienteDesde?:      string | null
  zipCode:            string | null
  address:            string | null
  addressNumber:      string | null
  addressComplement:  string | null
  neighborhood:       string | null
  city:               string | null
  state:              string | null
  /** A ficha tem login no app (o acesso pode ser dado depois do cadastro). */
  temAcesso?:         boolean
  /** O acesso que ainda espera a pessoa (A4 da 31ª; `lerAcessoPendente`): a senha a criar pelo e-mail, ou ainda não entrou. */
  acessoPendente?:    string | null
  /** O responsável legal da menor (decisão 2 do Heitor, 2026-11-05). */
  responsavel?:       ResponsavelDaFicha | null
  /** A indicação (decisão do Heitor, 2026-11-10): quem a indicou e quem ela indicou, com o prêmio. */
  indicacao?:         IndicacaoDaFicha | null
}

export interface ProfileStats {
  totalSessions:  number
  totalInvested:  number
  /** Nulo sem atendimento cobrado: "—", não R$ 0,00 (2026-10-27). */
  /** A média por atendimento da ficha (serviço ÷ cobrados) — não é o ticket médio do sistema. */
  mediaPorAtendimento: number | null
  /** A39 da 9ª: a conta do preço médio, dita na tela (a soma e quantos cobrados). */
  receitaServico?:       number
  atendimentosCobrados?: number
  age:            number | null
}

export interface ProfileAppointment {
  id:              string
  scheduledAt:     string
  price:           number
  status:          string
  procedureName:   string
  professionalName: string
  /** A15 da 25ª: a unidade do agendamento (`unidadeNaFicha`). */
  branchId?:       string | null
  /** D3 da 30ª (FU-02): o fuso da unidade do agendamento — a hora sai no relógio dela. */
  fuso?:           string | null
  /**
   * A16 da 31ª (AG-55): em aberto e de um dia anterior ao de hoje (no relógio da
   * unidade dele) — sai dos "Próximos" e fica em "Em aberto de dias anteriores".
   */
  emAbertoDeAntes?: boolean
}

export interface ProfilePackage {
  id:            string
  name:          string
  totalSessions: number
  usedSessions:  number
  /** Das restantes, quantas já têm agendamento (A27). */
  scheduledSessions?: number
  procedureId:   string
  procedureName: string
  price:         number
  durationMin:   number
  planId?:       string   // set for avulso multi-session plans (no client_package)
  planStatus?:   string
  /** O pacote trazido de fora (F35, decisão 1 do Heitor): o saldo que ela já tinha antes do sistema. */
  deFora?:       boolean
  /** Do pacote trazido: as sessões usadas antes do sistema (A57). */
  usadasAntes?:  number
  /** Do pacote trazido: sem valor de referência (a comissão de execução em percentual é R$ 0 — princípio 4; a de R$ fixo é paga — item 11 da auditoria). */
  semValorDeReferencia?: boolean
  /** A41 da 11ª: o que ainda está em aberto deste pacote (o crediário) — só a quem recebe; `unidadeId`, a do pacote (o PDV dele). */
  emAberto?:     { valor: number; parcelas: number; unidadeId?: string | null
    /** Item 8 da auditoria: a rede libera as sessões antes de pago (o padrão)? `tenants.pacote_crediario_libera`. */
    liberaAsSessoes?: boolean } | null
  /** A5 da 37ª: a rede só libera depois de pago, e ele tem dinheiro em aberto — as sessões não se agendam. */
  sessoesPresas?: boolean
  /** A1 da 37ª: a validade (ISO) e a parte de cada sessão no rateio ("R$ 124,90 × 3 · R$ 195,15 × 2"). */
  venceEm?:      string | null
  /** O fuso da unidade do pacote: o dia da validade é o dela (FU-02). */
  fuso?:         string | null
  partes?:       string | null
  /**
   * D5 da 42ª (DP-08): quem cancela ESTE plano/pacote — o Financeiro em Gerenciar
   * com a unidade dele ao alcance (`quemCancelaNosCartoes`). Ausente: a lista do portal.
   */
  quemCancela?:  string[] | null
}


export interface ProfileTransaction {
  id:            string
  description:   string
  amount:        number
  paymentMethod: string | null
  isPaid:        boolean
  paidAt:        string | null
  createdAt:     string
  procedureName: string | null
  scheduledAt:   string | null
  /**
   * Vencimento. Desde 2026-09-30 cada parcela é um lançamento ("— parcela
   * 2/3" na descrição), e o que está em aberto mostra quando vence.
   */
  dueDate:       string | null
  /** O fuso da unidade do lançamento (FU-02): o pagamento da linha do tempo sai nele; sem unidade, o da tela. */
  fuso?:         string | null
  /** A12 da 44ª (CR-11): o histórico da remarcação do vencimento — "Vencimento remarcado: era …". */
  vencimentosAnteriores?: RemarcacaoDoVencimento[] | null
  /**
   * A15 da 44ª (FN-07): o atendimento concluído que o "A receber" conta e que não
   * é lançamento (a comanda aberta no PDV) — linha própria, sem ações.
   */
  concluidoSemPagamento?: boolean
  /** D13 da 9ª: em aberto com o vencimento antes de hoje. */
  vencida?:      boolean
  /** Item 17 do escopo de 18/11: há quantos dias venceu (do servidor, no fuso da unidade). */
  diasVencida?:  number | null
  isCheckout?:   boolean
  /** Cartão de crédito em N vezes (2–12), pago na hora. */
  cartaoVezes?:  number | null
  /**
   * A forma pronta para a tela (`formaDoLancamento`): o meio pelo nome; a
   * parcela do crediário sem meio, "Com a clínica" (D6). Ausente: o meio puro.
   */
  forma?:        string | null
  /** A40: a venda de produto paga que não pontua (fidelidade ligada, produto sem pontos). */
  semPontos?:    boolean
  /** PD-03 (D10 da 42ª): "Pago com pontos: R$ 30,00" / "Pago com o voucher “X”: …" — também com dinheiro junto. */
  pagoComFidelidade?: string | null
  /** VD-10 (D2 da 64ª): "Desconto R$ 20,00 · cliente fiel" — o texto de `descontosDosLancamentos`, uma vez por venda. */
  desconto?:     string | null
  /**
   * A5 da 66ª (EX-11, princípio 3): o valor que a linha mostra — o de ANTES do
   * estorno parcial (a linha do estorno é a que tira). Ausente: `amount`.
   */
  valorNaLista?:   number | null
  /** "R$ 120,00 estornados em 03/12" (e a parte em crédito interno), embaixo do valor. */
  estornoParcial?: string | null
  /** O recebimento estornado (`notes = 'Estornada'`) — não é "Pago" (D6, 2026-10-28). */
  estornada?:    boolean
  /** A contra-transação do estorno (`category = 'Estorno'`). */
  estorno?:      boolean
  /** Dinheiro que SAIU (EXPENSE): o estorno devolvido à cliente, com o sinal de menos. */
  saida?:        boolean
  /** O número da parcela do crediário (a ordem da ficha — D7 da 10ª). */
  parcela?:      number | null
  /** A32 da 12ª: o estorno pela ficha abre a janela certa — a venda de produto, a do crédito na clínica, o atendimento. */
  vendaDeProduto?: boolean
  vendaDeCredito?: boolean
  doAtendimento?:  boolean
  /** A3 da 21ª: a parcela em aberto recebida antes das anteriores da mesma venda (o aviso do "Receber"). */
  adiantada?:      string | null
  /**
   * Limite da 21ª: a parcela recebida em várias formas, numa linha — o texto
   * ("Pix R$ 400,00 + Dinheiro R$ 200,00") e cada forma, com o recibo e o estorno dela.
   */
  formas?:         { texto: string; itens: { id: string; rotulo: string; valor: number; metodo: string | null }[] } | null
}

export interface ProfileInternalCredit {
  id:          string
  amount:      number
  description: string
  createdAt:   string
  /** A41 da 9ª: concedido pela clínica (sem dinheiro). */
  concedido?:  boolean
  /** O lançamento cujo estorno o devolveu (um uso que voltou). */
  transactionId?: string | null
  /** A29 da 10ª: comprado no Vender (o "vale") — o dinheiro entrou no Investido total na compra. */
  comprado?:   boolean
}

export interface ClientHistoryEvent {
  id:       string
  date:     string
  type:
    | 'CLIENT_CREATED'
    | 'APP_ACCOUNT'
    | 'APPOINTMENT_SCHEDULED'
    | 'APPOINTMENT_CONFIRMED'
    | 'APPOINTMENT_ARRIVED'
    | 'APPOINTMENT_COMPLETED'
    | 'APPOINTMENT_CANCELLED'
    | 'APPOINTMENT_NO_SHOW'
    /** A remarcação, de quando para quando (A2 da 31ª). */
    | 'APPOINTMENT_RESCHEDULED'
    | 'PAYMENT'
    | 'PLAN_PROPOSED'
    | 'PLAN_ACCEPTED'
    | 'PLAN_CANCELLED'
    | 'PACKAGE_PURCHASED'
    | 'PACKAGE_CANCELLED'
    | 'CONSENT_SIGNED'
    | 'APPOINTMENT_RATED'
    /** O "Unificar com a ficha de X" do cadastro (A23 da 7ª simulação). */
    | 'CLIENT_UNIFIED'
  title:    string
  subtitle: string | null
  amount:   number | null
  link:     string | null
  /** Quem fez (appointment_history, J-27) — com a marca "via suporte", quando foi o suporte. */
  autor?:   string | null
  /** O agendamento do evento: o autor sai dele, também sem o link (A2 da 31ª). */
  agendamentoId?: string | null
  /** D4 da 47ª (FU-02): o fuso da unidade do agendamento do evento — a hora sai no relógio dela. */
  fuso?: string | null
}

export interface ProfileFormSnapshot {
  name:    string
  rows:    AnamnesisRow[]
  answers: Record<string, unknown>
}

export interface ProfileRecordEntry {
  appointmentId: string
  createdAt:     string
  /** O dia do atendimento (hora marcada), dd/mm/aaaa em Brasília (J-56). */
  diaDoAtendimento?: string
  procedureName: string | null
  /** A ficha do procedimento — uma so desde 2026-09-25. */
  ficha:         ProfileFormSnapshot | null
  /** A evolução e a intercorrência gravadas ao concluir (D4, 2026-10-27). */
  evolucao:        string | null
  intercorrencias: string | null
  /** As dores do cliente registradas no atendimento (D3, 2026-10-28). */
  queixas?:        string | null
  /** O atendimento foi concluído: só o registro dele se corrige aqui (D4 da 31ª, PT-11). */
  concluido?:      boolean
  /**
   * O atendimento está acontecendo (D5 da 54ª, Decisão B4): o clínico dele se
   * escreve aqui, sem a tela do atendimento (que pede o Atendimento, UM1).
   */
  emAndamento?:    boolean
  /** Escreve o clínico deste atendimento: o Prontuário em Gerenciar com a unidade ao alcance. */
  escreve?:        boolean
  /** O em andamento já tem o registro salvo (a evolução ou a ficha): a foto dele mora no cartão (PR1a). */
  temRegistro?:    boolean
}

export interface ClientProfileProps {
  /**
   * Quem tem o Prontuário e não tem o Clientes (lib/clientes/ficha-so-do-prontuario.ts):
   * a ficha é o nome e a aba Prontuário, sem o cadastro, os números e as ações.
   */
  soProntuario?:         boolean
  client:                ProfileClient
  branchId:              string
  stats:                 ProfileStats
  upcomingAppointments:  ProfileAppointment[]
  recentAppointments:    ProfileAppointment[]
  allAppointments?:      ProfileAppointment[]
  /** Nulo = programa de fidelidade desligado ou cargo sem o módulo: nada de pontos na ficha. */
  fidelidade:            FidelidadeDoPerfil | null
  activePackage:         ProfilePackage | null
  /** D17 da 28ª: os OUTROS pacotes em andamento (dois iguais, os dois) — um cartão cada. */
  outrosPacotes?:        ProfilePackage[]
  transactions:          ProfileTransaction[]
  internalCredits:       ProfileInternalCredit[]
  documents:             ClientDocumentItem[]
  recordForms?:          ProfileRecordEntry[]
  /** A6 da 50ª: a anotação clínica dos planos, na aba Prontuário (a quem tem o Prontuário). */
  anotacoesDosPlanos?:   AnotacaoDoPlano[]
  /** Quem vê o prontuário: a aba aparece mesmo sem atendimento registrado. */
  podeVerProntuario?:    boolean
  /** Os planejamentos de injetáveis retratados nas fichas que quem vê pode abrir (2026-10-29). */
  planejamentosQueAbrem?: string[]
  /** Quem abriu o prontuário — só para o admin da rede (nulo para os demais). */
  acessosAoProntuario?:  { itens: AcessoNaFicha[]; total: number } | null
  generalAnamnesis?:     AnamneseGeral | null
  /**
   * Responde e edita a ficha de saúde na aba Prontuário: o Prontuário em
   * Gerenciar, sem precisar atender (UM4 — a mesma permissão de
   * `salvarAnamneseGeral`). Com as perguntas ATUAIS da rede (`fichaDeSaudeAtual`).
   */
  podeEditarFichaDeSaude?: boolean
  fichaDeSaudeAtual?:    FichaDePreAtendimento | null
  /** O texto da alergia (A30 da 15ª): em toda aba, a quem vê o prontuário; a ficha de saúde inteira só vai na aba Prontuário. */
  alergias?:             string | null
  canGrantCredit:        boolean
  branches:              { id: string; name: string }[]
  currentBranchId:       string
  slug:                  string
  canManageProcedures:   boolean
  /**
   * Cria, edita e registra a aplicação nos injetáveis: o Atendimento em
   * Gerenciar (o Heitor, 2026-11-23: "o mapa de injetaveis é pra quem realiza
   * atendimento"). Ver é do Prontuário em Ver.
   */
  podeEditarInjetaveis?: boolean
  /** Pode anexar e apagar anexo CLÍNICO (exame, laudo…) — prontuário MANAGE. */
  podeAnexarClinico?:    boolean
  /** Anexar o que não é clínico (RG, comprovante…): o cadastro (`clients: MANAGE`). */
  podeAnexarComum?:      boolean
  /** O portal do cliente no plano da rede: sem ele, o anexo não oferece "Enviar à cliente" (F73). */
  portalNoPlano?:        boolean
  /** A49 da 9ª: o pedido de dados (LGPD) feito pelo app, em aberto, e onde responder (null = a quem não responde). */
  pedidoLgpd?:           { pedidoEm: string; prazo: string; aberto: boolean; caminho: string | null } | null
  /** O financeiro do cliente (pagamentos, crédito): `financial` ou quem recebe. */
  veFinanceiro?:         boolean
  /** Os totais da aba Financeiro, do banco (lib/clientes/financeiro-da-ficha.ts). */
  totaisFinanceiros?:    { pago: number; aReceber: number; credito: number | null }
  isNetworkWide:         boolean
  /**
   * A unidade em que o plano NOVO nasce, na ficha da rede (auditoria das
   * regras, 18/11: nunca a de cadastro). Com duas ou mais unidades, a
   * escolhida em "Unidade do plano" (`unidadesDoPlano`); vazia até escolher.
   */
  unidadeDoPlano?:       string
  /** As unidades a escolher para o plano novo — preenchida só quando a ficha pergunta. */
  unidadesDoPlano?:      { id: string; name: string }[]
  /**
   * A ficha da REDE com duas ou mais unidades (D1 e A14 da 8ª simulação; H5:
   * "nada se prende a clients.branch_id"): o que grava por unidade — a venda,
   * o crédito, os pontos, o voucher, a sessão — pergunta a unidade, sem
   * nenhuma escolhida. Era a de cadastro da cliente, ou a primeira em ordem
   * alfabética.
   */
  perguntaAUnidade?:     boolean
  clientHistory:         ClientHistoryEvent[]
  /** Procedimentos que podem entrar num plano de tratamento (sem os de avaliação). */
  planProcedures?:       { id: string; name: string; category: string; price: number; durationMin: number; products?: { productId: string; name: string; unit: string; quantity: number }[] }[]
  /** Insumos disponíveis, para o editor do plano. */
  planProducts?:         { id: string; name: string; unit: string }[]
  /** Pode receber: habilita fechar o plano ali mesmo. */
  podeReceber?:          boolean
  /** PT2: monta o plano de tratamento quem ATENDE na unidade (`montaPlano`), não o Prontuário. */
  podeMontarPlano?:      boolean
  /** Os procedimentos pré-pagos do cliente, com as unidades. */
  prePagos?:             PrePagoDoCliente[]
  /** Pode agendar (agenda: MANAGE): a unidade pré-paga se agenda da ficha, e o "+ Agendar" (A23). */
  podeAgendar?:          boolean
  /** Abre a tela do atendimento (o Atendimento em Ver, UM1): o anexo do atendimento vira link. */
  abreOAtendimento?:     boolean
  /**
   * Editar o cadastro (Clientes em Gerenciar): a aba Dados, as anotações e o
   * arquivar. Quem só vê lê tudo isso e não edita (D5, 2026-11-01: "quem só
   * pode ver só pode ver").
   */
  podeEditarCadastro?:   boolean
  /** A10 da 20ª: quem não edita lê quem completa o cadastro (quemCompletaOCadastro); nulo: edita. */
  quemCompletaOCadastro?: string[] | null
  /** Incluir o prontuário no pacote LGPD da ficha (A21): `medical_records: MANAGE`. */
  podeExportarProntuario?: boolean
  /** Os planos de tratamento (Agenda em Ver, a de `getPlanosDoCliente`); sem eles, o Planejamento é só injetáveis (D6). */
  podeVerPlanos?:        boolean
  /** D12 da 25ª: o "Iniciar" das sessões do pacote e do plano — o Atendimento em Gerenciar. */
  podeIniciarAtendimento?: boolean
  /** Cancelar o pacote, o plano e a unidade pré-paga (F2b, C36): `podeEstornar` — o Financeiro em Gerenciar. */
  podeCancelarPacote?:   boolean
  /** Item 9 da auditoria: o pacote vencido que a rede deixa cancelar (só com a regra ligada). */
  pacoteVencido?:        PacoteVencidoDaFicha | null
  /**
   * A33 da 8ª: quem estorna, devolve e cancela pacote (o Financeiro em
   * Gerenciar), para quem recebe e não desfaz saber a quem pedir. Nulo: quem
   * vê já desfaz (ou não recebe).
   */
  quemDesfaz?:           string[] | null
  /** A7 da 62ª (D5 da 42ª): por venda do pré-pago, quem cancela a sessão — quem alcança a unidade DELA. */
  quemCancelaOPrePago?:  Record<string, string[]> | null
  /** A22 da 10ª: quem remarca o vencimento (o Financeiro em Gerenciar) o faz aqui também. */
  podeRemarcar?:         boolean
  /** A32 da 12ª: o estorno também na ficha (o Financeiro em Gerenciar). */
  podeEstornar?:         boolean
  /** A35 da 12ª: a recepção recebe a parcela em aberto na ficha (Recebimentos). */
  podeReceberParcela?:   boolean
  /** A43 da 8ª: o que ela pagou com crédito na clínica (não é receita: o LTV não conta). */
  pagoComCredito?:       number
  /** Oportunidades ligadas a este cliente — abertas e concluídas. Nulo: a leitura falhou (CRM-03). */
  opportunities?:        ClientOpportunity[] | null
  /** A aba Oportunidades é do CRM (CRM-03, 18/11): sem ele, ou fora do plano, ela some. */
  veOportunidades?:      boolean
  /** Termos e contratos. Nulo = sem os Documentos no plano da rede: a seção não aparece. */
  termos?:               { itens: ItemDeTermo[]; podeDispensar: boolean; soLeitura?: boolean; pelaConversa?: boolean; portalNoPlano?: boolean } | null
  /** A33 da 11ª: o lote que cada atendimento usou (a baixa), por id do atendimento. */
  lotesDosAtendimentos?: Record<string, LoteDoAtendimento[]>
  /** Abre o "Aplicado em" do lote no Estoque (o Estoque e as Clientes). */
  podeAbrirLote?:        boolean
  /** A35 da 11ª: quantos anexos clínicos o cargo não abre (sem o Prontuário) — só o número. */
  anexosClinicosFora?:   number
  /**
   * PR1b: os anexos clínicos (exame, laudo, receita, foto, termo) que quem vê
   * abre — moram na aba Prontuário. A foto ligada a um atendimento do
   * prontuário aparece no registro dele (PR1a); o resto, em "Anexos clínicos".
   */
  anexosClinicos?:       ClientDocumentItem[]
  /** PR2: as anotações e as versões de antes de cada atendimento do prontuário. */
  anotacoesEVersoes?:    AnotacoesEVersoes
  /** PR2a: acrescentar anotação (o Prontuário em Gerenciar; a action confere o alcance). */
  podeAnotar?:           boolean
  /** Os atendimentos concluídos e não pagos desta cliente (D5, 2026-10-27): as comandas abertas dela no PDV (CX3). */
  aReceber?:             ListaAReceber
  /** CX3: a comanda a que o "Receber no PDV" leva (numa unidade ao alcance). */
  comandaParaReceber?:   { comandaId: string | null; unidadeId: string; slug: string } | null
  /** A2 da 25ª: os planos aceitos e ainda não recebidos (fora do "A receber"; a ficha diz). */
  planosNaoRecebidos?:   PlanoNaoRecebido[]
  /** Quem recebe (`podeReceber`: o PDV em Gerenciar, PV-04), a régua do PDV. */
  podeReceberAtendimento?: boolean
}

/** Uma oportunidade na ficha do cliente: só o que a leitura precisa. */
export interface ClientOpportunity {
  id:          string
  funnel_name: string | null
  stage_name:  string | null
  stage_color: string | null
  outcome:     'OPEN' | 'WON' | 'LOST'
  owner_name:  string | null
  /** Valor negociado. Null = ainda sem proposta. */
  value:       number | null
  created_at:  string
}

/**
 * Anotações sobre a pessoa, no topo da ficha.
 *
 * `clients.notes` existia desde sempre e só era gravada no cadastro — depois
 * disso não havia onde ler nem editar. Fica na visão geral porque é o tipo de
 * coisa que se quer ver ANTES de atender ("prefere à tarde", "alérgica a
 * lidocaína"), não escondida numa aba de dados cadastrais.
 *
 * Salva ao sair do campo, e não a cada tecla: é texto corrido, e um salvamento
 * por palavra digitada não serve a ninguém.
 */
/**
 * Os documentos abertos que o CADASTRO trava (A24 da 7ª simulação,
 * 2026-11-05): "Faltam dados: CPF" só aparecia na janela do agendamento e na
 * aba Documentos — a recepção descobria na hora de assinar. O que falta no
 * pagamento do contrato é outra coisa (a recepção o define nos Termos).
 */
export function faltaNoCadastro(itens: ItemDeTermo[]): { titulo: string; faltando: string[] }[] {
  return itens
    .filter(i => i.status === 'INCOMPLETO')
    .map(i => ({ titulo: i.titulo, faltando: i.faltando.filter(f => !f.startsWith('Pagamento ·')).map(f => f.replace(/^Cliente · /, '')) }))
    .filter(i => i.faltando.length > 0)
}

const formatarDiaDaFalta = (iso: string, fuso = 'America/Sao_Paulo') =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso))

/**
 * O que a recepção precisa ver ao abrir a ficha, antes do resto: a menor sem
 * responsável (decisão 2), o documento que o cadastro trava (A24) e as faltas
 * (A25 da 7ª: a falta só aparecia no Histórico). Nada aparece sem o que dizer.
 */
function AvisosDaVisaoGeral({ menor, faltando, faltas, linkDosDados, linkDoHistorico, pedidoLgpd = null, quemCompleta = null }: {
  /** A49 da 9ª: o pedido de dados do app em aberto — e onde se responde. */
  pedidoLgpd?: { pedidoEm: string; prazo: string; aberto: boolean; caminho: string | null } | null
  menor: string | null
  faltando: { titulo: string; faltando: string[] }[]
  faltas: ProfileAppointment[]
  linkDosDados: string
  linkDoHistorico: string
  /** A10 da 20ª: quem não edita os Clientes não ganha o "Completar o cadastro" — lê quem completa. Nulo: edita. */
  quemCompleta?: string[] | null
}) {
  const fuso = useFuso()
  if (!menor && !faltando.length && !faltas.length && !pedidoLgpd) return null
  const ultima = [...faltas].sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))[0]
  const linha: React.CSSProperties = {
    display: 'flex', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap', padding: '10px 14px',
    borderRadius: 'var(--radius-field-token)', fontSize: 'var(--text-sm-sz)', lineHeight: 'var(--leading-snug)',
  }
  const link: React.CSSProperties = { color: 'var(--brand)', fontWeight: 'var(--weight-bold)', textDecoration: 'none' }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {pedidoLgpd && (
        <p data-pedido-lgpd-da-ficha role="note" style={{ ...linha, background: 'var(--info-soft)', color: 'var(--text)', border: '1px solid var(--border)' }}>
          <ShieldCheck size={15} color="var(--info)" style={{ flexShrink: 0, marginTop: 2 }} />
          <span style={{ flex: 1, minWidth: 200 }}>
            Pedido de dados (LGPD) feito pelo app em {formatarDiaDaFalta(pedidoLgpd.pedidoEm, fuso)}: {pedidoLgpd.aberto
              ? `responder até ${pedidoLgpd.prazo} (15 dias do pedido).`
              : 'o pacote já está no app dela.'}
            {/* A17 da 39ª: quem não alcança a aba LGPD não lê que a resposta é lá (CLAUDE.md §14). */}
          </span>
          {pedidoLgpd.caminho && <Link href={pedidoLgpd.caminho} style={link}>Abrir Configurações → LGPD</Link>}
        </p>
      )}
      {menor && (
        <p data-aviso-do-menor role="note" style={{ ...linha, background: 'var(--warning-soft)', color: 'var(--warning)', border: '1px solid var(--warning-border)', fontWeight: 'var(--weight-semibold)' }}>
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} /> <span style={{ flex: 1, minWidth: 200 }}>{menor}</span>
          <Link href={linkDosDados} scroll={false} style={link}>Abrir Dados</Link>
        </p>
      )}
      {faltando.map(f => (
        <p key={f.titulo} data-falta-no-cadastro role="note" style={{ ...linha, background: 'var(--warning-soft)', color: 'var(--warning)', border: '1px solid var(--warning-border)', fontWeight: 'var(--weight-semibold)' }}>
          <FileText size={15} style={{ flexShrink: 0, marginTop: 2 }} />
          <span style={{ flex: 1, minWidth: 200 }}>“{f.titulo}” não pode ser assinado: falta no cadastro {f.faltando.join(', ')}.</span>
          {quemCompleta
            // D3 da 46ª (DD-02): quem não edita LÊ quem completa — à vista, não numa dica.
            ? <span data-quem-completa style={{ fontWeight: 'var(--weight-regular)' }}>{textoDeQuemCompletaOCadastro(quemCompleta)}</span>
            : <Link href={linkDosDados} scroll={false} style={link}>Completar o cadastro</Link>}
        </p>
      ))}
      {ultima && (
        <p data-faltas-da-cliente style={{ ...linha, background: 'var(--surface)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
          <XCircle size={15} color="var(--danger)" style={{ flexShrink: 0, marginTop: 2 }} />
          <span style={{ flex: 1, minWidth: 200 }}>
            {faltas.length === 1 ? 'Não compareceu 1 vez' : `Não compareceu ${faltas.length} vezes`}: a última em {formatarDiaDaFalta(ultima.scheduledAt, ultima.fuso ?? fuso)} ({ultima.procedureName}).
          </span>
          <Link href={linkDoHistorico} scroll={false} style={link}>Ver no Histórico</Link>
        </p>
      )}
    </div>
  )
}

/**
 * A indicação na Visão geral (decisão do Heitor, 2026-11-10): "Indicada por:
 * Ana Clara" e "Indicou: Marina (prêmio dado em 10/11)". Os nomes levam à
 * ficha de cada uma. Sem indicação nenhuma, o cartão não aparece.
 */
function IndicacaoNaVisaoGeral({ indicacao, linkDaFicha, linkDosDados }: {
  indicacao: IndicacaoDaFicha; linkDaFicha: (id: string) => string; linkDosDados: string
}) {
  const { indicadaPor, indicadaPorTexto, indicou } = indicacao
  if (!indicadaPor && !indicadaPorTexto && indicou.length === 0) return null
  const linha: React.CSSProperties = { fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 'var(--leading-snug)' }
  const nome: React.CSSProperties = { color: 'var(--brand)', fontWeight: 'var(--weight-bold)', textDecoration: 'none' }
  return (
    <div className="card" data-indicacao-da-ficha style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <p className="overline" style={{ margin: 0 }}>INDICAÇÃO</p>
      {indicadaPor && (
        <p style={linha}>Indicada por: <Link href={linkDaFicha(indicadaPor.id)} style={nome}>{indicadaPor.nome}</Link></p>
      )}
      {!indicadaPor && indicadaPorTexto && (
        <p style={linha}>
          Indicada por: “{indicadaPorTexto}” <span style={{ color: 'var(--text-muted)' }}>(da planilha, sem ficha ligada — </span>
          <Link href={linkDosDados} style={nome}>ligar na aba Dados</Link><span style={{ color: 'var(--text-muted)' }}>)</span>
        </p>
      )}
      {indicou.length > 0 && (
        <p style={linha}>
          Indicou:{' '}
          {indicou.map((i, n) => (
            <span key={i.id}>
              {n > 0 && ' · '}
              <Link href={linkDaFicha(i.id)} style={nome}>{i.nome}</Link>
              {i.premio && <span style={{ color: 'var(--text-muted)' }}> ({i.premio})</span>}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}

function NotasDoCliente({
  client, slug, podeEditar,
}: { client: ProfileClient; slug: string; /** Clientes em Gerenciar: quem só vê lê as anotações (D5). */ podeEditar: boolean }) {
  const [texto, setTexto] = useState(client.notes ?? '')
  const [estado, setEstado] = useState<'ocioso' | 'salvando' | 'salvo' | 'erro'>('ocioso')
  const salvoRef = useRef(client.notes ?? '')

  async function salvar() {
    if (!podeEditar || texto === salvoRef.current) return
    setEstado('salvando')
    const res = await updateClientContactData(
      client.id,
      {
        document: client.document, phone: client.phone, email: client.email,
        birthDate: client.birthDate, zipCode: client.zipCode, address: client.address,
        addressNumber: client.addressNumber, addressComplement: client.addressComplement,
        neighborhood: client.neighborhood, city: client.city, state: client.state,
        notes: texto,
      },
      slug,
    )
    if (res.error) { setEstado('erro'); return }
    salvoRef.current = texto
    setEstado('salvo')
  }

  return (
    <div className="card" style={{ padding: '14px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <p className="overline" style={{ margin: 0 }}>ANOTAÇÕES</p>
        {estado === 'salvando' && <span style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)' }}>salvando…</span>}
        {estado === 'salvo' && (
          <span style={{ fontSize: 'var(--text-overline)', color: 'var(--success)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <Check size={11} /> salvo
          </span>
        )}
        {estado === 'erro' && (
          <span style={{ fontSize: 'var(--text-overline)', color: 'var(--warning)', fontWeight: 700 }}>não foi possível salvar</span>
        )}
      </div>
      {/* Quem autoriza é o servidor (`assertPermission(ctx, 'clients', 'MANAGE')`
          em `updateClientContactData`), como no resto desta ficha. */}
      {/* A32 da 26ª: quem só lê vê o texto (ou "Sem anotações."), não um campo que convida a escrever. */}
      {!podeEditar ? (
        <p data-anotacoes-so-leitura style={{
          margin: 0, fontSize: 'var(--text-base-sz)', lineHeight: 1.5, whiteSpace: 'pre-wrap',
          color: client.notes?.trim() ? 'var(--text)' : 'var(--text-muted)',
        }}>
          {anotacoesParaLer(client.notes)}
        </p>
      ) : (
      <textarea
        value={texto}
        onChange={e => { setTexto(e.target.value); setEstado('ocioso') }}
        onBlur={salvar}
        rows={2}
        placeholder="Preferências, restrições, combinados… o que ajudar quem for atender."
        style={{
          width: '100%', padding: '9px 12px', borderRadius: 10,
          border: '1px solid var(--border)', background: 'var(--bg-app)',
          fontSize: 'var(--text-base-sz)', fontFamily: 'inherit', color: 'var(--text)',
          resize: 'vertical', lineHeight: 1.5,
        }}
      />
      )}
    </div>
  )
}

// -- Helpers ------------------------------------------------------------------

function getInitials(name: string) {
  return iniciaisDoNome(name)
}

function fmtBRL(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

// -- Sub-components -----------------------------------------------------------

const STATUS_LABEL: Record<string, string> = {
  COMPLETED:   'Concluído',
  SCHEDULED:   'Agendado',
  CONFIRMED:   'Confirmado',
  ARRIVED:     'Check-in',
  IN_PROGRESS: 'Em atendimento',
  CANCELLED:   'Cancelado',
  NO_SHOW:     'Não compareceu',
}

type TabKey = 'visao' | 'historico' | 'oportunidades' | 'planejamento' | 'fichas' | 'financeiro' | 'documentos' | 'dados'
const TABS: { key: TabKey; label: string }[] = [
  { key: 'visao',      label: 'Visão geral' },
  { key: 'historico',  label: 'Histórico' },
  // Separada do histórico de propósito: uma conta o ATENDIMENTO (agendou, veio,
  // pagou) e a outra a NEGOCIAÇÃO (o que foi proposto, ganho, perdido). Ser
  // cliente não encerra a segunda — reativação é negociar com quem já comprou.
  { key: 'oportunidades', label: 'Oportunidades' },
  // O plano de tratamento é do cliente: vários ao longo do tempo, criados
  // aqui ou durante um atendimento.
  { key: 'planejamento', label: 'Planejamento' },
  // A chave fica 'fichas' (os links com ?aba=fichas continuam valendo).
  { key: 'fichas',     label: 'Prontuário' },
  { key: 'financeiro', label: 'Financeiro' },
  { key: 'documentos', label: 'Documentos' },
  { key: 'dados',      label: 'Dados' },
]

type HistoryCfg = {
  dotColor: string
  bgColor:  string
  Icon:     LucideIcon
}
const HISTORY_CONFIG: Record<ClientHistoryEvent['type'], HistoryCfg> = {
  CLIENT_CREATED:        { dotColor: 'var(--brand)', bgColor: 'var(--brand-soft)', Icon: UserPlus },
  APP_ACCOUNT:           { dotColor: 'var(--info)', bgColor: 'var(--info-soft)', Icon: Smartphone },
  APPOINTMENT_SCHEDULED: { dotColor: 'var(--info)', bgColor: 'var(--info-soft)', Icon: CalendarPlus },
  APPOINTMENT_CONFIRMED: { dotColor: 'var(--info)', bgColor: 'var(--info-soft)', Icon: CalendarCheck },
  APPOINTMENT_ARRIVED:   { dotColor: 'var(--success)', bgColor: 'var(--success-soft)', Icon: DoorOpen },
  APPOINTMENT_COMPLETED: { dotColor: 'var(--success)', bgColor: 'var(--success-soft)', Icon: CheckCircle2 },
  APPOINTMENT_CANCELLED: { dotColor: 'var(--text-faint)', bgColor: 'var(--bg-app)', Icon: XCircle },
  APPOINTMENT_NO_SHOW:   { dotColor: 'var(--danger)', bgColor: 'var(--danger-soft)', Icon: AlertCircle },
  APPOINTMENT_RESCHEDULED: { dotColor: 'var(--info)', bgColor: 'var(--info-soft)', Icon: CalendarClock },
  PAYMENT:               { dotColor: 'var(--success)', bgColor: 'var(--success-soft)', Icon: CreditCard },
  PLAN_PROPOSED:         { dotColor: 'var(--cat-4)', bgColor: 'var(--cat-4-soft)', Icon: ClipboardList },
  PLAN_ACCEPTED:         { dotColor: 'var(--brand)', bgColor: 'var(--brand-soft)', Icon: ClipboardCheck },
  PLAN_CANCELLED:        { dotColor: 'var(--text-faint)', bgColor: 'var(--bg-app)', Icon: XCircle },
  PACKAGE_PURCHASED:     { dotColor: 'var(--info)', bgColor: 'var(--info-soft)', Icon: Package },
  PACKAGE_CANCELLED:     { dotColor: 'var(--text-faint)', bgColor: 'var(--bg-app)', Icon: XCircle },
  CONSENT_SIGNED:        { dotColor: 'var(--success)', bgColor: 'var(--success-soft)', Icon: FileCheck },
  APPOINTMENT_RATED:     { dotColor: 'var(--brand)', bgColor: 'var(--brand-soft)', Icon: Star },
  CLIENT_UNIFIED:        { dotColor: 'var(--info)', bgColor: 'var(--info-soft)', Icon: UserPlus },
}

// "Hoje"/"Ontem" e a hora no relógio da unidade (F64, D3), não no do aparelho.
function fmtHistoryDate(dateStr: string, fuso: string): string {
  const rel = diaRelativo(dateStr, fuso)
  if (rel === 'hoje')  return `Hoje, ${formatarNoFuso(dateStr, 'HH:mm', fuso)}`
  if (rel === 'ontem') return `Ontem, ${formatarNoFuso(dateStr, 'HH:mm', fuso)}`
  return formatarNoFuso(dateStr, "dd 'de' MMM 'de' yyyy", fuso)
}

function HistoryEventRow({ ev, isLast, unidade = null }: {
  ev: ClientHistoryEvent; isLast: boolean
  /** D13 da 32ª (AG-51): a unidade do agendamento do evento, na rede de duas ou mais (`unidadeNaFicha`). */
  unidade?: string | null
}) {
  const fuso = useFuso()
  const cfg = HISTORY_CONFIG[ev.type]
  const relogioDoEvento = relogioDaLinhaDoTempo(ev.date, ev.fuso, fuso)

  const content = (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: '14px 0' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, width: 32 }}>
        <div style={{
          width: 32, height: 32, borderRadius: '50%', background: cfg.bgColor,
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <cfg.Icon size={15} color={cfg.dotColor} />
        </div>
        {!isLast && (
          <div style={{ width: 1, flex: 1, minHeight: 10, background: 'var(--border)', marginTop: 4 }} />
        )}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{ev.title}</span>
          {ev.amount != null && ev.amount > 0 && (
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--success)', whiteSpace: 'nowrap' }}>
              {fmtBRL(ev.amount)}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
          <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
            {fmtHistoryDate(ev.date, ev.fuso ?? fuso)}
            {/* A1 da 61ª (FU-04): o evento de outra unidade, com a hora à mostra, diz o relógio dela. */}
            {relogioDoEvento && ` (${relogioDoEvento})`}
          </span>
          {ev.autor && (
            <>
              <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--hairline)' }}>·</span>
              <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>por {ev.autor}</span>
            </>
          )}
          {ev.subtitle && (
            <>
              <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--hairline)' }}>·</span>
              <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>{ev.subtitle}</span>
            </>
          )}
          {unidade && (
            <>
              <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--hairline)' }}>·</span>
              <span data-unidade-do-agendamento style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>{unidade}</span>
            </>
          )}
        </div>
      </div>
    </div>
  )

  const rowStyle: React.CSSProperties = {
    display: 'block', textDecoration: 'none', color: 'inherit',
    padding: '0 20px',
    borderBottom: isLast ? 'none' : '1px solid var(--hairline)',
  }

  if (ev.link) {
    return (
      <a
        href={ev.link} style={rowStyle} data-evento={ev.type}
        onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-app)')}
        onMouseLeave={e => (e.currentTarget.style.background = '')}
      >
        {content}
      </a>
    )
  }
  return <div style={rowStyle} data-evento={ev.type}>{content}</div>
}

// -- Dados sub-component -------------------------------------------------------

function applyDocMask(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 11)
  return d
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4')
}

function DadosTab({ client, slug, podeEditar }: {
  client: ProfileClient; slug: string
  /** Clientes em Gerenciar. Sem isso, os campos só se leem (D5, 2026-11-01). */
  podeEditar: boolean
}) {
  const router = useRouter()

  // Nome e genero ficavam de fora: a unica tela que os editava era o modo de
  // edicao do ClientForm, que nenhuma pagina montava. Corrigir um nome
  // digitado errado no cadastro nao tinha caminho nenhum no sistema.
  const [nome,       setNome]       = useState(client.name ?? '')
  const [gender,     setGender]     = useState(client.gender ?? '')
  // O "Documento" tem tipo (D-11): CPF (com a máscara e a busca de repetido) ou passaporte/RNE.
  const [tipoDoc,    setTipoDoc]    = useState<string>(client.documentoTipo ?? 'CPF')
  const [cpf,        setCpf]        = useState(client.documentoTipo ? (client.documentoNumero ?? '') : client.document ? applyDocMask(client.document) : '')
  const [phone,      setPhone]      = useState(maskPhone(client.phone ?? ''))
  const [email,      setEmail]      = useState(client.email ?? '')
  const [birthDate,  setBirthDate]  = useState(client.birthDate ? client.birthDate.slice(0, 10) : '')
  // O endereço: o mesmo componente do Novo cliente (A29 da 22ª = A39 da 23ª).
  const [endereco,   setEndereco]   = useState<EnderecoNaTela>({
    cep: client.zipCode ? mascaraDoCep(client.zipCode) : '', logradouro: client.address ?? '',
    numero: client.addressNumber ?? '', complemento: client.addressComplement ?? '',
    bairro: client.neighborhood ?? '', cidade: client.city ?? '', uf: client.state ?? '',
  })
  // A menor de idade: o responsável legal (decisão 2 do Heitor, 2026-11-05).
  const [responsavel, setResponsavel] = useState(client.responsavel ? {
    nome: client.responsavel.nome, cpf: client.responsavel.cpf ? applyDocMask(client.responsavel.cpf) : '',
    parentesco: client.responsavel.parentesco ?? '', telefone: client.responsavel.telefone ?? '',
  } : RESPONSAVEL_VAZIO)
  const menor = ehMenorDeIdade(birthDate)

  // "Indicada por" (decisão do Heitor, 2026-11-10): só vai ao salvar se mudou.
  const [indicadaPor, setIndicadaPor] = useState<FichaQueIndicou | null>(client.indicacao?.indicadaPor ?? null)
  const [mudouIndicacao, setMudouIndicacao] = useState(false)

  const [selectedTags, setSelectedTags] = useState<string[]>(client.tags ?? [])
  // As tags da rede (Configurações → Tags) — e as que o cliente já tem fora
  // dela (importadas, arquivadas), que antes ficavam gravadas e invisíveis.
  const vocabulario = useTagsDaRede()

  const [cpfStatus,  setCpfStatus]  = useState<'idle' | 'checking' | 'ok' | 'self' | 'dup'>('idle')
  const [cpfDupName, setCpfDupName] = useState('')
  const [saving,     setSaving]     = useState(false)
  const [saveError,  setSaveError]  = useState<string | null>(null)
  const [saved,      setSaved]      = useState(false)
  const cpfTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function handleCpfChange(v: string) {
    if (tipoDoc !== 'CPF') {
      setCpf(v.toUpperCase())
      setCpfStatus('idle')
      setSaved(false)
      return
    }
    const masked = applyDocMask(v)
    setCpf(masked)
    setCpfStatus('idle')
    setSaved(false)
    const digits = masked.replace(/\D/g, '')
    if (digits.length < 11) return
    if (cpfTimer.current) clearTimeout(cpfTimer.current)
    cpfTimer.current = setTimeout(async () => {
      setCpfStatus('checking')
      const res = await lookupClientByCpf(masked, client.id)
      if (!res.found)       setCpfStatus('ok')
      else if (res.isSelf)  setCpfStatus('self')
      else { setCpfStatus('dup'); setCpfDupName(res.name ?? '') }
    }, 500)
  }

  async function handleSave() {
    if (cpfStatus === 'dup') return
    if (nome.trim().length < 2) { setSaveError('Informe o nome do cliente.'); return }
    setSaving(true)
    setSaveError(null)
    const result = await updateClientContactData(
      client.id,
      { name: nome, gender, document: cpf, documentType: tipoDoc, phone, email, birthDate, zipCode: endereco.cep, address: endereco.logradouro, addressNumber: endereco.numero, addressComplement: endereco.complemento, neighborhood: endereco.bairro, city: endereco.cidade, state: endereco.uf, tags: selectedTags,
        ...(menor ? { responsavel } : {}),
        ...(mudouIndicacao ? { indicadaPor: indicadaPor?.id ?? null } : {}) },
      slug,
    )
    setSaving(false)
    if (result.error) { setSaveError(result.error); return }
    setSaved(true)
    router.refresh()
  }

  const fieldStyle: React.CSSProperties = {
    width: '100%', padding: '9px 12px', borderRadius: 10,
    border: '1px solid var(--border)', fontSize: 'var(--text-base-sz)',
    fontFamily: 'inherit', color: 'var(--text)',
    background: 'var(--bg-app)', boxSizing: 'border-box' as const,
    outline: 'none',
  }
  const labelStyle: React.CSSProperties = { fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 5, display: 'block', letterSpacing: '0.04em' }

  return (
    <div className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* Quem só vê lê o cadastro: os campos ficam travados pelo fieldset, e
          não há "Salvar" nem "Dar acesso ao app" — era um 500 mudo (D5). */}
      {!podeEditar && (
        // O "por que" mora na dica (2026-11-16); à vista, o estado.
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 'var(--leading-snug)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>Só leitura</span>
          <Dica rotulo="Por que o cadastro não se edita">
            <span data-cadastro-so-leitura>{client.isActive
              ? 'Seu cargo só consulta o cadastro: editar pede Clientes em Gerenciar.'
              // D4 da 67ª (LG-15): a arquivada abre só para leitura.
              : 'A ficha está arquivada: reative em "Mais ações" para editar.'}</span>
          </Dica>
        </p>
      )}
      <fieldset disabled={!podeEditar} style={{ display: 'contents' }}>

      {/* Nome e genero */}
      <div className="form-2col">
        <div>
          <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>Nome *</p>
          <input type="text" value={nome} onChange={e => setNome(e.target.value)} style={fieldStyle} />
        </div>
        <div>
          <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>Gênero</p>
          <select value={gender} onChange={e => setGender(e.target.value)} style={fieldStyle}>
            <option value="">Não informado</option>
            <option value="F">Feminino</option>
            <option value="M">Masculino</option>
            <option value="O">Outro</option>
          </select>
        </div>
      </div>

      {/* Documento: CPF, passaporte ou RNE (D-11) */}
      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>Documento</p>
        <div style={{ display: 'flex', gap: 8 }}>
        <select
          aria-label="Tipo do documento"
          value={tipoDoc}
          onChange={e => { setTipoDoc(e.target.value); setCpf(''); setCpfStatus('idle'); setSaved(false) }}
          style={{ ...fieldStyle, width: 'auto', flex: '0 0 auto' }}
        >
          {TIPOS_DE_DOCUMENTO.map(t => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
        </select>
        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
          <input
            type="text"
            aria-label="Número do documento"
            inputMode={tipoDoc === 'CPF' ? 'numeric' : 'text'}
            placeholder={tipoDoc === 'CPF' ? '000.000.000-00' : tipoDoc === 'RNE' ? 'V123456-7' : 'AB123456'}
            value={cpf}
            onChange={e => handleCpfChange(e.target.value)}
            style={{ ...fieldStyle, paddingRight: 36 }}
          />
          {cpfStatus === 'checking' && (
            <Loader2 size={14} style={{ position: 'absolute', right: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)', animation: 'spin 1s linear infinite' }} />
          )}
          {cpfStatus === 'ok' && (
            <CheckCircle2 size={14} style={{ position: 'absolute', right: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--success)' }} />
          )}
        </div>
        </div>
        {cpfStatus === 'dup' && (
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600, marginTop: 5 }}>
            CPF já cadastrado para <strong>{cpfDupName}</strong>.
          </p>
        )}
        {/* A34 da 10ª: dizia "CPF já vinculado a este cliente." em verde, e parecia erro. */}
        {cpfStatus === 'self' && (
          <p data-cpf-da-ficha style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 5 }}>É o CPF já salvo nesta ficha.</p>
        )}
      </div>

      {/* Contato */}
      <div className="form-2col">
        <div>
          <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>Telefone</p>
          <input
            type="tel"
            placeholder="(00) 00000-0000"
            value={phone}
            onChange={e => { setPhone(e.target.value); setSaved(false) }}
            style={fieldStyle}
          />
        </div>
        <div>
          <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>Data de nascimento</p>
          <input
            type="date"
            value={birthDate}
            onChange={e => { setBirthDate(e.target.value); setSaved(false) }}
            style={fieldStyle}
          />
        </div>
      </div>

      {/* A menor de idade: o responsável legal (decisão 2 do Heitor). Some quando a data diz 18 ou mais. */}
      <ResponsavelLegal nascimento={birthDate} valor={responsavel} aoMudar={v => { setResponsavel(v); setSaved(false) }} />

      {/* E-mail */}
      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>E-mail</p>
        <input
          type="email"
          placeholder="email@exemplo.com"
          value={email}
          onChange={e => { setEmail(e.target.value); setSaved(false) }}
          style={fieldStyle}
        />
      </div>

      {/* Endereço */}
      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>Endereço</p>

        <CamposDeEndereco valor={endereco} onChange={e => { setEndereco(e); setSaved(false) }}
          estiloDoCampo={fieldStyle} estiloDoRotulo={labelStyle} />
      </div>

      {/* Tags */}
      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>Tags</p>
        {/* D10 da 28ª: quem só vê lê as tags DA CLIENTE, como selo — os chips de toda a rede pareciam postos nela. */}
        {!podeEditar ? (
          <div data-tags-da-ficha-so-leitura style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {selectedTags.length > 0
              ? selectedTags.map(tag => <TagBadge key={tag} label={tag} />)
              : <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Nenhuma tag</span>}
          </div>
        ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {opcoesDeTag(vocabulario ?? [], selectedTags).map(tag => {
            const active = temTag(selectedTags, tag)
            return (
              <button
                key={tag}
                type="button"
                className={active ? 'chip-filtro is-ativo' : 'chip-filtro'}
                aria-pressed={active}
                onClick={() => {
                  setSelectedTags(prev => alternarTag(prev, tag))
                  setSaved(false)
                }}
              >
                {tag}
              </button>
            )
          })}
        </div>
        )}
      </div>


      {/* "Indicada por" (decisão do Heitor, 2026-11-10): a ficha de quem indicou — é por ela que o prêmio por indicação chega. */}
      <div>
        <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>Indicada por</p>
        <div style={{ maxWidth: 420 }}>
          <CampoIndicadaPor nome="_indicada_por_da_ficha" inicial={indicadaPor} excetoId={client.id} desabilitado={!podeEditar}
            aoMudar={f => { setIndicadaPor(f); setMudouIndicacao(true); setSaved(false) }} />
        </div>
        {!indicadaPor && client.indicacao?.indicadaPorTexto && (
          <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 6 }}>
            A planilha dizia “{client.indicacao.indicadaPorTexto}”, sem ficha com esse nome: escolha a ficha de quem indicou para ligar.
          </p>
        )}
      </div>

      </fieldset>

      {/* Sempre montado: o aviso do acesso criado fica depois do refresh (a ficha passa a ter acesso). */}
      {podeEditar && <AcessoAoApp
        temAcesso={!!client.temAcesso}
        email={client.email ?? ''}
        clientId={client.id}
        documento={documentoDoAcesso({ document: client.document, documento_tipo: client.documentoTipo, documento_numero: client.documentoNumero })}
      />}

      {saveError && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600 }}>{saveError}</p>}

      {podeEditar && <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        {/* D4 da 39ª: no celular, o "Salvar dados" fica preso no rodapé (`.acao-presa`, design.md). */}
        <div className="acao-presa">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || cpfStatus === 'dup'}
            className="btn-primary"
            style={{ minWidth: 120, justifyContent: 'center' }}
          >
            {saving   ? <><Loader2 size={13} className="animate-spin" /> Salvando…</> :
             saved    ? <><Check size={13} /> Salvo</>                                  :
                        'Salvar dados'}
          </button>
        </div>
      </div>}
    </div>
  )
}

/**
 * A ficha sem login no app (a cliente de balcão, 2026-10-21): o acesso se dá
 * aqui, com o e-mail e o CPF já SALVOS na ficha.
 *
 * Fica montado depois de dar o acesso: o refresh traz a ficha COM acesso, e
 * desmontar levava junto o aviso de login e senha antes de alguém o ler.
 */
function AcessoAoApp({ temAcesso, email, clientId, documento }: {
  /** A ficha já tem login: nada a oferecer — só o aviso do que acabou de ser criado. */
  temAcesso: boolean
  email: string
  clientId: string
  /**
   * O documento SALVO que vira a senha inicial: o CPF, ou sem ele o
   * passaporte/RNE (decisão 1 do Heitor, 2026-11-05 — era "sem CPF, sem acesso
   * por enquanto"). Nulo: sem documento, sem acesso.
   */
  documento: { tipo: 'CPF' | 'PASSAPORTE' | 'RNE'; numero: string } | null
}) {
  const pronto = !!email && !!documento
  const senha = documento?.tipo === 'RNE' ? 'o número do RNE' : documento?.tipo === 'PASSAPORTE' ? 'o número do passaporte' : 'o CPF'
  const router = useRouter()
  const [dando, setDando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [feito, setFeito] = useState<{ titulo: string; descricao: string } | null>(null)

  async function dar() {
    setErro(null)
    setDando(true)
    const r = await darAcessoAoApp(clientId)
    setDando(false)
    if ('error' in r) { setErro(r.error); return }
    // Na conta que ela já tinha (outra rede), a senha é a dela, não o documento (J-22); o documento recusado vai pelo e-mail (24/11).
    setFeito(avisoDoAcessoCriado({ contaLigada: r.contaLigada, email, documento, emailParaCriarSenha: r.emailParaCriarSenha }))
    router.refresh()
  }

  if (temAcesso && !feito) return null

  return (
    <div style={{
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10,
      background: 'var(--bg-app)', border: '1px solid var(--hairline)', borderRadius: 10, padding: '10px 12px',
    }}>
      <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', lineHeight: 1.5, maxWidth: 460 }}>
        {feito
          ? <><strong style={{ color: 'var(--text)' }}>{feito.titulo}.</strong> {feito.descricao}</>
          : pronto
            // O "como fica o login" mora na dica (2026-11-16); à vista, o estado e o botão.
            ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>Esta cliente ainda não tem acesso ao app.</span>
                <Dica rotulo="Sobre o acesso ao app">O login é o e-mail, e a senha inicial, {senha}.</Dica>
              </span>
            : 'Esta cliente ainda não tem acesso ao app. Para dar, salve o e-mail e um documento dela (CPF, passaporte ou RNE).'}
      </p>
      {!feito && (
        <button type="button" className="btn-secondary" disabled={!pronto || dando} onClick={dar}>
          {dando ? 'Criando…' : 'Dar acesso ao app'}
        </button>
      )}
      {erro && <p role="alert" style={{ width: '100%', fontSize: 'var(--text-xs-sz)', color: 'var(--danger)', fontWeight: 600 }}>{erro}</p>}
    </div>
  )
}

// -- Financeiro sub-component --------------------------------------------------

function GrantCreditForm({
  clientId, branchId, slug, onClose, unidades = [],
}: {
  clientId: string; branchId: string; slug: string; onClose: () => void
  /**
   * Unidades para escolher. So vem preenchida quando o cliente e da REDE (sem
   * unidade propria): antes a tela usava a primeira unidade em ordem alfabetica,
   * e o credito — que e dinheiro no caixa da unidade — ia parar na errada.
   */
  unidades?: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(grantInternalCredit, null)
  // A chave do envio (D10): o duplo clique concede uma vez só (o formulário some ao conceder).
  const envio = useEnvioUnico()

  // Concedido, fecha e recarrega — num efeito: chamar onClose DURANTE a
  // renderização muda o estado do pai no meio dela (o aviso do React; sobra
  // da F39, o mesmo conserto do CancelModal, 59cbee98).
  const concedido = state !== null && !state?.error && !pending
  useEffect(() => {
    if (concedido) { onClose(); router.refresh() }
  }, [concedido, onClose, router])
  if (concedido) return null
  const conceder = (fd: FormData) => { fd.set('_envio', envio.chave()); action(fd) }

  return (
    <form
      action={conceder} onSubmit={enviarSemLimpar(conceder)}
      style={{
        padding: '14px 20px',
        background: 'var(--brand-soft)',
        borderBottom: '1px solid var(--brand-soft-border)',
        display: 'flex', flexDirection: 'column', gap: 10,
      }}
    >
      <input type="hidden" name="client_id" value={clientId} />
      <input type="hidden" name="slug"      value={slug} />
      {unidades.length === 0 && <input type="hidden" name="branch_id" value={branchId} />}

      {unidades.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label className="field-label" htmlFor="credito-unidade">Unidade do crédito *</label>
          <select id="credito-unidade" name="branch_id" required className="field" style={{ background: 'var(--surface)' }} defaultValue="">
            <option value="" disabled>Selecione a unidade…</option>
            {unidades.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
      )}

      <div className="form-2col">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label className="field-label" htmlFor="credito-valor">Valor (R$) *</label>
          <input
            id="credito-valor"
            type="number" name="amount" required min="0.01" step="0.01"
            placeholder="0,00"
            className="field"
            style={{ background: 'var(--surface)' }}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label className="field-label" htmlFor="credito-motivo">Motivo *</label>
          <input
            id="credito-motivo"
            type="text" name="description" required
            placeholder="Ex.: valor pago a mais, que fica para a próxima"
            className="field"
            style={{ background: 'var(--surface)' }}
          />
        </div>
      </div>

      {state?.error && (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>{state.error}</p>
      )}

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" onClick={onClose} className="btn-secondary" style={{ fontSize: 'var(--text-sm-sz)' }}>
          Cancelar
        </button>
        <button type="submit" disabled={pending} className="btn-primary" style={{ fontSize: 'var(--text-sm-sz)', gap: 6, minWidth: 130, justifyContent: 'center' }}>
          {pending ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
          {pending ? 'Concedendo…' : 'Conceder crédito'}
        </button>
      </div>
    </form>
  )
}

function FinanceiroTab({
  transactions,
  internalCredits,
  canGrantCredit,
  clientId,
  branchId,
  slug,
  unidadesParaCredito = [],
  totais,
  quemDesfaz = null,
  pagoComCredito = 0,
  podeRemarcar = false,
  podeEstornar = false,
  podeReceberParcela = false,
}: {
  transactions:    ProfileTransaction[]
  internalCredits: ProfileInternalCredit[]
  canGrantCredit:  boolean
  clientId:        string
  branchId:        string
  slug:            string
  /** Preenchida so quando o cliente nao tem unidade propria. */
  unidadesParaCredito?: { id: string; name: string }[]
  /**
   * Os totais vêm do banco (metrics_financeiro_do_cliente): a aba somava na
   * tela as últimas 50 linhas. `credito` nulo = sem o financeiro (D6).
   */
  totais:          { pago: number; aReceber: number; credito: number | null }
  /** A33 da 8ª: a quem pedir o estorno, a devolução e o cancelamento do pacote. */
  quemDesfaz?:     string[] | null
  /** A43 da 8ª: o pago com crédito na clínica (fora do "Total pago"). */
  pagoComCredito?: number
  /** A22 da 10ª: "Remarcar vencimento" também na parcela da ficha. */
  podeRemarcar?:   boolean
  /** A32 da 12ª: "Estornar" na linha paga. */
  podeEstornar?:   boolean
  /** A35 da 12ª: "Receber" na parcela em aberto. */
  podeReceberParcela?: boolean
}) {
  const fuso = useFuso()
  const [showGrantForm, setShowGrantForm] = useState(false)

  const totalPago      = totais.pago
  const totalPendente  = totais.aReceber
  const creditoTotal   = totais.credito

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

      {/* KPIs */}
      {/* CI-04 (D14 da 41ª): o pago com crédito interno à vista, ao lado do Total pago (não entra nele). */}
      <div className={pagoComCredito > 0 && creditoTotal != null ? 'kpi-grid' : 'rg-3'} style={{ gap: 8 }}>
        {[
          { chave: 'pago', label: 'TOTAL PAGO',       value: fmtBRL(totalPago),     accent: false },
          ...(pagoComCredito > 0 ? [{ chave: 'pago-com-credito', label: 'PAGO COM CRÉDITO INTERNO', value: fmtBRL(pagoComCredito), accent: false }] : []),
          { chave: 'a-receber', label: 'A RECEBER',        value: fmtBRL(totalPendente),  accent: totalPendente > 0 },
          ...(creditoTotal == null ? [] : [{ chave: 'credito', label: 'CRÉDITO INTERNO',  value: fmtBRL(creditoTotal),   accent: creditoTotal > 0 }]),
        ].map(k => (
          <div key={k.label} data-total={k.chave} className="card" style={{ padding: '14px 18px' }}>
            <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.06em', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              {k.label}
              {/* O que fica fora do "Total pago" mora na dica (2026-11-16 — era um parágrafo fixo). */}
              {k.chave === 'pago' && pagoComCredito > 0 && (
                <Dica rotulo="Sobre o total pago">
                  <span data-pago-com-credito>
                    {fmtBRL(pagoComCredito)} foram pagos com crédito interno e não entram no “Total pago”: {textoDaOrigemDoCredito(internalCredits)}.
                  </span>
                </Dica>
              )}
            </p>
            <p style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em', color: k.accent ? 'var(--brand)' : 'var(--text)' }}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* Transações */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', flex: 1, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>Transações</span>
            {/* O que a lista mostra e a quem pedir o estorno moram na dica (2026-11-16 — eram parágrafos fixos).
                A33 da 8ª: quem não tem o Financeiro em Gerenciar não vê Estornar, Devolver nem Cancelar pacote — a dica diz a quem pedir. */}
            {quemDesfaz && (
              <Dica rotulo="Sobre as transações">
                <span data-quem-desfaz style={{ display: 'block' }}>
                  Estornar um pagamento, devolver uma venda de produto ou cancelar um pacote é de quem tem o Financeiro em Gerenciar
                  {quemDesfaz.length > 0 ? `: ${quemDesfaz.join(', ')}.` : ' (ninguém na equipe tem hoje: veja em Configurações → Cargos).'}
                </span>
              </Dica>
            )}
          </h3>
          {transactions.length > 0 && (
            <span style={{ fontSize: 'var(--text-overline)', fontWeight: 700, padding: '2px 7px', borderRadius: 10, background: 'var(--brand-soft)', color: 'var(--brand)' }}>
              {transactions.length}
            </span>
          )}
        </div>

        {transactions.length === 0 ? (
          <div style={{ padding: '36px 20px', textAlign: 'center' }}>
            <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>Nenhuma transação registrada.</p>
          </div>
        ) : (
          <div className="table-wrap">
          {/* D7 da 10ª: no celular, cada lançamento vira um cartão (cards-mobile) —
              a tabela de 5 colunas rolava de lado e escondia o valor e o "Vencida em". */}
          <table className="cards-mobile" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--hairline)' }}>
                {['Data', 'Descrição', 'Forma', 'Valor', 'Status'].map(h => (
                  <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {transactions.map((t, i) => {
                const isLast = i === transactions.length - 1
                // Item 17 do escopo de 18/11: a vencida e não paga em destaque (o fundo de alerta).
                const vencidaEmDestaque = !!t.vencida && !!t.dueDate && !t.isPaid && !t.estornada

                return (
                  <tr key={t.id} {...(t.concluidoSemPagamento ? { 'data-concluido-sem-pagamento': '' } : { 'data-lancamento': t.id, 'data-transacao-da-ficha': '' })}
                    data-vencida-da-ficha={vencidaEmDestaque ? '' : undefined}
                    style={{ borderBottom: isLast ? 'none' : '1px solid var(--hairline)', background: vencidaEmDestaque ? 'var(--danger-soft)' : undefined }}>
                    <td data-label="Data" style={{ padding: '12px 16px', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {/* A4 da 36ª (princípio 3): o em aberto sem data diz que não tem, e não a criação. */}
                      {/* A15 da 44ª: o atendimento concluído sem pagamento, no dia do atendimento. */}
                      {!t.concluidoSemPagamento && emAbertoSemVencimento({ pago: t.isPaid, vencimento: t.dueDate, estornado: t.estornada })
                        ? SEM_VENCIMENTO
                        : !t.isPaid && t.dueDate
                        // O vencimento é a âncora do meio-dia de Brasília: o dia dele se lê por essa régua (formatarNoFuso, o fuso padrão).
                        ? `Vence ${formatarNoFuso(t.dueDate, 'dd/MM/yyyy')}`
                        // D4 da 28ª: o pago, no dia em que o dinheiro entrou (RE-01, princípio 5) — a mesma data da ordem.
                        : formatarNoFuso(isoDaLinha(t), 'dd/MM/yyyy', fuso)
                      }
                    </td>
                    <td data-label="" style={{ padding: '12px 16px', maxWidth: 240 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {t.isCheckout && (
                          <Receipt size={12} style={{ color: 'var(--brand)', flexShrink: 0 }} />
                        )}
                        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t.procedureName ?? t.description}
                        </p>
                      </div>
                      {/* A12 da 44ª (CR-11): a remarcação do vencimento, o mesmo texto do A receber. */}
                      <VencimentoRemarcado historico={t.vencimentosAnteriores} />
                    </td>
                    <td data-label="Forma" data-par style={{ padding: '12px 16px' }}>
                      {t.formas ? (
                        <span data-formas-da-parcela style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'normal' }}>
                          {t.formas.texto}
                        </span>
                      ) : (t.forma !== undefined ? t.forma : t.paymentMethod && rotuloDaForma(t.paymentMethod, t.cartaoVezes)) ? (
                        <span data-forma-do-lancamento style={{
                          fontSize: 'var(--text-overline)', fontWeight: 700, padding: '3px 8px', borderRadius: 10,
                          background: 'var(--bg-app)', color: 'var(--text-muted)',
                          whiteSpace: 'nowrap',
                        }}>
                          {t.forma !== undefined ? t.forma : rotuloDaForma(t.paymentMethod, t.cartaoVezes)}
                        </span>
                      ) : null}
                      {/* A40: por que a venda de produto não deu pontos (como a janela "Vender"). */}
                      {t.semPontos && (
                        <span data-sem-pontos style={{ display: 'block', marginTop: 4, fontSize: 'var(--text-overline)', color: 'var(--text-muted)' }}>
                          Venda de produto não pontua
                        </span>
                      )}
                      {t.pagoComFidelidade && (
                        <span data-pago-com-fidelidade style={{ display: 'block', marginTop: 4, fontSize: 'var(--text-overline)', color: 'var(--text-muted)' }}>
                          {t.pagoComFidelidade}
                        </span>
                      )}
                    </td>
                    <td data-label="Valor" data-par style={{
                      padding: '12px 16px', fontSize: 'var(--text-base-sz)', fontWeight: 800, whiteSpace: 'nowrap',
                      color: t.saida ? 'var(--danger)' : t.estornada ? 'var(--text-faint)' : 'var(--text)',
                      textDecoration: t.estornada ? 'line-through' : undefined,
                    }}>
                      {/* O estorno é dinheiro que saiu: com o sinal (D6, 2026-10-28). */}
                      {/* A5 da 66ª: o estornado em parte, pelo valor de antes; a linha do estorno é a que tira. */}
                      {t.saida ? `− ${fmtBRL(t.amount)}` : fmtBRL(t.valorNaLista ?? t.amount)}
                      {t.estornoParcial && (
                        <span data-estorno-parcial-do-lancamento style={{ display: 'block', marginTop: 2, fontSize: 'var(--text-overline)', fontWeight: 'var(--weight-semibold)', color: 'var(--text-muted)', whiteSpace: 'normal' }}>
                          {t.estornoParcial}
                        </span>
                      )}
                      {/* D3 da 67ª (VD-10): o desconto e o motivo embaixo do valor, como no Financeiro. */}
                      {t.desconto && (
                        <span data-desconto-do-lancamento style={{ display: 'block', marginTop: 2, fontSize: 'var(--text-overline)', fontWeight: 'var(--weight-semibold)', color: 'var(--text-muted)', whiteSpace: 'normal' }}>
                          {t.desconto}
                        </span>
                      )}
                    </td>
                    <td data-label="Status" style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {/* D13 da 9ª: a vencida não é "Pendente", igual à que vai vencer. */}
                        {vencidaEmDestaque ? (
                          <SituacaoDoEmAberto vencida vencimento={t.dueDate} diasVencida={t.diasVencida ?? null} />
                        ) : (
                          <span className={t.estornada || t.estorno ? 'chip chip-muted' : t.isPaid ? 'chip chip-success' : 'chip chip-muted'} style={{ fontSize: 'var(--text-overline)' }}>
                            {/* A7 da 46ª: o que caiu sem pagamento (a parcela do plano ou do pacote cancelado) não foi estornado. */}
                            {t.estornada ? (t.isPaid ? 'Estornado' : 'Cancelada') : t.estorno ? 'Estorno' : t.isPaid ? 'Pago' : t.concluidoSemPagamento ? 'Comanda aberta' : 'Pendente'}
                          </span>
                        )}
                        {/* A22 da 10ª: a parcela em aberto se remarca aqui também (era sem ação na ficha). */}
                        {podeRemarcar && !t.isPaid && !t.estornada && !t.estorno && !t.saida && !t.concluidoSemPagamento && (
                          <RemarcarVencimento lancamento={{ id: t.id, descricao: t.description, valor: t.amount, vencimento: t.dueDate }} />
                        )}
                        {/* A32 e A35 da 12ª: estornar e receber sem sair da ficha (no celular, era a página de 20 mil px). */}
                        {/* Limite da 21ª: a parcela em várias formas — o estorno e o recibo de cada forma. */}
                        {t.formas && t.formas.itens.map(f => (
                          <span key={f.id} data-forma-da-parcela={f.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 'var(--text-overline)', fontWeight: 600, color: 'var(--text-muted)' }}>{f.rotulo}</span>
                            <AcoesDoLancamentoDaFicha slug={slug} podeEstornar={podeEstornar} podeReceber={false} forma={f.rotulo}
                              lancamento={{ id: f.id, descricao: t.description, valor: f.valor, pago: true, metodo: f.metodo,
                                vendaDeProduto: t.vendaDeProduto, vendaDeCredito: t.vendaDeCredito, doAtendimento: t.doAtendimento }} />
                            {(
                              <a href={`/api/recibos/${f.id}`} target="_blank" rel="noopener" title="Recibo (PDF): imprimir ou baixar" aria-label={`Recibo (${f.rotulo})`}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none' }}>
                                <FileText size={12} aria-hidden /> Recibo
                              </a>
                            )}
                          </span>
                        ))}
                        {!t.formas && !t.concluidoSemPagamento && <AcoesDoLancamentoDaFicha slug={slug} podeEstornar={podeEstornar} podeReceber={podeReceberParcela}
                          lancamento={{ id: t.id, descricao: t.description, valor: t.amount, pago: t.isPaid, estornada: t.estornada, estorno: t.estorno, saida: t.saida,
                            metodo: t.paymentMethod, vendaDeProduto: t.vendaDeProduto, vendaDeCredito: t.vendaDeCredito, doAtendimento: t.doAtendimento,
                            adiantada: t.adiantada ?? null }} />}
                        {/* r2-ven-13: o recibo do pago (PDF), onde a recepção procura. */}
                        {!t.formas && t.isPaid && !t.estornada && !t.estorno && !t.saida && (
                          <a href={`/api/recibos/${t.id}`} target="_blank" rel="noopener" title="Recibo (PDF): imprimir ou baixar"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none' }}>
                            <FileText size={12} aria-hidden /> Recibo
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* Crédito interno — é da cliente, não de um atendimento (D6). */}
      {creditoTotal != null && <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 20px', borderBottom: (showGrantForm || internalCredits.length > 0) ? '1px solid var(--border)' : 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
          <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', flex: 1 }}>Crédito interno</h3>
          <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: creditoTotal > 0 ? 'var(--brand)' : 'var(--text-faint)', marginRight: 8 }}>
            {fmtBRL(creditoTotal)}
          </span>
          {canGrantCredit && (
            <button
              type="button"
              onClick={() => setShowGrantForm(v => !v)}
              className={showGrantForm ? 'btn-ghost' : 'btn-primary'}
              style={{ fontSize: 'var(--text-sm-sz)', gap: 5 }}
            >
              {showGrantForm ? <><X size={12} /> Cancelar</> : <><Plus size={12} /> Conceder crédito</>}
            </button>
          )}
        </div>

        {showGrantForm && (
          <GrantCreditForm
            clientId={clientId}
            branchId={branchId}
            slug={slug}
            unidades={unidadesParaCredito}
            onClose={() => setShowGrantForm(false)}
          />
        )}

        {internalCredits.length === 0 && !showGrantForm ? (
          <div style={{ padding: '28px 20px', textAlign: 'center' }}>
            <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
              {canGrantCredit ? 'Nenhum crédito concedido ainda.' : 'Sem crédito disponível.'}
            </p>
          </div>
        ) : (
          internalCredits.map((c, i) => (
            <div
              key={c.id}
              style={{
                display: 'flex', alignItems: 'center', padding: '12px 20px',
                borderBottom: i < internalCredits.length - 1 ? '1px solid var(--hairline)' : 'none',
                gap: 14,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 600, color: 'var(--text)' }}>{c.description}</p>
                <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 2 }}>
                  {/* CI-04 (D14 da 41ª): de onde veio — o concedido diz que não teve dinheiro. */}
                  {[rotuloDaOrigemDoCredito(c), formatarNoFuso(c.createdAt, "dd/MM/yyyy", fuso)].filter(Boolean).join(' · ')}
                </p>
              </div>
              {/* Desde 2026-09-27 o USO do crédito entra negativo (o gatilho
                  desconta quando ele paga algo): cada linha mostra o seu sinal. */}
              <span style={{
                fontSize: 'var(--text-base-sz)', fontWeight: 800, flexShrink: 0,
                color: c.amount < 0 ? 'var(--text-muted)' : 'var(--success)',
              }}>
                {c.amount < 0 ? `−${fmtBRL(-c.amount)}` : `+${fmtBRL(c.amount)}`}
              </span>
            </div>
          ))
        )}
      </div>}
    </div>
  )
}

// -- Main component ------------------------------------------------------------

/**
 * D4 da 67ª (crm-inbox LG-15): a ficha arquivada abre só para leitura. O que a
 * ficha pode gravar passa por `fichaArquivadaSoParaLer` antes de chegar à tela.
 */
export function ClientProfile(props: ClientProfileProps) {
  return <FichaDaCliente {...fichaArquivadaSoParaLer(props)} />
}

function FichaDaCliente({
  soProntuario = false, client, branchId, stats, upcomingAppointments, recentAppointments, allAppointments = [],
  fidelidade, activePackage, outrosPacotes = [],
  transactions, internalCredits, documents, recordForms = [], lotesDosAtendimentos = {}, podeAbrirLote = false, anexosClinicosFora = 0, anexosClinicos = [], anotacoesEVersoes = { anotacoes: {}, versoes: {} }, anotacoesDosPlanos = [], podeAnotar = false, pedidoLgpd = null, podeVerProntuario = false, planejamentosQueAbrem = [], acessosAoProntuario = null, generalAnamnesis = null, podeEditarFichaDeSaude = false, fichaDeSaudeAtual = null, alergias = null, canGrantCredit, branches, currentBranchId, slug, canManageProcedures, podeAnexarClinico = false, podeAnexarComum = false, portalNoPlano = false, veFinanceiro = false, isNetworkWide, unidadeDoPlano, unidadesDoPlano = [], perguntaAUnidade = false, clientHistory, opportunities = [], veOportunidades = true,
  planProcedures = [], planProducts = [], podeReceber = false, podeMontarPlano = false, podeEditarInjetaveis = false, termos = null,
  prePagos = [], podeAgendar = false, abreOAtendimento = false, podeCancelarPacote = false, pacoteVencido = null, quemDesfaz = null, quemCancelaOPrePago = null, pagoComCredito = 0, podeRemarcar = false, podeEstornar = false, podeReceberParcela = false, podeEditarCadastro = false, quemCompletaOCadastro: quemCompleta = null, podeExportarProntuario = false, podeVerPlanos = false, podeIniciarAtendimento = false,
  aReceber = { itens: [], total: { n: 0, valor: 0 } }, comandaParaReceber = null, planosNaoRecebidos = [], podeReceberAtendimento = false,
  totaisFinanceiros = { pago: 0, aReceber: 0, credito: null },
}: ClientProfileProps) {
  const router   = useRouter()
  const pathname = usePathname()
  const fuso     = useFuso()
  const fusoDaTela = fuso
  // D13 da 32ª (AG-51; a cliente é da rede): na linha do tempo, o evento de um
  // agendamento diz em qual unidade foi, na rede de duas ou mais unidades.
  const unidadeDoAgendamento = new Map([...allAppointments, ...upcomingAppointments, ...recentAppointments].map(a => [a.id, a.branchId ?? null]))
  const unidadeDoEvento = (ev: ClientHistoryEvent) => ev.agendamentoId ? unidadeNaFicha(unidadeDoAgendamento.get(ev.agendamentoId), branches) : null
  /*
   * `slug` é a unidade DO CLIENTE, não o portal: serve às actions e ao que só
   * existe na unidade. Para onde navegar quem decide é `lib/rotas`, pelo
   * caminho atual — mandar quem veio de /admin para `/<unidade>/…` trocava o
   * portal da rede pelo de uma unidade sem ninguém ter pedido.
   */
  const params = useSearchParams()

  // Cancelar o pacote em andamento (F2b): a janela da conta.
  const [cancelandoPacote, setCancelandoPacote] = useState(false)
  // D17 da 28ª: cada pacote em andamento é um cartão; o aberto (a ficha de tratamento, o cancelar) é o da vez.
  const pacotesNaFicha = activePackage ? [activePackage, ...outrosPacotes] : []
  const [pacoteAbertoId, setPacoteAbertoId] = useState<string | null>(null)
  const pacoteAberto = pacotesNaFicha.find(p => p.id === pacoteAbertoId) ?? activePackage
  const cancelaPacote = (p: ProfilePackage | null) => podeCancelarPacote && !!p && !p.planId
  const cancelaPlano = (p: ProfilePackage | null) => podeCancelarPacote && !!p?.planId && p.planStatus === 'ACCEPTED'
  // D5 da 42ª (DP-08): a quem pedir o cancelamento é quem alcança a unidade DO cartão.
  const quemCancelaDoCartao = (p: ProfilePackage) => (p.quemCancela !== undefined ? p.quemCancela : quemDesfaz)
  // D12 da 39ª (CLAUDE.md §14, "a tela esconde"): o cartão do PLANO abre a
  // ficha de tratamento, que é do Atendimento em Ver (getTreatmentPlanDetails;
  // PL-01). Sem ele, o cartão mostra o andamento e não abre nem diz que abre.
  const abreOTratamento = (p: ProfilePackage) => !p.planId || podeVerPlanos
  // Item 9: o pacote vencido, quando a rede o cancela.
  const [cancelandoVencido, setCancelandoVencido] = useState(false)
  const pacoteCancelavel = cancelaPacote(pacoteAberto)
  // Cancelar o plano FECHADO (D4 da 9ª; decisão 2 do Heitor: "usa a mesma coisa
  // do pacote"): a mesma janela e a mesma permissão — o Financeiro em Gerenciar.
  const planoCancelavel = cancelaPlano(pacoteAberto)

  // Menu do cabeçalho: desativar e reativar o cliente.
  // `?acao=reativar` (a busca universal acha a arquivada, A19): a ficha abre
  // com o menu e o "Reativar cliente" à vista.
  const [menuAberto,      setMenuAberto]      = useState(() => params.get('acao') === 'reativar' && !client.isActive)
  const [exportandoLgpd,  setExportandoLgpd]  = useState(false)
  const [alterandoStatus, setAlterandoStatus] = useState(false)
  const [erroStatus,      setErroStatus]      = useState<string | null>(null)

  async function alternarStatus() {
    setAlterandoStatus(true); setErroStatus(null)
    const res = await toggleClientStatus(client.id, !client.isActive, slug)
    setAlterandoStatus(false)
    if (res?.error) { setErroStatus(res.error); return }
    setMenuAberto(false)
    router.refresh()
  }
  // Arquivada (J-23): a ficha diz isso, e agendar e vender ficam desligados —
  // o servidor também recusa (CLIENTE_ARQUIVADA).
  const arquivada = !client.isActive
  // O pacote trazido de fora (F35): quem dá o crédito interno (o Financeiro em Gerenciar).
  const podeTrazerPacote = !!canGrantCredit && !arquivada
  const motivoDoArquivo = 'Cliente arquivada: reative em "Mais ações" para agendar ou vender.'
  // Arquivar não cancela o que ela tem marcado: a confirmação diz (A19).
  const agendamentosAoArquivar = avisoDosAgendamentosAoArquivar(upcomingAppointments, undefined, fuso)
  // A16 da 31ª (AG-55; princípio 3): os próximos são de hoje em diante; o de um
  // dia anterior ainda em aberto fica à parte, até a equipe fechá-lo na agenda.
  const proximosDeHoje = upcomingAppointments.filter(a => !a.emAbertoDeAntes)
  const emAbertoDeAntes = upcomingAppointments.filter(a => a.emAbertoDeAntes)

  // O `?acao=reativar` sai da URL (recarregar não reabre o menu). Abre o menu
  // quando o pedido CHEGA, não só ao montar: com a ficha dela já aberta, o
  // "Reativar" da busca só trocava a URL (A2 da 40ª; AO-06).
  const acaoDaUrl = params.get('acao')
  const [acaoVista, setAcaoVista] = useState(acaoDaUrl)
  if (acaoDaUrl !== acaoVista) {
    setAcaoVista(acaoDaUrl)
    if (acaoDaUrl === 'reativar' && !client.isActive) setMenuAberto(true)
  }
  const aoPedirReativar = useEffectEvent(() => {
    const q = new URLSearchParams(params.toString())
    q.delete('acao')
    const resto = q.toString()
    router.replace(resto ? `${pathname}?${resto}` : pathname, { scroll: false })
  })
  useEffect(() => { if (acaoDaUrl === 'reativar') aoPedirReativar() }, [acaoDaUrl])

  // O prontuário aparece para quem pode vê-lo, mesmo antes do primeiro
  // atendimento (a anamnese já está lá): a dona não achava a aba (2026-10-20).
  // O Planejamento é dos planos (Agenda) e dos injetáveis (prontuário): sem
  // nenhum dos dois, a aba ficava em "Carregando planos…" para sempre (D6).
  // UM4: a ficha de saúde se responde aqui com o Prontuário em Gerenciar (D2 da 27ª).
  const fichaDeSaudeParaEditar = podeEditarFichaDeSaude && fichaDeSaudeAtual ? fichaDeSaudeAtual : null
  // Só o prontuário (o Prontuário sem o Clientes): a aba Prontuário, e só ela.
  const visibleTabs = soProntuario ? TABS.filter(t => t.key === 'fichas') : TABS.filter(t => (t.key !== 'fichas' || podeVerProntuario || recordForms.length > 0) && (t.key !== 'financeiro' || veFinanceiro)
    && (t.key !== 'planejamento' || podeVerPlanos || podeVerProntuario) && (t.key !== 'oportunidades' || veOportunidades))

  // PR1a: a foto de um atendimento do prontuário aparece no registro dele; a
  // que não tem registro aqui (o atendimento ainda aberto) fica nos anexos.
  // O em andamento sem nada salvo ainda é "sem registro" (PR1b): a foto fica
  // só nos anexos, e o cartão dele só oferece o "Anexar foto" (D5 da 54ª).
  const registrosNoProntuario = new Set(recordForms.filter(r => !r.emAndamento || r.temRegistro).map(r => r.appointmentId))
  const ehFotoDeRegistro = (d: ClientDocumentItem) => d.category === 'foto_clinica' && !!d.appointmentId && registrosNoProntuario.has(d.appointmentId)
  const fotosDoRegistro = (appointmentId: string): FotoDoAtendimento[] => anexosClinicos
    .filter(d => ehFotoDeRegistro(d) && d.appointmentId === appointmentId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(d => ({ id: d.id, name: d.name, fileName: d.fileName, mimeType: d.mimeType, createdAt: d.createdAt, url: d.fileUrl, enviadoEm: d.enviadoEm ?? null, momento: d.momento ?? null }))
  const anexosSemRegistro = anexosClinicos.filter(d => !ehFotoDeRegistro(d))

  /**
   * A aba aberta mora na URL, não em `useState`.
   *
   * Em estado local, o voltar do aparelho saía da ficha inteira em vez de
   * devolver a aba anterior, recarregar jogava de volta na Visão geral e não
   * havia como mandar a alguém "o financeiro deste cliente". Aba que não
   * existe (link velho, cargo sem a ficha) cai na primeira, em vez de deixar
   * a tela sem conteúdo.
   */
  // A8 da 29ª: o nome da aba também a abre (`?aba=prontuario` é o Prontuário).
  const abaPedida = chaveDaAbaPedida(params.get('aba'))
  const tab: TabKey = visibleTabs.some(t => t.key === abaPedida)
    ? (abaPedida as TabKey)
    // Só o prontuário: a ficha abre nele (é a única aba).
    : soProntuario ? 'fichas' : 'visao'
  // A2 da 11ª: a aba que EXISTE mas o cargo não abre (o Prontuário da
  // Comercial pelo `?aba=fichas`) diz isso — caía calada na Visão geral.
  const abaFechada = TABS.find(t => t.key === abaPedida && !visibleTabs.some(v => v.key === t.key)) ?? null
  // A8 da 29ª: a aba que NÃO EXISTE (link velho, digitado) também diz — caía calada.
  const abaInexistente = abaPedida && !TABS.some(t => t.key === abaPedida) ? abaPedida : null

  /** Link de uma aba, preservando o resto da URL e limpando o que era da aba anterior. */
  function linkDaAba(key: TabKey) {
    // `planejamento` e `aberto` descrevem o que está aberto DENTRO da aba de
    // planejamento: levá-los para outra aba deixaria lixo na URL e reabriria o
    // plano errado ao voltar.
    return rotaComParams(pathname, params, { aba: key === 'visao' ? null : key, planejamento: null, aberto: null })
  }

  /**
   * O planejamento retratado numa ficha abre na aba Planejamento → Injetáveis
   * desta mesma ficha (2026-10-29) — só o que existe e quem vê pode abrir.
   */
  function linkDoPlanejamento(mapId: string): string | null {
    if (!planejamentosQueAbrem.includes(mapId)) return null
    return rotaComParams(pathname, params, { aba: 'planejamento', planejamento: 'injetaveis', aberto: mapId })
  }

  const [treatmentModalOpen, setTreatmentModalOpen] = useState(false)

  const initials = getInitials(client.name)
  // Desde quando é cliente: o da planilha importada, senão o cadastro (D6 da 10ª).
  const since    = mesDeClienteDesde(client, fuso) ?? '—'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

      {/* Volta para a lista. Só no celular, onde a lista saiu de cena para o
          perfil ocupar a tela — sem isto não há caminho de volta a não ser o
          botão do navegador. Só o prontuário: a lista de clientes não é dela. */}
      {!soProntuario && (
      <a
        href={rotaClientes(pathname, slug)}
        className="show-mobile"
        style={{
          alignItems: 'center', gap: 5, alignSelf: 'flex-start',
          fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text-muted)',
          textDecoration: 'none', padding: '2px 0',
        }}
      >
        <ChevronLeft size={14} /> Clientes
      </a>
      )}

      {/* Ficha de tratamento */}
      {treatmentModalOpen && pacoteAberto && (
        <TreatmentFileModal
          client={client}
          activePackage={pacoteAberto}
          branches={branches}
          currentBranchId={currentBranchId}
          slug={slug}
          canManageProcedures={canManageProcedures}
          isNetworkWide={isNetworkWide}
          onClose={() => setTreatmentModalOpen(false)}
          onCancelarPacote={pacoteCancelavel ? () => { setTreatmentModalOpen(false); setCancelandoPacote(true) } : undefined}
          onCancelarPlano={planoCancelavel ? () => { setTreatmentModalOpen(false); setCancelandoPacote(true) } : undefined}
          // A6 da 52ª (DP-08): a quem não cancela o plano aceito, quem cancela (os nomes do cartão).
          quemCancelaOPlano={!planoCancelavel && pacoteAberto.planId && pacoteAberto.planStatus === 'ACCEPTED' ? quemCancelaDoCartao(pacoteAberto) ?? [] : undefined}
          podeIniciarAtendimento={podeIniciarAtendimento}
        />
      )}
      {cancelandoPacote && pacoteAberto && (pacoteAberto.planId
        ? <CancelarPlano planId={pacoteAberto.planId} onFechar={() => setCancelandoPacote(false)} />
        : <CancelarPacote clientPackageId={pacoteAberto.id} onFechar={() => setCancelandoPacote(false)} />)}
      {cancelandoVencido && pacoteVencido && (
        <CancelarPacote clientPackageId={pacoteVencido.id} onFechar={() => setCancelandoVencido(false)} />
      )}

      {/* -- Hero card ------------------------------------------------- */}
      <div className="card" style={{ padding: '20px 24px' }}>
        {/* `flexWrap` + `minWidth: 0` no bloco da identidade: sem os dois, o
            e-mail do cliente esticava a coluna, as ações não encolhiam e o
            "+ Agendar" saía 69px para fora da tela do celular. */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          {/* Avatar + name + meta */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0, flex: '1 1 220px' }}>
            <div style={{
              width: 56, height: 56, borderRadius: 'var(--radius-squircle)', flexShrink: 0,
              background: 'var(--brand)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 20, fontWeight: 800, color: 'var(--on-brand)',
            }}>
              {initials}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: 'var(--text-name)', fontWeight: 800, letterSpacing: 'var(--tracking-tight)', color: 'var(--text)' }}>
                  {client.name}
                </h1>
                {arquivada && (
                  <TagBadge label="Arquivada" size="xs" style={{ bg: 'var(--warning-soft)', color: 'var(--warning)' }} />
                )}
                {client.temAcesso && (
                  <TagBadge label="Tem acesso ao app" size="xs" style={{ bg: 'var(--success-soft)', color: 'var(--success)' }} />
                )}
                {/* A menor de idade (decisão 2 do Heitor, 2026-11-05). */}
                {ehMenorDeIdade(client.birthDate) && <span data-menor className="chip chip-brand">Menor de idade</span>}
                {/* A tag é da rede e mostra o nome que ela deu (CLAUDE.md §1, Tags):
                    o "VIP" ganhava um "Ouro", um nível que ninguém criou. */}
                {client.tags.map(tag => <TagBadge key={tag} label={tag} size="xs" />)}
              </div>
              {/* A4 da 31ª: "Tem acesso ao app" e o acesso ainda espera a pessoa — a ficha diz. */}
              {client.temAcesso && client.acessoPendente && (
                <p data-acesso-pendente style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.45 }}>
                  {client.acessoPendente}
                </p>
              )}
              {/* Só o prontuário: o nome, e nada do cadastro. */}
              {!soProntuario && (
              <div style={{ display: 'flex', gap: 14, marginTop: 5, flexWrap: 'wrap' }}>
                {client.phone && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                    <Phone size={11} style={{ color: 'var(--text-faint)' }} />
                    {maskPhone(client.phone)}
                  </span>
                )}
                {client.email && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', minWidth: 0 }}>
                    <Mail size={11} style={{ color: 'var(--text-faint)', flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{client.email}</span>
                  </span>
                )}
                <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                  <Calendar size={11} style={{ color: 'var(--text-faint)' }} />
                  Cliente desde {since}
                </span>
                {ehMenorDeIdade(client.birthDate) && client.responsavel && (
                  <span data-responsavel-da-ficha style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                    {linhaDoResponsavel(client.responsavel)}
                  </span>
                )}
              </div>
              )}
            </div>
          </div>

          {/* Actions. O "Vender" saiu da ficha (PDV7, a revisão do Heitor de
              2026-11-13: "O vender da ficha sai… só vende pelo PDV"). */}
          <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
            {/* Sem a Agenda em Gerenciar, "+ Agendar" levava à tela de bloqueio (A23). */}
            {podeAgendar && (
            <button
              type="button"
              // Já com este cliente escolhido no modal (era a agenda vazia).
              onClick={() => router.push(`${rotaAgenda(pathname, slug)}?novo=1&cliente=${client.id}`)}
              className="btn-primary"
              disabled={arquivada}
              title={arquivada ? motivoDoArquivo : undefined}
            >
              + Agendar
            </button>
            )}
            {/* O "..." existia sem fazer nada. Desativar cliente era uma action
                sem porta:  nao tinha um unico chamador. Arquivar e reativar são
                do cadastro: só com Clientes em Gerenciar. */}
            {podeEditarCadastro && (
            <div style={{ position: 'relative' }}>
              <button type="button" className="btn-ghost" style={{ padding: '8px 10px' }} aria-label="Mais ações"
                onClick={() => setMenuAberto(v => !v)}>
                <MoreHorizontal size={16} />
              </button>
              {menuAberto && (
                <>
                  <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setMenuAberto(false)} />
                  <div className="card" style={{
                    position: 'absolute', right: 0, top: '100%', marginTop: 6, zIndex: 41,
                    minWidth: 230, padding: 6, boxShadow: 'var(--shadow-popover)',
                  }}>
                    {/* Arquivar pede confirmação (J-23): era um clique só. O que arquivar/reativar
                        faz mora na dica ao lado (2026-11-16 — era um parágrafo fixo no fim do menu). */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 2, paddingRight: 6 }}>
                    {client.isActive ? (
                      <BotaoComConfirmacao
                        acao={() => toggleClientStatus(client.id, false, slug)}
                        aoFeito={() => setMenuAberto(false)}
                        titulo="Arquivar cliente?"
                        explicacao={<>
                          <strong style={{ color: 'var(--text)' }}>{client.name}</strong> sai das listas, e não se agenda nem se vende para ela até reativar. O histórico e o prontuário ficam.
                          {agendamentosAoArquivar && (
                            <span style={{
                              display: 'block', marginTop: 10, padding: '8px 10px', borderRadius: 'var(--radius-field-token)',
                              background: 'var(--warning-soft)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)',
                            }}>
                              {agendamentosAoArquivar}
                            </span>
                          )}
                        </>}
                        rotuloConfirmar="Arquivar"
                        title="Arquivar cliente"
                        className=""
                        style={{
                          width: '100%', textAlign: 'left', padding: '9px 12px', borderRadius: 8,
                          background: 'none', border: 'none', cursor: 'pointer',
                          fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--warning)',
                          display: 'flex', alignItems: 'center', gap: 8,
                        }}
                      >
                        <XCircle size={14} /> Arquivar cliente
                      </BotaoComConfirmacao>
                    ) : (
                      <button type="button" disabled={alterandoStatus}
                        onClick={alternarStatus}
                        style={{
                          width: '100%', textAlign: 'left', padding: '9px 12px', borderRadius: 8,
                          background: 'none', border: 'none', cursor: 'pointer',
                          fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--success)',
                          display: 'flex', alignItems: 'center', gap: 8,
                        }}>
                        <CheckCircle2 size={14} /> Reativar cliente
                      </button>
                    )}
                      <span style={{ color: 'var(--text-faint)' }}>
                        <Dica rotulo={client.isActive ? 'Sobre arquivar a cliente' : 'Sobre reativar a cliente'} largura={230}>
                          {client.isActive
                            ? 'Some das listas e deixa de contar como cliente nova. O histórico e o prontuário ficam.'
                            : 'Volta a aparecer nas listas, e dá para agendar e vender de novo.'}
                        </Dica>
                      </span>
                    </div>
                    {/* A LGPD também pela equipe (A21): a cliente que pede no balcão ou não tem o app. */}
                    <button type="button" onClick={() => { setMenuAberto(false); setExportandoLgpd(true) }}
                      style={{
                        width: '100%', textAlign: 'left', padding: '9px 12px', borderRadius: 8,
                        background: 'none', border: 'none', cursor: 'pointer',
                        fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)',
                        display: 'flex', alignItems: 'center', gap: 8,
                      }}>
                      <FileDown size={14} /> Exportar dados (LGPD)
                    </button>
                    {erroStatus && (
                      <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--danger)', fontWeight: 600, padding: '0 12px 8px' }}>{erroStatus}</p>
                    )}
                  </div>
                </>
              )}
            </div>
            )}
          </div>
        </div>
      </div>

      {exportandoLgpd && (
        <ExportarLgpdDaFicha clientId={client.id} podeIncluirProntuario={podeExportarProntuario} onFechar={() => setExportandoLgpd(false)} />
      )}

      {/* -- KPI row --------------------------------------------------- */}
      {/* Só o prontuário: nada do financeiro (nem os números do topo, nem as comandas). */}
      {!soProntuario && (<>
      <div className="kpi-grid" style={{ gap: 8 }}>
        {[
          { label: 'SESSÕES',          value: String(stats.totalSessions) },
          { label: 'PAGO NO SISTEMA — LTV',  value: fmtBRL(stats.totalInvested), sobre: 'Sobre o pago no sistema',
            // A43 da 8ª: "R$ 0" ao lado do preço médio de R$ 450, sem dizer que ela pagou com crédito.
            // A41 da 9ª: de onde veio o crédito — o concedido nunca teve dinheiro.
            nota: [
              pagoComCredito > 0 ? `+ ${fmtBRL(pagoComCredito)} pagos com crédito interno: não contam aqui (${textoDaOrigemDoCredito(internalCredits)}).` : null,
              // A29 da 10ª: logo depois da venda do vale, o LTV subia sem nota — o crédito comprado conta na compra.
              internalCredits.some(c => c.comprado && c.amount > 0)
                ? 'Inclui o crédito interno comprado: o dinheiro conta aqui no dia da compra, e usar o crédito depois não conta de novo.'
                : null,
            ].filter(Boolean).join(' ') || undefined },
          // A56: ao lado do que ela PAGOU (de tudo), o valor médio dos
          // atendimentos cobrados — outra conta, outro nome, e a dica diz qual.
          // Os nomes de hoje: o Heitor, 28/11, "Troca os nomes (a proposta)".
          { label: 'VALOR MÉDIO DO ATENDIMENTO', value: stats.mediaPorAtendimento == null ? '—' : fmtBRL(stats.mediaPorAtendimento), dica: DEFINICOES.valorMedioDoAtendimento,
            // A39 da 9ª: a conta na tela (só no tooltip, não parecia com o investido ao lado).
            explica: stats.mediaPorAtendimento != null && stats.atendimentosCobrados
              ? `${fmtBRL(stats.receitaServico ?? 0)} ÷ ${stats.atendimentosCobrados} ${stats.atendimentosCobrados === 1 ? 'atendimento cobrado' : 'atendimentos cobrados'} (o preço de cada um, pago ou não) — não é o pago no sistema ÷ as sessões.`
              : undefined },
          ...(fidelidade ? [{ label: 'PONTOS', value: fidelidade.saldo.toLocaleString('pt-BR') }] : []),
        ].map((k: { label: string; value: string; dica?: { rotulo: string; texto: string }; sobre?: string; nota?: string; explica?: string }) => (
          <div key={k.label} className="card" style={{ padding: '14px 18px' }}>
            <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-faint)', letterSpacing: '0.06em', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              {k.label}
              {/* A nota e a conta moram na dica (2026-11-16 — eram parágrafos fixos embaixo do número). */}
              {(k.dica || k.nota || k.explica) && (
                <Dica rotulo={k.dica?.rotulo ?? k.sobre ?? `Sobre ${k.label.toLowerCase()}`}>
                  {k.dica && <span style={{ display: 'block' }}>{k.dica.texto}</span>}
                  {k.explica && <span data-preco-medio-explica style={{ display: 'block', marginTop: k.dica ? 6 : 0 }}>{k.explica}</span>}
                  {k.nota && <span data-pago-com-credito style={{ display: 'block', marginTop: k.dica || k.explica ? 6 : 0 }}>{k.nota}</span>}
                </Dica>
              )}
            </p>
            <p style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* O atendido e ainda não pago é comanda aberta do PDV (CX3): sem lista
          à parte — o resumo e o caminho para a comanda. */}
      <ComandasAbertasDaFicha total={aReceber.total} receber={comandaParaReceber} podeReceber={podeReceberAtendimento} planos={planosNaoRecebidos} />
      </>)}

      {/* A alergia em destaque, em toda aba, a quem vê o prontuário (A30 da 15ª: só o texto dela). */}
      <AlertaDeAlergia alergias={alergias ?? alergiasDaAnamnese(generalAnamnesis)} />

      {/* -- Tabs ------------------------------------------------------ */}
      {/* São ABAS (tablist/tab, a escolhida marcada) — A17 da 5ª simulação: a
          aba "Oportunidades" e o "Oportunidades" do menu lateral (o quadro
          geral) eram dois links com o mesmo nome, e quem procura pelo nome (o
          leitor de tela, o robô) caía no quadro. Continuam links: a aba mora
          na URL. */}
      {abaFechada && (
        <p data-aba-sem-acesso={abaFechada.key} role="status"
          style={{ margin: '0 0 10px', padding: '8px 12px', borderRadius: 'var(--radius-field)', background: 'var(--warning-soft)', color: 'var(--text)', fontSize: 'var(--text-sm-sz)' }}>
          {avisoDaAbaFechada(abaFechada, tab)}
        </p>
      )}
      {abaInexistente && (
        <p data-aba-inexistente role="status"
          style={{ margin: '0 0 10px', padding: '8px 12px', borderRadius: 'var(--radius-field)', background: 'var(--warning-soft)', color: 'var(--text)', fontSize: 'var(--text-sm-sz)' }}>
          {avisoDaAbaQueNaoExiste(abaInexistente, tab)}
        </p>
      )}
      <div className="tabs-bar" role="tablist" aria-label="Abas da ficha" style={{ gap: 0 }}>
        {visibleTabs.map(t => (
          <Link
            key={t.key}
            href={linkDaAba(t.key)}
            role="tab"
            aria-selected={tab === t.key}
            // A barra rola na horizontal e a aba clicada some se a página pular
            // para o topo junto — o conteúdo troca logo abaixo dela.
            scroll={false}
            style={{
              padding: '10px 18px',
              fontSize: 'var(--text-base-sz)', fontWeight: 700, whiteSpace: 'nowrap',
              textDecoration: 'none',
              color:       tab === t.key ? 'var(--brand)' : 'var(--text-muted)',
              borderBottom: tab === t.key ? '2px solid var(--brand)' : '2px solid transparent',
              marginBottom: -1, transition: 'color 0.1s',
            }}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {/* -- Tab: Visão geral ------------------------------------------ */}
      {tab === 'visao' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <AvisosDaVisaoGeral
          menor={avisoDoMenor({ nascimento: client.birthDate, responsavel: client.responsavel ?? null })}
          faltando={faltaNoCadastro(termos?.itens ?? [])}
          faltas={allAppointments.filter(a => a.status === 'NO_SHOW')}
          linkDosDados={linkDaAba('dados')}
          linkDoHistorico={linkDaAba('historico')}
          pedidoLgpd={pedidoLgpd}
          quemCompleta={podeEditarCadastro ? null : quemCompleta ?? []}
        />
        <NotasDoCliente client={client} slug={slug} podeEditar={podeEditarCadastro && !arquivada} />
        {client.indicacao && (
          <IndicacaoNaVisaoGeral indicacao={client.indicacao} linkDaFicha={id => rotaCliente(pathname, slug, id)} linkDosDados={linkDaAba('dados')} />
        )}
        <ProcedimentosPagos vendas={prePagos} podeCancelar={podeCancelarPacote} quemCancela={quemDesfaz} quemCancelaPorVenda={quemCancelaOPrePago ?? undefined} podeAgendar={podeAgendar && !arquivada}
          branches={branches} currentBranchId={currentBranchId ?? ''} />
        {/* Item 9 da auditoria: o pacote vencido, quando a rede o cancela (Configurações → Geral). */}
        {pacoteVencido && podeCancelarPacote && (
          <div className="card" data-pacote-vencido style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', flex: '1 1 260px', minWidth: 0 }}>
              <strong>{pacoteVencido.nome}</strong> venceu em {pacoteVencido.venceuEm}, com {pacoteVencido.restantes === 1 ? '1 sessão que sobrou' : `${pacoteVencido.restantes} sessões que sobraram`}.
              {/* A24 da 29ª (princípio 7): o que é, e o que se pode fazer. */}
              {' '}<Dica rotulo="Sobre o pacote vencido">
                {SOBRE_O_PACOTE_VENCIDO}
              </Dica>
            </p>
            <button type="button" className="btn-ghost" onClick={() => setCancelandoVencido(true)}>Cancelar pacote</button>
          </div>
        )}
        <div className="rg-3" style={{ gap: 12, alignItems: 'start' }}>

          {/* 1. Tratamento em andamento */}
          {activePackage ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {pacotesNaFicha.map(pacote => {
              const fuso = pacote.fuso ?? fusoDaTela
              // A2 da 47ª: o pacote de antes diz UM número ("5 de 8 restantes").
              const deAntes = pacote.deFora ? contagemDoPacoteDeFora({
                total: pacote.totalSessions, usadas: pacote.usedSessions, usadasAntes: pacote.usadasAntes ?? 0, agendadas: pacote.scheduledSessions ?? 0,
              }) : null
              return (
              <div key={pacote.id} data-pacote-da-ficha={pacote.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }} {...(pacote.deFora ? { 'data-pacote-de-fora': '' } : {})}>
                <div {...(abreOTratamento(pacote) ? { role: 'button' } : {})} onClick={abreOTratamento(pacote) ? () => { setPacoteAbertoId(pacote.id); setTreatmentModalOpen(true) } : undefined} style={{
                  borderRadius: 'var(--radius-card)',
                  background: 'var(--gradient-brand)',
                  padding: '20px 24px', color: 'var(--on-brand)', cursor: abreOTratamento(pacote) ? 'pointer' : 'default',
                }}>
                  <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, letterSpacing: '0.08em', opacity: 0.75, marginBottom: 6 }}>
                    {pacote.deFora ? 'PACOTE DE ANTES' : 'TRATAMENTO EM ANDAMENTO'}
                  </p>
                  <p style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, marginBottom: 4 }}>
                    {pacote.deFora ? pacote.procedureName : pacote.name}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
                    <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.25)' }}>
                      <div style={{
                        height: '100%', borderRadius: 3, background: 'var(--surface)',
                        width: `${Math.round((pacote.usedSessions / pacote.totalSessions) * 100)}%`,
                        transition: 'width 0.3s',
                      }} />
                    </div>
                    <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, opacity: 0.95, flexShrink: 0 }}>
                      {pacote.deFora ? deAntes!.restantes : `${pacote.usedSessions} / ${pacote.totalSessions} sessões`}
                    </p>
                  </div>
                  {deAntes?.detalhe && (
                    // A57: as usadas antes do sistema aparecem como tal (não somem).
                    <p style={{ fontSize: 'var(--text-2xs)', opacity: 0.9, marginTop: 6, fontWeight: 700 }}>
                      {deAntes.detalhe}
                    </p>
                  )}
                  {!pacote.deFora && pacote.totalSessions - pacote.usedSessions > 0 && (
                    <p style={{ fontSize: 'var(--text-2xs)', opacity: 0.7, marginTop: 6 }}>
                      {textoDasRestantes(pacote.totalSessions - pacote.usedSessions, pacote.scheduledSessions ?? 0)}
                    </p>
                  )}
                  {/* A1 da 37ª (PA-07, PA-11): a parte de cada sessão e a validade, como o pré-pago mostra. */}
                  {(pacote.partes || pacote.venceEm) && (
                    <p data-partes-do-pacote style={{ fontSize: 'var(--text-2xs)', opacity: 0.85, marginTop: 6, fontWeight: 600 }}>
                      {[pacote.partes, pacote.venceEm ? `vale até ${formatDia(dayKeyTZ(new Date(pacote.venceEm), fuso))}` : null].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {/* A18 da 9ª: nada dizia que o cartão abre — e é por ele que se agendam as sessões. */}
                  {abreOTratamento(pacote) && (
                  <p data-tratamento-que-abre style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-xs-sz)', fontWeight: 700, marginTop: 10 }}>
                    {/* D12 da 48ª: só promete agendar a quem agenda (a Agenda em Gerenciar, ficha ativa). */}
                    {!podeAgendar || arquivada ? 'Abrir para ver as sessões' : pacote.sessoesPresas ? 'Abrir para ver as sessões' : 'Abrir para ver e agendar as sessões'} <ChevronRight size={14} aria-hidden="true" />
                  </p>
                  )}
                </div>
                {/* A41 da 11ª: o pacote segue liberando; a ficha diz o que falta pagar dele. */}
                {pacote.emAberto && <AvisoDoPacoteEmAberto valor={pacote.emAberto.valor} parcelas={pacote.emAberto.parcelas} clienteId={client.id} unidadeId={pacote.emAberto.unidadeId} slug={slug} liberaAsSessoes={pacote.emAberto.liberaAsSessoes ?? true} />}
                {pacote.deFora && pacote.semValorDeReferencia && (
                  <p data-pacote-sem-valor style={{ fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 600, lineHeight: 1.45 }}>
                    Sem valor de referência: as sessões deste pacote não entram na receita dos atendimentos, e a comissão de execução em percentual é R$ 0 (a de R$ fixo por sessão é paga).
                  </p>
                )}
                {/* A33 da 8ª: quem recebe e não cancela sabe a quem pedir. */}
                {!cancelaPacote(pacote) && !cancelaPlano(pacote) && (quemCancelaDoCartao(pacote)?.length ?? 0) > 0
                  && (!pacote.planId || pacote.planStatus === 'ACCEPTED') && (
                  <p data-quem-cancela-o-pacote style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>
                    Cancelar o {pacote.planId ? 'plano' : 'pacote'} é de quem tem o Financeiro em Gerenciar: {quemCancelaDoCartao(pacote)!.join(', ')}.
                  </p>
                )}
                {/* Cancelar o pacote (F2b) e o plano (D4 da 9ª): fora do cartão, que já é o botão da ficha de tratamento. */}
                {(cancelaPacote(pacote) || cancelaPlano(pacote)) && (
                  <button type="button" className="btn-ghost" onClick={() => { setPacoteAbertoId(pacote.id); setCancelandoPacote(true) }}
                    style={{ alignSelf: 'flex-start' }}>
                    {cancelaPlano(pacote) ? 'Cancelar plano' : 'Cancelar pacote'}
                  </button>
                )}
              </div>
              )
            })}
            {podeTrazerPacote && (
              <TrazerPacoteDeFora clientId={client.id} procedimentos={planProcedures} unidades={branches} unidadeAtual={currentBranchId ?? ''} />
            )}
            </div>
          ) : (
            <div className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6, minHeight: 90 }}>
              <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-faint)' }}>TRATAMENTO EM ANDAMENTO</p>
              <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>Nenhum pacote ativo.</p>
              {/* A migração (F35): o pacote que ela já tinha antes do sistema. */}
              {podeTrazerPacote && (
                <TrazerPacoteDeFora clientId={client.id} procedimentos={planProcedures} unidades={branches} unidadeAtual={currentBranchId ?? ''} />
              )}
            </div>
          )}

          {/* 2. Próximos agendamentos */}
          {proximosDeHoje.length > 0 ? (
            <div className="card" data-proximos-agendamentos style={{ padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <Clock size={14} style={{ color: 'var(--brand)' }} />
                <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Próximos agendamentos<NotaDoFuso prefixo=" · " /></h3>
                <span style={{ fontSize: 'var(--text-overline)', fontWeight: 700, padding: '2px 7px', borderRadius: 10, background: 'var(--brand-soft)', color: 'var(--brand)', marginLeft: 'auto' }}>
                  {proximosDeHoje.length}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {proximosDeHoje.map((a, i) => (
                  <div key={a.id} style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0',
                    borderBottom: i < proximosDeHoje.length - 1 ? '1px solid var(--hairline)' : 'none',
                  }}>
                    <div style={{
                      width: 36, height: 36, borderRadius: 10, flexShrink: 0,
                      background: 'var(--brand-soft)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Stethoscope size={14} style={{ color: 'var(--brand)' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{a.procedureName}</p>
                      <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', marginTop: 2 }}>
                        {quandoNaFicha(a.scheduledAt, a.fuso, fuso, "EEE, dd MMM · HH:mm")}
                        {a.professionalName !== '—' && ` · ${a.professionalName}`}
                        {/* A15 da 25ª (princípio 7): na rede de duas ou mais, ONDE. */}
                        {unidadeNaFicha(a.branchId, branches) && <span data-unidade-do-agendamento>{` · ${unidadeNaFicha(a.branchId, branches)}`}</span>}
                      </p>
                    </div>
                    <span className={a.status === 'CONFIRMED' ? 'chip chip-success' : 'chip chip-brand'} style={{ fontSize: 'var(--text-overline)' }}>
                      {STATUS_LABEL[a.status] ?? a.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="card" style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <Clock size={14} style={{ color: 'var(--text-faint)' }} />
              <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>Nenhum agendamento futuro.</p>
            </div>
          )}

          {/* A16 da 31ª: o de dias anteriores que segue em aberto — não é "próximo",
              e não some: fica aqui até a equipe registrar a falta, a chegada ou a conclusão. */}
          {emAbertoDeAntes.length > 0 && (
            <div className="card" data-em-aberto-de-antes style={{ padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <AlertCircle size={14} style={{ color: 'var(--warning)' }} />
                <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Em aberto de dias anteriores<NotaDoFuso prefixo=" · " /></h3>
                <Dica rotulo="Por que estão aqui">O horário já passou e ninguém registrou o que aconteceu. Na agenda, marque a falta, faça o check-in ou conclua o atendimento.</Dica>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {emAbertoDeAntes.map((a, i) => (
                  <div key={a.id} style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0',
                    borderBottom: i < emAbertoDeAntes.length - 1 ? '1px solid var(--hairline)' : 'none',
                  }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)' }}>{a.procedureName}</p>
                      <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', marginTop: 2 }}>
                        {quandoNaFicha(a.scheduledAt, a.fuso, fuso, "EEE, dd MMM · HH:mm")}
                        {a.professionalName !== '—' && ` · ${a.professionalName}`}
                        {unidadeNaFicha(a.branchId, branches) && <span data-unidade-do-agendamento>{` · ${unidadeNaFicha(a.branchId, branches)}`}</span>}
                      </p>
                    </div>
                    <span className="chip chip-warning" style={{ fontSize: 'var(--text-overline)' }}>
                      {STATUS_LABEL[a.status] ?? a.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Histórico de procedimentos */}
          <div className="card" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Histórico de procedimentos</h3>
              {recentAppointments.length > 8 && (
                <Link href={linkDaAba('historico')} scroll={false}
                  style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--brand)', fontWeight: 700, textDecoration: 'none' }}>
                  Ver tudo
                </Link>
              )}
            </div>

            {recentAppointments.length === 0 ? (
              <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)', padding: '4px 0 8px' }}>
                Nenhum procedimento realizado ainda.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {recentAppointments.slice(0, 8).map((a, i) => (
                  <div key={a.id} style={{
                    display: 'flex', alignItems: 'center', gap: 14, padding: '11px 0',
                    borderBottom: i < Math.min(recentAppointments.length, 8) - 1 ? '1px solid var(--hairline)' : 'none',
                  }}>
                    <div style={{
                      width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                      background: a.status === 'COMPLETED' ? 'var(--success-soft)' : 'var(--bg-app)',
                      border: '1px solid var(--hairline)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Stethoscope size={12} style={{ color: a.status === 'COMPLETED' ? 'var(--success)' : 'var(--text-faint)' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{a.procedureName}</p>
                      <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 2 }}>
                        {diaNaFicha(a.scheduledAt, a.fuso ?? fuso, "dd MMM yyyy")}
                        {a.professionalName !== '—' && ` · ${a.professionalName}`}
                        {/* D13 da 32ª (AG-51): onde foi, na rede de duas ou mais unidades. */}
                        {unidadeNaFicha(a.branchId, branches) && <span data-unidade-do-agendamento>{` · ${unidadeNaFicha(a.branchId, branches)}`}</span>}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>{fmtBRL(a.price)}</p>
                      <p style={{ fontSize: 'var(--text-overline)', color: a.status === 'COMPLETED' ? 'var(--success)' : 'var(--text-faint)', fontWeight: 600, marginTop: 2 }}>
                        {STATUS_LABEL[a.status] ?? a.status}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>{/* fim grid 3 colunas */}

          {/* Fidelidade: só com o programa ligado e o módulo no cargo. */}
          {fidelidade && (
            <FidelidadeDoCliente
              clientId={client.id}
              fidelidade={fidelidade}
              branches={branches}
              unidadePadrao={perguntaAUnidade ? '' : (currentBranchId || branchId)}
            />
          )}
        </div>
      )}

      {/* -- Tab: Histórico -------------------------------------------- */}
      {tab === 'historico' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          {/* header */}
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
              Linha do tempo<NotaDoFuso prefixo=" · " />
            </span>
            <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>
              {clientHistory.length} evento{clientHistory.length !== 1 ? 's' : ''}
            </span>
          </div>

          {clientHistory.length === 0 ? (
            <div style={{ padding: '40px 24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>
              Nenhum evento registrado.
            </div>
          ) : (
            <div>
              {clientHistory.map((ev, i) => (
                <HistoryEventRow
                  key={ev.id}
                  ev={ev}
                  isLast={i === clientHistory.length - 1}
                  unidade={unidadeDoEvento(ev)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* -- Tab: Oportunidades ---------------------------------------- */}
      {tab === 'planejamento' && (
        <div className="card" style={{ padding: '18px 20px' }}>
          <PainelPlanejamento
            clientId={client.id}
            branchId={unidadeDoPlano ?? (currentBranchId || branchId)}
            unidadesDoPlano={unidadesDoPlano}
            slug={slug}
            procedures={planProcedures}
            availableProducts={planProducts}
            // O mapa de injetáveis é de quem realiza o atendimento: o
            // Atendimento em Gerenciar (o Heitor, 2026-11-23); ver, o Prontuário em Ver.
            podeEditarInjetaveis={podeEditarInjetaveis}
            podeMontarPlano={podeMontarPlano}
            podeAnotarNoPlano={canManageProcedures}
            podeVerInjetaveis={podeVerProntuario}
            podeVerPlanos={podeVerPlanos}
            podeReceber={podeReceber}
            // A ficha já é uma rota: o plano aberto cabe na URL dela.
            navegarPorUrl
          />
        </div>
      )}

      {tab === 'oportunidades' && opportunities === null && (
        <div className="card" style={{ padding: '40px 24px', textAlign: 'center', color: 'var(--danger)', fontSize: 'var(--text-base-sz)', fontWeight: 600 }}>
          Não consegui ler as oportunidades desta cliente. Recarregue a página.
        </div>
      )}

      {tab === 'oportunidades' && opportunities !== null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
                Negociações
              </span>
              <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }}>
                {opportunities.filter(o => o.outcome === 'OPEN').length} em aberto ·{' '}
                {opportunities.length} no total
              </span>
            </div>

            {opportunities.length === 0 ? (
              <div style={{ padding: '40px 24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>
                Nenhuma oportunidade.
              </div>
            ) : (
              <div>
                {opportunities.map((o, i) => (
                  <div
                    key={o.id}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 12,
                      padding: '12px 20px',
                      borderBottom: i === opportunities.length - 1 ? 'none' : '1px solid var(--hairline)',
                    }}
                  >
                    <span style={{
                      width: 3, height: 30, borderRadius: 99, flexShrink: 0,
                      background: o.stage_color ?? 'var(--border)',
                    }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
                        {o.funnel_name ?? 'Sem funil'}
                      </div>
                      <div style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
                        {o.stage_name ?? 'Sem etapa'}
                        {o.owner_name ? ` · ${o.owner_name}` : ''}
                        {' · desde '}
                        {formatarNoFuso(o.created_at, "dd/MM/yyyy", fuso)}
                      </div>
                    </div>
                    {o.value !== null && (
                      <span style={{ flexShrink: 0, fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>
                        {fmtBRL(o.value)}
                      </span>
                    )}
                    <span style={{
                      flexShrink: 0, fontSize: 'var(--text-overline)', fontWeight: 800, padding: '2px 9px', borderRadius: 99,
                      color: o.outcome === 'WON' ? 'var(--success)'
                           : o.outcome === 'LOST' ? 'var(--text-faint)' : 'var(--brand)',
                      background: o.outcome === 'OPEN' ? 'var(--brand-soft)' : 'var(--bg-app)',
                    }}>
                      {o.outcome === 'WON' ? 'Ganha' : o.outcome === 'LOST' ? 'Perdida' : 'Em aberto'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* A linha do tempo comercial: o que foi proposto e como terminou. */}
          <div className="card">
            <LeadTimeline clientId={client.id} />
          </div>
        </div>
      )}

      {/* -- Tab: Fichas ---------------------------------------------- */}
      {tab === 'fichas' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!podeVerProntuario && recordForms.length === 0 ? null : recordForms.length === 0 ? (
            <>
              {(generalAnamnesis || fichaDeSaudeParaEditar) && (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <AnamneseGeralCartao embedded anamnese={generalAnamnesis} fichaAtual={fichaDeSaudeParaEditar ?? generalAnamnesis!.ficha} clientId={client.id} canEdit={!!fichaDeSaudeParaEditar} />
                </div>
              )}
              <div className="card" style={{ padding: '32px 24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>
                Nenhum atendimento registrado ainda.
              </div>
            </>
          ) : (
            <>
            {/* A5 da 47ª (FI-08): a ficha de saúde ATUAL, a que se responde, num bloco próprio acima dos
                registros — a pendência é de hoje, não do atendimento concluído (decisão do Claude, 29/11). */}
            {fichaDeSaudeParaEditar && (
              <div data-ficha-de-saude-atual className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <AnamneseGeralCartao embedded anamnese={generalAnamnesis} fichaAtual={fichaDeSaudeParaEditar} clientId={client.id} canEdit={!!fichaDeSaudeParaEditar} />
              </div>
            )}
            {recordForms.map(entry => (
              <AttendanceRecordCard
                key={entry.appointmentId}
                semOCadastro={soProntuario}
                client={{ name: client.name, document: client.document, birthDate: client.birthDate, phone: client.phone }}
                subtitle={`${entry.procedureName ?? 'Atendimento'} · ${entry.diaDoAtendimento || formatarNoFuso(entry.createdAt, "dd/MM/yyyy", fuso)}${entry.emAndamento ? ' · em atendimento' : ''}`}
                generalAnamnesis={
                  // A ficha de saúde é UMA da cliente: responde-se no bloco atual,
                  // acima (A5 da 47ª); no registro, em leitura e sem a pendência.
                  <AnamneseGeralCartao embedded anamnese={generalAnamnesis} fichaAtual={generalAnamnesis?.ficha ?? { formId: null, nome: 'Ficha de saúde', rows: [] }} clientId={client.id} canEdit={false} semPendencia />
                }
                registroId={entry.appointmentId}
                correcao={(anotacoesEVersoes.versoes[entry.appointmentId] ?? []).length > 0 || (podeAnotar && entry.concluido) ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {(anotacoesEVersoes.versoes[entry.appointmentId] ?? []).length > 0 && (
                      <RegistroEditado versoes={anotacoesEVersoes.versoes[entry.appointmentId]!} appointmentId={entry.appointmentId} slug={slug} />
                    )}
                    {/* D4 da 31ª (PT-11): corrigir o concluído é do Prontuário em Gerenciar, sem precisar atender. */}
                    {podeAnotar && entry.concluido && (
                      <CorrecaoDoRegistro appointmentId={entry.appointmentId} slug={slug}
                        evolucao={entry.evolucao} intercorrencias={entry.intercorrencias} ficha={entry.ficha} />
                    )}
                  </div>
                ) : undefined}
                // D5 da 54ª (Decisão B4): no em andamento, quem escreve o clínico escreve aqui a evolução,
                // a ficha de atendimento e anexa as fotos — a tela do atendimento pede o Atendimento (UM1).
                evolucaoEditavel={entry.emAndamento && entry.escreve ? (
                  <RegistroEmAndamento appointmentId={entry.appointmentId} evolucao={entry.evolucao} intercorrencias={entry.intercorrencias} />
                ) : undefined}
                fotos={fotosDoRegistro(entry.appointmentId).length > 0 || (entry.emAndamento && entry.escreve && podeAnexarClinico) ? (
                  <FotosDoAtendimento embutido
                    fotos={fotosDoRegistro(entry.appointmentId)}
                    clientId={client.id} branchId={branchId} slug={slug} appointmentId={entry.appointmentId}
                    podeAnexar={!!(entry.emAndamento && entry.escreve && podeAnexarClinico)} podeMexer={podeAnexarClinico} portalNoPlano={portalNoPlano}
                    semLista={!!(entry.emAndamento && !entry.temRegistro)}
                  />
                ) : undefined}
                // A anotação é do CONCLUÍDO (PR2a: antes de concluir, escreve-se na evolução).
                anotacoes={!entry.emAndamento && (podeAnotar || (anotacoesEVersoes.anotacoes[entry.appointmentId] ?? []).length > 0) ? (
                  <AnotacoesDoAtendimento appointmentId={entry.appointmentId}
                    anotacoes={anotacoesEVersoes.anotacoes[entry.appointmentId] ?? []} podeAnotar={podeAnotar} />
                ) : undefined}
                ficha={entry.ficha && entry.ficha.rows.length > 0 ? {
                  name: entry.ficha.name,
                  node: (
                    <AnamnesisFormRenderer
                      appointmentId={entry.appointmentId} slug={slug}
                      formName={entry.ficha.name} rows={entry.ficha.rows}
                      initial={entry.ficha.answers as AnamnesisAnswers} canEdit={!!(entry.emAndamento && entry.escreve)}
                      // Mexer no mapa de injetáveis é de quem realiza o atendimento (o Heitor, 23/11): aqui, só se lê.
                      semInjetaveis={!!entry.emAndamento}
                      injetaveis={{ linkDoPlanejamento: linkDoPlanejamento }}
                      fotosDoAtendimento={fotosDoRegistro(entry.appointmentId).length}
                    />
                  ),
                } : null}
                evolucao={{ texto: entry.evolucao, intercorrencias: entry.intercorrencias, queixas: entry.queixas ?? null }}
                insumos={(lotesDosAtendimentos[entry.appointmentId] ?? []).length > 0 ? (
                  // A33 da 11ª: o lote aplicado na paciente, com o caminho ao
                  // "Aplicado em" dele (num caso de reação, é por aqui que se começa).
                  <ul data-lotes-do-atendimento style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {(lotesDosAtendimentos[entry.appointmentId] ?? []).map((l, i) => (
                      <li key={`${l.loteId}-${i}`} style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
                        <span><strong>{l.produto}</strong> — {l.numero ? `lote ${l.numero}` : 'lote sem número'}{l.validade ? ` (vence ${l.validade})` : ''}: {l.quantidade}</span>
                        {podeAbrirLote && (
                          <Link href={rotaNoPortal(pathname, slug, `/estoque?lote=${l.loteId}`)} data-aplicado-em-do-lote
                            style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none' }}>
                            Ver em quem o lote foi aplicado →
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : undefined}
              />
            ))}
            </>
          )}
          {/* A6 da 50ª (PT-02, CLAUDE.md §11): a anotação clínica dos planos mora no Prontuário —
              quem o tem sem o Atendimento não abre os Tratamentos (decisão do Claude, 29/11). */}
          {anotacoesDosPlanos.length > 0 && (
            <section data-anotacoes-dos-planos aria-label="Observações dos planos" className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <h3 style={{ padding: '14px 20px', borderBottom: '1px solid var(--hairline)', fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Observações dos planos</h3>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {anotacoesDosPlanos.map((a, i) => (
                  <li key={a.planoId} data-anotacao-do-plano={a.planoId} style={{ padding: '12px 20px', borderTop: i > 0 ? '1px solid var(--hairline)' : 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)' }}>
                      {a.nome ? `${a.nome} · ` : 'Plano de '}{formatarNoFuso(a.criadoEm, 'dd/MM/yyyy', fuso)}
                    </span>
                    <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{a.texto}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {/* PR1b: o exame, o laudo, a receita e o termo — e a foto de
              atendimento que não está acima — moram aqui, não em Documentos. */}
          {podeVerProntuario && (
            <AnexosClinicos anexos={anexosSemRegistro} clientId={client.id} branchId={branchId} slug={slug}
              podeAnexar={podeAnexarClinico} portalNoPlano={portalNoPlano} abreOAtendimento={abreOAtendimento} />
          )}
          {/* Quem abriu o prontuário — o servidor só manda ao admin da rede. */}
          {acessosAoProntuario && <AcessosAoProntuario {...acessosAoProntuario} />}
        </div>
      )}

      {/* -- Tab: Dados ------------------------------------------------ */}
      {tab === 'dados' && (
        <DadosTab client={client} slug={slug} podeEditar={podeEditarCadastro && !arquivada} />
      )}

      {/* -- Tab: Financeiro ------------------------------------------- */}
      {tab === 'financeiro' && (
        <FinanceiroTab
          transactions={transactions}
          internalCredits={internalCredits}
          canGrantCredit={canGrantCredit}
          clientId={client.id}
          branchId={branchId}
          slug={slug}
          unidadesParaCredito={perguntaAUnidade ? branches : []}
          totais={totaisFinanceiros}
          quemDesfaz={quemDesfaz}
          pagoComCredito={pagoComCredito}
          podeRemarcar={podeRemarcar}
          podeEstornar={podeEstornar}
          podeReceberParcela={podeReceberParcela}
        />
      )}

      {/* -- Tab: Documentos ------------------------------------------- */}
      {tab === 'documentos' && termos && (
        <section aria-label="Documentos para assinatura" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 24 }}>
          <h3 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>Documentos para assinatura</h3>
          <TermosDoCliente itens={termos.itens} slug={slug} podeDispensar={termos.podeDispensar} soLeitura={termos.soLeitura} pelaConversa={termos.pelaConversa} temAcessoAoApp={!!client.temAcesso && termos.portalNoPlano !== false} />
        </section>
      )}
      {tab === 'documentos' && (
        <ClientDocumentsTab
          documents={documents}
          anexosClinicosFora={anexosClinicosFora}
          clientId={client.id}
          branchId={branchId}
          slug={slug}
          podeAnexarComum={podeAnexarComum}
          portalNoPlano={portalNoPlano}
          abreOAtendimento={abreOAtendimento}
        />
      )}
    </div>
  )
}
