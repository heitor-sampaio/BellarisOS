'use client'

import { startTransition, useActionState, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { addClient, conferirTelefoneDoCadastro, type ResultadoDoCadastro } from '@/actions/clients'
import { rotaCliente } from '@/lib/rotas'
import { UserPlus, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { maskPhone as telefoneParaExibir, maskTelefoneDigitando, temDigitosDeMais, telefoneDoCadastro, TIPOS_DE_DOCUMENTO, documentoEstrangeiro } from '@estetica-os/utils'
import { ResponsavelLegal, RESPONSAVEL_VAZIO, type CamposDoResponsavel } from '@/components/shared/responsavel-legal'
import { AceitaCampanhasNoCadastro } from '@/components/shared/preferencia-de-campanha'
import { CampoIndicadaPor } from '@/components/shared/campo-indicada-por'
import { CamposDeEndereco, ENDERECO_VAZIO, type EnderecoNaTela } from '@/components/shared/campos-de-endereco'
import { useTagsDaRede } from '@/components/shared/use-tags-da-rede'
import { Dica } from '@/components/shared/dica'
import { avisoDoAcessoCriado, avisoDaFichaDaRede, ondeEstaAPerguntaDaFicha, oQueFaltaResponder, POR_QUE_JA_EXISTE, perguntaJuntoDoDocumento, textoDoSimDaPessoa } from '@/lib/clients/textos-do-cadastro'
import { alternarTag, opcoesDeTag, temTag } from '@/lib/tags/escolha'
import { useEnvioUnico } from '@/lib/use-envio-unico'
import { linhasDoComoFica, type OQueFoiDigitado } from '@/lib/clients/como-fica-ao-unificar'
import { AvisoDosDigitosAMais } from '@/components/shared/aviso-dos-digitos-a-mais'

const GENDERS = [
  { value: 'F', label: 'Feminino' },
  { value: 'M', label: 'Masculino' },
  { value: 'O', label: 'Outro' },
  { value: 'N', label: 'Prefiro não informar' },
]

interface ClientFormProps {
  branchId:   string
  slug:       string
  /** As unidades da rede: só dizem se há mais de uma (o aviso de que a cliente é da rede). */
  branches?:  { id: string; name: string }[]
  /** pré-preenchimento na criação (ex.: conversão de lead) */
  /**
   * As `tags` são as da pessoa do card (A1 da 30ª; crm-inbox:TG-10): a ficha
   * as recebe ao ligar-se ao contato, então elas abrem marcadas e fixas.
   * `tagsDe` diz de onde vêm: do card (a oportunidade, o padrão) ou da
   * conversa do inbox (o contato) — a tag é da pessoa nos dois.
   */
  prefill?:   { name?: string; phone?: string; email?: string; tags?: string[]; tagsDe?: 'oportunidade' | 'contato' }
  /** liga o cliente criado a este lead (conversão) */
  leadId?:    string
  /** Contato de onde veio o cadastro: e nele que o vinculo com o cliente fica. */
  conversationId?: string
  onSuccess?:         (clientId?: string) => void
  showCancelButton?:  boolean
  onCancel?:          () => void
  /**
   * A rede tem mais de uma unidade ativa: só então se explica onde a cliente
   * aparece (J-24). Sem a prop, vale o número de unidades do seletor.
   */
  variasUnidades?:    boolean
}

function maskCPF(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 11)
  return d.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, '$1.$2.$3-$4')
}

/**
 * O rótulo ENVOLVE o campo (2026-10-21): solto, o leitor de tela e o clique no
 * rótulo não chegavam ao campo. `grupo` é para o que não é um campo só (as
 * tags são botões: dentro de um <label>, o clique no rótulo apertaria o
 * primeiro).
 */
function Field({ label, children, grupo }: { label: string; children: React.ReactNode; grupo?: boolean }) {
  const rotulo = (
    <span style={{
      fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)',
      color: 'var(--text-muted)', letterSpacing: '0.04em',
    }}>
      {label}
    </span>
  )
  if (grupo) {
    return <div role="group" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>{rotulo}{children}</div>
  }
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      {rotulo}
      {children}
    </label>
  )
}

export function ClientForm({ branchId, slug, branches, prefill, leadId, conversationId, onSuccess, showCancelButton, onCancel, variasUnidades }: ClientFormProps) {
  const textoDaRede = avisoDaFichaDaRede(variasUnidades ?? (branches?.length ?? 0) > 1)
  // Só cadastro. A edição mora na aba Dados da ficha: manter duas telas para a
  // mesma coisa deixava esta aqui sem nenhuma página que a montasse.
  const [state, formAction, pending] = useActionState(addClient, undefined)
  // A1 da 30ª (princípio 3): as tags que a ficha vai receber já vêm marcadas.
  const [selectedTags, setSelectedTags] = useState<string[]>(prefill?.tags ?? [])
  const tagsQueVem = prefill?.tags ?? []
  const deOnde = prefill?.tagsDe === 'contato' ? 'do contato' : 'da oportunidade'
  // A29 da 22ª = A39 da 23ª: o endereço, recolhido (o contrato do pacote precisa dele).
  const [endereco, setEndereco] = useState<EnderecoNaTela>(ENDERECO_VAZIO)
  const [phone, setPhone] = useState(prefill?.phone ? telefoneParaExibir(prefill.phone) : '')
  // A2 da 64ª (A16 da 18ª): a máscara corta em 11 dígitos; o campo diz o que ficou.
  const [digitosAMais, setDigitosAMais] = useState(false)
  const [document, setDocument] = useState('')
  const [email, setEmail] = useState(prefill?.email ?? '')
  // A15 da 17ª: o nome digitado, para o "Sim, é a mesma pessoa" dizer o nome que o contato passa a ter.
  const [nomeDigitado, setNomeDigitado] = useState(prefill?.name ?? '')
  // O acesso ao app é escolha (2026-10-21): só com o e-mail e um documento.
  const [comAcesso, setComAcesso] = useState(false)
  // O tipo do documento (D-11). Sem CPF, a senha inicial é o número do
  // passaporte ou do RNE (decisão 1 do Heitor, 2026-11-05).
  const [tipoDoc, setTipoDoc] = useState<string>('CPF')
  // O CPF completo (os verificadores, o servidor confere e diz em português — D12).
  const docValido = tipoDoc === 'CPF' ? document.replace(/\D/g, '').length === 11 : !!documentoEstrangeiro(document)
  const podeAcesso = email.trim().length > 0 && docValido
  const nomeDoDoc = tipoDoc === 'RNE' ? 'o número do RNE' : tipoDoc === 'PASSAPORTE' ? 'o número do passaporte' : 'CPF'
  // Decisão 2 do Heitor (2026-11-05): a menor de idade pede o responsável legal.
  const [nascimento, setNascimento] = useState('')
  const [responsavel, setResponsavel] = useState<CamposDoResponsavel>(RESPONSAVEL_VAZIO)
  // D18 da 33ª (CL-08): o gênero e as observações também entram na prévia do Unificar.
  const [genero, setGenero] = useState('')
  const [observacoes, setObservacoes] = useState('')

  const router   = useRouter()
  const pathname = usePathname()

  const digitos = telefoneDoCadastro(phone)?.digitos

  // As RESPOSTAS às perguntas do cadastro ("é a mesma pessoa?", "cadastrar
  // mesmo assim") vão em TODO envio seguinte: uma pergunta pode vir depois da
  // outra, e sem a primeira resposta o servidor a faria de novo. Cada resposta
  // leva a ficha ou o número a que responde — trocou o telefone, o servidor a
  // ignora e pergunta de novo.
  const [respostas, setRespostas] = useState<Record<string, string>>({})
  // A22: o "Cadastrar" com a pergunta sem resposta diz o que falta.
  const [faltaResponder, setFaltaResponder] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const perguntaRef = useRef<HTMLDivElement>(null)
  // A chave do envio (D10): o reenvio do mesmo cadastro — o duplo clique — grava uma vez só.
  const envio = useEnvioUnico()

  // A18 (5ª simulação): as perguntas do telefone só vinham depois do primeiro
  // "Cadastrar", no pé da página — o clique parecia não fazer nada. Agora a
  // tela confere assim que o telefone está completo (e a cada resposta) e
  // pergunta JUNTO ao campo; o servidor confere de novo no envio.
  const [previa, setPrevia] = useState<ResultadoDoCadastro | null>(null)
  useEffect(() => {
    if (!digitos) return
    let vivo = true
    const t = setTimeout(() => {
      conferirTelefoneDoCadastro({ phone, respostas, leadId: leadId ?? null, conversationId: conversationId ?? null, cpf: tipoDoc === 'CPF' ? document : null })
        .then(r => { if (vivo) setPrevia(r) })
        .catch(() => { /* sem a conferência, o envio pergunta */ })
    }, 350)
    return () => { vivo = false; clearTimeout(t) }
  }, [digitos, phone, respostas, leadId, conversationId, tipoDoc, document])

  /** A pergunta do telefone ainda sem resposta, para ESTE número. */
  function perguntaDe(r: ResultadoDoCadastro | null | undefined): Pergunta | null {
    if (!r || !digitos) return null
    if (r.arquivada?.telefone === digitos && respostas._arquivada !== `nova:${digitos}`) return { tipo: 'arquivada', ...r.arquivada }
    // A ficha que JÁ EXISTE (r2-cli-01): o CPF e o nome com o nascimento não dependem do telefone.
    if (r.jaExiste && (r.jaExiste.motivo !== 'TELEFONE' || r.jaExiste.telefone === digitos)
      && !(r.jaExiste.podeCadastrarMesmoAssim && (respostas._jaExiste ?? '').split(' ').includes(`cadastrar:${r.jaExiste.id}`))) return { tipo: 'jaExiste', ...r.jaExiste }
    if (r.mesmaPessoaDoLead?.telefone === digitos && !(respostas._pessoaDoCrm ?? '').endsWith(`:${r.mesmaPessoaDoLead.contatoId}`)) return { tipo: 'lead', ...r.mesmaPessoaDoLead }
    return null
  }
  const doEnvio = perguntaDe(state)
  // Gravado, nenhuma pergunta: a conferência que chega DEPOIS do cadastro acharia a própria ficha nova.
  const pergunta = state?.success ? null : doEnvio ?? perguntaDe(digitos ? previa : null)
  const noDocumento = pergunta?.tipo === 'jaExiste' && perguntaJuntoDoDocumento(pergunta.motivo)

  // A pergunta que veio do clique em "Cadastrar" aparece onde a pessoa está olhando.
  useEffect(() => {
    if (state && perguntaDe(state)) perguntaRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando chega a resposta do envio
  }, [state])

  function mandar(dados: FormData, nova?: Record<string, string>, guardar = true) {
    const todas = { ...respostas, ...nova }
    if (nova && guardar) setRespostas(todas)
    for (const [k, v] of Object.entries(todas)) dados.set(k, v)
    dados.set('_envio', envio.chave())
    startTransition(() => formAction(dados))
  }
  /**
   * Responde a pergunta. A que veio do envio reenvia (a pessoa já tinha
   * clicado em "Cadastrar"); a de antes do clique só guarda a resposta — o
   * resto do formulário ainda está sendo preenchido.
   */
  function responder(campo: string, valor: string) {
    // Depois do clique em "Cadastrar" (a pergunta veio do envio, ou o A22 a
    // segurou na tela), responder envia — como sempre foi.
    if ((doEnvio || faltaResponder) && formRef.current) { setFaltaResponder(false); mandar(new FormData(formRef.current), { [campo]: valor }) }
    else setRespostas(r => ({ ...r, [campo]: valor }))
  }
  /** "Reativar a ficha de X" (A20): envia já, e a resposta não fica para os próximos envios. */
  function reativar(id: string) {
    if (formRef.current) mandar(new FormData(formRef.current), { _arquivada: `reativar:${id}` }, false)
  }
  /** "Unificar com a ficha de X" (r2-cli-01, r3-f14-02): envia já, com o que está no formulário, e abre a ficha. */
  function atualizar(id: string) {
    if (formRef.current) mandar(new FormData(formRef.current), { _jaExiste: `atualizar:${id}` }, false)
  }
  /** "Cadastrar mesmo assim": vale para AQUELA ficha, e se junta às outras respostas. */
  function cadastrarMesmoAssim(id: string) {
    responder('_jaExiste', [...(respostas._jaExiste ?? '').split(' ').filter(Boolean), `cadastrar:${id}`].join(' '))
  }

  // Sem o reset automático do formulário: com ele, o aviso do telefone (e todo
  // erro) apagava o nome, o nascimento e as observações já digitados, e
  // confirmar pedia para digitar tudo de novo.
  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // A22 (7ª simulação): com a pergunta do telefone sem resposta, o clique não
    // fazia nada visível. Não envia: diz o que responder e leva até a pergunta.
    if (pergunta) {
      setFaltaResponder(true)
      perguntaRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    mandar(new FormData(e.currentTarget))
  }

  const aoCadastrar = useEffectEvent(() => {
    envio.renovar()
    const clientId = (state as unknown as { clientId?: string }).clientId
    // A confirmação sai antes de a tela mudar: o formulário some no modal ou na navegação.
    const r = state as unknown as { acessoCriado?: boolean; contaLigada?: boolean; emailParaCriarSenha?: 'enviado' | 'falhou' }
    if (r.acessoCriado) {
      // Quem já tinha conta em outra rede NÃO tem a senha = CPF (J-22); o documento recusado vai pelo e-mail (24/11).
      const aviso = avisoDoAcessoCriado({ contaLigada: !!r.contaLigada, email, emailParaCriarSenha: r.emailParaCriarSenha,
        documento: { tipo: tipoDoc as 'CPF' | 'PASSAPORTE' | 'RNE', numero: tipoDoc === 'CPF' ? document : (documentoEstrangeiro(document) ?? document) } })
      toast.success(aviso.titulo, { description: aviso.descricao, duration: 9000 })
    }
    if (onSuccess) {
      onSuccess(clientId)
    } else if (clientId) {
      router.push(rotaCliente(pathname, slug, clientId))
    }
  })
  useEffect(() => {
    if (state?.success) aoCadastrar()
  }, [state?.success])

  // As tags da rede (Configurações → Tags), não mais uma lista fixa.
  const vocabulario = useTagsDaRede()

  // O que está digitado agora: a prévia do Unificar mostra tudo o que ele grava (D18 da 33ª, CL-08).
  const digitadoAgora: OQueFoiDigitado = {
    email, telefone: phone, documento: { tipo: tipoDoc, numero: document }, nascimento, genero, observacoes,
    tags: selectedTags, endereco, acesso: comAcesso && podeAcesso,
  }
  function toggleTag(tag: string) {
    // A que vem da pessoa não se desmarca: ela chega à ficha de qualquer jeito (TG-10).
    if (temTag(tagsQueVem, tag)) return
    setSelectedTags(prev => alternarTag(prev, tag))
  }

  return (
    <form ref={formRef} onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* A ficha é da REDE (H16): o cadastro não pergunta nem mostra unidade
          (auditoria das regras, 18/11). Ela nasce na unidade do endereço — no
          portal da rede, sem unidade —, e isso fica só como "onde nasceu". */}
      <input type="hidden" name="_branchId" value={branchId} />
      <input type="hidden" name="_slug" value={slug} />
      {leadId && <input type="hidden" name="_leadId" value={leadId} />}
      {conversationId && <input type="hidden" name="_conversationId" value={conversationId} />}
      <input type="hidden" name="tags" value={JSON.stringify(selectedTags)} />

      {/* À vista, o fato; onde ela aparece e quem a atende (AG-13) é explicação, e mora na dica (XD-01). */}
      {textoDaRede && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
          A cliente é da rede
          <Dica rotulo="Sobre a ficha na rede">{textoDaRede}</Dica>
        </div>
      )}

      {/* Seção 1: Dados essenciais */}
      <div className="form-2col">
        <div style={{ gridColumn: '1 / -1' }}>
          <Field label="Nome completo *">
            <input
              name="name" type="text" required className="field"
              defaultValue={prefill?.name ?? ''} onChange={e => setNomeDigitado(e.target.value)}
              placeholder="Ana Paula Silva"
            />
          </Field>
        </div>

        <Field label="Telefone *">
          <input
            name="phone" type="tel" required className="field"
            value={phone}
            onChange={e => { setDigitosAMais(temDigitosDeMais(e.target.value)); setPhone(maskTelefoneDigitando(e.target.value)) }}
            placeholder="(00) 00000-0000"
          />
          {digitosAMais && <AvisoDosDigitosAMais ficou={phone} />}
          <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
            De outro país? Comece com + e o código (ex.: +351 912 345 678).
          </span>
        </Field>

        <Field label="E-mail">
          <input
            name="email" type="email" className="field"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="ana@email.com"
          />
        </Field>

        {/* A pergunta do telefone, logo abaixo dele (A18). */}
        {pergunta && !noDocumento && (
          <div ref={perguntaRef} style={{ gridColumn: '1 / -1' }}>
            <PerguntaDoTelefone pergunta={pergunta} pending={pending} responder={responder} reativar={reativar}
              atualizar={atualizar} cadastrarMesmoAssim={cadastrarMesmoAssim} digitado={{ ...digitadoAgora, nome: nomeDigitado }} />
          </div>
        )}

        {/* O "Documento" tem tipo (D-11): CPF, passaporte ou RNE. */}
        <Field label="Documento" grupo>
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              name="document_type" className="field" aria-label="Tipo do documento"
              value={tipoDoc}
              onChange={e => { setTipoDoc(e.target.value); setDocument('') }}
              style={{ width: 'auto', flex: '0 0 auto' }}
            >
              {TIPOS_DE_DOCUMENTO.map(t => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
            </select>
            <input
              name="document" type="text" className="field" aria-label="Número do documento"
              inputMode={tipoDoc === 'CPF' ? 'numeric' : 'text'}
              value={document}
              onChange={e => setDocument(tipoDoc === 'CPF' ? maskCPF(e.target.value) : e.target.value.toUpperCase())}
              placeholder={tipoDoc === 'CPF' ? '000.000.000-00' : tipoDoc === 'RNE' ? 'V123456-7' : 'AB123456'}
              style={{ flex: 1, minWidth: 0 }}
            />
          </div>
        </Field>

        <Field label="Data de nascimento">
          <input
            name="birth_date" type="date" className="field"
            value={nascimento} onChange={e => setNascimento(e.target.value)}
          />
        </Field>

        {/* A do CPF e a do nome com o nascimento, junto do campo que a causou (D5 da 14ª). */}
        {pergunta && noDocumento && (
          <div ref={perguntaRef} style={{ gridColumn: '1 / -1' }}>
            <PerguntaDoTelefone pergunta={pergunta} pending={pending} responder={responder} reativar={reativar}
              atualizar={atualizar} cadastrarMesmoAssim={cadastrarMesmoAssim} digitado={{ ...digitadoAgora, nome: nomeDigitado }} />
          </div>
        )}

        <Field label="Gênero">
          <select name="gender" className="field" value={genero} onChange={e => setGenero(e.target.value)}>
            <option value="">Não informado</option>
            {GENDERS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </Field>
      </div>

      {/* A menor de idade: o responsável legal (decisão 2 do Heitor, 2026-11-05). */}
      <ResponsavelLegal nascimento={nascimento} valor={responsavel} aoMudar={setResponsavel} comNomes />

      {/* "Indicada por" (decisão do Heitor, 2026-11-10): a ficha de quem indicou,
          não um texto — é por ela que o prêmio por indicação chega a quem indicou. */}
      <Field label="Indicada por (opcional)" grupo>
        <CampoIndicadaPor />
      </Field>

      {/* A29 da 22ª = A39 da 23ª (princípio 7): o endereço é opcional e fica
          recolhido — o mesmo componente de CEP da aba Dados. */}
      <details data-endereco-do-cadastro className="card" style={{ padding: '12px 16px' }}>
        <summary style={{ cursor: 'pointer', fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
          Endereço (opcional)
        </summary>
        <div style={{ marginTop: 12 }}>
          <CamposDeEndereco valor={endereco} onChange={setEndereco} comNomes classeDoCampo="field" />
        </div>
      </details>

      {/* Tags */}
      <Field label="Tags" grupo>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {opcoesDeTag(vocabulario ?? [], selectedTags).map(tag => {
            const active = temTag(selectedTags, tag)
            if (temTag(tagsQueVem, tag)) return (
              <span key={tag} data-tag-que-vem className="chip-filtro is-ativo" title={`Vem ${deOnde}: a tag é da pessoa`}>
                {tag}
              </span>
            )
            return (
              <button
                key={tag} type="button"
                className={active ? 'chip-filtro is-ativo' : 'chip-filtro'}
                aria-pressed={active}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            )
          })}
          {tagsQueVem.length > 0 && (
            <Dica rotulo={`Sobre as tags que vêm ${deOnde}`}>As tags {deOnde} vêm junto para a ficha: a tag é da pessoa.</Dica>
          )}
        </div>
      </Field>

      {/* Observações */}
      <Field label="Observações internas">
        <textarea
          name="notes" rows={3} className="field"
          value={observacoes} onChange={e => setObservacoes(e.target.value)}
          placeholder="Alergias, preferências, histórico relevante…"
          style={{ resize: 'vertical' }}
        />
      </Field>

      {/* Feedback */}
      {state?.error && (
        <p style={{
          color: 'var(--warning)', background: 'var(--warning-soft)',
          borderRadius: 'var(--radius-field-token)', padding: '8px 12px',
          fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)',
        }}>
          {state.error}
        </p>
      )}
      {state?.success && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--success)', fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)' }}>
          <CheckCircle2 size={14} /> Cliente cadastrado com sucesso.
        </div>
      )}

      <AceitaCampanhasNoCadastro />

      <label style={{
        display: 'flex', gap: 10, alignItems: 'flex-start',
        fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', lineHeight: 1.5,
        background: 'var(--bg-app)', border: '1px solid var(--hairline)',
        borderRadius: 10, padding: '10px 12px', cursor: podeAcesso ? 'pointer' : 'default',
      }}>
        <input
          type="checkbox" name="_acesso"
          checked={comAcesso && podeAcesso} disabled={!podeAcesso}
          onChange={e => setComAcesso(e.target.checked)}
          aria-label="Criar o acesso ao app"
          style={{ marginTop: 2, accentColor: 'var(--brand)' }}
        />
        <span>
          <b style={{ color: 'var(--text)' }}>Criar o acesso ao app</b>
          {podeAcesso ? (
            // O "como fica o login" mora na dica (2026-11-16 — era a frase ao lado do rótulo).
            <>{' '}<Dica rotulo="Sobre o acesso ao app">
              Login = e-mail e senha inicial = {nomeDoDoc}{tipoDoc !== 'CPF' ? ' (em maiúsculas, como está aqui)' : ''}. Se ela já
              usa o app em outra rede, com o mesmo e-mail e documento, esta ficha entra na conta dela, e a senha
              continua a que ela já usa.
            </Dica></>
          ) : (
            // A3 da 72ª (princípio 7, "intuitivo não é explicativo"): só o motivo de o campo estar desligado.
            <> — precisa do e-mail e de um documento (CPF, passaporte ou RNE).</>
          )}
        </span>
      </label>

      {pergunta && (faltaResponder || doEnvio) && (
        <p data-falta-responder role="status" style={{
          color: 'var(--warning)', background: 'var(--warning-soft)',
          borderRadius: 'var(--radius-field-token)', padding: '8px 12px',
          fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)',
        }}>
          {/* A11 da 45ª: a ficha que já existe se pergunta UMA vez (a caixa, com
              os dois botões); o rodapé só aponta onde ela está. */}
          {pergunta.tipo === 'jaExiste'
            ? ondeEstaAPerguntaDaFicha(pergunta.nome, pergunta.motivo)
            : oQueFaltaResponder({
              tipo: pergunta.tipo, nome: pergunta.nome, ehLead: pergunta.tipo === 'lead' ? pergunta.ehLead : undefined,
            })}
        </p>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
        {/* XT-05: no celular, o "Cadastrar cliente" fica preso no rodapé (`.acao-presa`, design.md). */}
        <div className="acao-presa">
          {showCancelButton && (
            <button type="button" onClick={onCancel} className="btn-secondary" disabled={pending}>
              Cancelar
            </button>
          )}
          <button type="submit" disabled={pending} className="btn-primary">
            <UserPlus size={15} />
            {pending ? 'Cadastrando…' : 'Cadastrar cliente'}
          </button>
        </div>
      </div>
    </form>
  )
}

type FichaQueJaExisteNaTela = NonNullable<ResultadoDoCadastro['jaExiste']>
type Pergunta =
  | ({ tipo: 'arquivada' } & NonNullable<ResultadoDoCadastro['arquivada']>)
  | ({ tipo: 'jaExiste' } & NonNullable<ResultadoDoCadastro['jaExiste']>)
  | ({ tipo: 'lead' } & NonNullable<ResultadoDoCadastro['mesmaPessoaDoLead']>)

const caixaDaPergunta: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start',
  color: 'var(--warning)', background: 'var(--warning-soft)',
  borderRadius: 'var(--radius-field-token)', padding: '10px 12px',
  fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)',
}
const explicacao: React.CSSProperties = { fontWeight: 'var(--weight-medium)', color: 'var(--text-muted)' }
const destaque: React.CSSProperties = { color: 'var(--text)' }
const POR_QUE = POR_QUE_JA_EXISTE

/**
 * Como a ficha FICA ao unificar (A17 da 6ª simulação: a Daniela ficou com o
 * e-mail da Renata, e a tela não tinha dito; D18 da 33ª — CL-08: o Unificar
 * gravava o CPF e o nascimento digitados, e a prévia mostrava só o nome, o
 * telefone e o e-mail). Tudo o que `atualizarFichaComOPreenchido` grava, pela
 * mesma regra (`linhasDoComoFica`), acompanhando o que se digita.
 */
function ComoFicaAoUnificar({ nome, naFicha, digitado }: {
  nome: string
  naFicha?: FichaQueJaExisteNaTela['naFicha']
  digitado: OQueFoiDigitado
}) {
  const linhas = linhasDoComoFica(nome, naFicha, digitado)
  return (
    <span data-unificar-fica style={{ display: 'flex', flexDirection: 'column', gap: 2, fontWeight: 'var(--weight-medium)', color: 'var(--text)' }}>
      <span style={{ color: 'var(--text-muted)' }}>Se unificar, a ficha fica assim:</span>
      {linhas.map((l, i) => (
        <span key={i} style={i === linhas.length - 1 && linhas.length > 3 && l.startsWith('O que ficou') ? { color: 'var(--text-muted)' } : undefined}>{l}</span>
      ))}
    </span>
  )
}

/**
 * A pergunta do telefone que já é de alguém (D13, D-9, a ficha rápida e,
 * desde a 5ª simulação, a ficha ARQUIVADA — A20), junto ao campo (A18).
 */
function PerguntaDoTelefone({ pergunta, pending, responder, reativar, atualizar, cadastrarMesmoAssim, digitado }: {
  pergunta: Pergunta; pending: boolean
  responder: (campo: string, valor: string) => void
  reativar: (id: string) => void
  atualizar: (id: string) => void
  cadastrarMesmoAssim: (id: string) => void
  /** O que está digitado agora (A17 e D18 da 33ª: como a ficha fica ao unificar); o nome, para o "Sim" (A15 da 17ª). */
  digitado: OQueFoiDigitado & { nome: string }
}) {
  if (pergunta.tipo === 'arquivada') {
    return (
      <div role="alert" style={caixaDaPergunta}>
        <span>
          O telefone {pergunta.exibir} é da ficha arquivada de <b style={destaque}>{pergunta.nome}</b>. Se é ela, reative a
          ficha em vez de cadastrar de novo.
        </span>
        <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <button type="button" className="btn-secondary" disabled={pending} onClick={() => reativar(pergunta.id)}>
            Reativar a ficha de {pergunta.nome}
          </button>
          <button type="button" className="btn-secondary" disabled={pending} onClick={() => responder('_arquivada', `nova:${pergunta.telefone}`)}>
            É outra pessoa
          </button>
          {/* O que reativar faz mora na dica (2026-11-16 — era a frase embaixo dos botões). */}
          <Dica rotulo="Sobre reativar a ficha">
            Reativar traz a ficha de volta como estava, com o histórico; o que foi digitado aqui não é gravado.
          </Dica>
        </span>
      </div>
    )
  }
  if (pergunta.tipo === 'jaExiste') {
    // r2-cli-01 (o Heitor, 2026-11-03): já existe — cadastrar mesmo assim, ou
    // unificar com a ficha que existe (r3-f14-02). Pelo CPF, só unificar: o CPF é único.
    return (
      <div role="alert" data-ja-existe style={caixaDaPergunta}>
        <span>
          Já existe a ficha de <b style={destaque}>{pergunta.nome}</b> {POR_QUE[pergunta.motivo]}.
          {pergunta.podeCadastrarMesmoAssim ? null : ' O CPF é único na rede.'}
        </span>
        <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {pergunta.podeCadastrarMesmoAssim && (
            <button type="button" className="btn-secondary" disabled={pending} onClick={() => cadastrarMesmoAssim(pergunta.id)}>
              Cadastrar mesmo assim
            </button>
          )}
          <button type="button" className="btn-secondary" disabled={pending} onClick={() => atualizar(pergunta.id)}>
            Unificar com a ficha de {pergunta.nome}
          </button>
          {/* O que unificar faz mora na dica (2026-11-16); à vista, como a ficha fica. */}
          <Dica rotulo="Sobre unificar">
            Unificar grava na ficha dela só o que foi preenchido aqui, sem apagar o que ela já tem (as observações se somam, as tags se juntam); o nome continua o da ficha. Depois, abre a ficha.
          </Dica>
        </span>
        <ComoFicaAoUnificar nome={pergunta.nome} naFicha={pergunta.naFicha} digitado={digitado} />
      </div>
    )
  }
  return (
    <div role="alert" style={caixaDaPergunta}>
      <span>
        {pergunta.ehLead
          ? <>Este telefone é de um contato com oportunidade no CRM{pergunta.perdida ? ' (a oportunidade está perdida)' : ''}. É a mesma pessoa do contato <b style={destaque}>{pergunta.nome}</b>?</>
          : pergunta.soContato
            // A25 da 15ª: o contato que só veio da Importação também é a pessoa do CRM.
            ? <>Este telefone é de um contato do CRM. É a mesma pessoa do contato <b style={destaque}>{pergunta.nome}</b>?</>
            : <>Este telefone é de uma conversa do inbox. É a mesma pessoa do contato <b style={destaque}>{pergunta.nome}</b>?</>}
      </span>
      <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <button type="button" className="btn-secondary" disabled={pending} onClick={() => responder('_pessoaDoCrm', `mesma:${pergunta.contatoId}`)}>
          Sim, é a mesma pessoa
        </button>
        <button type="button" className="btn-secondary" disabled={pending} onClick={() => responder('_pessoaDoCrm', `outra:${pergunta.contatoId}`)}>
          Não, é outra pessoa
        </button>
        {/* O que cada resposta faz mora na dica (2026-11-16 — era a frase embaixo dos botões). */}
        <Dica rotulo="Sobre o Sim e o Não">
          Sim liga a oportunidade e a conversa à ficha nova (o card passa a &ldquo;Já é cliente&rdquo;). Não cadastra sem ligar.
        </Dica>
      </span>
      {/* A15 da 17ª (princípio 3): o "Sim" troca o nome (e o e-mail) do contato — a pergunta diz antes. */}
      {textoDoSimDaPessoa({ contato: pergunta.nome, nome: digitado.nome, email: digitado.email.toLowerCase() }) && (
        <span data-sim-troca-o-contato style={explicacao}>
          Com o Sim: {textoDoSimDaPessoa({ contato: pergunta.nome, nome: digitado.nome, email: digitado.email.toLowerCase() })}
        </span>
      )}
    </div>
  )
}
