'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { toast } from 'sonner'
import { avisoDaVenda } from '@/lib/vendas/aviso-da-venda'
import { avisoDosDocumentosDaVenda, avisoDoContratoAntesDeVender, avisoDoJaAssinou } from '@/lib/documentos/aviso-da-venda'
import { formatBRL } from '@estetica-os/utils'
import { venderPacote, type DocumentoDaVenda } from '@/actions/pacotes'
import { documentoParaAssinar } from '@/actions/documentos'
import { TelaDeAssinatura, type DocumentoNaTela, type JuntosNaAssinatura } from '@/components/shared/tela-de-assinatura'
import { EnviarLinkDeAssinatura } from '@/components/shared/enviar-link-de-assinatura'
import { PedirNoPortal } from '@/components/shared/pedir-no-portal'
import { avisoDasVazias } from '@/lib/documentos/variaveis'
import type { ContratoParaAssinar } from '@/lib/documentos/pacote'
import type { PagamentoDoPlano } from '@/lib/checkout/pagamento'
import Link from 'next/link'
import { rotaNoPortal, rotaCliente } from '@/lib/rotas'
import { schedulePackageSession } from '@/actions/appointments'
import { SessionScheduler } from '@/components/branch/treatment-sessions-modal'
import { CamposDoPagamento, estadoDoPagamento, montarPagamento, useRecusaDoPagamento, recusaForaDoCampo, MotivoDoBotao } from '@/components/shared/campos-do-pagamento'
import { CampoDoDesconto, SEM_DESCONTO, contaDoDesconto, descontoDoEstado, estadoDoDesconto } from '@/components/shared/campo-do-desconto'
import { useEnvioUnico } from '@/lib/use-envio-unico'
import { CampoQuemVendeu, PerguntaDaVenda } from '@/components/shared/pergunta-da-venda'
import { textoDaComissaoDaVenda, type RegraDeVenda } from '@/lib/comissoes/comissao-da-venda'
import type { MembroDaVenda } from '@/components/shared/vender'
import { useFuso } from '@/components/shared/fuso'
import { useFidelidadeNaVenda } from '@/components/shared/pontos-na-venda'
import { useCreditoInsuficiente } from '@/components/shared/saldo-do-credito'
import { creditoNoPagamento } from '@/lib/creditos/saldo-na-tela'
import type { FidelidadeDaVenda } from '@/lib/fidelidade/conta-na-venda'
import { Dica } from '@/components/shared/dica'
import { guardarVendaDoPacote, lerVendaDoPacote, esquecerVendaDoPacote } from '@/lib/vendas/venda-do-pacote-na-aba'

/**
 * Vender um pacote (decisão do Heitor, 2026-09-30): o pacote do catálogo, e
 * como vai ser pago — à vista, entrada + parcelas ou a receber, o vocabulário
 * do plano. As sessões nascem na venda; o que ficar a receber aparece no
 * financeiro como qualquer conta a receber. A janela é o "Vender" único.
 */

export interface PacoteAVenda {
  id: string; name: string; price: number; totalSessions: number
  /** "5× Limpeza + 3× Drenagem". */
  composicao: string; validityDays: number | null
  /** O pacote paga quem atende sobre o valor dele (com-04): a venda pede a profissional responsável. */
  pedeResponsavel?: boolean
  /** A18 da 12ª: o "De venda" do pacote — vence a comissão de venda da pessoa. */
  comissaoVenda?: RegraDeVenda | null
}

/** A6 da 18ª: o contrato de pacote ativo e o que ele pede do cadastro da cliente que falta. */
export interface ContratoQuePedeCadastro {
  titulo:   string
  faltando: string[]
  /** Quem edita Clientes completa ali mesmo ("Completar o cadastro"). */
  podeCompletar: boolean
}

/** O formulário da venda do pacote — dentro do "Vender" (`components/shared/vender.tsx`). */
export function FormularioDoPacote({ clienteId, branchId, pacotes, onFim, equipe = [], podeAgendar = false, fidelidade = null, contratoQuePedeCadastro = null }: {
  clienteId: string; branchId: string; pacotes: PacoteAVenda[]; onFim: () => void
  /** A6 da 18ª: avisa ANTES de vender o que o contrato pede do cadastro e falta. */
  contratoQuePedeCadastro?: ContratoQuePedeCadastro | null
  /** Depois de vender, oferece "Agendar a 1ª sessão agora" (A47 da 7ª; agenda: MANAGE), como o pré-pago. */
  podeAgendar?: boolean
  /** A equipe da unidade: a responsável sai de quem atende (com-04). */
  equipe?: MembroDaVenda[]
  /** FD2a: os pontos e os vouchers de desconto da cliente, para a venda à vista. */
  fidelidade?: FidelidadeDaVenda | null
}) {
  const fuso = useFuso()
  const router = useRouter()
  const pathname = usePathname()
  const rotaDosDados = `${rotaCliente(pathname, pathname.split('/')[1] ?? '', clienteId)}?aba=dados`
  // Depois da venda: a 1ª sessão, para o "Agendar a 1ª sessão agora" (A47).
  const [vendida, setVendida] = useState<{ id: string; procedimento: { id: string; nome: string; duracaoMin: number } } | null>(null)
  // PC2: os termos e os outros documentos que a venda deixou para assinar (esses não seguram o dinheiro).
  // O CONTRATO de pacote, sim: "primeiro colhe assinatura, depois paga" (auditoria de 2026-11-18).
  const [contrato, setContrato] = useState<ContratoParaAssinar | null>(null)
  const [assinando, setAssinando] = useState<{ doc: DocumentoNaTela; juntos?: JuntosNaAssinatura } | null>(null)
  const [contratoAssinado, setContratoAssinado] = useState(false)
  // D14 da 35ª: de volta da assinatura, o servidor confere — o pedido do contrato não volta à tela enquanto isso.
  const [conferindo, setConferindo] = useState(false)
  // A14 da 26ª: vendido, o formulário sai da tela (era o "Vender por" preenchido depois do contrato).
  const [registrada, setRegistrada] = useState<string | null>(null)
  const [docsDaVenda, setDocsDaVenda] = useState<DocumentoDaVenda[]>([])
  // D1 da 15ª: quem vendeu colhe a assinatura (2026-11-16: sem o módulo
  // Documentos); `veNaFicha`, se ela vê a ficha da cliente.
  const [veNaFicha, setVeNaFicha] = useState(true)
  const [pacoteId, setPacoteId] = useState(pacotes[0]!.id)
  const [estado, setEstado] = useState(() => estadoDoPagamento(null, 'AVISTA', fuso))
  // C75: com mais de uma maquininha, o cartão não segue sem "Qual maquininha?".
  const recusaDoPagamento = useRecusaDoPagamento()
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const pacote = pacotes.find(p => p.id === pacoteId) ?? pacotes[0]!
  const [desconto, setDesconto] = useState(SEM_DESCONTO)
  const conta = contaDoDesconto(pacote.price, desconto)
  // FD2a: o voucher e os pontos, à vista; o pagamento é o que sobra.
  const fid = useFidelidadeNaVenda(fidelidade, conta.liquido, estado.forma)
  // R68 (o Heitor, 30/11: "Botão desligado, frase 'Crédito insuficiente'"): o crédito que não cobre desliga o Vender.
  const creditoNaoCobre = useCreditoInsuficiente(clienteId, creditoNoPagamento(estado, fid.aPagar))
  // A chave do envio (D10): o duplo clique vende uma vez só.
  const envio = useEnvioUnico()
  // com-04: a profissional responsável, quando o pacote paga quem atende sobre o valor dele.
  const [responsavelId, setResponsavelId] = useState('')
  // "Quem vendeu" (com-06): nasce VAZIO (r2-ven-12); vazio, a venda pergunta.
  const [vendedorId, setVendedorId] = useState('')
  // DG-03 (A5 da 54ª): na troca do contrato só pelo pagamento, o combinado assinado vem junto ("Manter o pagamento combinado").
  const [pergunta, setPergunta] = useState<{
    texto: string; sem: 'VENDEDOR' | 'RESPONSAVEL' | 'CONTRATO'
    combinado?: { pagamento: PagamentoDoPlano | null; desconto: number }
  } | null>(null)
  const [semVendedor, setSemVendedor] = useState(false)
  const [semResponsavel, setSemResponsavel] = useState(false)
  const quemAtende = equipe.filter(m => m.atende)

  // A6 da 34ª: a venda que esperava a assinatura do contrato volta como estava
  // (a tela que se monta de novo, o recarregar) — lib/vendas/venda-do-pacote-na-aba.
  useEffect(() => {
    const guardada = lerVendaDoPacote(branchId, clienteId)
    if (!guardada || !pacotes.some(p => p.id === guardada.pacoteId)) return
    /* eslint-disable react-hooks/set-state-in-effect -- o sessionStorage só existe no navegador: ler na renderização desencontraria a hidratação */
    setPacoteId(guardada.pacoteId); setEstado(guardada.estado); setDesconto(guardada.desconto)
    setVendedorId(guardada.vendedorId); setSemVendedor(guardada.semVendedor); setResponsavelId(guardada.responsavelId)
    /* eslint-enable react-hooks/set-state-in-effect */
    // Só ao montar: depois, quem manda é a tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** PC2: o contrato a colher abre a tela de assinatura AQUI dentro (sair perderia o pagamento escolhido). */
  function abrirContrato(id: string) {
    setErro(null)
    iniciar(async () => {
      // P3 da 37ª: o contrato e os puxados do pacote, numa assinatura só (PA-10).
      const r = await documentoParaAssinar(id, { juntos: true })
      if (r.error || !r.doc) { setErro(r.error ?? 'Não consegui abrir o contrato.'); return }
      setAssinando({ doc: r.doc, juntos: r.juntos })
    })
  }

  /**
   * De volta da assinatura: assinado, a venda que a pessoa já pediu SEGUE (A20 da 39ª: "Assinado, a
   * venda segue" — era um segundo "Vender por", e a tela não dizia que tinha vendido); senão, o
   * contrato segue à vista. O retorno é o de toda venda: "vendido", e o PDV recarregado.
   */
  function voltarDoContrato(id: string) {
    setAssinando(null)
    setConferindo(true)
    iniciar(async () => {
      const r = await documentoParaAssinar(id)
      setConferindo(false)
      if (r.error) { setErro(r.error); return }
      if (r.doc?.status === 'ASSINADO') { setContrato(null); setContratoAssinado(true); vender() }
    })
  }

  /** Mudou o que o contrato cita (o pacote, o pagamento, o desconto): ele se monta de novo ao vender. */
  function esquecerContrato() { setContrato(null); setContratoAssinado(false); esquecerVendaDoPacote(branchId, clienteId) }

  /**
   * DG-03 (A5 da 54ª): "Manter o pagamento combinado" volta aos campos a forma, as
   * vezes, o crediário e o desconto assinados — o contrato assinado segue valendo.
   */
  function manterOCombinado(combinado: { pagamento: PagamentoDoPlano | null; desconto: number }) {
    setEstado(estadoDoPagamento(combinado.pagamento, 'AVISTA', fuso))
    setDesconto(combinado.desconto > 0 ? estadoDoDesconto(combinado.desconto) : SEM_DESCONTO)
    setPergunta(null); setErro(null)
  }

  function vender(resposta: { semVendedor?: boolean; semResponsavel?: boolean; substituirContrato?: boolean } = {}) {
    setErro(recusaDoPagamento(estado, fid.aPagar))
    if (recusaDoPagamento(estado, fid.aPagar)) return
    const semV = resposta.semVendedor ?? semVendedor
    if (resposta.semVendedor) setSemVendedor(true)
    // A20 da 39ª: a resposta dada antes do contrato vale na venda que segue depois dele.
    const semR = resposta.semResponsavel ?? semResponsavel
    if (resposta.semResponsavel) setSemResponsavel(true)
    iniciar(async () => {
      const r = await venderPacote(clienteId, pacote.id, branchId, montarPagamento(estado, fid.aPagar), descontoDoEstado(desconto), envio.chave(),
        { vendedorId: vendedorId || null, semVendedor: semV,
          responsavelId: pacote.pedeResponsavel ? responsavelId || null : null, semResponsavel: semR === true,
          substituirContrato: resposta.substituirContrato === true },
        fid.paraEnviar)
      if (r.confirmarSemVendedor) { setPergunta({ texto: r.confirmarSemVendedor, sem: 'VENDEDOR' }); return }
      if (r.confirmarSemResponsavel) { setPergunta({ texto: r.confirmarSemResponsavel, sem: 'RESPONSAVEL' }); return }
      if (r.confirmarSubstituirContrato) { setPergunta({ texto: r.confirmarSubstituirContrato, sem: 'CONTRATO', combinado: r.combinadoDoContrato }); return }
      // PC2: nada se gravou — o contrato primeiro, depois o pagamento.
      if (r.contratoParaAssinar) {
        // A5(b) da 25ª: o "Já assinou: vender" sem a assinatura diz por que não vendeu.
        const aviso = avisoDoJaAssinou(contrato?.id ?? null, r.contratoParaAssinar)
        setPergunta(null); setContratoAssinado(false); setContrato(r.contratoParaAssinar)
        // A6 da 34ª: o que foi escolhido espera a assinatura, guardado na aba.
        guardarVendaDoPacote(branchId, clienteId, { pacoteId: pacote.id, estado, desconto, vendedorId, semVendedor: semV, responsavelId })
        if (aviso) setErro(aviso)
        return
      }
      if (r.error) { setErro(r.error); return }
      esquecerVendaDoPacote(branchId, clienteId)
      envio.renovar()
      router.refresh()
      const docs = r.documentos ?? []
      const naFicha = !!r.veOsDocumentos
      if (podeAgendar && r.primeiraSessao) { setDocsDaVenda(docs); setVeNaFicha(naFicha); setVendida(r.primeiraSessao); return }
      // A11 da 20ª: o aviso diz "Completado o cadastro…" — quem edita os Clientes ganha o botão junto.
      const completar = docs.some(d => d.status === 'INCOMPLETO') && contratoQuePedeCadastro?.podeCompletar
        ? { label: 'Completar o cadastro', onClick: () => router.push(rotaDosDados) } : undefined
      const aviso = avisoDaVenda(pacote.name, fid.aPagar, estado.forma)
      setRegistrada(aviso)
      toast.success(aviso,
        docs.length ? { description: avisoDosDocumentosDaVenda(docs, { veNaFicha: naFicha }), action: completar } : undefined)
      onFim()
    })
  }

  if (registrada) return (
    <div data-venda-registrada role="status" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>{registrada}</p>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn-secondary" onClick={onFim}>Fechar</button>
      </div>
    </div>
  )

  if (assinando && contrato) return (
    <TelaDeAssinatura doc={assinando.doc} juntos={assinando.juntos} podeColher aoTerminar={() => voltarDoContrato(contrato.id)} />
  )

  if (vendida) return (
    <div data-agendar-a-primeira-sessao style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
        Venda registrada. <strong>Agendar a 1ª sessão agora?</strong> As outras ficam na ficha, para agendar depois.
      </p>
      {docsDaVenda.length > 0 && (
        <div data-documentos-da-venda style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 12px', borderRadius: 'var(--radius-field-token)', background: 'var(--bg-app)', border: '1px solid var(--border)' }}>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>{avisoDosDocumentosDaVenda(docsDaVenda, { veNaFicha })}</p>
          {docsDaVenda.some(d => d.status === 'PENDENTE') && (
            // A16 da 24ª: com cara de botão (era um link com cara de texto).
            <Link href={rotaNoPortal(pathname, pathname.split('/')[1], `/documentos/${docsDaVenda.find(d => d.status === 'PENDENTE')!.id}/assinar`)}
              className="btn-secondary" style={{ alignSelf: 'flex-start' }}>
              Colher a assinatura agora
            </Link>
          )}
          {/* A11 da 20ª: depois da venda, o "Completado o cadastro" do aviso vem com o botão. */}
          {docsDaVenda.some(d => d.status === 'INCOMPLETO') && contratoQuePedeCadastro?.podeCompletar && (
            <Link data-completar-depois-da-venda href={rotaDosDados}
              style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--brand)', fontWeight: 'var(--weight-bold)' }}>
              Completar o cadastro
            </Link>
          )}
        </div>
      )}
      <SessionScheduler
        branches={[{ id: branchId, name: '' }]}
        currentBranchId={branchId}
        procedimento={vendida.procedimento}
        onCancel={onFim}
        onSave={async ({ branchId: unidade, professionalId, scheduledAt, roomId }) => {
          const r = await schedulePackageSession({
            packageSessionId: vendida.id, branchId: unidade, professionalId, scheduledAt, roomId,
            clientId: clienteId, procedureId: vendida.procedimento.id, price: 0, durationMin: 0,
            slug: pathname.split('/')[1] ?? '',
          })
          if (r.error) return { error: r.error }
          router.refresh()
          onFim()
          return {}
        }}
      />
    </div>
  )

  const texto = { fontSize: 'var(--text-sm-sz)', color: 'var(--text-soft)' } as const
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span className="overline">Pacote</span>
        <select className="field" aria-label="Pacote" value={pacoteId} onChange={e => { setPacoteId(e.target.value); setPergunta(null); esquecerContrato() }}>
          {pacotes.map(p => <option key={p.id} value={p.id}>{p.name} — {formatBRL(p.price)}</option>)}
        </select>
      </label>
      {/* A6 da 18ª (princípios 3 e 7): o contrato pede o endereço — o balcão sabe ANTES de vender. */}
      {contratoQuePedeCadastro && (
        <div data-contrato-pede-cadastro role="note" style={{
          display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 12px', borderRadius: 'var(--radius-field-token)',
          background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
        }}>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 'var(--weight-semibold)' }}>
            {avisoDoContratoAntesDeVender(contratoQuePedeCadastro)}
          </p>
          {contratoQuePedeCadastro.podeCompletar && (
            <Link href={rotaDosDados}
              style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--brand)', fontWeight: 'var(--weight-bold)' }}>
              Completar o cadastro
            </Link>
          )}
        </div>
      )}
      <p style={texto} data-resumo-do-pacote>
        {pacote.composicao} ({pacote.totalSessions} sessões) · {formatBRL(pacote.price)}
        {pacote.validityDays ? ` · válido por ${pacote.validityDays} dias` : ''}
      </p>
      <CampoQuemVendeu equipe={equipe} valor={vendedorId} aoMudar={id => { setVendedorId(id); setPergunta(null); setSemVendedor(false) }}
        comissao={(() => {
          // A18 da 12ª: a comissão de venda de quem vendeu, e de onde vem (o pacote vence a pessoa).
          const quem = equipe.find(m => m.id === vendedorId)
          return quem ? textoDaComissaoDaVenda({ tipo: 'PACOTE', pessoa: { nome: quem.nome, pct: quem.comissaoVendaPct }, itens: [{ regra: pacote.comissaoVenda ?? null }] }) : null
        })()} />
      {pacote.pedeResponsavel && (
        // Um <div>, não <label>: o botão da dica dentro do rótulo o roubaria do seletor
        // (o seletor tem o próprio aria-label).
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="overline">Profissional responsável</span>
            {/* 2026-11-16: era uma linha fixa embaixo do seletor. */}
            <Dica rotulo="Sobre a pessoa responsável">
              Recebe a comissão de quem atende sobre o valor do pacote, quando ele estiver pago por inteiro.
            </Dica>
          </span>
          <select className="field" aria-label="Profissional responsável" value={responsavelId}
            onChange={e => { setResponsavelId(e.target.value); setPergunta(null) }}>
            <option value="">Ninguém</option>
            {quemAtende.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--hairline)', paddingTop: 14 }}>
        <p className="overline">Pagamento</p>
        <CampoDoDesconto estado={desconto} aoMudar={d => { setDesconto(d); esquecerContrato() }} total={pacote.price} comMotivo />
        <CamposDoPagamento estado={estado} aoMudar={e => { setEstado(e); esquecerContrato() }} formas={['AVISTA', 'PARCELADO', 'A_RECEBER']} total={fid.aPagar} clienteId={clienteId} variasFormas />
        {fid.bloco}
        {estado.forma === 'A_RECEBER' && (
          <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>O valor fica a receber no financeiro, com o vencimento, se você informar um.</p>
        )}
      </div>
      {/* PC2 (auditoria de 2026-11-18): "primeiro colhe assinatura, depois paga" — o contrato do pacote antes do dinheiro.
          A4 da 43ª: a conferência da assinatura aparece no próprio "Vender por" (era uma linha discreta aqui). */}
      {contrato && !conferindo && (
        <div data-contrato-antes-de-vender={contrato.id} role="note" style={{
          display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', borderRadius: 'var(--radius-field-token)',
          background: 'var(--brand-soft)', border: '1px solid var(--brand-soft-border)',
        }}>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 'var(--weight-semibold)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>Antes do pagamento, a cliente assina o contrato: {contrato.titulo}.</span>
            <Dica rotulo="Por que o contrato vem antes">
              O contrato cita o pagamento escolhido. Assinado, a venda segue. Quem dispensa documentos pode dispensá-lo, com o motivo, na ficha da cliente.
            </Dica>
          </p>
          {contrato.status === 'INCOMPLETO' && (
            <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
              Falta no cadastro: {contrato.faltando.join(', ')}.{' '}
              <Link href={rotaDosDados} style={{ color: 'var(--brand)', fontWeight: 'var(--weight-bold)' }}>Completar o cadastro</Link>
            </p>
          )}
          {avisoDasVazias(contrato.vazias, 'pacote') && (
            <p data-variaveis-vazias style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
              {avisoDasVazias(contrato.vazias, 'pacote')}
            </p>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {contrato.status === 'PENDENTE' && (
              <button type="button" className="btn-primary" disabled={pendente} onClick={() => abrirContrato(contrato.id)}>Colher assinatura</button>
            )}
            {contrato.status === 'PENDENTE' && <EnviarLinkDeAssinatura documentoId={contrato.id} jaEnviadoAte={contrato.linkAte} />}
            {/* A10 da 37ª (DQ-06): o pedido pelo app, como na ficha — a quem tem o app, com o portal no plano. */}
            {contrato.status === 'PENDENTE' && contrato.noPortal && <PedirNoPortal documentoId={contrato.id} pedidoEm={contrato.noPortal.pedidoEm} />}
            <button type="button" className="btn-secondary" disabled={pendente || creditoNaoCobre} onClick={() => vender()}>Já assinou: vender</button>
          </div>
        </div>
      )}
      {contratoAssinado && !contrato && (
        <p data-contrato-assinado role="status" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--success)', fontWeight: 'var(--weight-semibold)' }}>
          Contrato assinado.
        </p>
      )}
      {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
      {pergunta ? (
        <PerguntaDaVenda texto={pergunta.texto} pendente={pendente}
          rotuloConfirmar={pergunta.sem === 'RESPONSAVEL' ? 'Vender sem responsável' : pergunta.sem === 'CONTRATO' ? 'Substituir o contrato' : 'Vender assim'}
          aoConfirmar={() => vender(pergunta.sem === 'RESPONSAVEL' ? { semResponsavel: true } : pergunta.sem === 'CONTRATO' ? { substituirContrato: true } : { semVendedor: true })}
          rotuloVoltar={pergunta.sem === 'CONTRATO' && pergunta.combinado ? 'Manter o pagamento combinado' : undefined}
          aoVoltar={() => pergunta.sem === 'CONTRATO' && pergunta.combinado ? manterOCombinado(pergunta.combinado) : setPergunta(null)} />
      ) : (
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <MotivoDoBotao motivo={pendente || erro ? null : recusaForaDoCampo(estado, fid.aPagar, recusaDoPagamento(estado, fid.aPagar))} />
        <button type="button" className="btn-secondary" onClick={() => { esquecerVendaDoPacote(branchId, clienteId); onFim() }} disabled={pendente}>Cancelar</button>
        <button type="button" className="btn-primary" onClick={() => vender()} data-conferindo-a-assinatura={conferindo || undefined} aria-live="polite"
          disabled={conferindo || pendente || !!conta.recusa || !!fid.recusa || !!recusaDoPagamento(estado, fid.aPagar) || creditoNaoCobre}>
          {conferindo ? 'Conferindo a assinatura…' : pendente ? 'Vendendo…' : `Vender por ${formatBRL(fid.aPagar)}`}
        </button>
      </div>
      )}
    </div>
  )
}
