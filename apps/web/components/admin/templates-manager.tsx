'use client'

import { useState, useTransition, useMemo, useId } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Plus, Trash2, Send, RefreshCw, AlertCircle, CheckCircle2, X, Braces,
} from 'lucide-react'
import {
  saveTemplate, submitTemplate, deleteTemplate, syncTemplates, subirImagemDoTemplate,
  type MessageTemplate, type TemplateInput, type NumeroDoTemplate,
} from '@/actions/message-templates'
import { PickerCompacto } from '@/components/shared/picker-compacto'
import {
  CATEGORIAS, STATUS_META, LIMITES, extrairVariaveis, interpolar, normalizarNome,
  type TemplateButton, type TemplateCategoria, type TemplateStatus,
} from '@/lib/templates/core'
import { categoriaDoTemplate, precoDaCategoria, formatarPreco } from '@/lib/whatsapp/cobranca'
import { EscolherImagem } from '@/components/shared/escolher-imagem'
import { Dica } from '@/components/shared/dica'

const IDIOMAS = [
  { code: 'pt_BR', label: 'Português (Brasil)' },
  { code: 'en_US', label: 'Inglês (EUA)' },
  { code: 'es_ES', label: 'Espanhol' },
]

const TOM_STATUS = {
  neutro: { bg: 'var(--bg-app)', color: 'var(--text-muted)', border: 'var(--border)' },
  espera: { bg: 'var(--warning-soft)', color: 'var(--warning)', border: 'color-mix(in srgb, var(--cat-5) 20%, transparent)' },
  ok:     { bg: 'var(--success-bg)', color: 'var(--success)', border: 'color-mix(in srgb, var(--success) 20%, transparent)' },
  erro:   { bg: 'var(--danger-soft)', color: 'var(--danger)', border: 'color-mix(in srgb, var(--danger) 20%, transparent)' },
} as const

function StatusChip({ status }: { status: TemplateStatus }) {
  const meta = STATUS_META[status]
  const tom  = TOM_STATUS[meta.tom]
  return (
    <span style={{
      fontSize: 'var(--text-overline)', fontWeight: 700, padding: '2px 8px', borderRadius: 99,
      background: tom.bg, color: tom.color, border: `1px solid ${tom.border}`,
      whiteSpace: 'nowrap',
    }}>
      {meta.label}
    </span>
  )
}

/** Rascunho vazio — corpo já com uma variável, que é o caso comum. */
function novoRascunho(numeros: NumeroDoTemplate[]): TemplateInput {
  return {
    name: '', category: 'UTILITY', language: 'pt_BR',
    header_text: null, body_text: '', footer_text: null,
    buttons: [], example_values: {},
    // Com um número só não há o que escolher; com mais, a pessoa escolhe.
    numeroId: numeros.length === 1 ? numeros[0]!.id : '',
  }
}

function paraInput(t: MessageTemplate): TemplateInput {
  return {
    id: t.id, name: t.name, category: t.category, language: t.language,
    header_text: t.header_text, body_text: t.body_text, footer_text: t.footer_text,
    buttons: t.buttons ?? [], example_values: t.example_values ?? {},
    header_formato: t.header_formato, header_imagem_path: t.header_imagem_path,
  }
}

// --- Pré-visualização --------------------------------------------------------

function Previa({ form, imagemUrl }: { form: TemplateInput; imagemUrl: string | null }) {
  const valores = form.example_values ?? {}
  return (
    <div style={{
      background: '#ece5dd', borderRadius: 'var(--radius-field-token)', padding: 14,
      display: 'flex', flexDirection: 'column', gap: 6,
    }}>
      <p className="overline" style={{ color: 'var(--text-muted)', margin: 0 }}>Prévia</p>
      <div style={{
        background: 'var(--surface)', borderRadius: '10px 10px 10px 2px',
        padding: '8px 10px', maxWidth: 300,
        boxShadow: 'none',
        fontSize: 'var(--text-base-sz)', lineHeight: 1.45, color: '#111b21',
      }}>
        {form.header_formato === 'IMAGE' && imagemUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- link temporário do bucket privado
          <img src={imagemUrl} alt="" style={{ width: '100%', borderRadius: 6, marginBottom: 6, display: 'block' }} />
        )}
        {form.header_formato !== 'IMAGE' && form.header_text && (
          <p style={{ margin: '0 0 4px', fontWeight: 800 }}>
            {interpolar(form.header_text, valores)}
          </p>
        )}
        <p style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {form.body_text
            ? interpolar(form.body_text, valores)
            : <span style={{ color: 'var(--text-faint)' }}>O corpo da mensagem aparece aqui.</span>}
        </p>
        {form.footer_text && (
          <p style={{ margin: '6px 0 0', fontSize: 'var(--text-2xs)', color: '#667781' }}>
            {form.footer_text}
          </p>
        )}
        {form.buttons.length > 0 && (
          <div style={{ marginTop: 8, borderTop: '1px solid #e9edef', paddingTop: 4 }}>
            {form.buttons.map((b, i) => (
              <div key={i} style={{
                textAlign: 'center', color: 'var(--info)', fontSize: 'var(--text-sm-sz)',
                fontWeight: 600, padding: '5px 0',
                borderTop: i > 0 ? '1px solid #e9edef' : 'none',
              }}>
                {b.text || 'Botão'}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// --- Editor ------------------------------------------------------------------

/**
 * Um campo do template. `dica` é a explicação do campo, no "i" ao lado do
 * rótulo (2026-11-16 — era a linha cinza embaixo); `hint` fica à vista e é só
 * para o estado do que se digitou ("Vai ser salvo como …").
 */
function Campo({
  label, value, onChange, placeholder, max, hint, dica, multiline, disabled,
}: {
  label: string; value: string; onChange: (v: string) => void
  placeholder?: string; max?: number; hint?: string; dica?: string
  multiline?: boolean; disabled?: boolean
}) {
  const Tag = multiline ? 'textarea' : 'input'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <label className="overline" style={{ color: 'var(--text-muted)' }}>{label}</label>
          {dica && <Dica rotulo={`Sobre o campo ${label.replace(/ \(opcional\)$/, '')}`}>{dica}</Dica>}
        </span>
        {max && (
          <span style={{
            fontSize: 'var(--text-overline)',
            color: value.length > max ? 'var(--danger)' : 'var(--text-faint)',
            fontWeight: value.length > max ? 700 : 400,
          }}>
            {value.length}/{max}
          </span>
        )}
      </div>
      <Tag
        value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="field"
        rows={multiline ? 5 : undefined}
        style={{ fontSize: 'var(--text-base-sz)', resize: multiline ? 'vertical' : undefined }}
      />
      {hint && <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', margin: 0 }}>{hint}</p>}
    </div>
  )
}

function Aviso({ tom, children }: { tom: 'erro' | 'ok' | 'espera'; children: React.ReactNode }) {
  const t = TOM_STATUS[tom]
  return (
    <div style={{
      display: 'flex', alignItems: 'flex-start', gap: 8,
      padding: '9px 12px', borderRadius: 8,
      background: t.bg, border: `1px solid ${t.border}`,
      fontSize: 'var(--text-sm-sz)', color: t.color, fontWeight: 600,
    }}>
      {tom === 'ok' ? <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                    : <AlertCircle  size={14} style={{ flexShrink: 0, marginTop: 1 }} />}
      <div style={{ flex: 1 }}>{children}</div>
    </div>
  )
}

// --- Tela --------------------------------------------------------------------

export function TemplatesManager({
  initial, numeros, podeEditar,
}: {
  initial:    MessageTemplate[]
  /** Os números oficiais LIGADOS. Sem nenhum, não há template para ver nem criar. */
  numeros:    NumeroDoTemplate[]
  podeEditar: boolean
}) {
  const router = useRouter()
  const idNumero = useId()
  const [selId,  setSelId]  = useState<string | 'novo' | null>(null)
  const [form,   setForm]   = useState<TemplateInput>(() => novoRascunho(numeros))
  const [imagemUrl, setImagemUrl] = useState<string | null>(null)
  /** O filtro da lista: o id de um número, ou '' para todos. */
  const [filtroNumero, setFiltroNumero] = useState('')
  const [erros,  setErros]  = useState<string[]>([])
  const [aviso,  setAviso]  = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [isSync,    startSync]       = useTransition()

  const selecionado = initial.find(t => t.id === selId) ?? null
  // Nome, idioma e categoria são imutáveis na Meta depois da submissão.
  const jaSubmetido = !!selecionado?.meta_template_id
  // Importado da Meta e que o sistema não envia: só se olha (e se apaga).
  const somenteLeitura = !!selecionado?.nao_suportado
  const editavel = podeEditar && !somenteLeitura

  /** O template é da CONTA; "os números dele" são os ligados dessa conta. */
  const numerosDaConta = (waba: string | null) => numeros.filter(n => n.wabaId === waba)
  const wabaDoFiltro = numeros.find(n => n.id === filtroNumero)?.wabaId
  const lista = wabaDoFiltro ? initial.filter(t => t.waba_id === wabaDoFiltro) : initial

  const variaveis = useMemo(
    () => extrairVariaveis(form.header_formato === 'IMAGE' ? null : form.header_text, form.body_text),
    [form.header_formato, form.header_text, form.body_text],
  )

  function abrir(t: MessageTemplate | 'novo') {
    setErros([]); setAviso(null)
    if (t === 'novo') { setSelId('novo'); setForm(novoRascunho(numeros)); setImagemUrl(null) }
    else              { setSelId(t.id);   setForm(paraInput(t)); setImagemUrl(t.header_imagem_url ?? null) }
  }

  function set<K extends keyof TemplateInput>(k: K, v: TemplateInput[K]) {
    setForm(f => ({ ...f, [k]: v }))
  }

  function inserirVariavel() {
    const nome = window.prompt('Nome da variável (ex.: nome, data, horario)')?.trim()
    if (!nome) return
    const slug = normalizarNome(nome)
    if (!slug) return
    set('body_text', `${form.body_text}{{${slug}}}`)
  }

  function salvar(depois?: (id: string) => void) {
    setErros([]); setAviso(null)
    startTransition(async () => {
      const res = await saveTemplate(form)
      if (res.erros) { setErros(res.erros); return }
      if (!res.ok)   { setErros([res.error ?? 'Erro ao salvar']); return }
      setAviso('Template salvo.')
      if (res.id) { setSelId(res.id); if (depois) depois(res.id) }
      router.refresh()
    })
  }

  function enviarParaAprovacao() {
    // Salvar antes é o que garante que a Meta receba o que está na tela, e não
    // a última versão gravada.
    salvar(id => {
      startTransition(async () => {
        const res = await submitTemplate(id)
        if (res.erros) { setErros(res.erros); return }
        if (!res.ok)   { setErros([res.error ?? 'Erro ao enviar']); return }
        setAviso('Enviado para a Meta. A análise costuma sair em até 24 horas.')
        router.refresh()
      })
    })
  }

  function apagar() {
    if (!selecionado) return
    const aviso = selecionado.meta_template_id
      ? `Apagar "${selecionado.name}" aqui e na Meta? Isso não tem volta.`
      : `Apagar o rascunho "${selecionado.name}"?`
    if (!window.confirm(aviso)) return

    startTransition(async () => {
      const res = await deleteTemplate(selecionado.id)
      if (!res.ok) { setErros([res.error ?? 'Erro ao apagar']); return }
      setSelId(null)
      router.refresh()
    })
  }

  function sincronizar() {
    setErros([]); setAviso(null)
    startSync(async () => {
      const res = await syncTemplates()
      if (!res.ok) { setErros([res.error ?? 'Erro ao sincronizar']); return }
      setAviso(res.atualizados
        ? `${res.atualizados} template${res.atualizados > 1 ? 's' : ''} atualizado${res.atualizados > 1 ? 's' : ''}.`
        : 'Tudo já estava em dia.')
      router.refresh()
    })
  }

  // Sem número oficial ligado não há template para ver, editar nem criar
  // (pedido do Heitor, 2026-10-09): o catálogo é da conta de um número.
  if (numeros.length === 0) {
    return (
      <Aviso tom="espera">
        Conecte um número da API oficial do WhatsApp para ver e criar templates. Ao
        conectar, os templates que a conta já tem na Meta vêm junto.{' '}
        {/* A-CONF3 da 25ª: as integrações são da Admin da rede — o link levava os outros a uma recusa. */}
        {podeEditar ? (
          // A marca do tour: sem número oficial (a rede nova), o "Novo" não existe — o caminho para criar é este.
          <Link href="/admin/settings?tab=integrations" data-tour="templates-novo" style={{ color: 'inherit', fontWeight: 800 }}>
            Ir para as integrações →
          </Link>
        ) : 'Para conectar, peça à Admin da rede.'}
      </Aviso>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {numeros.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <PickerCompacto
            rotuloBotao={numeros.find(n => n.id === filtroNumero)?.label ?? 'Número'}
            opcoes={[{ valor: '', rotulo: 'Todos os números' }, ...numeros.map(n => ({ valor: n.id, rotulo: n.label }))]}
            selecionadas={[filtroNumero]}
            textoListaVazia=""
            classeBotao={filtroNumero ? 'filtro-toggle is-ativo' : 'filtro-toggle'}
            onEscolher={setFiltroNumero}
          />
        </div>
      )}

      {/* `master-detail` já empilha e vira largura cheia abaixo de 900px — mas
          só se ninguém a sobrescrever. O `display: grid` com colunas fixas que
          estava aqui no estilo inline vencia a classe, e a lista de 280px mais o
          detalhe não cabem em um telefone: era esta linha que quebrava a tela. */}
      <div className="master-detail" style={{ gap: 14 }}>
        {/* Lista */}
        <div className="card" style={{ padding: 0, overflow: 'hidden', width: 280, flexShrink: 0 }}>
          <div style={{
            padding: '11px 14px', borderBottom: '1px solid var(--hairline)',
            display: 'flex', gap: 6,
          }}>
            {podeEditar && (
              <button type="button" onClick={() => abrir('novo')} className="btn-primary" data-tour="templates-novo"
                style={{ flex: 1, height: 34, fontSize: 'var(--text-sm-sz)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                <Plus size={14} /> Novo
              </button>
            )}
            {podeEditar && (
              <button type="button" onClick={sincronizar} disabled={isSync} className="btn-ghost"
                title="Reler as contas na Meta (status e templates novos)"
                style={{ height: 34, padding: '0 10px' }}>
                <RefreshCw size={14} className={isSync ? 'animate-spin' : undefined} />
              </button>
            )}
          </div>

          {lista.length === 0 ? (
            <p style={{ padding: 20, fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', margin: 0, lineHeight: 1.5, display: 'flex', alignItems: 'center', gap: 6 }}>
              {initial.length === 0
                ? <>
                    <span>Nenhum template ainda.</span>
                    <Dica rotulo="Para que servem os templates">
                      Eles servem para retomar conversa que passou de 24 horas — lembrete de consulta, retorno, resposta a quem sumiu.
                    </Dica>
                  </>
                : 'Nenhum template neste número.'}
            </p>
          ) : lista.map(t => {
            const ativo = t.id === selId
            return (
              <button
                key={t.id}
                type="button"
                data-template={t.name}
                onClick={() => abrir(t)}
                style={{
                  width: '100%', textAlign: 'left', cursor: 'pointer',
                  padding: '10px 14px', border: 'none',
                  borderBottom: '1px solid var(--hairline)',
                  background: ativo ? 'var(--brand-soft)' : 'transparent',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{
                    fontSize: 'var(--text-sm-sz)', fontWeight: 700,
                    color: ativo ? 'var(--brand)' : 'var(--text)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {t.name}
                  </span>
                  <StatusChip status={t.status} />
                </div>
                <p style={{
                  margin: '3px 0 0', fontSize: 'var(--text-2xs)', color: 'var(--text-faint)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {t.body_text}
                </p>
                <p style={{
                  margin: '3px 0 0', fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', fontWeight: 600,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {numerosDaConta(t.waba_id).map(n => n.label).join(' · ')}
                  {t.nao_suportado && ' · só leitura'}
                </p>
              </button>
            )
          })}
        </div>

        {/* Editor */}
        {selId === null ? (
          <div className="card" style={{
            flex: 1, minWidth: 0,
            padding: 40, textAlign: 'center', color: 'var(--text-faint)', fontSize: 'var(--text-base-sz)',
          }}>
            Escolha um template na lista ou crie um novo.
          </div>
        ) : (
          <div className="card" style={{ flex: 1, minWidth: 0, padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {somenteLeitura && (
              <Aviso tom="espera">
                Este template veio da Meta e não dá para enviar pelo BellarisOS. {selecionado!.nao_suportado}
              </Aviso>
            )}
            {selecionado?.status === 'REJECTED' && (
              <Aviso tom="erro">
                A Meta recusou este template
                {selecionado.rejection_reason ? `: ${selecionado.rejection_reason}` : '.'}{' '}
                Ajuste o texto e salve para reabrir a análise.
              </Aviso>
            )}
            {selecionado?.status === 'PENDING' && (
              <Aviso tom="espera">
                Em análise na Meta. Costuma sair em até 24 horas — use “Sincronizar” para
                conferir.
              </Aviso>
            )}
            {erros.length > 0 && (
              <Aviso tom="erro">
                <ul style={{ margin: 0, paddingLeft: 16 }}>
                  {erros.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              </Aviso>
            )}
            {aviso && <Aviso tom="ok">{aviso}</Aviso>}

            {/* Formulário e prévia: lado a lado quando cabe, empilhados quando
                não. A prévia embaixo continua útil no telefone — é ela que
                mostra como a mensagem chega. */}
            <div className="tpl-editor">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* O número (a conta) em que o template vive: escolhido ao
                    criar, quando há mais de um; fixo depois. */}
                {selId === 'novo' && numeros.length > 1 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <label htmlFor={idNumero} className="overline" style={{ color: 'var(--text-muted)' }}>Número do WhatsApp</label>
                    <select id={idNumero} className="field" value={form.numeroId ?? ''}
                      onChange={e => set('numeroId', e.target.value)}>
                      <option value="" disabled>Escolha o número</option>
                      {numeros.map(n => <option key={n.id} value={n.id}>{n.label}</option>)}
                    </select>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span className="overline" style={{ color: 'var(--text-muted)' }}>Número do WhatsApp</span>
                    <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>
                      {(selId === 'novo'
                        ? numeros
                        : numerosDaConta(selecionado?.waba_id ?? null)).map(n => n.label).join(' · ')}
                    </span>
                  </div>
                )}

                <Campo
                  label="Nome"
                  value={form.name}
                  onChange={v => set('name', v)}
                  placeholder="lembrete_consulta"
                  disabled={!editavel || jaSubmetido}
                  hint={!jaSubmetido && form.name && normalizarNome(form.name) !== form.name
                    ? `Vai ser salvo como "${normalizarNome(form.name)}"`
                    : undefined}
                  dica={jaSubmetido
                    ? 'Não dá para mudar: a Meta identifica o template por este nome.'
                    : 'Só minúsculas, números e underscore.'}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <label className="overline" style={{ color: 'var(--text-muted)' }}>Categoria</label>
                    {/* O que cada categoria é mora na dica (2026-11-16). */}
                    <Dica rotulo="Sobre as categorias">
                      {CATEGORIAS.map((c, i) => (
                        <span key={c.value} style={{ display: 'block', marginTop: i ? 6 : 0 }}>
                          <strong>{c.label}:</strong> {c.hint}
                        </span>
                      ))}
                    </Dica>
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {CATEGORIAS.map(c => {
                      const ativo = form.category === c.value
                      return (
                        <button
                          key={c.value}
                          type="button"
                          disabled={!editavel || jaSubmetido}
                          onClick={() => set('category', c.value as TemplateCategoria)}
                          style={{
                            flex: 1, padding: '8px 10px', borderRadius: 9,
                            cursor: editavel && !jaSubmetido ? 'pointer' : 'default',
                            border: ativo ? '2px solid var(--brand)' : '1.5px solid var(--border)',
                            background: ativo ? 'var(--brand-soft)' : 'var(--bg-app)',
                            color: ativo ? 'var(--brand)' : 'var(--text-muted)',
                            fontWeight: 700, fontSize: 'var(--text-sm-sz)', textAlign: 'left',
                          }}
                        >
                          {c.label}
                        </button>
                      )
                    })}
                  </div>
                  {/* O preço da categoria, da tabela única (lib/whatsapp/cobranca),
                      fica à vista: é o custo de cada envio. Utilidade com cara de
                      promoção a Meta reclassifica — e cobra como marketing, quase
                      dez vezes mais (2026-10-15): isso mora na dica (2026-11-16). */}
                  <p data-preco-da-categoria style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
                    A Meta cobra cerca de{' '}
                    <strong>{formatarPreco(precoDaCategoria(categoriaDoTemplate(form.category)))}</strong>{' '}
                    por mensagem entregue, na conta do WhatsApp da rede.
                    {form.category === 'UTILITY' && <>
                      {' '}
                      <Dica rotulo="Sobre a reclassificação pela Meta">
                        Texto com cara de promoção é reclassificado pela Meta como marketing — e cobrado como tal.
                      </Dica>
                    </>}
                  </p>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <label className="overline" style={{ color: 'var(--text-muted)' }}>Idioma</label>
                  <select
                    value={form.language}
                    disabled={!editavel || jaSubmetido}
                    onChange={e => set('language', e.target.value)}
                    className="field"
                    style={{ fontSize: 'var(--text-base-sz)' }}
                  >
                    {IDIOMAS.map(i => <option key={i.code} value={i.code}>{i.label}</option>)}
                  </select>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span className="overline" style={{ color: 'var(--text-muted)' }}>Cabeçalho</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {([['TEXT', 'Texto'], ['IMAGE', 'Imagem']] as const).map(([v, r]) => {
                      const ativo = (form.header_formato ?? 'TEXT') === v
                      return <button key={v} type="button" disabled={!editavel} aria-pressed={ativo} className={ativo ? 'chip-filtro is-ativo' : 'chip-filtro'} onClick={() => set('header_formato', v)}>{r}</button>
                    })}
                  </div>
                </div>

                {form.header_formato === 'IMAGE' ? (
                  <EscolherImagem nome="imagem-do-cabecalho" rotulo="Imagem do cabeçalho" url={imagemUrl} desligado={!editavel} subir={subirImagemDoTemplate}
                    aoEscolher={i => { set('header_imagem_path', i?.path ?? null); setImagemUrl(i?.url ?? null) }} />
                ) : <Campo
                  label="Texto do cabeçalho (opcional)"
                  value={form.header_text ?? ''}
                  onChange={v => set('header_text', v || null)}
                  placeholder="Sua consulta está chegando"
                  max={LIMITES.cabecalho}
                  disabled={!editavel}
                  dica="Uma linha em negrito no topo. Aceita no máximo uma variável."
                />}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <Campo
                    label="Corpo"
                    value={form.body_text}
                    onChange={v => set('body_text', v)}
                    placeholder="Olá, {{nome}}! Passando para lembrar do seu horário em {{data}}."
                    max={LIMITES.corpo}
                    multiline
                    disabled={!editavel}
                  />
                  {editavel && (
                    <button type="button" onClick={inserirVariavel} className="btn-ghost"
                      style={{ alignSelf: 'flex-start', height: 28, fontSize: 'var(--text-xs-sz)', padding: '0 10px', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Braces size={12} /> Inserir variável
                    </button>
                  )}
                </div>

                <Campo
                  label="Rodapé (opcional)"
                  value={form.footer_text ?? ''}
                  onChange={v => set('footer_text', v || null)}
                  placeholder="Responda SAIR para não receber mais"
                  max={LIMITES.rodape}
                  disabled={!editavel}
                  dica="Linha pequena e cinza no fim. Não aceita variáveis."
                />

                {/* Botões */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <label className="overline" style={{ color: 'var(--text-muted)' }}>
                    Botões (opcional)
                  </label>
                  {form.buttons.map((b, i) => (
                    <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <select
                        value={b.type}
                        disabled={!editavel}
                        onChange={e => {
                          const tipo = e.target.value as TemplateButton['type']
                          set('buttons', form.buttons.map((x, j) =>
                            j === i ? { ...x, type: tipo, url: tipo === 'URL' ? x.url ?? '' : undefined } : x))
                        }}
                        className="field"
                        style={{ fontSize: 'var(--text-sm-sz)', width: 120, flexShrink: 0 }}
                      >
                        <option value="QUICK_REPLY">Resposta</option>
                        <option value="URL">Link</option>
                      </select>
                      <input
                        value={b.text}
                        disabled={!editavel}
                        onChange={e => set('buttons', form.buttons.map((x, j) => j === i ? { ...x, text: e.target.value } : x))}
                        placeholder="Texto do botão"
                        className="field"
                        style={{ fontSize: 'var(--text-sm-sz)', flex: 1 }}
                      />
                      {b.type === 'URL' && (
                        <input
                          value={b.url ?? ''}
                          disabled={!editavel}
                          onChange={e => set('buttons', form.buttons.map((x, j) => j === i ? { ...x, url: e.target.value } : x))}
                          placeholder="https://"
                          className="field"
                          style={{ fontSize: 'var(--text-sm-sz)', flex: 1 }}
                        />
                      )}
                      {editavel && (
                        <button type="button" onClick={() => set('buttons', form.buttons.filter((_, j) => j !== i))}
                          className="btn-ghost" style={{ height: 30, padding: '0 8px' }}>
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                  {editavel && form.buttons.length < LIMITES.botoes && (
                    <button type="button" className="btn-ghost"
                      onClick={() => set('buttons', [...form.buttons, { type: 'QUICK_REPLY', text: '' }])}
                      style={{ alignSelf: 'flex-start', height: 28, fontSize: 'var(--text-xs-sz)', padding: '0 10px' }}>
                      + Adicionar botão
                    </button>
                  )}
                </div>
              </div>

              {/* Coluna direita: prévia e exemplos */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, position: 'sticky', top: 12 }}>
                <Previa form={form} imagemUrl={imagemUrl} />

                {variaveis.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <label className="overline" style={{ color: 'var(--text-muted)' }}>
                        Exemplos das variáveis
                      </label>
                      <Dica rotulo="Para que servem os exemplos">
                        A Meta precisa ver a mensagem preenchida para revisar. Isto não é o
                        valor que o cliente recebe — esse é digitado na hora de enviar.
                      </Dica>
                    </div>
                    {variaveis.map(v => (
                      <div key={v} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <code style={{
                          fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--brand)',
                          background: 'var(--brand-soft)', padding: '3px 7px', borderRadius: 6,
                          whiteSpace: 'nowrap',
                        }}>
                          {`{{${v}}}`}
                        </code>
                        <input
                          value={form.example_values[v] ?? ''}
                          disabled={!editavel}
                          onChange={e => set('example_values', { ...form.example_values, [v]: e.target.value })}
                          placeholder="Ex.: Ana"
                          className="field"
                          style={{ fontSize: 'var(--text-sm-sz)', flex: 1 }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Ações */}
            {podeEditar && (
              <div style={{
                display: 'flex', gap: 8, alignItems: 'center',
                borderTop: '1px solid var(--hairline)', paddingTop: 14,
              }}>
                {!somenteLeitura && (
                  <button type="button" onClick={() => salvar()} disabled={isPending} className="btn-primary">
                    {isPending ? 'Salvando…' : 'Salvar'}
                  </button>
                )}

                {!jaSubmetido && !somenteLeitura && (
                  <button type="button" onClick={enviarParaAprovacao}
                    disabled={isPending}
                    className="btn-ghost"
                    style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Send size={14} /> Enviar para aprovação
                  </button>
                )}

                {selId !== 'novo' && (
                  <button type="button" onClick={apagar} disabled={isPending} className="btn-ghost"
                    style={{ marginLeft: 'auto', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Trash2 size={14} /> Apagar
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
