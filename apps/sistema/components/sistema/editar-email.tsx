'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Braces, ImagePlus } from 'lucide-react'
import { SegSelect } from '@estetica-os/nucleo/components/shared/seg-select'
import { modeloOriginal, montarEmail, type ModeloDoEmail } from '@estetica-os/nucleo/lib/emails-do-teste/conteudo'
import { MARCACOES, validarModelo } from '@estetica-os/nucleo/lib/emails-do-teste/modelo'
import { enviarProvaDoEmail, salvarEmail, subirImagemDoEmail, voltarAoOriginal } from '@/actions/emails-do-teste'
import { EditorDeCodigo, type EditorDeCodigoRef } from './editor-de-codigo'

const LARGURA_DA_IMAGEM = 1120

/** Em JPG e na largura do e-mail, para o arquivo ficar leve. */
async function paraJpg(arquivo: File): Promise<Blob> {
  const img = await createImageBitmap(arquivo)
  const largura = Math.min(img.width, LARGURA_DA_IMAGEM)
  const tela = document.createElement('canvas')
  tela.width = largura; tela.height = Math.round(img.height * largura / img.width)
  const c = tela.getContext('2d')!
  c.fillStyle = 'white'; c.fillRect(0, 0, tela.width, tela.height)
  c.drawImage(img, 0, 0, tela.width, tela.height)
  return new Promise((ok, erro) => tela.toBlob(b => (b ? ok(b) : erro(new Error('sem imagem'))), 'image/jpeg', 0.85))
}

/** Sobe a imagem e põe a etiqueta dela onde está o cursor, pronto para escrever a descrição. */
function InserirImagem({ imagens, inserir, avisar }: { imagens: string; inserir: EditorDeCodigoRef['inserir']; avisar: (erro: string | null) => void }) {
  const entrada = useRef<HTMLInputElement>(null)
  const [indo, iniciar] = useTransition()
  function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    avisar(null)
    iniciar(async () => {
      const jpg = await paraJpg(arquivo).catch(() => null)
      if (!jpg) { avisar('O arquivo não é uma imagem.'); return }
      const form = new FormData()
      form.set('imagem', jpg, 'imagem.jpg')
      const r = await subirImagemDoEmail(form).catch(() => ({ ok: false as const, error: 'Não deu para enviar a imagem. Tente de novo.' }))
      if (r.ok) inserir(`<img src="${imagens}/${r.arquivo}" width="536" style="display:block;width:100%;height:auto;" alt="`, '">')
      else avisar(r.error)
    })
  }
  return (
    <>
      <input ref={entrada} type="file" accept="image/*" aria-label="Arquivo da imagem" onChange={escolher} hidden />
      <button type="button" className="btn-secondary" disabled={indo} onClick={() => entrada.current?.click()}>
        <ImagePlus size={14} aria-hidden /> {indo ? 'Enviando…' : 'Inserir imagem'}
      </button>
    </>
  )
}

function InserirMarcacao({ inserir }: { inserir: EditorDeCodigoRef['inserir'] }) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [aberto])
  return (
    <div ref={caixa} className="email-marcacao">
      <button type="button" className="btn-secondary" aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto(a => !a)}>
        <Braces size={14} aria-hidden /> Inserir marcação
      </button>
      {aberto && (
        <div role="menu" className="email-marcacao-menu">
          {MARCACOES.map(m => (
            <button key={m.antes} type="button" role="menuitem" onClick={() => { setAberto(false); inserir(m.antes, m.depois) }}>{m.rotulo}</button>
          ))}
        </div>
      )}
    </div>
  )
}

function escrever(quadro: HTMLIFrameElement | null, html: string) {
  const raiz = quadro?.contentDocument?.documentElement
  if (raiz) raiz.innerHTML = html
}

/** O e-mail pronto. O documento é trocado por dentro, para a rolagem não voltar ao topo a cada letra. */
function Previa({ html, celular }: { html: string; celular: boolean }) {
  const quadro = useRef<HTMLIFrameElement>(null)
  const [primeiro] = useState(html)
  useEffect(() => {
    if (quadro.current?.contentDocument?.body?.childElementCount) escrever(quadro.current, html)
  }, [html])
  return (
    <iframe ref={quadro} title="Prévia do e-mail" srcDoc={primeiro} sandbox="allow-same-origin" className="email-previa" data-celular={celular}
      onLoad={() => {
        escrever(quadro.current, html)
        quadro.current?.contentDocument?.addEventListener('click', e => e.preventDefault())
      }} />
  )
}

export function EditarEmail({ numero, modelos, editado, podeEditar, base, imagens, agora }: {
  numero: number; modelos: Record<number, ModeloDoEmail>; editado: boolean; podeEditar: boolean; base: string; imagens: string; agora: string
}) {
  const router = useRouter()
  const gravado = modelos[numero]!
  const [m, setM] = useState(gravado)
  const [aparelho, setAparelho] = useState('computador')
  const [unidade, setUnidade] = useState('com')
  const [voltando, setVoltando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const codigo = useRef<EditorDeCodigoRef>(null)
  const inserir: EditorDeCodigoRef['inserir'] = (antes, depois) => codigo.current?.inserir(antes, depois)
  const temUnidade = unidade === 'com'
  const falta = m.assunto !== gravado.assunto || m.html !== gravado.html

  const email = useMemo(() => montarEmail(numero, {
    nome: 'Helena', temUnidade, base, sair: '#', agora: new Date(agora),
    fimDoTeste: new Date(new Date(agora).getTime() + (8 - numero) * 86_400_000).toISOString(),
  }, { ...modelos, [numero]: m }), [m, temUnidade, numero, base, agora, modelos])

  function fazer(acao: () => Promise<{ ok: true } | { ok: false; error: string }>, certo: string, depois?: () => void) {
    setErro(null)
    iniciar(async () => {
      const r = await acao().catch(() => ({ ok: false as const, error: 'Não deu certo. Tente de novo.' }))
      if (!r.ok) { setErro(r.error); return }
      setVoltando(false)
      toast.success(certo)
      if (depois) { depois(); router.refresh() }
    })
  }
  function salvar() {
    const r = validarModelo(numero, m)
    if (!r.ok) { setErro(r.error); return }
    fazer(() => salvarEmail(numero, r.modelo), 'E-mail salvo.', () => setM(a => ({ ...a, assunto: a.assunto === m.assunto ? r.modelo.assunto : a.assunto })))
  }

  return (
    <div className="email-edicao">
      <fieldset className="sistema-leitura" disabled={!podeEditar}>
        <div className="card email-campos">
          <label className="email-campo"><span className="field-label">Assunto</span>
            <input className="field" value={m.assunto} maxLength={150} onChange={e => setM(a => ({ ...a, assunto: e.target.value }))} />
          </label>
          <div className="email-acoes">
            <InserirMarcacao inserir={inserir} />
            <InserirImagem imagens={imagens} inserir={inserir} avisar={setErro} />
          </div>
          <EditorDeCodigo ref={codigo} rotulo="HTML do e-mail" valor={m.html} podeEditar={podeEditar} mudar={html => setM(a => ({ ...a, html }))} />
          {erro && <p className="suporte-erro" role="alert">{erro}</p>}
          <div className="email-acoes">
            <button type="button" className="btn-primary" disabled={pendente || !falta} onClick={salvar}>Salvar</button>
            <button type="button" className="btn-secondary" disabled={pendente} onClick={() => fazer(() => enviarProvaDoEmail(numero, m, temUnidade), 'Teste enviado para o seu e-mail.')}>
              Enviar um teste para mim
            </button>
            {falta && <span className="suporte-texto-fraco" role="status">Falta salvar</span>}
            {editado && !voltando && <button type="button" className="btn-ghost" disabled={pendente} onClick={() => setVoltando(true)}>Voltar ao original</button>}
            {voltando && (
              <span className="email-acoes" role="group" aria-label="Voltar ao original">
                <span className="suporte-texto-fraco">Apagar a sua edição?</span>
                <button type="button" className="btn-ghost" disabled={pendente} onClick={() => setVoltando(false)}>Cancelar</button>
                <button type="button" className="btn-secondary" disabled={pendente} onClick={() => fazer(() => voltarAoOriginal(numero), 'E-mail de volta ao original.', () => setM(modeloOriginal(numero, base)))}>Apagar edição</button>
              </span>
            )}
          </div>
        </div>
      </fieldset>
      <div className="email-lado">
        <div className="email-acoes">
          <SegSelect ariaLabel="Aparelho" value={aparelho} onSelect={setAparelho} options={[{ key: 'computador', label: 'Computador' }, { key: 'celular', label: 'Celular' }]} />
          <SegSelect ariaLabel="Unidade" value={unidade} onSelect={setUnidade} options={[{ key: 'com', label: 'Com unidade' }, { key: 'sem', label: 'Sem unidade' }]} />
        </div>
        <Previa html={email.html} celular={aparelho === 'celular'} />
      </div>
    </div>
  )
}
