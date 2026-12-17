'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, BadgeCheck, FileSignature, Printer, ShieldCheck, Tablet, Upload } from 'lucide-react'
import type { TipoDeDocumento } from '@/lib/documentos/situacao'
import { TelaCheiaDaCliente } from '@/components/shared/tela-cheia-da-cliente'
import { DocumentoRenderizado } from '@/components/shared/documento-renderizado'
import { VisualizadorDePdf } from '@/components/shared/visualizador-de-pdf'
import { SignaturePad } from '@/components/shared/signature-pad'
import { lerConteudo, type DocumentoResolvido } from '@/lib/documentos/arvore'
import { assinarNaTela, assinarJuntosNaTela, marcarAssinadoEmPapel, montarDocumentoDeNovo } from '@/actions/documentos'
import { AssinarJuntos } from '@/components/shared/assinar-juntos'
import { assinarNoPortal } from '@/actions/documentos-portal'
import { nomeParaSaudar } from '@/lib/saudacao'
import { nomesDaAssinatura } from '@/lib/documentos/nome-de-quem-assinou'
import { useFuso } from '@/components/shared/fuso'
import { textoDeQuemCompletaOCadastro } from '@/lib/equipe/textos-de-quem-pode'
import { DefinirPagamento } from '@/components/shared/definir-pagamento'
import type { PagamentoDoPlano } from '@/lib/checkout/pagamento'
import { semODocumentoRepetido } from '@/lib/documentos/o-que-falta'
import { CompletarNascimentoNoApp } from '@/components/client-portal/completar-nascimento-no-app'

/**
 * Colher a assinatura na clínica.
 *
 * Três momentos na mesma tela: a EQUIPE confere o documento e a identidade do
 * cliente; entrega o aparelho e a tela vira do CLIENTE (só o documento, o
 * aceite e o quadro de assinar); depois, a confirmação com o código. Ou o
 * caminho do papel: imprimir e registrar que foi assinado.
 *
 * O hash é calculado AQUI, dos bytes que chegaram ao navegador — a forma
 * canônica do documento do editor, ou o próprio PDF. O servidor só aceita a
 * assinatura se ele bater com o que está gravado: assina-se o que se viu.
 */

export interface DocumentoNaTela {
  id:          string
  titulo:      string
  tipo:        TipoDeDocumento
  status:      string
  faltando:    string[]
  codigo:      string | null
  /** `assinante`: quem assina (a menor com responsável: ele — decisão 2 do Heitor). Sem ele, a própria cliente. */
  cliente:     { nome: string; assinante?: string }
  conteudo:    string | null
  pdfUrl:      string | null
  /** URLs temporárias das imagens do documento, por caminho (fora do hash). */
  imagens?:    Record<string, string>
  assinatura:  { png: string | null; nome: string; em: string; canal: string; conduzidoPor: string | null } | null
  motivo:      string | null
  /**
   * D4 da 43ª (DG-01: "Quem colhe a assinatura define o pagamento antes dela"):
   * o contrato do procedimento que cita o pagamento — o combinado (nulo: não
   * combinado) e o preço do atendimento, sobre o qual se dá o desconto.
   */
  pagamento?:  { pede: boolean; valor: PagamentoDoPlano | null; desconto: number; total: number | null } | null
}

type Modo = 'equipe' | 'cliente' | 'papel' | 'feito'

const CANAL: Record<string, string> = {
  CLINICA: 'na tela, presencialmente', PAPEL: 'no papel', PORTAL: 'pelo portal do cliente', LINK: 'por link',
}

async function hashDe(bytes: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * DC3 (leva 2): os OUTROS documentos abertos do mesmo momento (o agendamento,
 * o pacote, o plano), que a cliente assina junto — e os que ficam de fora por
 * "faltam dados", que a tela diz quais e o que falta.
 */
export interface JuntosNaAssinatura {
  documentos: DocumentoNaTela[]
  fora:       { id: string; titulo: string; faltando: string[] }[]
}

export function TelaDeAssinatura({ doc, podeColher, voltar, rotaDoCliente, podeCompletar = false, quemCompleta = null, aoTerminar, canal = 'CLINICA', assinarPorFora, juntos, nascimentoNoApp = null }: {
  doc:            DocumentoNaTela
  /**
   * No app: o documento espera a data de nascimento, e ela a completa aqui (o
   * Heitor, 17/12, fora da lista). `maisQueEle`: falta também o que só a equipe completa.
   */
  nascimentoNoApp?: { maisQueEle: boolean } | null
  /** Na clínica: os outros abertos do momento, assinados junto (DC3). */
  juntos?:        JuntosNaAssinatura
  podeColher:     boolean
  /** Página inteira: para onde "Voltar" leva, e o link do cliente. */
  voltar?:        string
  rotaDoCliente?: string
  /** A10 da 20ª: "Completar o cadastro" é de quem edita os Clientes (Clientes em Gerenciar). */
  podeCompletar?: boolean
  /** A10 da 20ª: sem editar, quem completa o cadastro (quemCompletaOCadastro). */
  quemCompleta?:  string[] | null
  /**
   * Embutida em outra tela (o checkout do plano): "Voltar" e "Continuar"
   * devolvem o controle a ela, sem navegar — o wizard perderia o que foi
   * escolhido no passo do pagamento.
   */
  aoTerminar?:    () => void
  /**
   * PORTAL: é o próprio cliente, na sessão dele — abre direto no modo do
   * cliente (sem a etapa da equipe) e assina pela action do portal.
   * LINK: o cliente pelo link público, sem sessão — assina por `assinarPorFora`.
   */
  canal?:         'CLINICA' | 'PORTAL' | 'LINK'
  /** Quem assina fora das actions (o link público, pela rota dele). */
  assinarPorFora?: (d: { assinatura: string; hashExibido: string; aceite: string }) => Promise<{ error?: string; codigo?: string | null }>
}) {
  const fuso = useFuso()
  // No portal e no link é o próprio cliente na tela, sem a etapa da equipe.
  const noPortal = canal !== 'CLINICA'
  const router = useRouter()
  const [modo, setModo] = useState<Modo>(noPortal && doc.status === 'PENDENTE' ? 'cliente' : 'equipe')
  // No app, o documento que esperava a data de nascimento fica pronto depois
  // que ela a salva (a página lê de novo): a tela passa a ser a de assinar.
  const [statusVisto, setStatusVisto] = useState(doc.status)
  if (statusVisto !== doc.status) {
    setStatusVisto(doc.status)
    if (noPortal && doc.status === 'PENDENTE' && modo === 'equipe') setModo('cliente')
  }
  const [conferido, setConferido] = useState(false)
  const [aceite, setAceite] = useState(false)
  const [assinatura, setAssinatura] = useState<string | null>(null)
  const [digitalizacao, setDigitalizacao] = useState<File | null>(null)
  const [hash, setHash] = useState<string | null>(null)
  const [pdf, setPdf] = useState<ArrayBuffer | null>(null)
  const [codigo, setCodigo] = useState<string | null>(null)
  // A46 da 7ª simulação: assinado no PAPEL, o aparelho nunca saiu da mão da equipe.
  const [noPapel, setNoPapel] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  // Os abertos que foram JUNTO no aparelho, guardados na entrega: assinados,
  // a página revalida e o servidor manda `juntos` vazio (não há mais aberto)
  // — sem guardar, a tela trocava de ramo, desmontava a confirmação
  // "Documentos assinados" e mostrava o termo com o quadro de assinar de novo.
  const [entregues, setEntregues] = useState<JuntosNaAssinatura['documentos'] | null>(null)
  const [enviando, iniciar] = useTransition()
  // D4 da 43ª: o formulário do pagamento do contrato, aberto aqui.
  const [pagando, setPagando] = useState(false)

  // O que falta no CADASTRO (a lista e o "Completar o cadastro") e o pagamento
  // do contrato, que não se completa no cadastro: define-se aqui (D4 da 43ª).
  // O CPF e o "Documento, com o tipo" são um campo só (o Heitor, 17/12, fora da lista).
  const doDoCadastro = semODocumentoRepetido(doc.faltando.filter(f => !f.startsWith('Pagamento ·')))
  const faltaOPagamento = doc.faltando.some(f => f.startsWith('Pagamento ·'))
  const podeDefinirOPagamento = !noPortal && podeColher && faltaOPagamento && !!doc.pagamento?.pede

  const arvore = useMemo<DocumentoResolvido | null>(() => (doc.conteudo ? lerConteudo(doc.conteudo) : null), [doc.conteudo])

  // O hash do que está na tela: dos bytes que chegaram, nunca reserializados.
  useEffect(() => {
    let vivo = true
    ;(async () => {
      if (doc.conteudo) {
        const h = await hashDe(new TextEncoder().encode(doc.conteudo).buffer as ArrayBuffer)
        if (vivo) setHash(h)
      } else if (doc.pdfUrl) {
        const r = await fetch(doc.pdfUrl)
        const bytes = await r.arrayBuffer()
        if (!vivo) return
        setPdf(bytes)
        setHash(await hashDe(bytes))
      }
    })().catch(() => vivo && setErro('Não consegui carregar o documento. Recarregue a página.'))
    return () => { vivo = false }
  }, [doc.conteudo, doc.pdfUrl])

  const aberto = doc.status === 'PENDENTE'
  const assinante = doc.cliente.assinante ?? doc.cliente.nome
  // D1 da 29ª: assinado, a linha é o nome com que assinou (o do PDF e do /verificar).
  const nomes = nomesDaAssinatura({ assinanteDeHoje: assinante, assinatura: doc.assinatura })
  const textoDoAceite = `Eu, ${assinante}, li e concordo com este documento.`
  const faltaParaAssinar = [
    ...(aceite ? [] : ['marcar que leu e concorda']),
    ...(assinatura ? [] : ['assinar no quadro']),
  ]

  function assinar() {
    if (!hash || !assinatura) return
    setErro(null)
    iniciar(async () => {
      const r = assinarPorFora
        ? await assinarPorFora({ assinatura, hashExibido: hash, aceite: textoDoAceite })
        : noPortal
        ? await assinarNoPortal({ id: doc.id, assinatura, hashExibido: hash, aceite: textoDoAceite })
        : await assinarNaTela({ id: doc.id, assinatura, hashExibido: hash, identidadeConferida: conferido, aceite: textoDoAceite })
      if (r.error) { setErro(r.error); return }
      setCodigo(r.codigo ?? null)
      setModo('feito')
    })
  }

  function confirmarPapel() {
    if (!hash) return
    setErro(null)
    iniciar(async () => {
      const fd = new FormData()
      fd.set('id', doc.id)
      fd.set('hashExibido', hash)
      if (digitalizacao) fd.set('digitalizacao', digitalizacao)
      const r = await marcarAssinadoEmPapel(fd)
      if (r.error) { setErro(r.error); return }
      setCodigo(r.codigo ?? null)
      setNoPapel(true)
      setModo('feito')
    })
  }

  function gerarDeNovo() {
    setErro(null)
    iniciar(async () => {
      const r = await montarDocumentoDeNovo(doc.id)
      if (r.error) setErro(r.error)
      router.refresh()
    })
  }

  function imprimir() {
    if (doc.pdfUrl) window.open(doc.pdfUrl, '_blank', 'noopener')
    else window.print()
  }

  const documento = (
    <div className="card area-impressao" style={{ padding: arvore ? 0 : '28px 26px', overflow: 'hidden' }}>
      {arvore && (
        <DocumentoRenderizado
          documento={arvore}
          imagens={doc.imagens}
          assinatura={doc.assinatura?.png ?? (modo === 'cliente' ? assinatura : null)}
          nomeDoAssinante={nomes.linha}
        />
      )}
      {!arvore && pdf && <VisualizadorDePdf bytes={pdf} />}
      {!arvore && !pdf && !erro && <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>Carregando o documento…</p>}
      {doc.codigo && (
        <p style={{ margin: '4px 0 16px', fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', textAlign: 'center' }}>
          Código de verificação {doc.codigo}
        </p>
      )}
    </div>
  )

  // ── DC3: o aparelho entregue com todos os abertos do momento ──────────────
  const comJuntos = canal === 'CLINICA' && !!juntos?.documentos.length
  if (modo === 'cliente' && canal === 'CLINICA' && entregues?.length) {
    return (
      <TelaCheiaDaCliente>
        <AssinarJuntos
          documentos={[doc, ...entregues]}
          assinante={assinante}
          cabecalho={`${assinante}: leia os documentos e assine uma vez no fim.`}
          final="Devolva o aparelho à equipe."
          assinar={d => assinarJuntosNaTela({ ...d, identidadeConferida: conferido })}
          rodape={aoTerminar
            ? <button type="button" className="btn-primary" onClick={aoTerminar}>Continuar</button>
            : <Link href={voltar ?? '/'} className="btn-primary">Voltar</Link>}
        />
      </TelaCheiaDaCliente>
    )
  }

  // ── Modo do cliente: só o documento, o aceite e a assinatura ───────────────
  if (modo === 'cliente') {
    const daCliente = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760, margin: '0 auto' }}>
        <div className="card-brand" style={{ padding: '14px 18px', borderRadius: 'var(--radius-card-token)' }}>
          <p style={{ fontWeight: 'var(--weight-extrabold)' }}>{assinante !== doc.cliente.nome
            ? `${assinante}: leia`
            : noPortal ? `${nomeParaSaudar(doc.cliente.nome) || doc.cliente.nome}, leia` : `${doc.cliente.nome}, leia`} o documento e assine no fim.</p>
        </div>
        {documento}
        <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
            <input type="checkbox" checked={aceite} onChange={e => setAceite(e.target.checked)}
              style={{ accentColor: 'var(--brand)', width: 18, height: 18, marginTop: 2 }} />
            <span style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text)', fontWeight: 'var(--weight-semibold)' }}>{textoDoAceite}</span>
          </label>
          <SignaturePad onChange={setAssinatura} />
          {erro && <p role="status" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
          {/* O que falta para liberar o botão (J-62): ficava apagado, sem dizer por quê. */}
          {faltaParaAssinar.length > 0 && (
            <p data-falta-para-assinar style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
              Para assinar, falta {faltaParaAssinar.join(' e ')}.
            </p>
          )}
          <button type="button" className="btn-primary" disabled={faltaParaAssinar.length > 0 || !hash || enviando} onClick={assinar}>
            {enviando ? 'Registrando…' : 'Assinar documento'}
          </button>
        </div>
      </div>
    )
    // Entregue pela equipe na clínica, a tela inteira é da cliente (A40); no
    // portal e no link ela já está na tela dela.
    return noPortal ? daCliente : <TelaCheiaDaCliente>{daCliente}</TelaCheiaDaCliente>
  }

  // ── Feito ──────────────────────────────────────────────────────────────────
  if (modo === 'feito') {
    const feito = (
      <div className="card" style={{ padding: '36px 24px', maxWidth: 560, margin: '0 auto', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
        <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--success-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <BadgeCheck size={26} color="var(--success)" />
        </div>
        <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>Documento assinado</h2>
        {/* A2 da 61ª (DA-05): diz qual, como o AssinarJuntos diz os títulos. */}
        <p data-titulo-assinado style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text)', fontWeight: 'var(--weight-bold)', overflowWrap: 'anywhere' }}>{doc.titulo}</p>
        {codigo && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>Código de verificação <strong style={{ color: 'var(--text)' }}>{codigo}</strong></p>}
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
          {noPortal ? 'Tudo certo! A equipe já recebeu o documento assinado.' : noPapel ? null : 'Devolva o aparelho à equipe.'}
        </p>
        {noPapel && (
          <p data-assinado-no-papel style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
            Assinatura no papel registrada.
          </p>
        )}
        {canal === 'LINK'
          ? codigo && <Link href={`/verificar/${codigo}`} className="btn-secondary" style={{ marginTop: 8 }}>Conferir a assinatura</Link>
          : aoTerminar
          ? <button type="button" className="btn-primary" style={{ marginTop: 8 }} onClick={aoTerminar}>Continuar</button>
          : <Link href={voltar ?? '/'} className="btn-primary" style={{ marginTop: 8 }}>Voltar</Link>}
      </div>
    )
    // Assinado no aparelho entregue: o "Devolva o aparelho à equipe" ainda é da cliente (A40).
    // No papel, a tela nunca foi da cliente: fica na tela da equipe (A46 da 7ª).
    return noPortal || noPapel ? feito : <TelaCheiaDaCliente>{feito}</TelaCheiaDaCliente>
  }

  // ── Equipe (e papel) ───────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="esconde-impressao" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {aoTerminar
          ? <button type="button" onClick={aoTerminar} className="btn-ghost" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ArrowLeft size={14} /> Voltar</button>
          : <Link href={voltar ?? '/'} className="btn-ghost" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ArrowLeft size={14} /> Voltar</Link>}
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)', letterSpacing: 'var(--tracking-tight)', color: 'var(--text)' }}>{doc.titulo}</h1>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
            {rotaDoCliente
              ? <Link href={rotaDoCliente} style={{ color: 'var(--brand)', fontWeight: 'var(--weight-bold)' }}>{doc.cliente.nome}</Link>
              : doc.cliente.nome}
            {nomes.assinadoComo && <span data-assinado-como> · assinado como {nomes.assinadoComo}</span>}
          </p>
        </div>
      </div>

      <div className="assinatura-layout">
        {documento}

        <div className="esconde-impressao" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {doc.status === 'ASSINADO' && doc.assinatura && (
            <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="chip chip-success" style={{ alignSelf: 'flex-start' }}>Assinado</span>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
                {new Date(doc.assinatura.em).toLocaleString('pt-BR', { timeZone: fuso })}, {CANAL[doc.assinatura.canal] ?? doc.assinatura.canal}
              </p>
              {doc.assinatura.conduzidoPor && <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>Conduzido por {doc.assinatura.conduzidoPor}</p>}
              {doc.codigo && <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>Código {doc.codigo}</p>}
              <a href={`/api/documentos/${doc.id}/pdf`} target="_blank" rel="noopener" className="btn-secondary" style={{ alignSelf: 'flex-start', marginTop: 6 }}>Baixar o PDF assinado</a>
            </div>
          )}

          {(doc.status === 'DISPENSADO' || doc.status === 'CANCELADO') && (
            <div className="card" style={{ padding: 18 }}>
              <span className="chip chip-muted">{doc.status === 'DISPENSADO' ? 'Dispensado' : 'Cancelado'}</span>
              {doc.motivo && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 8 }}>{doc.motivo}</p>}
            </div>
          )}

          {doc.status === 'INCOMPLETO' && (
            <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="chip chip-warning" style={{ alignSelf: 'flex-start' }}>Faltam dados</span>
              {noPortal && nascimentoNoApp && <CompletarNascimentoNoApp />}
              {((noPortal && (!nascimentoNoApp || nascimentoNoApp.maisQueEle)) || (!noPortal && doDoCadastro.length > 0)) && (
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
                  {noPortal ? 'A equipe ainda está completando os seus dados para este documento. O aviso chega aqui quando ele estiver pronto para assinar.' : 'Complete o cadastro do cliente para gerar o documento:'}
                </p>
              )}
              {!noPortal && doDoCadastro.length > 0 && <ul style={{ paddingLeft: 18, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', listStyle: 'disc' }}>
                {doDoCadastro.map(f => <li key={f}>{f}</li>)}
              </ul>}
              {/* D4 da 43ª (DG-01, DQ-06): falta o pagamento combinado — quem colhe o define aqui. */}
              {!noPortal && faltaOPagamento && (
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>Falta definir o pagamento do contrato.</p>
              )}
              {podeDefinirOPagamento && pagando && doc.pagamento && (
                <DefinirPagamento documentoId={doc.id} atual={doc.pagamento.valor} descontoAtual={doc.pagamento.desconto}
                  total={doc.pagamento.total} aoTerminar={() => setPagando(false)} />
              )}
              {podeColher && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {podeDefinirOPagamento && !pagando && (
                    <button type="button" className="btn-primary" data-definir-pagamento-do-contrato onClick={() => setPagando(true)}>Definir pagamento</button>
                  )}
                  {rotaDoCliente && podeCompletar && doDoCadastro.length > 0 && <Link href={`${rotaDoCliente}?aba=dados`} className="btn-secondary">Completar o cadastro</Link>}
                  {/* A10 da 20ª: quem colhe sem editar os Clientes lê quem completa. */}
                  {!podeCompletar && quemCompleta && doDoCadastro.length > 0 && (
                    <span data-quem-completa style={{ alignSelf: 'center', fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
                      {textoDeQuemCompletaOCadastro(quemCompleta)}
                    </span>
                  )}
                  <button type="button" className="btn-ghost" onClick={gerarDeNovo} disabled={enviando}>Gerar de novo</button>
                </div>
              )}
            </div>
          )}

          {aberto && podeColher && modo === 'equipe' && (
            <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p className="overline">Assinar na tela</p>
              {comJuntos && (
                <div data-assinam-juntos style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 'var(--weight-semibold)' }}>
                    Uma assinatura vale para {juntos!.documentos.length + 1} documentos:
                  </p>
                  <ul style={{ paddingLeft: 18, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', listStyle: 'disc' }}>
                    <li>{doc.titulo}</li>
                    {juntos!.documentos.map(d => <li key={d.id}>{d.titulo}</li>)}
                  </ul>
                </div>
              )}
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="checkbox" checked={conferido} onChange={e => setConferido(e.target.checked)}
                  style={{ accentColor: 'var(--brand)', width: 16, height: 16, marginTop: 2 }} />
                <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
                  Conferi o documento de identidade de <strong>{assinante}</strong>.
                </span>
              </label>
              <button type="button" className="btn-primary" disabled={!conferido || !hash}
                onClick={() => { setEntregues(juntos?.documentos ?? null); setModo('cliente'); window.scrollTo({ top: 0 }) }}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Tablet size={15} /> Entregar ao cliente
              </button>
              <button type="button" className="btn-ghost" onClick={() => setModo('papel')}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <FileSignature size={15} /> Assinar no papel
              </button>
              <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', display: 'flex', gap: 6 }}>
                <ShieldCheck size={13} style={{ flexShrink: 0 }} />
                A assinatura é eletrônica e fica registrada com data, hora, aparelho e o código de verificação.
              </p>
            </div>
          )}

          {canal === 'CLINICA' && podeColher && modo === 'equipe' && !!juntos?.fora.length && (
            <div className="card" data-fora-do-link style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="chip chip-warning" style={{ alignSelf: 'flex-start' }}>Ficam de fora</span>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>Estes vão junto com este documento, mas faltam dados neles. Complete o cadastro para assinar:</p>
              <ul style={{ paddingLeft: 18, fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', listStyle: 'disc' }}>
                {juntos.fora.map(f => <li key={f.id}><strong style={{ color: 'var(--text)' }}>{f.titulo}</strong> — falta {f.faltando.join(', ') || 'um dado do cadastro'}</li>)}
              </ul>
            </div>
          )}

          {aberto && podeColher && modo === 'papel' && (
            <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p className="overline">Assinar no papel</p>
              <button type="button" className="btn-secondary" onClick={imprimir} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Printer size={15} /> Imprimir o documento
              </button>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, cursor: 'pointer' }}>
                <span style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text-muted)' }}>Digitalização do papel assinado (opcional)</span>
                <span className="btn-ghost" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}>
                  <Upload size={14} /> {digitalizacao ? digitalizacao.name : 'Escolher PDF ou foto'}
                </span>
                <input type="file" hidden accept="application/pdf,image/jpeg,image/png" aria-label="Digitalização do papel assinado"
                  onChange={e => setDigitalizacao(e.target.files?.[0] ?? null)} />
              </label>
              {erro && <p role="status" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
              <button type="button" className="btn-primary" disabled={!hash || enviando} onClick={confirmarPapel}>
                {enviando ? 'Registrando…' : 'Confirmar: o cliente assinou o papel'}
              </button>
              <button type="button" className="btn-ghost" onClick={() => setModo('equipe')}>Voltar</button>
            </div>
          )}

          {erro && modo === 'equipe' && <p role="status" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
        </div>
      </div>
    </div>
  )
}
