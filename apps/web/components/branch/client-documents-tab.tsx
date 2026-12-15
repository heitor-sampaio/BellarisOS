'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { enviarSemLimpar } from '@/lib/enviar-sem-limpar'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import {
  Plus, Upload, FileText, FileImage, File, FileSpreadsheet,
  Download, Trash2, Loader2, Send, Smartphone, EyeOff,
} from 'lucide-react'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { useFuso } from '@/components/shared/fuso'
import { uploadClientDocument, deleteClientDocument, enviarDocumentoACliente } from '@/actions/client-documents'
import { CATEGORIAS_DE_ANEXO, ehAnexoClinico, rotuloDaCategoria, type AtendimentoDoAnexo } from '@/lib/clientes/anexos'
import { rotaAtendimento } from '@/lib/rotas'
import { SegSelect } from '@/components/shared/seg-select'
import { Dica } from '@/components/shared/dica'

// -- Types ---------------------------------------------------------------------

export interface ClientDocumentItem {
  id:          string
  name:        string
  category:    string
  fileUrl:     string
  fileName:    string
  fileSize:    number | null
  mimeType:    string | null
  uploadedBy:  string | null
  createdAt:   string
  /** O atendimento de onde veio (a foto pela tela do atendimento); nulo = pela ficha. */
  atendimento?: AtendimentoDoAnexo | null
  /** Quando a clínica o enviou ao app da cliente; nulo = só a equipe vê (2026-10-30). */
  enviadoEm?:   string | null
  enviadoPor?:  string | null
  /** O momento da foto do atendimento (PR1a): ANTES, DURANTE ou DEPOIS. */
  momento?:     string | null
  /** O atendimento de onde veio, cru (para a aba Prontuário pôr a foto nele). */
  appointmentId?: string | null
}

interface Props {
  /** Só o anexo COMUM (RG, comprovante, "outro"): o clínico mora na aba Prontuário (PR1b). */
  documents: ClientDocumentItem[]
  /**
   * A35 da 11ª: quantos anexos clínicos o cargo não abre — só para quem não
   * tem o Prontuário (quem tem vê todos, na aba Prontuário — PR1b).
   */
  anexosClinicosFora?: number
  clientId:  string
  branchId:  string
  slug:      string
  /** O cadastro (`clients: MANAGE`): anexar e apagar o que não é clínico. */
  podeAnexarComum?:   boolean
  /**
   * O portal do cliente está no plano da rede (C57a, F69)? Sem ele, "Enviar à
   * cliente" não aparece — a action recusa (F73, a sobra da F69).
   */
  portalNoPlano:      boolean
  /** O Atendimento em Ver (UM1, 23/11): o anexo do atendimento vira link à tela dele. */
  abreOAtendimento?:  boolean
}

// -- Constants -----------------------------------------------------------------

/** A lista única das categorias (PT-06: o comum é RG, comprovante, contrato e outro). */
export const CATEGORIES = CATEGORIAS_DE_ANEXO

const CATEGORY_COLOR: Record<string, { bg: string; text: string }> = {
  termo_consentimento: { bg: 'var(--brand-soft)', text: 'var(--brand)' },
  exame:               { bg: 'var(--info-soft)', text: 'var(--info)' },
  laudo:               { bg: 'var(--cat-4-soft)', text: 'var(--cat-4)' },
  contrato:            { bg: 'var(--cat-6-soft)', text: 'var(--success)' },
  foto_clinica:        { bg: 'var(--cat-5-soft)', text: 'var(--cat-5)' },
  receita:             { bg: 'var(--warning-soft)', text: 'var(--warning)' },
  rg:                  { bg: 'var(--info-soft)', text: 'var(--info)' },
  comprovante:         { bg: 'var(--cat-4-soft)', text: 'var(--cat-4)' },
  outro:               { bg: 'var(--bg-app)', text: 'var(--text-faint)' },
}

// -- Helpers -------------------------------------------------------------------

function fileSizeLabel(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024)       return `${bytes} B`
  if (bytes < 1024 ** 2)  return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`
}

function FileIcon({ mimeType }: { mimeType: string | null }) {
  const t = mimeType ?? ''
  const style = { color: 'var(--brand)', flexShrink: 0 }
  if (t.startsWith('image/'))            return <FileImage size={18} style={style} />
  if (t === 'application/pdf')           return <FileText  size={18} style={style} />
  if (t.includes('spreadsheet') || t.includes('excel')) return <FileSpreadsheet size={18} style={style} />
  return <File size={18} style={style} />
}

export function categoryLabel(cat: string): string {
  return rotuloDaCategoria(cat)
}

// -- Upload form ---------------------------------------------------------------

/**
 * O formulário de anexo — o da ficha e o da foto clínica na tela do
 * atendimento (A30, 2026-10-27), que passa a categoria fixa e o atendimento.
 */
export function UploadForm({
  clientId, branchId, slug, podeAnexarClinico, podeAnexarComum, onClose,
  categoriaFixa, appointmentId, nomePadrao, rotuloDoEnvio = 'Anexar documento', titulo = 'Novo documento', aceita, momentos,
  exemploDoNome = 'Ex: Comprovante de endereço — jun 2026', ofereceEnviar = false,
  rotuloDoNome = 'Nome do documento *', dicaDoNome,
}: {
  clientId: string; branchId: string; slug: string; podeAnexarClinico: boolean; podeAnexarComum: boolean; onClose: () => void
  /** A categoria já decidida (a foto clínica do atendimento): sem o seletor. */
  categoriaFixa?: string
  /** O atendimento a que o anexo fica ligado. */
  appointmentId?: string
  nomePadrao?:    string
  rotuloDoEnvio?: string
  titulo?:        string
  /** O `accept` do arquivo; padrão, os tipos da ficha. */
  aceita?:        string
  /**
   * O momento da foto (A13 da 10ª: as duas fotos saíam com o mesmo nome, sem
   * marcar antes e depois): cada um dá o nome sugerido; o nome segue editável.
   */
  momentos?:      { opcoes: { key: string; label: string; nome: string }[]; inicial: string }
  /** O exemplo do campo do nome (o do anexo comum ou o do clínico). */
  exemploDoNome?: string
  /** A10 da 18ª: o "Enviar à cliente" já no envio (a foto do atendimento, com o portal no plano). */
  ofereceEnviar?: boolean
  /** A15 da 19ª: o rótulo do nome (a foto: "Nome no prontuário *") e a dica do que a cliente lê. */
  rotuloDoNome?:  string
  dicaDoNome?:    string
}) {
  const formRef     = useRef<HTMLFormElement>(null)
  const idDoForm    = useId()
  const [fileName, setFileName] = useState<string | null>(null)
  const [momento, setMomento] = useState(momentos?.inicial ?? '')
  const [nome, setNome] = useState(() => momentos?.opcoes.find(o => o.key === momentos.inicial)?.nome ?? nomePadrao ?? '')
  const [state, action, pending] = useActionState(uploadClientDocument, null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    setFileName(f?.name ?? null)
  }

  // Fecha ao dar certo — num efeito, não durante a renderização. Chamado no
  // meio do render, o `onClose` atualizava o componente pai enquanto este
  // renderizava (o React recusa, e o Next mostrava "1 Issue"), e o
  // `router.refresh()` dele se perdia: o documento anexado só aparecia
  // recarregando a página. Visto no E2E de prontuário, 2026-09-27.
  const deuCerto = state !== null && !state?.error && !pending
  useEffect(() => { if (deuCerto) onClose() }, [deuCerto, onClose])
  if (deuCerto) return null

  return (
    <form
      ref={formRef}
      action={action} onSubmit={enviarSemLimpar(action)}
      style={{
        border: '1.5px dashed var(--brand-soft-border)',
        borderRadius: 'var(--radius-card)',
        background: 'var(--brand-soft)',
        padding: '20px 20px 16px',
        display: 'flex', flexDirection: 'column', gap: 14,
      }}
    >
      <input type="hidden" name="client_id" value={clientId} />
      <input type="hidden" name="branch_id" value={branchId} />
      <input type="hidden" name="slug"      value={slug} />
      {appointmentId && <input type="hidden" name="appointment_id" value={appointmentId} />}
      {categoriaFixa && <input type="hidden" name="category" value={categoriaFixa} />}
      {/* PR1a: o momento da foto se GRAVA (era só o nome sugerido). */}
      {momentos && <input type="hidden" name="momento" value={momento} />}

      {/* Uma saída só: o "Cancelar" do fim (A32, 2026-10-27). Eram três — o X,
          o Cancelar daqui e o botão do cabeçalho virando "Cancelar". */}
      <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--brand)' }}>{titulo}</p>

      {momentos && (
        <div role="group" aria-label="Momento da foto" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="field-label">Momento da foto</span>
          <SegSelect ariaLabel="Momento da foto" options={momentos.opcoes.map(o => ({ key: o.key, label: o.label }))} value={momento}
            onSelect={k => { setMomento(k); const o = momentos.opcoes.find(x => x.key === k); if (o) setNome(o.nome) }} />
        </div>
      )}

      <div className={categoriaFixa ? undefined : 'form-2col'}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="field-label">{rotuloDoNome}</span>
            <input
              type="text" name="name" required
              value={nome} onChange={e => setNome(e.target.value)}
              placeholder={exemploDoNome}
              className="field"
              style={{ background: 'var(--surface)' }}
              aria-describedby={dicaDoNome ? `${idDoForm}-dica-do-nome` : undefined}
            />
          </label>
          {dicaDoNome && (
            <p id={`${idDoForm}-dica-do-nome`} data-dica-do-nome style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-muted)', lineHeight: 'var(--leading-snug)' }}>
              {dicaDoNome}
            </p>
          )}
        </div>
        {!categoriaFixa && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="field-label">Categoria *</span>
            <select name="category" className="field" style={{ background: 'var(--surface)' }}>
              {CATEGORIES.filter(c => ehAnexoClinico(c.value) ? podeAnexarClinico : podeAnexarComum).map(c => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* File input */}
      <div>
        <label className="field-label" style={{ display: 'block', marginBottom: 6 }}>Arquivo *</label>
        <label style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '10px 14px',
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 'var(--radius-field-token)',
          cursor: 'pointer',
        }}>
          <Upload size={14} style={{ color: 'var(--brand)', flexShrink: 0 }} />
          <span style={{ fontSize: 'var(--text-base-sz)', color: fileName ? 'var(--text)' : 'var(--text-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {fileName ?? 'Clique para selecionar…'}
          </span>
          <input
            type="file" name="file" required
            accept={aceita ?? '.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.gif,.txt'}
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
        </label>
        <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 4 }}>
          {aceita ? 'Imagem (JPG, PNG, WebP) — máximo 20 MB' : 'PDF, Word, Excel, imagens — máximo 20 MB'}
        </p>
      </div>

      {ofereceEnviar && (
        <label data-enviar-ao-anexar style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text)', cursor: 'pointer' }}>
          <input type="checkbox" name="enviar_a_cliente" />
          Enviar à cliente (a foto vai ao app dela)
        </label>
      )}

      {state?.error && (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>
          {state.error}
        </p>
      )}

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" onClick={onClose} className="btn-secondary">
          Cancelar
        </button>
        <button type="submit" disabled={pending} className="btn-primary" style={{ gap: 6, minWidth: 120, justifyContent: 'center' }}>
          {pending ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
          {pending ? 'Enviando…' : rotuloDoEnvio}
        </button>
      </div>
    </form>
  )
}

/**
 * A35 da 11ª: o anexo clínico que o cargo não abre não some calado — diz
 * quantos ficam de fora (só o número, nada do conteúdo). Aparece na aba
 * Documentos, para quem não tem o Prontuário.
 */
export function AvisoDosAnexosClinicosFora({ quantos }: { quantos: number }) {
  return (
    <p data-anexos-clinicos-fora style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 0, padding: '12px 20px' }}>
      {quantos === 1 ? 'Há 1 anexo clínico desta cliente' : `Há ${quantos} anexos clínicos desta cliente`} (fotos, exames, laudos)
      que a sua permissão não abre.{' '}
      {/* O "de quem é" mora na dica (2026-11-16); à vista, quantos ficam de fora. */}
      <Dica rotulo="Por que os anexos clínicos não abrem">
        Os anexos clínicos são prontuário: abrem para quem tem o Prontuário.
      </Dica>
    </p>
  )
}

// -- Document row --------------------------------------------------------------

export function DocumentRow({
  doc, slug, clientId, podeApagar, onDelete, portalNoPlano, clinico = false, abreOAtendimento = false,
}: {
  doc: ClientDocumentItem; slug: string; clientId: string; podeApagar: boolean; onDelete: (id: string) => void; portalNoPlano: boolean
  /** O Atendimento em Ver (UM1): o atendimento de onde veio vira link à tela dele. */
  abreOAtendimento?: boolean
  /** O anexo clínico, na aba Prontuário (PR1b): apagar só MARCA (fica o rastro). */
  clinico?: boolean
}) {
  const fuso = useFuso()
  const [deleting, setDeleting] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const pathname = usePathname()
  const router = useRouter()

  // O app da cliente só mostra o arquivo que a clínica ENVIA (2026-10-30).
  async function alternarEnvio(enviar: boolean) {
    setEnviando(true)
    setErro(null)
    const res = await enviarDocumentoACliente(doc.id, enviar)
    setEnviando(false)
    if (res.error) { setErro(res.error); return }
    router.refresh()
  }
  const catColor = CATEGORY_COLOR[doc.category] ?? CATEGORY_COLOR['outro']!

  async function handleDelete() {
    // O clínico só se marca (o rastro fica); o comum sai de verdade.
    if (!confirm(clinico ? 'Excluir este anexo do prontuário? Ele sai das telas, e o registro de quem excluiu fica.' : 'Excluir este documento? Esta ação não pode ser desfeita.')) return
    setDeleting(true)
    setErro(null)
    const res = await deleteClientDocument(doc.id, slug, clientId)
    setDeleting(false)
    // Recusado, a linha FICA e diz por quê — sumir dava a entender que apagou.
    if (res.error) { setErro(res.error); return }
    onDelete(doc.id)
  }

  return (
    <div {...(clinico ? { 'data-anexo-clinico': doc.id } : { 'data-documento-da-ficha': doc.id })} style={{
      display: 'flex', alignItems: 'center', gap: 14,
      padding: '13px 20px',
      borderBottom: '1px solid var(--hairline)',
    }}>
      {/* File type icon */}
      <div style={{
        width: 38, height: 38, borderRadius: 10, flexShrink: 0,
        background: 'var(--brand-soft)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <FileIcon mimeType={doc.mimeType} />
      </div>

      {/* Info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {doc.name}
        </p>
        <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 2 }}>
          {doc.fileName}
          {doc.fileSize && ` · ${fileSizeLabel(doc.fileSize)}`}
          {` · ${formatarNoFuso(doc.createdAt, "dd/MM/yyyy", fuso)}`}
          {doc.uploadedBy && ` · por ${doc.uploadedBy}`}
        </p>
        {/* Abrir a tela do atendimento é do Atendimento em Ver (UM1, 23/11): sem ele, o texto fica sem o link. */}
        {doc.atendimento && abreOAtendimento ? (
          <Link
            data-documento-atendimento
            href={rotaAtendimento(pathname, slug, doc.atendimento.id)}
            style={{ display: 'inline-block', fontSize: 'var(--text-2xs)', fontWeight: 600, color: 'var(--brand)', marginTop: 2 }}
          >
            {doc.atendimento.rotulo}
          </Link>
        ) : doc.atendimento ? (
          <span data-documento-atendimento style={{ display: 'inline-block', fontSize: 'var(--text-2xs)', fontWeight: 600, color: 'var(--text-muted)', marginTop: 2 }}>
            {doc.atendimento.rotulo}
          </span>
        ) : null}
        <p data-envio-a-cliente style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 'var(--text-2xs)', marginTop: 4 }}>
          {doc.enviadoEm ? (
            <span style={{ color: 'var(--success)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Smartphone size={12} /> No app da cliente desde {formatarNoFuso(doc.enviadoEm, 'dd/MM/yyyy', fuso)}
            </span>
          ) : (
            <span style={{ color: 'var(--text-muted)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <EyeOff size={12} /> Só a equipe vê
            </span>
          )}
          {/* Sem o portal no plano, só o "Tirar do app" do que já foi (F73). */}
          {podeApagar && (portalNoPlano || doc.enviadoEm) && (
            <button
              type="button"
              onClick={() => alternarEnvio(!doc.enviadoEm)}
              disabled={enviando}
              className="btn-ghost"
              style={{ padding: '2px 6px', fontSize: 'var(--text-2xs)', fontWeight: 700, color: doc.enviadoEm ? 'var(--text-muted)' : 'var(--brand)' }}
            >
              {enviando ? <Loader2 size={12} className="animate-spin" /> : !doc.enviadoEm && <Send size={12} />}
              {doc.enviadoEm ? 'Tirar do app' : 'Enviar à cliente'}
            </button>
          )}
        </p>
      </div>

      {/* Category badge */}
      <span style={{
        fontSize: 'var(--text-overline)', fontWeight: 700, flexShrink: 0,
        padding: '3px 8px', borderRadius: 10,
        background: catColor.bg, color: catColor.text,
      }}>
        {categoryLabel(doc.category)}
      </span>

      {/* Actions */}
      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
        <a
          href={doc.fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          download={doc.fileName}
          className="btn-ghost"
          style={{ padding: '6px 8px' }}
          title="Baixar"
        >
          <Download size={14} />
        </a>
        {podeApagar && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="btn-ghost"
            style={{ padding: '6px 8px', color: 'var(--warning)' }}
            title="Excluir"
          >
            {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
          </button>
        )}
        {erro && <span role="alert" style={{ fontSize: 'var(--text-2xs)', color: 'var(--danger)' }}>{erro}</span>}
      </div>
    </div>
  )
}

// -- Main component ------------------------------------------------------------

export function ClientDocumentsTab({ documents, clientId, branchId, slug, podeAnexarComum = false, anexosClinicosFora = 0, portalNoPlano, abreOAtendimento = false }: Props) {
  const router = useRouter()
  const [showForm, setShowForm]   = useState(false)
  // A lista vem das PROPS a cada render; localmente só se guarda o que acabou
  // de ser apagado (para sumir na hora). Era `useState(documents)`: copiava a
  // lista uma vez e nunca mais olhava a nova — o documento anexado só aparecia
  // recarregando a página. Visto no E2E de prontuário, 2026-09-27.
  const [removidos, setRemovidos] = useState<Set<string>>(() => new Set())
  const localDocs = documents.filter(d => !removidos.has(d.id))
  // A7 da 44ª (princípios 3 e 7): com anexo clínico fora, "Nenhum anexo" contradizia o aviso logo acima.
  const semClinicosFora = anexosClinicosFora === 0

  // Group by category
  const grouped = CATEGORIES.reduce<Record<string, ClientDocumentItem[]>>((acc, cat) => {
    const items = localDocs.filter(d => d.category === cat.value)
    if (items.length) acc[cat.value] = items
    return acc
  }, {})
  const otherDocs = localDocs.filter(d => !CATEGORIES.find(c => c.value === d.category))
  if (otherDocs.length) grouped['outro'] = [...(grouped['outro'] ?? []), ...otherDocs]

  function handleDelete(id: string) {
    setRemovidos(prev => new Set(prev).add(id))
    router.refresh()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

      {/* Upload form */}
      {showForm && (
        <UploadForm
          clientId={clientId}
          branchId={branchId}
          slug={slug}
          podeAnexarClinico={false}
          podeAnexarComum={podeAnexarComum}
          onClose={() => { setShowForm(false); router.refresh() }}
        />
      )}

      {/* Documents card */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {/* Header */}
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: '14px 20px',
          borderBottom: localDocs.length > 0 ? '1px solid var(--border)' : 'none',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={15} style={{ color: 'var(--brand)' }} />
            {/* A10 da 43ª: "Anexos" — o "Documentos" da aba já é dos termos ("Documentos para assinatura"). */}
            <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>
              Anexos
            </span>
            {localDocs.length > 0 && (
              <span style={{
                fontSize: 'var(--text-overline)', fontWeight: 700, padding: '2px 7px', borderRadius: 10,
                background: 'var(--brand-soft)', color: 'var(--brand)',
              }}>
                {localDocs.length}
              </span>
            )}
          </div>
          {podeAnexarComum && !showForm && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="btn-primary"
              style={{ gap: 6, fontSize: 'var(--text-sm-sz)' }}
            >
              <Plus size={13} /> Adicionar documento
            </button>
          )}
        </div>

        {anexosClinicosFora > 0 && <AvisoDosAnexosClinicosFora quantos={anexosClinicosFora} />}

        {/* Empty state */}
        {localDocs.length === 0 && !showForm && (semClinicosFora || podeAnexarComum) && (
          <div style={{ padding: '40px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 48, height: 48, borderRadius: 'var(--radius-squircle)',
              background: 'var(--brand-soft)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <FileText size={22} style={{ color: 'var(--brand)' }} />
            </div>
            {/* PR1b: o exame, o laudo, a receita e a foto moram no Prontuário — e isso mora na dica (2026-11-16). */}
            {semClinicosFora && (
              <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>Nenhum anexo</span>
                <Dica rotulo="Onde ficam os anexos clínicos">
                  Exames, laudos, receitas, fotos e termos anexados ficam na aba Prontuário, em Anexos clínicos.
                </Dica>
              </p>
            )}
            {/* Só quem pode anexar ganha o convite (A23, 2026-11-01): sem o
                cadastro nem o prontuário em Gerenciar, o botão abria um
                formulário que a action recusava. */}
            {podeAnexarComum && (<>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', maxWidth: 280 }}>
                Adicione o RG, um comprovante ou outro arquivo da cliente.
              </p>
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="btn-primary"
                style={{ marginTop: 4, gap: 6 }}
              >
                <Plus size={13} /> Adicionar primeiro documento
              </button>
            </>)}
          </div>
        )}

        {/* Document list grouped by category */}
        {localDocs.length > 0 && Object.entries(grouped).map(([catKey, items]) => {
          const catColor = CATEGORY_COLOR[catKey] ?? CATEGORY_COLOR['outro']!
          const catName  = categoryLabel(catKey)
          return (
            <div key={catKey}>
              {/* Category header */}
              <div style={{
                padding: '8px 20px',
                background: 'var(--bg-app)',
                borderBottom: '1px solid var(--hairline)',
                display: 'flex', alignItems: 'center', gap: 8,
              }}>
                <span style={{
                  fontSize: 'var(--text-overline)', fontWeight: 700,
                  padding: '2px 8px', borderRadius: 10,
                  background: catColor.bg, color: catColor.text,
                }}>
                  {catName}
                </span>
                <span style={{ fontSize: 'var(--text-overline)', color: 'var(--text-faint)' }}>
                  {items.length} {items.length === 1 ? 'arquivo' : 'arquivos'}
                </span>
              </div>

              {items.map(doc => (
                <DocumentRow
                  key={doc.id}
                  doc={doc}
                  slug={slug}
                  clientId={clientId}
                  podeApagar={!ehAnexoClinico(doc.category) && podeAnexarComum}
                  onDelete={handleDelete}
                  portalNoPlano={portalNoPlano}
                  abreOAtendimento={abreOAtendimento}
                />
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
