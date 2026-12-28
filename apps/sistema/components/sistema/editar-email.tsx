'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ImagePlus } from 'lucide-react'
import { SegSelect } from '@estetica-os/nucleo/components/shared/seg-select'
import { montarEmail, type ConteudoDoEmail, type TextoDoEmail } from '@estetica-os/nucleo/lib/emails-do-teste/conteudo'
import { LIMITES } from '@estetica-os/nucleo/lib/emails-do-teste/textos'
import { enviarProvaDoEmail, salvarEmail, subirImagemDoEmail, voltarAoOriginal } from '@/actions/emails-do-teste'

const LARGURA_DA_IMAGEM = 1120

/** Um campo de texto: uma linha, ou várias com `linhas`. */
function Campo({ rotulo, valor, max, linhas, mudar }: { rotulo: string; valor: string; max: number; linhas?: number; mudar: (v: string) => void }) {
  const p = { className: 'field', value: valor, maxLength: max, onChange: (e: { target: { value: string } }) => mudar(e.target.value) }
  return (
    <label className="email-campo"><span className="field-label">{rotulo}</span>
      {linhas ? <textarea {...p} rows={linhas} /> : <input {...p} />}
    </label>
  )
}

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

type Foto = { arquivo: string; alt: string }
function CampoDaImagem({ rotulo, foto, mudar }: { rotulo: string; foto: Foto; mudar: (f: Foto) => void }) {
  const entrada = useRef<HTMLInputElement>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [indo, iniciar] = useTransition()
  function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    setErro(null)
    iniciar(async () => {
      const jpg = await paraJpg(arquivo).catch(() => null)
      if (!jpg) { setErro('O arquivo não é uma imagem.'); return }
      const form = new FormData()
      form.set('imagem', jpg, 'imagem.jpg')
      const r = await subirImagemDoEmail(form).catch(() => ({ ok: false as const, error: 'Não deu para enviar a imagem. Tente de novo.' }))
      if (r.ok) mudar({ ...foto, arquivo: r.arquivo })
      else setErro(r.error)
    })
  }
  return (
    <div className="email-imagem">
      <Campo rotulo={`Descrição da ${rotulo}`} valor={foto.alt} max={LIMITES.alt} mudar={alt => mudar({ ...foto, alt })} />
      <input ref={entrada} type="file" accept="image/*" aria-label={`Arquivo da ${rotulo}`} onChange={escolher} hidden />
      <button type="button" className="btn-secondary" disabled={indo} onClick={() => entrada.current?.click()}>
        <ImagePlus size={14} aria-hidden /> {indo ? 'Enviando…' : `Trocar a ${rotulo}`}
      </button>
      {erro && <p className="suporte-erro" role="alert">{erro}</p>}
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

export function EditarEmail({ numero, textos, editado, podeEditar, base, imagens, agora }: {
  numero: number; textos: Record<number, ConteudoDoEmail>; editado: boolean; podeEditar: boolean; base: string; imagens: string; agora: string
}) {
  const router = useRouter()
  const { destino, ...gravado } = textos[numero]!
  const [t, setT] = useState<TextoDoEmail>(gravado)
  const [aparelho, setAparelho] = useState('computador')
  const [unidade, setUnidade] = useState('com')
  const [voltando, setVoltando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const temUnidade = unidade === 'com'
  const falta = JSON.stringify(t) !== JSON.stringify(gravado)
  const mudar = (p: Partial<TextoDoEmail>) => setT(a => ({ ...a, ...p }))

  const email = useMemo(() => montarEmail(numero, {
    nome: 'Helena', temUnidade, base, imagens, sair: '#', agora: new Date(agora),
    fimDoTeste: new Date(new Date(agora).getTime() + (8 - numero) * 86_400_000).toISOString(),
  }, { ...textos, [numero]: { ...t, destino } }), [t, temUnidade, numero, base, imagens, agora, textos, destino])

  function fazer(acao: () => Promise<{ ok: true } | { ok: false; error: string }>, certo: string, recarregar = true) {
    setErro(null)
    iniciar(async () => {
      const r = await acao().catch(() => ({ ok: false as const, error: 'Não deu certo. Tente de novo.' }))
      if (!r.ok) { setErro(r.error); return }
      setVoltando(false)
      toast.success(certo)
      if (recarregar) router.refresh()
    })
  }

  return (
    <div className="email-edicao">
      <fieldset className="sistema-leitura" disabled={!podeEditar}>
        <div className="card email-campos">
          <Campo rotulo="Assunto" valor={t.assunto} max={LIMITES.assunto} mudar={assunto => mudar({ assunto })} />
          <Campo rotulo="Abertura" valor={t.abertura} max={LIMITES.longo} linhas={4} mudar={abertura => mudar({ abertura })} />
          <CampoDaImagem rotulo="primeira imagem" foto={t.tela} mudar={tela => mudar({ tela })} />
          <Campo rotulo="Título dos passos" valor={t.passos.titulo} max={LIMITES.curto} mudar={titulo => mudar({ passos: { ...t.passos, titulo } })} />
          {t.passos.lista.map(([titulo, texto], i) => {
            const passo = (novo: [string, string]) => mudar({ passos: { ...t.passos, lista: t.passos.lista.map((p, j) => (j === i ? novo : p)) } })
            return (
              <div key={i} className="email-passo" role="group" aria-label={`Passo ${i + 1}`}>
                <Campo rotulo={`Passo ${i + 1}`} valor={titulo} max={LIMITES.curto} mudar={v => passo([v, texto])} />
                <Campo rotulo={`Texto do passo ${i + 1}`} valor={texto} max={LIMITES.longo} linhas={2} mudar={v => passo([titulo, v])} />
              </div>
            )
          })}
          <Campo rotulo="Título do detalhe" valor={t.detalhe.titulo} max={LIMITES.curto} mudar={titulo => mudar({ detalhe: { ...t.detalhe, titulo } })} />
          <Campo rotulo="Texto do detalhe" valor={t.detalhe.texto} max={LIMITES.longo} linhas={3} mudar={texto => mudar({ detalhe: { ...t.detalhe, texto } })} />
          <CampoDaImagem rotulo="segunda imagem" foto={t.detalhe.foto} mudar={foto => mudar({ detalhe: { ...t.detalhe, foto } })} />
          <Campo rotulo="Final de quem tem unidade" valor={t.convite} max={LIMITES.longo} linhas={3} mudar={convite => mudar({ convite })} />
          <Campo rotulo="Texto do botão" valor={t.botao} max={LIMITES.botao} mudar={botao => mudar({ botao })} />
          <Campo rotulo="Final de quem não tem unidade" valor={t.falta} max={LIMITES.longo} linhas={3} mudar={f => mudar({ falta: f })} />
          {erro && <p className="suporte-erro" role="alert">{erro}</p>}
          <div className="email-acoes">
            <button type="button" className="btn-primary" disabled={pendente || !falta} onClick={() => fazer(() => salvarEmail(numero, t), 'E-mail salvo.')}>Salvar</button>
            <button type="button" className="btn-secondary" disabled={pendente} onClick={() => fazer(() => enviarProvaDoEmail(numero, t, temUnidade), 'Teste enviado para o seu e-mail.', false)}>
              Enviar um teste para mim
            </button>
            {falta && <span className="suporte-texto-fraco" role="status">Falta salvar</span>}
            {editado && !voltando && <button type="button" className="btn-ghost" disabled={pendente} onClick={() => setVoltando(true)}>Voltar ao original</button>}
            {voltando && (
              <span className="email-acoes" role="group" aria-label="Voltar ao original">
                <span className="suporte-texto-fraco">Apagar a sua edição?</span>
                <button type="button" className="btn-ghost" disabled={pendente} onClick={() => setVoltando(false)}>Cancelar</button>
                <button type="button" className="btn-secondary" disabled={pendente} onClick={() => fazer(() => voltarAoOriginal(numero), 'E-mail de volta ao original.')}>Apagar edição</button>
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
