'use client'

import {
  useRef, useCallback, useActionState, useEffect, useEffectEvent, useMemo,
  useState, forwardRef, useImperativeHandle, useId, startTransition,
} from 'react'
import { flushSync } from 'react-dom'
import { useRouter, usePathname } from 'next/navigation'
import { X, UserPlus, CheckCircle2, Check, MessageSquare, CalendarPlus } from 'lucide-react'
import { ScheduleModal } from '@/components/admin/inbox-lead-panel'
import type { PessoaParaNovoLead } from '@/lib/crm/pessoa-para-novo-lead'
import { createLead, updateLead, responsaveisParaOportunidade, fichaDoTelefoneDoLead, automacoesAoMoverOCard } from '@/actions/leads'
import { usePerguntaDasAutomacoes } from './pergunta-das-automacoes'
import { openLeadConversation } from '@/actions/inbox'
import { rotaInbox } from '@/lib/rotas'
import { rotaComParams } from '@/lib/query-params'
import type { CRMFunnel, CRMStage } from '@/lib/crm'
import { StageOptions } from './stage-options'
import { MotivoDaPerdaCampos, type OpcaoDeMotivo } from './pergunta-da-perda'
import { listarMotivosDePerda } from '@/actions/crm-motivos'
import { LeadTimeline } from './lead-timeline'
import type { Lead } from './crm-board'
import { LEAD_SOURCES, maskPhone as telefoneParaExibir, maskTelefoneDigitando, temDigitosDeMais, telefoneDoCadastro, formatDia } from '@estetica-os/utils'
import { AvisoDosDigitosAMais } from '@/components/shared/aviso-dos-digitos-a-mais'
import { TagBadge } from '@/components/shared/tag-badge'
import { TagPicker } from '@/components/shared/tag-picker'
import { Dica } from '@/components/shared/dica'
import { useTagsDaRede } from '@/components/shared/use-tags-da-rede'
import { useOrigensDaRede } from '@/components/shared/use-origens-da-rede'
import { OPORTUNIDADE_SO_LEITURA } from '@/lib/crm/conversa-da-oportunidade'
import { lerValorEstimado } from '@/lib/crm/valor-do-card'

export interface Procedure { id: string; name: string }

interface ExistingLead {
  id:             string
  name:           string
  phone?:         string | null
  email?:         string | null
  social_media?:  string | null
  source?:        string | null
  notes?:         string | null
  crm_stage_id?:  string | null
  tags?:          string[] | null
  lead_procedures?: { procedure_id: string }[]
  owner_id?:      string | null
  owner_name?:    string | null
  /** A42 da 9ª: o lembrete de retorno. */
  retornar_em?:   string | null
  retornar_obs?:  string | null
  /** D1 da 30ª: o valor estimado (`leads.value`; nulo = ainda sem proposta). */
  value?:         number | string | null
}

type Responsaveis = Awaited<ReturnType<typeof responsaveisParaOportunidade>>

export interface CRMLeadModalHandle {
  open: () => void
  /** A29 da 20ª: o "Agendar" do menu do card, sem passar pelo editor. */
  agendar: () => void
}

/**
 * A5 da 32ª: no "Só leitura" (o CRM em Ver), os campos desligados pelo fieldset
 * ficavam com a cara de campo para digitar. Aqui ganham a aparência de leitura:
 * o fundo do card, a linha fina e o cursor comum. Só tokens. A9 da 38ª: sem a
 * seta do seletor nem o calendário da data, e o vazio é "—" (`exemplo`).
 */
const CSS_SO_LEITURA = `
fieldset[data-somente-leitura] :is(.field, input, select, textarea) {
  background: var(--surface);
  border-color: var(--hairline);
  color: var(--text);
  cursor: default;
  opacity: 1;
  appearance: none;
}
fieldset[data-somente-leitura] :is(.field, input, select, textarea)::placeholder { color: var(--text-faint); }
fieldset[data-somente-leitura] input::-webkit-calendar-picker-indicator { display: none; }
`

export interface CRMBranch { id: string; name: string; slug: string }

interface CRMLeadModalProps {
  /** Modo unidade: passar branchId + slug diretamente */
  branchId?:       string
  slug?:           string
  /** Modo rede: a presença desta lista é o que liga o modo rede do card. */
  branches?:       CRMBranch[]
  /** Todas as etapas da rede: é o que permite mover o lead para outro funil. */
  stages:          CRMStage[]
  /** Funis ativos, para agrupar as etapas do seletor. */
  funnels?:        Pick<CRMFunnel, 'id' | 'name'>[]
  /** Funil aberto no quadro — define onde o lead novo cai. */
  funnelId?:       string
  procedures:      Procedure[]
  initialStageId?: string
  existing?:       ExistingLead
  trigger?:        React.ReactNode
  onLeadCreated?:  (lead: Lead) => void
  /**
   * "Agendar" no card (A16 da 6ª simulação): as unidades em que se agenda e a
   * ficha já ligada ao lead. Ausente, o botão não aparece (sem o CRM em
   * Gerenciar ou sem a agenda no plano).
   */
  agendar?:        { unidades: CRMBranch[]; clienteId: string | null }
  /**
   * A pessoa do CRM sem oportunidade que a busca universal mandou (A15,
   * `?contato=`): o "Novo lead" abre sozinho com os dados dela, e a
   * oportunidade nasce ligada a ELA (`_contatoId`). Os dados vêm do servidor.
   */
  novoDaPessoa?:   PessoaParaNovoLead | null
  /**
   * Só para ler (D13 da 25ª): quem tem o CRM em Ver abre o card e vê tudo —
   * os campos desligados, sem "Salvar". A action já recusava; a tela dizia
   * que dava.
   */
  somenteLeitura?: boolean
}

/**
 * O telefone gravado, para o campo (J-19): o do WhatsApp ("5541992000040")
 * aparecia cru. Com a máscara de exibição; o que não é número nacional fica.
 */
const telefoneDoCampo = (v: string | null | undefined) => (v ? telefoneParaExibir(v) : '')

/** O valor digitado, para o card otimista (a mesma leitura do servidor). */
const valorLido = (texto: string) => { const r = lerValorEstimado(texto); return 'valor' in r ? r.valor : null }

/** O valor gravado, para o campo: "1600.5" vira "1600,50" (a leitura do servidor é a brasileira). */
const valorDoCampo = (v: number | string | null | undefined) =>
  v == null || v === '' || !Number.isFinite(Number(v)) ? '' : Number(v).toFixed(2).replace('.', ',')

/** O rótulo LIGADO ao campo pelo id (J-20: "Origem" e "Etapa" eram soltos). */
function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} style={{
      fontSize: 'var(--text-xs-sz)', fontWeight: 700,
      color: 'var(--text-muted)', letterSpacing: '0.04em',
    }}>
      {children}
    </label>
  )
}

export const CRMLeadModal = forwardRef<CRMLeadModalHandle, CRMLeadModalProps>(
  function CRMLeadModal(
    {
      slug, branches, stages, funnels, funnelId, procedures,
      initialStageId, existing, trigger, onLeadCreated, agendar, novoDaPessoa, somenteLeitura = false,
    },
    ref,
  ) {
    const [agendando, setAgendando] = useState(false)
    // A pessoa da busca vale para UMA abertura: fechada a janela, o "Novo lead" volta vazio.
    const [pessoa, setPessoa] = useState(existing ? null : (novoDaPessoa ?? null))
    const isEdit    = !!existing
    const action    = isEdit ? updateLead : createLead
    const dialogRef = useRef<HTMLDialogElement>(null)
    const router    = useRouter()
    const pathname  = usePathname()

    // O que foi ENVIADO, guardado na hora: o React 19 limpa o formulário depois
    // da action, e o card otimista lia o nome do campo já vazio (o "+" da
    // coluna criava card sem nome — simulação de 2026-10-20).
    const enviado = useRef<FormData | null>(null)
    const [state, formAction, pending] = useActionState(
      (anterior: Awaited<ReturnType<typeof action>> | undefined, dados: FormData) => {
        enviado.current = dados
        return action(anterior as never, dados)
      },
      undefined,
    )
    const [phone,           setPhone]           = useState(telefoneDoCampo(existing?.phone))
    // A2 da 64ª (A16 da 18ª): a máscara corta em 11 dígitos; o campo diz o que ficou.
    const [digitosAMais,    setDigitosAMais]    = useState(false)
    const [selectedProcs,   setSelectedProcs]   = useState<string[]>(
      existing?.lead_procedures?.map(lp => lp.procedure_id) ?? [],
    )
    /**
     * A16 da 16ª (princípio 3): o campo "Etapa" lista só as etapas do funil do
     * card — com os dois funis juntos, "Perdido" aparecia duas vezes. Mudar de
     * funil é o "Mover para outro funil" do menu do card.
     */
    const funilDoCard = stages.find(s => s.id === (existing?.crm_stage_id ?? initialStageId))?.funnel_id ?? funnelId ?? null
    const etapasDoFunil = funilDoCard ? stages.filter(s => s.funnel_id === funilDoCard) : []
    const [stageId, setStageId] = useState(
      existing?.crm_stage_id ?? initialStageId ?? (etapasDoFunil[0] ?? stages[0])?.id ?? '',
    )
    const [tags,      setTags]      = useState<string[]>(existing?.tags ?? [])

    /**
     * D11 da 9ª: o telefone do lead NOVO é de uma cliente? A janela pergunta
     * "É a mesma pessoa?" junto ao telefone, assim que ele fica completo (o
     * inverso do cadastro, `pessoaDoCrmDoTelefone`). "Sim" liga a oportunidade
     * à ficha; o servidor confere de novo (`createLead`).
     */
    const [fichasDoFone, setFichasDoFone] = useState<{ telefone: string; fichas: { id: string; nome: string | null }[] } | null>(null)
    const [respostaDoFone, setRespostaDoFone] = useState<{ telefone: string; valor: string } | null>(null)
    const digitosDoFone = telefoneDoCadastro(phone)?.digitos ?? null
    const conferirFicha = !isEdit && !pessoa && !!digitosDoFone && digitosDoFone.length >= 10
    useEffect(() => {
      if (!conferirFicha || !digitosDoFone) return
      let vivo = true
      const t = setTimeout(() => {
        fichaDoTelefoneDoLead(digitosDoFone)
          .then(r => { if (vivo) setFichasDoFone({ telefone: digitosDoFone, fichas: r.fichas }) })
          .catch(() => { if (vivo) setFichasDoFone(null) })
      }, 300)
      return () => { vivo = false; clearTimeout(t) }
    }, [conferirFicha, digitosDoFone])
    const fichaDoFone = conferirFicha && fichasDoFone?.telefone === digitosDoFone ? fichasDoFone.fichas[0] ?? null : null
    const resposta = fichaDoFone && respostaDoFone?.telefone === digitosDoFone ? respostaDoFone.valor : ''
    const [faltaResponder, setFaltaResponder] = useState(false)
    // OP-05 (D1 da 58ª): o "Criar mesmo assim" reenvia sem a conferência da duplicata no funil.
    const criarMesmoAssim = useRef(false)
    // O aviso vale para o envio que o trouxe: outra abertura ou outro telefone não o herdam.
    const [envio, setEnvio] = useState<{ abertura: number; telefone: string } | null>(null)

    // Levar o lead (já existente) a uma etapa de desfecho perdido pede o motivo
    // ali mesmo, como o quadro (2026-10-21). A lista só é buscada quando precisa.
    const vaiPerder = isEdit && stageId !== (existing?.crm_stage_id ?? '')
      && stages.find(s => s.id === stageId)?.outcome === 'LOST'
    const [motivos,  setMotivos]  = useState<OpcaoDeMotivo[] | null>(null)
    /**
     * A35 da 22ª (o Heitor, 2026-11-18): mudar a etapa pelo modal é mover o
     * card. Com automação ligada que casa com a mudança, o salvar pergunta
     * "Disparar?" antes; a resposta vale para a etapa escolhida e vai no
     * `_disparar` ("Não" move sem disparar).
     */
    const mudouEtapa = isEdit && !!stageId && stageId !== (existing?.crm_stage_id ?? '')
    const { perguntar, janela: perguntaDasAutomacoes } = usePerguntaDasAutomacoes()
    const [respostaDasAutomacoes, setRespostaDasAutomacoes] = useState<{ etapa: string; disparar: boolean } | null>(null)
    const formRef = useRef<HTMLFormElement>(null)
    const [motivoId, setMotivoId] = useState('')
    const [motivoObs, setMotivoObs] = useState('')
    useEffect(() => {
      if (!vaiPerder || motivos) return
      let vivo = true
      listarMotivosDePerda().then(l => { if (vivo) setMotivos(l) }).catch(() => { if (vivo) setMotivos([]) })
      return () => { vivo = false }
    }, [vaiPerder, motivos])

    /**
     * O RESPONSÁVEL. A lista (e se quem abriu pode trocar) vem do servidor ao
     * abrir — o quadro monta um modal por card, e buscar na montagem seria uma
     * consulta por lead. Quem não pode trocar vê só o nome.
     */
    const [responsaveis, setResponsaveis] = useState<Responsaveis | null>(null)
    const [ownerId,      setOwnerId]      = useState(existing?.owner_id ?? '')
    /**
     * D1 da 11ª: a pessoa mexeu no Responsável DESTA abertura. A lista que
     * chega do servidor depois não pode trocar a escolha dela por baixo.
     */
    const escolheuResponsavel = useRef(false)
    const idResponsavel = useId()
    const idNome        = useId()
    const idOrigem      = useId()
    const idEtapa       = useId()
    const idObservacoes = useId()
    const idValor       = useId()


    /**
     * O `<dialog>` fica no DOM mesmo fechado, e o quadro monta um por card.
     * Sem este controle, tudo que vive dentro dele roda 20 vezes ao abrir o
     * CRM — o histórico disparava uma consulta por lead da tela. Além do custo,
     * carregar na montagem deixava a linha do tempo velha: arrastar o card e
     * abrir em seguida mostrava o estado anterior ao arraste.
     */
    const [aberto, setAberto] = useState(false)

    /**
     * Sugestões de tag: as da rede (Configurações → Tags — lidas só ao abrir:
     * o quadro monta um modal por card). As ORIGENS saíram (J-17, 2026-10-30):
     * repetiam o campo Origem logo acima, e a mesma coisa virava tag e origem
     * ao mesmo tempo. As unidades saíram no Bloco Tags (2026-11-14): não existe
     * tag de unidade, e o sistema não põe tag sozinho.
     */
    const vocabulario = useTagsDaRede(aberto)
    // A14 da 7ª simulação: as origens são da clínica (Configurar funis); sem
    // a lista (carregando, falhou), as de sempre.
    const origensDaRede = useOrigensDaRede(aberto)
    const origens = origensDaRede?.length ? origensDaRede : LEAD_SOURCES.map(x => x.key)
    // Controlada: a lista chega depois de abrir, e o select sem dono perdia a
    // escolha quando as opções mudavam.
    const [origem, setOrigem] = useState(existing?.source ?? '')
    /** Origem gravada que não está na lista da clínica (desativada, base legada). */
    const origemForaDaLista = origem && !origens.includes(origem) ? origem : null
    const suggestedTags = useMemo(() => [...new Set(vocabulario ?? [])], [vocabulario])

    const networkMode = !!branches && branches.length > 0
    // Sem unidade no lead, o portal da rede não tem slug de unidade para
    // revalidar; a action revalida /admin/oportunidades de qualquer jeito.
    const activeBranchSlug = networkMode ? '' : (slug ?? '')

    // --- Ir para a conversa ---------------------------------------
    // Declarados antes de `open`, que zera o erro ao abrir.
    const [abrindoConversa, setAbrindoConversa] = useState(false)
    const [erroConversa,    setErroConversa]    = useState<string | null>(null)

    // D3 da 32ª: a chave do formulário — cada abertura começa do zero (sem o reset automático da action).
    const [aberturas, setAberturas] = useState(0)

    const open = useCallback(() => {
      setAberturas(n => n + 1)
      setPhone(telefoneDoCampo(existing?.phone ?? pessoa?.telefone))
      setDigitosAMais(false)
      setSelectedProcs(existing?.lead_procedures?.map(lp => lp.procedure_id) ?? [])
      setStageId(existing?.crm_stage_id ?? initialStageId ?? stages[0]?.id ?? '')
      setOrigem(existing?.source ?? '')
      setMotivoId(''); setMotivoObs('')
      setRespostaDasAutomacoes(null)
      // O lead novo nasce sem tag: quem marca é a pessoa (Bloco Tags).
      setTags(existing?.tags ?? [])
      setErroConversa(null)
      // D1 da 11ª: o lead novo abre JÁ com quem o cria. Da 2ª abertura em
      // diante a lista de antes está em memória e o select aparece na hora —
      // abrir em "Sem responsável" e só voltar para quem cria quando o
      // servidor respondesse fazia o lead gravado nesse meio-tempo nascer sem
      // ninguém (4 de 6 na simulação).
      setOwnerId(existing?.owner_id ?? (existing ? '' : responsaveis?.eu ?? ''))
      escolheuResponsavel.current = false
      setAberto(true)
      dialogRef.current?.showModal()
      responsaveisParaOportunidade()
        .then(r => {
          setResponsaveis(r)
          // Lead novo nasce de quem o cria (é o que o servidor faz sem o campo)
          // — a não ser que a pessoa já tenha escolhido outro.
          if (!existing && !escolheuResponsavel.current) setOwnerId(r.eu ?? '')
        })
        .catch(() => setResponsaveis(null))
    }, [existing, initialStageId, stages, pessoa, responsaveis])

    const close = useCallback(() => dialogRef.current?.close(), [])

    async function irParaConversa() {
      if (!existing) return
      setErroConversa(null)
      setAbrindoConversa(true)
      const res = await openLeadConversation(existing.id)
      setAbrindoConversa(false)
      if (!res.conversationId) {
        setErroConversa(res.error ?? 'Não foi possível abrir a conversa desta oportunidade.')
        return
      }
      close()
      router.push(rotaInbox(pathname, slug, res.conversationId))
    }

    useImperativeHandle(ref, () => ({ open, agendar: () => setAgendando(true) }), [open])

    // A15: a busca pediu outra pessoa com o quadro já aberto (a página não
    // remonta) — ajustado durante o render, como o `?lead=` do quadro.
    const [pessoaPedida, setPessoaPedida] = useState(novoDaPessoa?.id ?? null)
    if (!existing && (novoDaPessoa?.id ?? null) !== pessoaPedida) {
      setPessoaPedida(novoDaPessoa?.id ?? null)
      if (novoDaPessoa) setPessoa(novoDaPessoa)
    }
    // Veio com a pessoa: abre sozinho e tira o `?contato=` da URL (recarregar não reabre).
    const abrirComAPessoa = useEffectEvent(() => {
      open()
      const params = new URLSearchParams(window.location.search)
      if (!params.has('contato')) return
      params.delete('contato')
      const resto = params.toString()
      window.history.replaceState(null, '', `${window.location.pathname}${resto ? `?${resto}` : ''}`)
    })
    // Depois da montagem (o <dialog> já no DOM), fora do corpo do efeito.
    useEffect(() => {
      if (!pessoa) return
      const t = setTimeout(abrirComAPessoa, 0)
      return () => clearTimeout(t)
    }, [pessoa])

    const aoSalvar = useEffectEvent(() => {
      if (!state?.success) return
      close()
      if (!isEdit && 'leadId' in state && onLeadCreated) {
        const campo = (nome: string) => String(enviado.current?.get(nome) ?? '').trim()
        const newLead: Lead = {
          id:           state.leadId as string,
          name:         campo('name'),
          phone:        phone || null,
          email:        campo('email') || null,
          social_media: campo('social_media') || null,
          source:       campo('source') || null,
          notes:        campo('notes') || null,
          crm_stage_id: stageId || null,
          client_id:    /^mesma:/.test(campo('_fichaDoTelefone')) ? campo('_fichaDoTelefone').slice(7) : null,
          created_at:   (state as { createdAt?: string }).createdAt ?? new Date().toISOString(),
          tags,
          retornar_em:  campo('retornar_em') || null,
          retornar_obs: campo('retornar_em') ? campo('retornar_obs') || null : null,
          value:        valorLido(campo('value')),
          lead_procedures: selectedProcs.map(pid => ({
            procedure_id: pid,
            procedures:   procedures.find(p => p.id === pid)
              ? { name: procedures.find(p => p.id === pid)!.name, price: 0 }
              : null,
          })),
        }
        onLeadCreated(newLead)
      } else {
        router.refresh()
      }
    })
    useEffect(() => { if (state?.success) aoSalvar() }, [state])

    function toggleProc(id: string) {
      setSelectedProcs(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
    }

    function removeTag(value: string) {
      setTags(prev => prev.filter(t => t !== value))
    }

    /** A9 da 38ª: quem só vê lê "—" no vazio, não o exemplo de como preencher. */
    const exemplo = (t: string) => (somenteLeitura ? '—' : t)

    // OP-05 (D1 da 58ª): a oportunidade aberta da pessoa no mesmo funil, do envio desta abertura e deste telefone.
    const jaExisteAberta = !isEdit && state && 'jaExisteAberta' in state && typeof state.jaExisteAberta === 'string'
      && envio?.abertura === aberturas && envio.telefone === phone
      ? state.jaExisteAberta : null

    return (
      <>
        {trigger && (
          <span onClick={open} style={{ cursor: 'pointer', display: 'contents' }}>
            {trigger}
          </span>
        )}

        <dialog
          ref={dialogRef}
          className="modal"
          // Um lugar só para Esc, clique no fundo e botão de fechar.
          onClose={() => { setAberto(false); setPessoa(null) }}
          onClick={e => { if (e.target === dialogRef.current) close() }}
        >
          {/* Header — preso no alto: o erro do "Ir para a conversa" mora aqui,
              junto do botão, e não some quando o corpo rola (A16 da 27ª). */}
          <div style={{
            position: 'sticky', top: 0, zIndex: 1,
            background: 'var(--surface)', borderBottom: '1px solid var(--hairline)',
            padding: '18px 24px',
          }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>
                {somenteLeitura ? 'Oportunidade' : isEdit ? 'Editar oportunidade' : 'Nova oportunidade'}
              </h2>
              <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 2 }}>
                {isEdit ? existing!.name : 'Adicionar contato ao funil de CRM'}
              </p>
              {/* A16 da 27ª: o modal de quem tem o CRM em Ver diz que é só
                  leitura, como a ficha; o porquê mora na dica (2026-11-16). */}
              {somenteLeitura && (
                <p data-oportunidade-so-leitura style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>Só leitura</span>
                  <Dica rotulo="Por que a oportunidade não se edita">{OPORTUNIDADE_SO_LEITURA}</Dica>
                </p>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              {/* Simétrico ao painel do inbox, que linka de volta para
                  Oportunidades. Sem conversa, ela é criada na hora — por quem
                  tem o CRM em Gerenciar; quem só vê abre a que existe e, sem
                  ela, lê o porquê logo abaixo (A16 da 27ª). */}
              {isEdit && (
                <button
                  type="button"
                  onClick={irParaConversa}
                  disabled={abrindoConversa}
                  title="Abrir a conversa deste contato no Inbox"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    padding: '7px 12px', borderRadius: 10, cursor: 'pointer',
                    border: '1px solid var(--border)', background: 'var(--bg-app)',
                    color: 'var(--brand)', fontSize: 'var(--text-sm-sz)', fontWeight: 700,
                    fontFamily: 'inherit', whiteSpace: 'nowrap',
                    opacity: abrindoConversa ? 0.6 : 1,
                  }}
                >
                  <MessageSquare size={13} />
                  {abrindoConversa ? 'Abrindo…' : 'Ir para a conversa'}
                </button>
              )}
              {/* A16: o card agenda como o painel do inbox — a ficha nasce
                  com o nome e o telefone do lead e fica ligada a ele. */}
              {isEdit && agendar && agendar.unidades.length > 0 && (
                <button type="button" className="btn-secondary"
                  onClick={() => { close(); setAgendando(true) }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                  <CalendarPlus size={13} /> Agendar
                </button>
              )}

              <button type="button" onClick={close} style={{
                width: 32, height: 32, borderRadius: 10,
                border: '1px solid var(--border)', background: 'var(--bg-app)',
                color: 'var(--text-muted)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', flexShrink: 0,
              }}>
                <X size={15} />
              </button>
            </div>
          </div>

          {erroConversa && (
            <p data-erro-da-conversa role="alert" style={{
              marginTop: 10, padding: '8px 12px', borderRadius: 8,
              background: 'var(--warning-soft)', color: 'var(--warning)',
              fontSize: 'var(--text-xs-sz)', fontWeight: 700,
            }}>
              {erroConversa}
            </p>
          )}
          </div>

          {/* Body */}
          <div style={{ padding: '24px 24px 28px' }}>
            {perguntaDasAutomacoes}
            <form ref={formRef} key={`${pessoa?.id ?? 'novo'}-${aberturas}`} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
              onSubmit={e => {
                // D3 da 32ª: sem o reset automático da action (o `action=` do React 19 zerava a janela também
                // na recusa do servidor — o nome, o valor, o retorno e o Responsável). Cada abertura começa do zero pela chave.
                e.preventDefault()
                // D11: sem a resposta do "É a mesma pessoa?", não envia e diz o que falta.
                if (fichaDoFone && !resposta) { setFaltaResponder(true); return }
                setFaltaResponder(false)
                // A35 da 22ª: a etapa mudou e ainda não se perguntou para esta etapa.
                if (mudouEtapa && respostaDasAutomacoes?.etapa !== stageId) {
                  const etapa = stageId
                  void perguntar(() => automacoesAoMoverOCard(existing!.id, etapa)).then(disparar => {
                    if (disparar === null) return
                    flushSync(() => setRespostaDasAutomacoes({ etapa, disparar }))
                    formRef.current?.requestSubmit()
                  })
                  return
                }
                const dados = new FormData(e.currentTarget)
                if (criarMesmoAssim.current) dados.set('_criarMesmoAssim', '1')
                criarMesmoAssim.current = false
                setEnvio({ abertura: aberturas, telefone: phone })
                startTransition(() => formAction(dados))
              }}>
              {mudouEtapa && (
                <input type="hidden" name="_disparar"
                  value={respostaDasAutomacoes?.etapa === stageId && !respostaDasAutomacoes.disparar ? 'nao' : 'sim'} />
              )}
              {pessoa && <input type="hidden" name="_contatoId" value={pessoa.id} />}
              <input type="hidden" name="_funnelId"     value={funnelId ?? ''} />
              <input type="hidden" name="_slug"         value={activeBranchSlug} />
              <input type="hidden" name="procedure_ids" value={JSON.stringify(selectedProcs)} />
              <input type="hidden" name="tags" value={JSON.stringify(tags)} />
              {isEdit && <input type="hidden" name="_leadId" value={existing!.id} />}

              {/* D13 da 25ª: com o CRM em Ver, os campos ficam desligados (o fieldset desliga todos). */}
              {somenteLeitura && <style>{CSS_SO_LEITURA}</style>}
              <fieldset disabled={somenteLeitura} data-somente-leitura={somenteLeitura ? '' : undefined}
                style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Nome */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Label htmlFor={idNome}>Nome *</Label>
                <input id={idNome} name="name" type="text" required className="field"
                  defaultValue={existing?.name ?? pessoa?.nome} placeholder={exemplo('Nome do contato')} />
              </div>

              {/* Contato */}
              <div>
                <p style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em', marginBottom: 4 }}>
                  CONTATO <span style={{ color: 'var(--brand)' }}>*</span>
                </p>
                {!somenteLeitura && (
                  <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginBottom: 10 }}>
                    Preencha pelo menos um dos campos abaixo
                  </p>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', minWidth: 80 }}>Telefone</span>
                    <input name="phone" type="tel" className="field" style={{ flex: 1 }}
                      aria-label="Telefone"
                      value={phone} onChange={e => { setDigitosAMais(temDigitosDeMais(e.target.value)); setPhone(maskTelefoneDigitando(e.target.value)) }}
                      placeholder={exemplo('(00) 00000-0000')} />
                  </div>
                  {digitosAMais && <AvisoDosDigitosAMais ficou={phone} />}
                  {fichaDoFone && (
                    <div data-ficha-do-telefone role="group" aria-label="É a mesma pessoa?" style={{
                      background: 'var(--info-soft)', border: '1px solid var(--border)', borderRadius: 10,
                      padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8,
                    }}>
                      <input type="hidden" name="_fichaDoTelefone" value={resposta} />
                      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>
                        Este telefone é {fichaDoFone.nome ? <>da ficha de <strong>{fichaDoFone.nome}</strong></> : 'de uma cliente da rede'}. É a mesma pessoa?
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {([
                          [`mesma:${fichaDoFone.id}`, 'Sim, é ela', 'a oportunidade nasce ligada à ficha'],
                          ['outra', 'Não, é outra pessoa', 'a oportunidade nasce sem ficha'],
                        ] as const).map(([valor, rotulo, dica]) => (
                          <button key={valor} type="button" title={dica} aria-pressed={resposta === valor}
                            className={resposta === valor ? 'btn-primary' : 'btn-secondary'}
                            onClick={() => digitosDoFone && setRespostaDoFone({ telefone: digitosDoFone, valor })}>
                            {resposta === valor && <Check size={13} />} {rotulo}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', minWidth: 80 }}>E-mail</span>
                    <input name="email" type="email" className="field" style={{ flex: 1 }} aria-label="E-mail"
                      defaultValue={existing?.email ?? pessoa?.email ?? ''} placeholder={exemplo('contato@email.com')} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', minWidth: 80 }}>Rede social</span>
                    <input name="social_media" type="text" className="field" style={{ flex: 1 }} aria-label="Rede social"
                      defaultValue={existing?.social_media ?? pessoa?.social ?? ''} placeholder={exemplo('@usuario ou link do perfil')} />
                  </div>
                </div>
              </div>

              {/* Procedimentos */}
              <div>
                <p style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em', marginBottom: 10 }}>
                  PROCEDIMENTOS DE INTERESSE
                </p>
                {/* A9 da 38ª: quem só vê lê os procedimentos escolhidos, não a lista para marcar. */}
                {somenteLeitura ? (
                  <p data-procedimentos-so-leitura style={{ fontSize: 'var(--text-sm-sz)', color: selectedProcs.length ? 'var(--text)' : 'var(--text-faint)' }}>
                    {procedures.filter(p => selectedProcs.includes(p.id)).map(p => p.name).join(', ') || '—'}
                  </p>
                ) : procedures.length === 0 ? (
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', padding: '4px 0' }}>
                    Nenhum procedimento cadastrado. Acesse o portal admin para cadastrar.
                  </p>
                ) : (
                  <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 140, overflowY: 'auto', padding: '2px 0' }}>
                      {procedures.map(p => {
                        const selected = selectedProcs.includes(p.id)
                        return (
                          <button
                            key={p.id}
                            type="button"
                            className={selected ? 'chip-filtro is-ativo' : 'chip-filtro'}
                            aria-pressed={selected}
                            onClick={() => toggleProc(p.id)}
                          >
                            {selected && <Check size={11} strokeWidth={3} />}
                            {p.name}
                          </button>
                        )
                      })}
                    </div>
                    {selectedProcs.length > 0 && (
                      <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 6 }}>
                        {selectedProcs.length} selecionado{selectedProcs.length > 1 ? 's' : ''}
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Origem + Etapa */}
              <div className="form-2col">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <Label htmlFor={idOrigem}>Origem</Label>
                  <select id={idOrigem} name="source" className="field" value={origem} onChange={e => setOrigem(e.target.value)}>
                    <option value="">Não informado</option>
                    {/*
                      Origem fora da lista canônica vira opção própria. As chaves
                      são "Instagram"/"WhatsApp", mas existe base com
                      "instagram"/"whatsapp" minúsculo: sem esta opção o select
                      não casava, caía em "Não informado" e **salvar apagava a
                      origem do lead em silêncio**.
                    */}
                    {origemForaDaLista && (
                      <option value={origemForaDaLista}>{origemForaDaLista}</option>
                    )}
                    {origens.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <Label htmlFor={idEtapa}>Etapa</Label>
                  <select id={idEtapa} name="crm_stage_id" className="field"
                    value={stageId} onChange={e => setStageId(e.target.value)}>
                    {etapasDoFunil.length > 0
                      ? <StageOptions funnels={[]} stages={etapasDoFunil} />
                      : <StageOptions funnels={funnels ?? []} stages={stages} />}
                  </select>
                </div>
              </div>

              {/* D1 da 30ª (OP-01, IM-07): o valor estimado — a importação o
                  traz, e aqui se informa e se edita. Vazio = ainda sem proposta. */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Label htmlFor={idValor}>Valor estimado</Label>
                  <Dica rotulo="Sobre o valor estimado">
                    Quanto se espera fechar com esta oportunidade. Vazio, o card mostra o preço de tabela dos procedimentos de interesse; quando a cliente compra, mostra o vendido.
                  </Dica>
                </span>
                <input id={idValor} name="value" type="text" inputMode="decimal" className="field"
                  key={`valor-${existing?.id ?? 'novo'}-${valorDoCampo(existing?.value)}`}
                  defaultValue={valorDoCampo(existing?.value)} placeholder={exemplo('R$ 0,00')} style={{ maxWidth: 200 }} />
              </div>

              {vaiPerder && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <MotivoDaPerdaCampos motivos={motivos ?? []} motivoId={motivoId} obs={motivoObs}
                    onMotivo={setMotivoId} onObs={setMotivoObs} lembrete
                    nomes={{ motivo: 'motivo_perda_id', obs: 'motivo_perda_obs' }} />
                </div>
              )}

              {/* Responsável */}
              {responsaveis?.pode ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <label htmlFor={idResponsavel} style={{
                    fontSize: 'var(--text-xs-sz)', fontWeight: 700,
                    color: 'var(--text-muted)', letterSpacing: '0.04em',
                  }}>
                    Responsável
                  </label>
                  {/* A marca de que o campo estava NA TELA: sem ela, o vazio não
                      tira o responsável no servidor (D1 da 11ª). */}
                  <input type="hidden" name="_responsavelNaTela" value="1" />
                  <select id={idResponsavel} name="owner_id" className="field"
                    value={ownerId} onChange={e => { escolheuResponsavel.current = true; setOwnerId(e.target.value) }}>
                    <option value="">Sem responsável</option>
                    {/* Responsável que saiu da lista (desativado) segue como
                        opção: salvar sem mexer não pode tirá-lo em silêncio. */}
                    {existing?.owner_id && !responsaveis.pessoas.some(p => p.id === existing.owner_id) && (
                      <option value={existing.owner_id}>{existing.owner_name ?? 'Pessoa desativada'}</option>
                    )}
                    {responsaveis.pessoas.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              ) : isEdit && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <Label>Responsável</Label>
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: existing?.owner_name ? 'var(--text)' : 'var(--text-faint)' }}>
                    {existing?.owner_name ?? 'Sem responsável'}
                  </p>
                </div>
              )}

              {/* Tags */}
              <div>
                <p style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>TAGS</span>
                  <Dica rotulo="Sobre as tags">As tags são da pessoa: as mesmas da ficha e do inbox, e valem em todo filtro. Uma nova, a Admin da rede cria em Configurações → Tags.</Dica>
                </p>

                {/* D7 da 18ª: escolhe pelo vocabulário da rede, como a ficha e o inbox —
                    a entrada livre criava tag (o gatilho a põe no vocabulário). */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {/* A2 da 30ª (CLAUDE.md §14): com o CRM em Ver, só as tags — sem o "x" nem o "Editar tags". */}
                  {tags.map(t => (
                    <TagBadge key={t} label={t} size="sm" onRemove={somenteLeitura ? undefined : () => removeTag(t)} />
                  ))}
                  {somenteLeitura && tags.length === 0 && (
                    <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>Sem tags</span>
                  )}
                  {!somenteLeitura && <TagPicker selecionadas={tags} disponiveis={suggestedTags} onChange={setTags} />}
                </div>
              </div>

              {/* Observações */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <Label htmlFor={idObservacoes}>Observações</Label>
                <textarea id={idObservacoes} name="notes" rows={3} className="field"
                  defaultValue={existing?.notes ?? ''}
                  placeholder={exemplo('Interesse, contexto, próximos passos…')}
                  style={{ resize: somenteLeitura ? 'none' : 'vertical' }} />
              </div>

              {/* A42 da 9ª: o lembrete de retorno. No dia, quem tem o lead é
                  avisado no sino — o card não anda sozinho (princípio 6). */}
              <div data-lembrete-de-retorno style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>LEMBRETE DE RETORNO</span>
                  <Dica rotulo="Sobre o lembrete de retorno">
                    No dia, quem é o responsável pela oportunidade recebe o lembrete no sino. O card não muda de etapa sozinho.
                  </Dica>
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: '0 0 170px' }}>
                    <span className="field-label">Retornar em</span>
                    {/* A9 da 38ª: para quem só vê, a data é texto (o campo de data mostraria "dd/mm/aaaa"). */}
                    {somenteLeitura ? (
                      <input name="retornar_em" type="text" className="field" readOnly
                        defaultValue={formatDia(existing?.retornar_em) ?? ''} placeholder="—" />
                    ) : (
                      <input name="retornar_em" type="date" className="field" defaultValue={existing?.retornar_em ?? ''} />
                    )}
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: '1 1 220px' }}>
                    <span className="field-label">O que fazer no retorno</span>
                    <input name="retornar_obs" type="text" className="field" maxLength={200}
                      defaultValue={existing?.retornar_obs ?? ''} placeholder={exemplo('Ex.: ligar para falar do orçamento')} />
                  </label>
                </div>
              </div>

              </fieldset>

              {/* Histórico — só na edição: card que ainda não existe não tem
                  passado, e a consulta seria por um id inexistente. */}
              {isEdit && aberto && (
                <div style={{ borderTop: '1px solid var(--hairline)', paddingTop: 16 }}>
                  <LeadTimeline leadId={existing!.id} />
                </div>
              )}

              {/* Feedback */}
              {faltaResponder && fichaDoFone && !resposta && (
                <p data-falta-responder style={{ color: 'var(--warning)', background: 'var(--warning-soft)', borderRadius: 8, padding: '8px 12px', fontSize: 'var(--text-xs-sz)', fontWeight: 700 }}>
                  Responda antes de criar: este telefone é {fichaDoFone.nome ? `da ficha de ${fichaDoFone.nome}` : 'de uma cliente da rede'}. É a mesma pessoa? (logo abaixo do telefone)
                </p>
              )}
              {state?.error && !('jaExisteAberta' in state) && (
                <p style={{ color: 'var(--warning)', background: 'var(--warning-soft)', borderRadius: 8, padding: '8px 12px', fontSize: 'var(--text-xs-sz)', fontWeight: 700 }}>
                  {state.error}
                </p>
              )}
              {/* OP-05 (D1 da 58ª): a duplicata no mesmo funil, como no painel do inbox. */}
              {jaExisteAberta && !pending && (
                <div data-ja-existe-aberta role="alert" style={{
                  fontSize: 'var(--text-xs-sz)', lineHeight: 1.5, color: 'var(--warning)',
                  background: 'var(--warning-soft)', border: '1px solid var(--warning-border)', borderRadius: 8, padding: '8px 12px',
                }}>
                  {state?.error}{' '}
                  <button type="button"
                    onClick={() => {
                      close()
                      router.push(rotaComParams(pathname, new URLSearchParams(window.location.search), { lead: jaExisteAberta, contato: null }))
                    }}
                    style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontWeight: 800, color: 'var(--warning)', textDecoration: 'underline', fontFamily: 'inherit', fontSize: 'inherit' }}>
                    Ver a que existe
                  </button>
                  {' · '}
                  <button type="button"
                    onClick={() => { criarMesmoAssim.current = true; formRef.current?.requestSubmit() }}
                    style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontWeight: 800, color: 'var(--warning)', textDecoration: 'underline', fontFamily: 'inherit', fontSize: 'inherit' }}>
                    Criar mesmo assim
                  </button>
                </div>
              )}
              {state?.success && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--success)', fontSize: 'var(--text-xs-sz)', fontWeight: 700 }}>
                  <CheckCircle2 size={14} />
                  {isEdit ? 'Oportunidade atualizada.' : 'Oportunidade criada.'}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button type="button" onClick={close} className="btn-secondary" disabled={pending}>
                  {somenteLeitura ? 'Fechar' : 'Cancelar'}
                </button>
                {!somenteLeitura && (
                <button type="submit" disabled={pending} className="btn-primary">
                  <UserPlus size={15} />
                  {pending ? (isEdit ? 'Salvando…' : 'Criando…') : (isEdit ? 'Salvar' : 'Criar oportunidade')}
                </button>
                )}
              </div>
            </form>
          </div>
        </dialog>

        {agendando && existing && agendar && (
          <ScheduleModal
            leadId={existing.id}
            conversationId={null}
            clienteLigado={agendar.clienteId ? existing.name : null}
            clienteId={agendar.clienteId}
            contatoInicial={{ nome: existing.name, telefone: telefoneDoCampo(existing.phone) }}
            procedimentosDeInteresse={(existing.lead_procedures ?? []).map(lp => lp.procedure_id)}
            branches={agendar.unidades}
            onClose={() => setAgendando(false)}
            onScheduled={() => { setAgendando(false); router.refresh() }}
          />
        )}
      </>
    )
  },
)
