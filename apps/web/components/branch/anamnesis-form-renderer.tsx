'use client'

import { useState, useRef, useEffect, forwardRef, useImperativeHandle } from 'react'
import { useHidratado } from '@/lib/use-hidratado'
import Image from 'next/image'
import Link from 'next/link'
import { Save, Upload, X, ImageIcon, CheckCircle2, Syringe, ExternalLink } from 'lucide-react'
import {
  flattenFields, isInjectableMap, emptyInjectableMap, planejamentoDoValor, obrigatoriasVazias, campoVisivel, resumoDasObrigatoriasVazias,
  type AnamnesisField, type AnamnesisRow, type InjectableMapValue,
} from '@/lib/anamnesis'
import { salvarFichaDoProcedimento, uploadAnamnesisPhoto, signAnamnesisPhotos } from '@/actions/anamnesis'
import { InjectableMapField } from '@/components/branch/injectable-map-field'
import { PlanejamentoInjetaveis } from '@/components/branch/planejamento-injetaveis'
import type { ProdutoDoMapa } from '@/lib/injetaveis/medida-do-ponto'
import { useFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'
import { formatDia } from '@estetica-os/utils'

// O planejador de injetáveis é o primeiro campo com valor estruturado — até
// aqui tudo era escalar.
type AnswerValue = string | string[] | InjectableMapValue
export type AnamnesisAnswers = Record<string, AnswerValue>

type SaveArgs = { appointmentId: string; slug: string; answers: Record<string, unknown> }

/**
 * Handle imperativo: salvar via um botão externo ("salvar tudo") e CONFERIR as
 * obrigatórias sem salvar (o "Finalizar" e o "Enviar para a recepção" — revisão
 * do Heitor, 2026-10-29): marca TODOS os campos vazios de uma vez e rola até o
 * primeiro (A30 da 6ª simulação — era um por vez). `faltam` são os rótulos,
 * para a tela dizer a lista inteira; `rolar: false` só marca (outro cartão,
 * mais acima na página, já tem a primeira).
 */
export interface ValidacaoDaFicha { error?: string; faltam?: string[] }
export interface AnamnesisFormHandle {
  save:    () => Promise<{ error?: string }>
  validar: (o?: { rolar?: boolean }) => ValidacaoDaFicha
}

interface Props {
  appointmentId: string
  slug:          string
  formName:      string
  rows:          AnamnesisRow[]
  initial:       AnamnesisAnswers
  canEdit:       boolean
  // Ação de persistência injetável — default: a ficha do procedimento.
  saveAction?:   (args: SaveArgs) => Promise<{ error?: string; ok?: true }>
  // Oculta o botão de salvar interno (quando um botão externo salva tudo).
  hideSaveButton?: boolean
  /** O planejador de injetáveis fora do plano da rede: o campo dele fica só para ver (2026-10-07). */
  semInjetaveis?: boolean
  /** O texto do botão de salvar (padrão: "Salvar ficha"). */
  rotuloSalvar?: string
  /** Avisa a cada resposta mudada (o rascunho do atendimento e o "Finalizar" a usam — D3). */
  onAnswersChange?: (answers: AnamnesisAnswers) => void
  /**
   * O planejador de injetáveis ligado à CLIENTE (2026-10-29). No atendimento
   * (`clientId` e `branchId`), o campo abre os planejamentos dela — o mesmo
   * planejador de Planejamento → Injetáveis. Na leitura, `linkDoPlanejamento`
   * diz para onde leva o planejamento retratado (nulo: sem link).
   */
  injetaveis?: ContextoDosInjetaveis
  /** O atendimento está em aberto (A19 da 35ª): vai ao contexto como `aoVivo`. */
  planejadorAoVivo?: boolean
  /**
   * A34 da 11ª: as fotos clínicas anexadas NESTE atendimento (que o
   * prontuário mostra no registro dele, PR1a). Na leitura, o campo de foto vazio diz que elas existem — a
   * ficha dizia "Não informado" com duas fotos anexadas.
   */
  fotosDoAtendimento?: number
}

export interface ContextoDosInjetaveis {
  clientId?: string
  branchId?: string
  /**
   * Os produtos que o ponto oferece: os INSUMOS do estoque da unidade, com a
   * medida de consumo (A36 — o nome do insumo liga o mapa à baixa). Sempre o
   * estoque: a ficha não tem lista própria (o Heitor, 27/11: "O mapa usa sempre
   * o estoque, e a ficha não pede mais a lista (a proposta)").
   */
  produtos?: ProdutoDoMapa[]
  linkDoPlanejamento?: (mapId: string) => string | null
  /**
   * Cria, edita e registra a aplicação no planejamento: o Atendimento em
   * Gerenciar (o Heitor, 2026-11-23: "o mapa de injetaveis é pra quem realiza
   * atendimento"). Sem ele, o campo abre e escolhe o planejamento da cliente
   * (a ficha é do Prontuário), sem mexer no mapa.
   */
  podeEditar?: boolean
  /**
   * O atendimento está em aberto (A19 da 35ª): na LEITURA, o campo do
   * planejador vazio mostra o planejamento com a aplicação deste atendimento,
   * como a edição (`abrirOAplicado`) — e não "Nenhum ponto marcado".
   */
  aoVivo?: boolean
}

export const AnamnesisFormRenderer = forwardRef<AnamnesisFormHandle, Props>(function AnamnesisFormRenderer(
  { appointmentId, slug, rows, initial, canEdit, saveAction, hideSaveButton, semInjetaveis = false, rotuloSalvar = 'Salvar ficha', onAnswersChange, injetaveis: contexto, planejadorAoVivo = false, fotosDoAtendimento = 0 }, ref,
) {
  const doSave = saveAction ?? salvarFichaDoProcedimento
  // PN-09: sem os injetáveis no plano, o planejador desta ficha fica só para ver, na edição e na leitura.
  const injetaveis = contexto && {
    ...contexto, aoVivo: planejadorAoVivo || contexto.aoVivo, podeEditar: contexto.podeEditar === true && !semInjetaveis,
  }
  const [answers, setAnswers] = useState<AnamnesisAnswers>(initial ?? {})
  const [saving, setSaving]   = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [error, setError]     = useState<string | null>(null)
  // Os campos obrigatórios vazios (A47 de 2026-10-27; TODOS desde o A30 da 6ª
  // simulação): cada um destacado com a mensagem junto dele; a tela rola até o
  // primeiro e põe o foco nele.
  const [invalidos, setInvalidos] = useState<Record<string, string>>({})
  const [alvo, setAlvo] = useState<{ id: string; vez: number } | null>(null)
  const raiz = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!alvo) return
    const campo = Array.from(raiz.current?.querySelectorAll<HTMLElement>('[data-campo]') ?? []).find(e => e.dataset.campo === alvo.id)
    campo?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    campo?.querySelector<HTMLElement>('input, textarea, select, button')?.focus({ preventScroll: true })
  }, [alvo])
  const tirarInvalido = (id: string) => setInvalidos(v => {
    if (!(id in v)) return v
    const { [id]: _tirado, ...resto } = v // eslint-disable-line @typescript-eslint/no-unused-vars
    return resto
  })
  const todosOsCampos = flattenFields({ rows })
  // path da foto → signed URL (temporária) para exibir
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})

  // As fotos já salvas quando a ficha abre — calculadas uma vez, das
  // respostas iniciais. As que chegam depois ganham a URL no upload.
  const [fotosSalvas] = useState(() => flattenFields({ rows })
    .filter(f => f.type === 'photo')
    .map(f => (initial ?? {})[f.id])
    .filter((v): v is string => typeof v === 'string' && !!v))

  // Resolve essas fotos (paths) para signed URLs ao montar.
  useEffect(() => {
    if (fotosSalvas.length === 0) return
    let active = true
    signAnamnesisPhotos(fotosSalvas).then(map => { if (active) setPhotoUrls(prev => ({ ...prev, ...map })) })
    return () => { active = false }
  }, [fotosSalvas])

  function setAnswer(id: string, value: AnswerValue) {
    const next = { ...answers, [id]: value }
    setAnswers(next)
    onAnswersChange?.(next)
    setSavedAt(null)
    tirarInvalido(id)
  }
  function toggleCheckbox(id: string, opt: string) {
    const cur = Array.isArray(answers[id]) ? (answers[id] as string[]) : []
    const next = { ...answers, [id]: cur.includes(opt) ? cur.filter(o => o !== opt) : [...cur, opt] }
    setAnswers(next)
    onAnswersChange?.(next)
    setSavedAt(null)
    tirarInvalido(id)
  }

  /**
   * As obrigatórias vazias, TODAS apontadas na tela (destaca cada uma; rola e
   * foca a primeira). O planejador sem o recurso de injetáveis fica só para
   * ver: não barra.
   */
  function validar(o: { rolar?: boolean } = {}): ValidacaoDaFicha {
    const vazias = obrigatoriasVazias(rows, answers, semInjetaveis ? ['injectable_map'] : [])
    // A15 da 35ª (FI-07, AT-05): em LEITURA (quem vê e não escreve o prontuário)
    // a ficha também diz o que falta, antes do "Confirmar conclusão" — a trava é
    // a mesma do servidor. Não marca campo: ela não o preenche.
    if (!canEdit) {
      if (!vazias.length) return {}
      return { error: resumoDasObrigatoriasVazias(vazias.map(f => f.label))!, faltam: vazias.map(f => f.label) }
    }
    setError(null); setInvalidos({})
    const primeira = vazias[0]
    if (!primeira) return {}
    const marcados: Record<string, string> = {}
    for (const f of vazias) marcados[f.id] = `Preencha "${f.label}".`
    // A12 da 18ª: o campo já diz `Preencha "…".`; o aviso de baixo resume, sem repetir.
    const msg = resumoDasObrigatoriasVazias(vazias.map(f => f.label))!
    setError(msg); setInvalidos(marcados)
    if (o.rolar !== false) setAlvo(a => ({ id: primeira.id, vez: (a?.vez ?? 0) + 1 }))
    return { error: msg, faltam: vazias.map(f => f.label) }
  }

  async function save(): Promise<{ error?: string }> {
    if (!canEdit) return {}
    const v = validar()
    if (v.error) return v
    setSaving(true)
    const res = await doSave({ appointmentId, slug, answers })
    setSaving(false)
    if (res.error) { setError(res.error); return { error: res.error } }
    setSavedAt(Date.now())
    return {}
  }

  useImperativeHandle(ref, () => ({ save, validar }))

  return (
    <div ref={raiz} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {rows.map(row => {
          // O campo que depende de outra resposta só aparece com ela (atend-15: o "Quais alergias?" no "Sim").
          const visiveis = row.fields.filter(f => campoVisivel(f, answers, todosOsCampos))
          if (!visiveis.length) return null
          return (
          <div key={row.id} className="anamnesis-row" data-cols={visiveis.length}>
            {visiveis.map(f => (
              <FieldView
                key={f.id} field={f} value={answers[f.id]} canEdit={canEdit && !(semInjetaveis && f.type === 'injectable_map')}
                appointmentId={appointmentId} slug={slug} injetaveis={injetaveis} fotosDoAtendimento={fotosDoAtendimento}
                erro={invalidos[f.id]}
                photoUrl={typeof answers[f.id] === 'string' ? photoUrls[answers[f.id] as string] : undefined}
                onPhotoUploaded={(path, url) => setPhotoUrls(m => ({ ...m, [path]: url }))}
                onChange={v => setAnswer(f.id, v)}
                onToggle={opt => toggleCheckbox(f.id, opt)}
              />
            ))}
          </div>
          )
        })}
      </div>

      {error && <p style={{ color: 'var(--danger)', fontSize: 'var(--text-sm-sz)', fontWeight: 600 }}>{error}</p>}

      {canEdit && !hideSaveButton && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 2 }}>
          <button type="button" onClick={save} disabled={saving} className="btn-primary" style={{ fontSize: 'var(--text-base-sz)' }}>
            <Save size={14} /> {saving ? 'Salvando…' : rotuloSalvar}
          </button>
          {savedAt && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-sm-sz)', color: 'var(--success)', fontWeight: 700 }}>
              <CheckCircle2 size={13} /> Salvo
            </span>
          )}
        </div>
      )}
    </div>
  )
})

const labelStyle: React.CSSProperties = {
  fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', marginBottom: 6, display: 'block',
}

function FieldView({ field: f, value, canEdit, appointmentId, slug, injetaveis, fotosDoAtendimento = 0, photoUrl, erro, onPhotoUploaded, onChange, onToggle }: {
  fotosDoAtendimento?: number
  field: AnamnesisField
  value: AnswerValue | undefined
  canEdit: boolean
  appointmentId: string
  slug: string
  injetaveis?: ContextoDosInjetaveis
  photoUrl?: string
  /** A mensagem de validação deste campo (o primeiro obrigatório vazio). */
  erro?: string
  onPhotoUploaded: (path: string, url: string) => void
  onChange: (v: AnswerValue) => void
  onToggle: (opt: string) => void
}) {
  // A resposta dada antes de a tela hidratar não chegava às respostas (o
  // "Fototipo" voltava a "Selecione…", na 48ª): como os botões do atendimento,
  // o campo fica desligado até o navegador hidratar a tela.
  const hidratado = useHidratado()
  // Seção (título)
  if (f.type === 'section') {
    return (
      <div style={{ marginTop: 6, paddingBottom: 4, borderBottom: '1px solid var(--hairline)' }}>
        <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 800, color: 'var(--brand)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{f.label}</p>
      </div>
    )
  }

  const req = f.required ? <span style={{ color: 'var(--brand)' }}> *</span> : null

  // Modo leitura
  if (!canEdit) {
    return (
      <div data-campo={f.id}>
        <span style={labelStyle}>{f.label}</span>
        <ReadOnlyValue field={f} value={value} photoUrl={photoUrl} linkDoPlanejamento={injetaveis?.linkDoPlanejamento} fotosDoAtendimento={fotosDoAtendimento}
          injetaveis={injetaveis} appointmentId={appointmentId} slug={slug} />
      </div>
    )
  }

  const str = typeof value === 'string' ? value : ''
  // O rótulo ligado ao campo (2026-10-21; a simulação viu a ficha de saúde
  // com rótulos soltos). Para as opções (rádio, caixas), o grupo leva o nome.
  const idDoCampo = `campo-${f.id}`
  const idDoRotulo = `rotulo-${f.id}`

  // `data-campo`: o id da pergunta — é por ele que um teste acha o campo (o
  // rótulo não é único: o bloco de fora também o contém).
  return (
    <div data-campo={f.id} data-invalido={erro ? 'true' : undefined}
      style={erro ? { borderLeft: '3px solid var(--danger)', paddingLeft: 10 } : undefined}>
      <label id={idDoRotulo} htmlFor={idDoCampo} style={labelStyle}>{f.label}{req}</label>
      {erro && <p role="alert" style={{ color: 'var(--danger)', fontSize: 'var(--text-sm-sz)', fontWeight: 600, marginBottom: 6 }}>{erro}</p>}
      {f.help && <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: -3, marginBottom: 6 }}>{f.help}</p>}

      {f.type === 'text' && (
        <input id={idDoCampo} className="field" disabled={!hidratado} value={str} placeholder={f.placeholder} onChange={e => onChange(e.target.value)} />
      )}
      {f.type === 'textarea' && (
        <textarea id={idDoCampo} className="field" disabled={!hidratado} rows={3} value={str} placeholder={f.placeholder} onChange={e => onChange(e.target.value)} style={{ resize: 'vertical' }} />
      )}
      {f.type === 'number' && (
        <input id={idDoCampo} type="number" className="field" disabled={!hidratado} value={str} placeholder={f.placeholder} onChange={e => onChange(e.target.value)} />
      )}
      {f.type === 'date' && (
        <input id={idDoCampo} type="date" className="field" disabled={!hidratado} value={str} onChange={e => onChange(e.target.value)} />
      )}
      {f.type === 'select' && (
        <select id={idDoCampo} className="field" disabled={!hidratado} value={str} onChange={e => onChange(e.target.value)}>
          <option value="">Selecione…</option>
          {(f.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
      {f.type === 'radio' && (
        <div role="radiogroup" aria-labelledby={idDoRotulo} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {(f.options ?? []).map(o => (
            <label key={o} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 'var(--text-base-sz)', color: 'var(--text-soft)' }}>
              <input type="radio" name={f.id} disabled={!hidratado} checked={str === o} onChange={() => onChange(o)} style={{ accentColor: 'var(--brand)' }} />
              {o}
            </label>
          ))}
        </div>
      )}
      {f.type === 'checkbox' && (
        <div role="group" aria-labelledby={idDoRotulo} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {(f.options ?? []).map(o => {
            const checked = Array.isArray(value) && value.includes(o)
            return (
              <label key={o} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 'var(--text-base-sz)', color: 'var(--text-soft)' }}>
                <input type="checkbox" disabled={!hidratado} checked={checked} onChange={() => onToggle(o)} style={{ accentColor: 'var(--brand)', width: 15, height: 15 }} />
                {o}
              </label>
            )
          })}
        </div>
      )}
      {f.type === 'injectable_map' && (
        <CampoDoPlanejador value={value} appointmentId={appointmentId} slug={slug} injetaveis={injetaveis} onChange={onChange} />
      )}
      {f.type === 'photo' && (
        <PhotoField path={str} displayUrl={photoUrl} appointmentId={appointmentId} onChange={onChange} onUploaded={onPhotoUploaded} />
      )}
    </div>
  )
}

function ReadOnlyValue({ field: f, value, photoUrl, linkDoPlanejamento, fotosDoAtendimento = 0, injetaveis, appointmentId = '', slug = '' }: {
  field: AnamnesisField; value: AnswerValue | undefined; photoUrl?: string
  linkDoPlanejamento?: (mapId: string) => string | null
  fotosDoAtendimento?: number
  injetaveis?: ContextoDosInjetaveis
  appointmentId?: string
  slug?: string
}) {
  if (f.type === 'photo') {
    if (typeof value === 'string' && value && photoUrl) {
      return <Image unoptimized src={photoUrl} alt={f.label} width={220} height={220} style={{ width: 'auto', height: 'auto', maxWidth: 220, borderRadius: 10, border: '1px solid var(--border)' }} />
    }
    if (!value && fotosDoAtendimento > 0) {
      // A34 da 11ª (princípio 3): a foto foi anexada pelo cartão "Fotos do
      // atendimento", não por este campo — a ficha diz onde ela está (no
      // mesmo registro, desde o PR1a).
      return (
        <p data-fotos-na-ficha style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text)' }}>
          {fotosDoAtendimento === 1 ? '1 foto deste atendimento' : `${fotosDoAtendimento} fotos deste atendimento`}, em Fotos do atendimento, neste registro.
        </p>
      )
    }
    return <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>{value ? 'Carregando foto…' : 'Não informado'}</p>
  }
  // Antes do fallback: sem este caso o mapa virava "[object Object]" na aba
  // Fichas do perfil do cliente e no pacote de LGPD.
  if (f.type === 'injectable_map') {
    // O retrato do planejamento da cliente (2026-10-29): o que foi planejado
    // naquele dia, mesmo que o planejamento tenha mudado depois.
    const plan = planejamentoDoValor(value)
    if (plan && isInjectableMap(value)) {
      return <RetratoDoPlanejamento valor={value} nome={plan.nome} link={linkDoPlanejamento?.(plan.id) ?? null} />
    }
    if (!isInjectableMap(value) || value.points.length === 0) {
      // A19 da 35ª: no atendimento em aberto, o campo vazio mostra a aplicação
      // registrada pela sub-aba do mapa, como a edição.
      if (injetaveis?.aoVivo && injetaveis.clientId && injetaveis.branchId && appointmentId) {
        return <PlanejadorEmLeitura injetaveis={injetaveis} clientId={injetaveis.clientId} branchId={injetaveis.branchId}
          appointmentId={appointmentId} slug={slug} produtos={injetaveis.produtos ?? []} />
      }
      return <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>Nenhum ponto marcado</p>
    }
    return <InjectableMapField value={value} products={[]} canEdit={false} onChange={() => {}} />
  }

  // `isInjectableMap` aqui não é redundante: trocar o tipo de um campo no
  // construtor deixa a resposta antiga órfã, e um mapa caindo no ramo de texto
  // imprimiria "[object Object]".
  // D9 da 34ª: a data é um dia (sem hora): dd/mm/aaaa, como gravado (formatDia — CLAUDE.md §14).
  const text = Array.isArray(value) ? value.join(', ')
    : isInjectableMap(value) ? ''
    : f.type === 'date' && value ? (formatDia(value) ?? value)
    : (value ?? '')
  return (
    <p style={{ fontSize: 'var(--text-base-sz)', color: text ? 'var(--text)' : 'var(--text-faint)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
      {text || 'Não informado'}
    </p>
  )
}

/**
 * O planejador no campo vazio da ficha em LEITURA (A19 da 35ª): o mesmo
 * PlanejamentoInjetaveis da edição, que abre sozinho o planejamento com a
 * aplicação deste atendimento (`abrirOAplicado`). O aberto fica aqui: a ficha
 * de quem só lê não grava nada.
 */
function PlanejadorEmLeitura({ injetaveis, clientId, branchId, appointmentId, slug, produtos }: {
  injetaveis: ContextoDosInjetaveis; clientId: string; branchId: string; appointmentId: string; slug: string; produtos: ProdutoDoMapa[]
}) {
  const [aberto, setAberto] = useState<string | null>(null)
  return (
    <PlanejamentoInjetaveis
      clientId={clientId} branchId={branchId} slug={slug} appointmentId={appointmentId}
      produtos={produtos} podeEditar={injetaveis.podeEditar === true}
      abertoId={aberto} onAbrir={setAberto} abrirOAplicado
    />
  )
}

const dicaStyle: React.CSSProperties = { fontSize: 'var(--text-2xs)', color: 'var(--text-muted)' }

/**
 * O campo "Planejador de injetáveis" no atendimento (pedido do Heitor,
 * 2026-10-29): a porta para o planejador de VERDADE. Lista os planejamentos
 * da cliente para abrir um já feito, cria um novo (nasce ligado a ela) e abre
 * o MESMO planejador de Planejamento → Injetáveis — com o "Registrar
 * aplicação", porque está no atendimento. A resposta guarda só QUAL
 * planejamento está aberto; o retrato dos pontos o servidor tira ao salvar a
 * ficha ou finalizar (`retratarInjetaveis`). Voltar à lista é tirar o
 * planejamento da ficha.
 *
 * A ficha antiga, com o mapa SOLTO, continua como está, só para ler. Sem a
 * cliente (um renderizador fora do atendimento), o mapa solto de antes.
 */
function CampoDoPlanejador({ value, appointmentId, slug, injetaveis, onChange }: {
  value: AnswerValue | undefined
  appointmentId: string
  slug: string
  injetaveis?: ContextoDosInjetaveis
  onChange: (v: AnswerValue) => void
}) {
  const plan = planejamentoDoValor(value)
  if (!plan && isInjectableMap(value) && value.points.length > 0 && injetaveis?.clientId) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {/* O "por que só se lê" mora na dica (2026-11-16); à vista, o estado. */}
        <p style={{ ...dicaStyle, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>Só para ler</span>
          <Dica rotulo="Sobre este mapa">Mapa registrado antes de o planejador abrir os planejamentos da cliente. Fica como está, só para ler.</Dica>
        </p>
        <InjectableMapField value={value} products={[]} canEdit={false} onChange={() => {}} />
      </div>
    )
  }
  if (!injetaveis?.clientId || !injetaveis.branchId) {
    return (
      <InjectableMapField
        value={isInjectableMap(value) ? value : emptyInjectableMap()}
        products={injetaveis?.produtos ?? []}
        canEdit
        onChange={onChange}
      />
    )
  }
  return (
    <div data-planejador-da-ficha style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Com o planejamento aberto, o "quando a ficha o guarda" mora na dica (2026-11-16);
          sem ele, fica à vista o que fazer agora. */}
      {plan ? (
        <p style={{ ...dicaStyle, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>Ligado a esta ficha</span>
          <Dica rotulo="Quando a ficha guarda o planejamento">
            A ficha guarda este planejamento como ele estiver salvo ao salvar a ficha ou finalizar o atendimento.
          </Dica>
        </p>
      ) : (
        <p style={dicaStyle}>Abra um planejamento da cliente ou crie um novo: ele fica ligado a esta ficha.</p>
      )}
      <PlanejamentoInjetaveis
        clientId={injetaveis.clientId}
        branchId={injetaveis.branchId}
        slug={slug}
        appointmentId={appointmentId}
        produtos={injetaveis.produtos ?? []}
        podeEditar={injetaveis.podeEditar === true}
        abertoId={plan?.id ?? null}
        onAbrir={id => onChange(id ? { ...emptyInjectableMap(), planejamento: { id, nome: '' } } : emptyInjectableMap())}
        abrirOAplicado={!plan && !(isInjectableMap(value) && value.points.length > 0)}
      />
    </div>
  )
}

/** O retrato do planejamento na ficha lida: o nome, de quando, o link (se a pessoa pode abri-lo) e os pontos. */
function RetratoDoPlanejamento({ valor, nome, link }: {
  valor: InjectableMapValue; nome: string; link: string | null
}) {
  const fuso = useFuso()
  const quando = valor.retratoEm ? new Date(valor.retratoEm) : null
  return (
    <div data-retrato-do-planejamento style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Syringe size={13} style={{ color: 'var(--brand)', flexShrink: 0 }} />
        <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)' }}>
          {nome || 'Planejamento sem nome'}
        </span>
        {quando && !Number.isNaN(quando.getTime()) && (
          <span style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)' }}>
            como estava em {quando.toLocaleDateString('pt-BR', { timeZone: fuso })}
          </span>
        )}
        <span style={{ flex: 1 }} />
        {link && (
          <Link href={link} className="btn-ghost"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'var(--text-sm-sz)', padding: '5px 10px', textDecoration: 'none' }}>
            <ExternalLink size={12} /> Abrir planejamento
          </Link>
        )}
      </div>
      {valor.points.length === 0
        ? <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-faint)' }}>Nenhum ponto marcado</p>
        : <InjectableMapField value={valor} products={[]} canEdit={false} onChange={() => {}} />}
    </div>
  )
}

function PhotoField({ path, displayUrl, appointmentId, onChange, onUploaded }: { path: string; displayUrl?: string; appointmentId: string; onChange: (v: string) => void; onUploaded: (path: string, url: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function handleFile(file: File) {
    setUploading(true); setErr(null)
    const fd = new FormData()
    fd.append('file', file)
    fd.append('appointment_id', appointmentId)
    const res = await uploadAnamnesisPhoto(fd)
    setUploading(false)
    if (res.error) { setErr(res.error); return }
    if (res.path) { onChange(res.path); if (res.url) onUploaded(res.path, res.url) }
  }

  return (
    <div>
      <input
        ref={inputRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }}
      />
      {path && displayUrl ? (
        <div style={{ position: 'relative', display: 'inline-block' }}>
          <Image unoptimized src={displayUrl} alt="Foto" width={220} height={220} style={{ width: 'auto', height: 'auto', maxWidth: 220, borderRadius: 10, border: '1px solid var(--border)', display: 'block' }} />
          <button
            type="button" onClick={() => onChange('')} title="Remover"
            style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 8, border: 'none', background: 'rgba(0,0,0,0.55)', color: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <X size={14} />
          </button>
        </div>
      ) : path ? (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-app)', color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>
          <ImageIcon size={16} /> Carregando foto…
          <button type="button" onClick={() => onChange('')} title="Remover" style={{ border: 'none', background: 'none', color: 'var(--text-faint)', cursor: 'pointer', display: 'flex' }}><X size={14} /></button>
        </div>
      ) : (
        <button
          type="button" onClick={() => inputRef.current?.click()} disabled={uploading}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, border: '1.5px dashed var(--border)', background: 'var(--bg-app)', color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)', fontWeight: 600, cursor: 'pointer' }}
        >
          {uploading ? <ImageIcon size={16} /> : <Upload size={16} />}
          {uploading ? 'Enviando…' : 'Enviar foto'}
        </button>
      )}
      {err && <p style={{ color: 'var(--danger)', fontSize: 'var(--text-sm-sz)', marginTop: 6 }}>{err}</p>}
    </div>
  )
}
