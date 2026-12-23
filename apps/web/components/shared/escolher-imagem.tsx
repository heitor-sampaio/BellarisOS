'use client'

import { useId, useRef, useState, useTransition } from 'react'
import { ImagePlus, X } from 'lucide-react'

export interface ImagemEscolhida { path: string; url: string }

/** Escolher uma imagem (JPG ou PNG): sobe na hora e devolve o caminho. */
export function EscolherImagem({ nome, rotulo, url, desligado, semMiniatura, removivel, subir, aoEscolher }: {
  nome: string; rotulo: string; url: string | null; desligado?: boolean
  /** A prévia já mostra a imagem. */
  semMiniatura?: boolean
  removivel?: boolean
  subir: (form: FormData) => Promise<ImagemEscolhida | { error: string }>
  aoEscolher: (i: ImagemEscolhida | null) => void
}) {
  const id = useId()
  const entrada = useRef<HTMLInputElement>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [indo, startTransition] = useTransition()

  function mudou(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    if (arquivo.size > 5 * 1024 * 1024) { setErro('A imagem pode ter no máximo 5 MB.'); return }
    const form = new FormData()
    form.set('imagem', arquivo)
    startTransition(async () => {
      const r = await subir(form).catch(() => ({ error: 'Não foi possível enviar a imagem. Tente de novo.' }))
      if ('error' in r) { setErro(r.error); return }
      setErro(null)
      aoEscolher(r)
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label htmlFor={id} className="overline" style={{ color: 'var(--text-muted)' }}>{rotulo}</label>
      <input ref={entrada} id={id} name={nome} type="file" accept="image/jpeg,image/png" onChange={mudou} disabled={desligado || indo} style={{ display: 'none' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {url && !semMiniatura && (
          // eslint-disable-next-line @next/next/no-img-element -- link temporário do bucket privado
          <img src={url} alt={rotulo} style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 'var(--radius-field-token)', border: '1px solid var(--border)' }} />
        )}
        <button type="button" className="btn-secondary" disabled={desligado || indo} onClick={() => entrada.current?.click()}>
          <ImagePlus size={14} aria-hidden /> {indo ? 'Enviando…' : url ? 'Trocar imagem' : 'Escolher imagem'}
        </button>
        {removivel && url && (
          <button type="button" className="btn-ghost" aria-label="Tirar a imagem" disabled={desligado || indo} onClick={() => aoEscolher(null)}><X size={14} /></button>
        )}
      </div>
      {erro && <p role="alert" style={{ margin: 0, fontSize: 'var(--text-sm-sz)', color: 'var(--danger)' }}>{erro}</p>}
    </div>
  )
}
