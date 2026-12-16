'use client'

import { startTransition, useActionState, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Plus, X, Loader2, AlertTriangle } from 'lucide-react'
import { createBranch, type RespostaDeCriarUnidade } from '@/actions/branches'
import { fetchCep, avisoDoBairroDoCep, avisoDoEnderecoQueFalta, CEP_NAO_ENCONTRADO, mudouOCep } from '@/lib/cep'
import { CampoDoFuso } from '@/components/shared/campo-do-fuso'
import { JanelaModal } from '@/components/shared/janela-modal'
import { maskPhoneDigitando, passaDaMascaraDoTelefone, maskCEPDigitando, maskCPFouCNPJDigitando } from '@estetica-os/utils'
import { AvisoDosDigitosAMais } from '@/components/shared/aviso-dos-digitos-a-mais'
import { EditorDeHorario } from '@/components/shared/editor-de-horario'
import { AvisoDoDomingoFechado } from '@/components/shared/aviso-do-domingo-fechado'
import { useFala } from '@/components/shared/uma-unidade'
import { useEnvioUnico } from '@/lib/use-envio-unico'
import { Dica } from '@/components/shared/dica'

/** O rótulo do campo com a dica ao lado (a explicação mora na dica, 2026-11-16). */
const rotuloComDica = { display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)' } as const

const ESTADOS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA',
  'MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN',
  'RS','RO','RR','SC','SP','SE','TO',
]

function toSlug(name: string) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
}

/** `cnpjDaRede`: vem preenchido, como no /setup (A20 da 15ª) — à vista, a pessoa troca ou apaga (cfg-01: em branco, pergunta). */
export function BranchForm({ cnpjDaRede = null }: { cnpjDaRede?: string | null } = {}) {
  const cnpjInicial = cnpjDaRede ? maskCPFouCNPJDigitando(cnpjDaRede) : ''
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [slugDigitado, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  // Enquanto ninguém mexeu no slug, ele acompanha o nome — derivado no render.
  const slug = slugTouched ? slugDigitado : toSlug(name)
  const fala = useFala()
  const envio = useEnvioUnico()
  const formRef = useRef<HTMLFormElement>(null)
  // A9 da 24ª: o horário como está no editor, para a faixa do domingo fechado (a do /setup).
  const [horario, setHorario] = useState<string | null>(null)
  const lerHorarioDepois = () => requestAnimationFrame(() => {
    const v = formRef.current ? new FormData(formRef.current).get('horario') : null
    setHorario(typeof v === 'string' && v ? v : null)
  })
  // O CNPJ em branco pergunta antes de criar (cfg-01): a resposta vai em `_cnpj`.
  const [documento, setDocumento] = useState(cnpjInicial)
  const [respostaCnpj, setRespostaCnpj] = useState<'' | 'sem'>('')
  // Telefone, e-mail e IE também em estado (D7 da 6ª simulação): soltos, o
  // <form action> do React os limpava depois da 1ª submissão — a que volta
  // com a pergunta do CNPJ —, e a resposta reenviava os três vazios.
  const [telefone, setTelefone] = useState('')
  // A2 da 64ª: a máscara guarda 11 dígitos; o campo diz o que ficou.
  const [digitosAMais, setDigitosAMais] = useState(false)
  const [email, setEmail] = useState('')
  const [inscricao, setInscricao] = useState('')
  const [formState, action, pending] = useActionState(
    async (anterior: RespostaDeCriarUnidade | undefined, dados: FormData) => {
      dados.set('_envio', envio.chave())
      const r = await createBranch(anterior, dados)
      if ('success' in r) envio.renovar()
      return r
    },
    undefined,
  )
  const perguntaCnpj = formState && 'perguntaCnpj' in formState && !documento.trim() ? formState.perguntaCnpj : null
  const erro = formState && 'error' in formState ? formState.error : null

  /** A resposta ao "sem CNPJ": o campo (ou a resposta) muda, e o formulário vai de novo. */
  function responderCnpj(r: { usar: string } | 'sem') {
    flushSync(() => {
      if (r === 'sem') setRespostaCnpj('sem')
      else setDocumento(r.usar)
    })
    formRef.current?.requestSubmit()
  }

  // Endereço — controlado para permitir preenchimento via CEP
  const [zipCode,    setZipCode]    = useState('')
  const [address,    setAddress]    = useState('')
  const [city,       setCity]       = useState('')
  const [uf,         setUf]         = useState('')
  const [cepLoading, setCepLoading] = useState(false)
  const [cepError,   setCepError]   = useState<string | null>(null)
  const [cepBuscado, setCepBuscado] = useState('')
  // D2 da 75ª (UN-08): o CEP buscado não foi achado; redigitado, o aviso volta (a busca não se repete).
  const [cepNaoAchou, setCepNaoAchou] = useState(false)
  // UN-07: o bairro que entrou no logradouro pela busca do CEP, até a pessoa mexer no campo.
  const [bairroDoCep, setBairroDoCep] = useState<string | null>(null)

  if (formState && 'success' in formState && open) {
    setOpen(false)
    setName(''); setSlug(''); setSlugTouched(false); setDocumento(cnpjInicial); setRespostaCnpj('')
    setTelefone(''); setDigitosAMais(false); setEmail(''); setInscricao('')
    setZipCode(''); setAddress(''); setCity(''); setUf('')
    setCepError(null); setCepBuscado(''); setCepNaoAchou(false); setBairroDoCep(null)
  }

  function handleClose() {
    setOpen(false)
    setName(''); setSlug(''); setSlugTouched(false); setDocumento(cnpjInicial); setRespostaCnpj('')
    setTelefone(''); setDigitosAMais(false); setEmail(''); setInscricao('')
    setZipCode(''); setAddress(''); setCity(''); setUf('')
    setCepError(null); setCepBuscado(''); setCepNaoAchou(false); setBairroDoCep(null); setHorario(null)
  }

  // Busca o endereço assim que o CEP chega a 8 dígitos, sem esperar sair do
  // campo (J-5) — como o setup. O mesmo CEP não busca duas vezes.
  async function buscarCep(valor: string) {
    const digits = valor.replace(/\D/g, '')
    if (digits.length !== 8 || digits === cepBuscado) return
    setCepBuscado(digits)
    setCepLoading(true)
    setCepError(null)
    const result = await fetchCep(valor)
    setCepLoading(false)
    setCepNaoAchou(!result)
    if (!result) {
      setCepError(CEP_NAO_ENCONTRADO)
      return
    }
    if (result.address) setAddress(result.address)
    setBairroDoCep(result.address ? result.neighborhood : null)
    setCity(result.city)
    setUf(result.uf)
  }

  return (
    <>
      <button className="btn-primary" onClick={() => setOpen(true)}>
        <Plus size={15} />
        Nova unidade
      </button>

      {open && (
        <JanelaModal onFechar={() => setOpen(false)} rotulo="Nova unidade" largura={520} fechaNoFundo={false}>
          <div style={{ padding: 'var(--card-pad)' }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
              <div>
                <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>
                  Nova unidade
                </h2>
                {/* O subtítulo ("o endereço é o caminho do portal") foi para a dica do campo Endereço (2026-11-16). */}
              </div>
              <button className="btn-ghost" onClick={handleClose} style={{ padding: 6 }}>
                <X size={16} />
              </button>
            </div>

            {/* Enviado pelo onSubmit, e não por <form action>: o React LIMPA o formulário depois
                de cada envio por action, e a resposta à pergunta do CNPJ reenviava o Número
                (solto) vazio e o horário do começo — o Domingo marcado voltava a fechado
                (D9 da 13ª simulação, F70). Assim nada se limpa até a unidade nascer. */}
            <form ref={formRef} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
              onSubmit={e => {
                e.preventDefault()
                const dados = new FormData(e.currentTarget)
                startTransition(() => action(dados))
              }}>
              <input type="hidden" name="_cnpj" value={respostaCnpj} />

              {/* -- Identificação -- */}
              <section>
                <p className="overline" style={{ marginBottom: 10 }}>Identificação</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <label className="overline" htmlFor="br-name">Nome da unidade *</label>
                    <input
                      id="br-name" name="name" type="text" required className="field"
                      placeholder="Ex: BellarisOS Pinheiros"
                      value={name}
                      onChange={e => setName(e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={rotuloComDica}>
                      <label className="overline" htmlFor="br-slug">
                        Endereço da unidade
                        <span style={{ color: 'var(--text-faint)', fontWeight: 400, marginLeft: 4, textTransform: 'none' }}>
                          — app.bellarisos.com/<strong>{slug || 'nome-da-unidade'}</strong>
                        </span>
                      </label>
                      <Dica rotulo="Sobre o endereço do portal">
                        <span style={{ display: 'block' }}>O endereço da unidade é o caminho do portal dela (/nome-da-unidade).</span>
                        <span style={{ display: 'block', marginTop: 6 }}>
                          O endereço é único no sistema inteiro: se já estiver em uso, o sistema completa com o nome da sua rede.
                        </span>
                      </Dica>
                    </span>
                    <input
                      id="br-slug" name="slug" type="text" className="field"
                      placeholder="nome-da-unidade"
                      value={slug}
                      onChange={e => { setSlugTouched(true); setSlug(e.target.value) }}
                    />
                  </div>

                  <div className="form-2col">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <span style={rotuloComDica}>
                        <label className="overline" htmlFor="br-phone">Telefone</label>
                        {/* A3 da 9ª: a regra J-66 (sem telefone na unidade, vale o da rede). */}
                        <Dica rotulo="O que o app mostra sem número">
                          <span data-telefone-vazio-no-app>Em branco, o app da cliente mostra o telefone da rede (o de Configurações → Geral).</span>
                        </Dica>
                      </span>
                      <input id="br-phone" name="phone" type="tel" className="field" placeholder="(00) 00000-0000"
                        value={telefone} onChange={e => { setDigitosAMais(passaDaMascaraDoTelefone(e.target.value)); setTelefone(maskPhoneDigitando(e.target.value)) }} />
                      {digitosAMais && <AvisoDosDigitosAMais ficou={telefone} />}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <label className="overline" htmlFor="br-email">E-mail</label>
                      <input id="br-email" name="email" type="email" className="field" placeholder="contato@bellaris.com"
                        value={email} onChange={e => setEmail(e.target.value)} />
                    </div>
                  </div>
                </div>
              </section>

              {/* -- Documentos fiscais -- */}
              <section>
                <p className="overline" style={{ marginBottom: 10 }}>Documentos fiscais</p>
                <div className="form-2col">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <label className="overline" htmlFor="br-doc">CNPJ</label>
                    <input id="br-doc" name="document" type="text" inputMode="numeric" className="field" placeholder="00.000.000/0001-00"
                      value={documento}
                      onChange={e => { setDocumento(maskCPFouCNPJDigitando(e.target.value)); setRespostaCnpj('') }} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <label className="overline" htmlFor="br-ie">Inscrição Estadual (opcional)</label>
                    <input id="br-ie" name="state_registration" type="text" className="field" placeholder="000.000.000.000"
                      value={inscricao} onChange={e => setInscricao(e.target.value)} />
                  </div>
                </div>
                {perguntaCnpj && (
                  <div role="alertdialog" aria-label="Unidade sem CNPJ" style={{
                    display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12, padding: '12px 14px',
                    borderRadius: 'var(--radius-field-token)', background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
                  }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                      <AlertTriangle size={15} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 2 }} aria-hidden />
                      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 1.45 }}>
                        A unidade vai ficar sem CNPJ, e os documentos e o recibo dela saem sem ele.
                        {perguntaCnpj.cnpjDaRede && fala(' Se ela opera com o CNPJ da rede, pode usar o mesmo: duas unidades podem ter o mesmo CNPJ.')}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      <button type="button" className="btn-secondary" disabled={pending} onClick={() => responderCnpj('sem')}>
                        Criar sem CNPJ
                      </button>
                      {perguntaCnpj.cnpjDaRede && (
                        <button type="button" className="btn-primary" disabled={pending}
                          onClick={() => responderCnpj({ usar: perguntaCnpj.cnpjDaRede! })}>
                          {fala(`Usar o CNPJ da rede (${perguntaCnpj.cnpjDaRede})`)}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* -- Endereço -- */}
              <section>
                <p className="overline" style={{ marginBottom: 10 }}>Endereço</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

                  {/* Inputs hidden — garantem que o FormData carrega os valores do estado React */}
                  <input type="hidden" name="zip_code" value={zipCode} />
                  <input type="hidden" name="address"  value={address} />
                  <input type="hidden" name="city"     value={city} />
                  <input type="hidden" name="state"    value={uf} />

                  {/* CEP — busca primeiro */}
                  <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: 12, alignItems: 'flex-end' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <label className="overline" htmlFor="br-zip">
                        CEP
                        {cepLoading && (
                          <Loader2 size={11} style={{ marginLeft: 6, display: 'inline', animation: 'spin 1s linear infinite', verticalAlign: 'middle' }} />
                        )}
                      </label>
                      <input
                        id="br-zip" type="text" className="field"
                        value={zipCode}
                        inputMode="numeric"
                        onChange={e => { const v = maskCEPDigitando(e.target.value); setZipCode(v); if (mudouOCep(v, cepBuscado)) setCepError(null); else if (cepNaoAchou) setCepError(CEP_NAO_ENCONTRADO); void buscarCep(v) }}
                        onBlur={() => void buscarCep(zipCode)}
                        placeholder="00000-000"
                        maxLength={9}
                      />
                    </div>
                    {cepError && (
                      <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', marginBottom: 2 }}>
                        {cepError}
                      </p>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 12 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <label className="overline" htmlFor="br-address">Logradouro</label>
                      <input
                        id="br-address" type="text" className="field"
                        value={address}
                        onChange={e => { setAddress(e.target.value); setBairroDoCep(null) }}
                        placeholder="Rua das Flores — Bairro"
                        aria-describedby={avisoDoBairroDoCep(bairroDoCep) ? 'br-address-confira' : undefined}
                      />
                      {avisoDoBairroDoCep(bairroDoCep) && (
                        <p id="br-address-confira" data-confira-o-bairro style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
                          {avisoDoBairroDoCep(bairroDoCep)}
                        </p>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {/* A7 da 9ª: o CEP preenche só o logradouro, e não havia onde pôr o número. */}
                      <label className="overline" htmlFor="br-number">Número</label>
                      <input id="br-number" type="text" className="field" inputMode="numeric" placeholder="123" name="address_number" />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px', gap: 12 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <label className="overline" htmlFor="br-city">Cidade</label>
                      <input
                        id="br-city" type="text" className="field"
                        value={city}
                        onChange={e => setCity(e.target.value)}
                        placeholder="Nome da cidade"
                      />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <label className="overline" htmlFor="br-state">UF</label>
                      <select
                        id="br-state" className="field"
                        value={uf}
                        onChange={e => setUf(e.target.value)}
                      >
                        <option value="">—</option>
                        {ESTADOS.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                  </div>
                  {/* A21 da 20ª (princípio 2): sem a UF a unidade salva, e a tela avisa. A28 da 22ª: e o CEP sem cidade pede a cidade e a UF. */}
                  {/* A2 da 75ª (princípio 7): com o "CEP não encontrado" à vista, um aviso só. */}
                  {(cepError ? null : avisoDoEnderecoQueFalta({ cep: zipCode, cidade: city, uf })) && (
                    <p data-uf-que-falta role="status" style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)', margin: 0 }}>
                      {avisoDoEnderecoQueFalta({ cep: zipCode, cidade: city, uf })}
                    </p>
                  )}
                  {/* F62: o fuso acompanha o estado do CEP até a pessoa escolher. */}
                  <CampoDoFuso id="br-fuso" modo="segue" uf={uf} cidade={city} />
                </div>
              </section>

              {/* -- Horário de funcionamento (J-4): o mesmo editor do detalhe da unidade. -- */}
              <section>
                <p className="overline" style={{ marginBottom: 10, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>Horário de funcionamento</span>
                  <Dica rotulo="Sobre o horário de funcionamento">
                    Os horários livres da agenda e do app da cliente seguem este horário. O padrão é segunda a sábado, das 8h às 20h.
                  </Dica>
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <AvisoDoDomingoFechado horario={horario} />
                  <div onChange={lerHorarioDepois} onClick={lerHorarioDepois}>
                    <EditorDeHorario nome="horario" valor={null} />
                  </div>
                </div>
              </section>

              {erro && (
                <p style={{
                  color: 'var(--warning)', background: 'var(--warning-soft)',
                  borderRadius: 'var(--radius-field-token)', padding: '8px 12px',
                  fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)',
                }}>
                  {erro}
                </p>
              )}

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                {/* XT-05: no celular, o "Criar unidade" fica preso no rodapé (`.acao-presa`, design.md). */}
                <div className="acao-presa">
                  <button type="button" className="btn-secondary" onClick={handleClose}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={pending} className="btn-primary">
                    {pending ? 'Criando…' : 'Criar unidade'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </JanelaModal>
      )}
    </>
  )
}
