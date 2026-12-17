'use client'

import { useEffect, useState } from 'react'
import { formatBRL } from '@estetica-os/utils'
import { toast } from 'sonner'
import { JanelaModal } from '@/components/shared/janela-modal'
import { pontosDoEstorno, reaberturaDoEstorno, comissaoETaxaDoEstorno, vendaDoEstorno } from '@/actions/financial'
import { CancelarPacote, CancelarPlano } from '@/components/shared/cancelar-pacote'
import { CancelarUnidadePrePaga } from '@/components/shared/cancelar-unidade-pre-paga'
import { textoDoQueFicaNoEstorno, type CancelarPeloEstorno } from '@/lib/financeiro/reabertura-do-estorno'
import type { PagamentoDoUsado } from '@/lib/financeiro/pagamento-do-usado'
import { useOpcoesDeVezes } from '@/components/shared/use-maximo-de-vezes'
import {
  EscolhaDaDevolucao, ESCOLHA_INICIAL, escolhaCompleta, escolhaParaAAcao, comOPagamentoInteiro, useFaltaAMaquininhaDoUsado, type EscolhaDaDevolucaoEstado,
} from '@/components/shared/escolha-da-devolucao'

/**
 * A confirmação do estorno de um lançamento, nos dois financeiros (rede e
 * unidade). Era um clique só, sem volta (simulação de um dia de clínica,
 * 2026-10-20): o estorno cria a contra-transação e não se desfaz. E pede o
 * MOTIVO, que fica gravado e aparece na lista (A36, 2026-10-27).
 *
 * O lançamento de uma VENDA DE PRODUTO estorna a venda inteira e pergunta se
 * o produto voltou (H2, decisão do Heitor, 2026-11-01): sem a resposta, não
 * confirma — "Sim" o devolve ao estoque, "Não" o deixa como perda.
 *
 * A venda de produto toda A RECEBER (nada pago) não tem o que estornar: o
 * lançamento em aberto dela abre esta mesma janela como "Cancelar esta venda
 * de produto?" (`cancelarVenda`, sobra da F3, 2026-11-01).
 *
 * R102 (o Heitor, 10/12: "A janela pede a forma do que fica (a proposta)"): o
 * estorno da venda que pega em parte um pagamento no CARTÃO (o crédito interno
 * já devolvido não volta — PR-08) estorna o cartão inteiro e lança de novo o
 * que fica (EX-06). A janela pede a forma desse pagamento com a mesma escolha
 * da devolução de parte (`EscolhaDaDevolucao`) e diz quanto fica e em que forma.
 */
export function ConfirmarEstorno({ alvo, estornando, onConfirmar, onVoltar, onDevolverParte }: {
  /** `doAtendimento`: o lançamento é o recebimento de um atendimento (A51: a cobrança dele reabre). */
  /** `id`: o lançamento — a janela pergunta ao banco o que o estorno faz com os pontos (A30 da 12ª). */
  alvo:        { id?: string; descricao: string; valor: number; vendaDeProduto?: boolean; cancelarVenda?: boolean; doAtendimento?: boolean
    /** A23 da 10ª: o pagamento de R$ 0, todo com o voucher ou os pontos — nenhum dinheiro volta. */
    pagoSemDinheiro?: string | null }
  estornando:  boolean
  /** `esperado` (EX-05): na venda de produto, o total que a janela mostrou; mudou no meio, o estorno é recusado. */
  onConfirmar: (motivo: string, voltou?: boolean, novo?: PagamentoDoUsado | null, esperado?: number) => void
  onVoltar:    () => void
  /**
   * A devolução de PARTE da venda de produto (A34 da 8ª simulação): a janela
   * oferece "Devolver só parte da venda", que abre a outra janela.
   */
  onDevolverParte?: () => void
}) {
  const [motivo, setMotivo] = useState('')
  const [voltou, setVoltou] = useState<boolean | null>(null)
  // A30 da 12ª: os pontos que saem (os da cliente e o prêmio de quem a indicou), ditos antes.
  const [pontos, setPontos] = useState<string | null>(null)
  // C39 (H2 = a): o pagamento de um pacote, plano ou pré-pago volta a ser a receber.
  const [reabre, setReabre] = useState<string | null>(null)
  // A23 da 10ª, em toda porta: com o que foi pago, quando nenhum dinheiro entrou.
  const [pagoCom, setPagoCom] = useState<string | null>(null)
  // D1 da 35ª (DP-08): o cancelamento do pacote, do plano ou da sessão pré-paga
  // mora aqui também — quem tem só o Financeiro em Gerenciar não abre a ficha.
  const [aCancelar, setACancelar] = useState<CancelarPeloEstorno | null>(null)
  const [cancelando, setCancelando] = useState<{ tipo: 'PACOTE' | 'PLANO' | 'SESSAO'; id: string } | null>(null)
  // A7 da 20ª: a comissão que o pagamento liberou e a taxa do cartão, ditas antes.
  const [comissaoETaxa, setComissaoETaxa] = useState<string | null>(null)
  // A13 da 23ª: a venda de produto se estorna inteira — o valor e as formas são os dela.
  const [venda, setVenda] = useState<Awaited<ReturnType<typeof vendaDoEstorno>>>(null)
  // R102: a forma do que fica, quando o cartão seria pego em parte (no cartão, só o estorno inteiro).
  const [escolha, setEscolha] = useState<EscolhaDaDevolucaoEstado>(() => comOPagamentoInteiro({ ...ESCOLHA_INICIAL, destino: 'ESTORNO' }))
  const faltaMaquininha = useFaltaAMaquininhaDoUsado(escolha)
  const opcoesDeVezes = useOpcoesDeVezes()
  useEffect(() => {
    if (!alvo.id) return
    let vivo = true
    if (alvo.vendaDeProduto) vendaDoEstorno(alvo.id).then(r => { if (vivo) setVenda(r) }).catch(() => {})
    pontosDoEstorno(alvo.id).then(r => { if (vivo) setPontos(r.texto) }).catch(() => {})
    reaberturaDoEstorno(alvo.id).then(r => { if (vivo) { setReabre(r.texto); setACancelar(r.cancelar ?? null); setPagoCom(r.pagoSemDinheiro ?? null) } }).catch(() => {})
    comissaoETaxaDoEstorno(alvo.id).then(r => { if (vivo) setComissaoETaxa(r.texto) }).catch(() => {})
    return () => { vivo = false }
  }, [alvo.id, alvo.vendaDeProduto])
  const produto = !!alvo.vendaDeProduto
  const cancelar = produto && !!alvo.cancelarVenda
  const cartaoEmParte = produto && !cancelar && venda?.cartaoEmParte ? venda.cartaoEmParte : null
  const pronto = motivo.trim().length > 0 && (!produto || voltou !== null)
    && (!cartaoEmParte || (escolhaCompleta(venda!.total, cartaoEmParte, escolha) && !faltaMaquininha))
  const pagoSemDinheiro = alvo.pagoSemDinheiro ?? pagoCom
  const semDinheiro = !produto && !!pagoSemDinheiro
  // A janela do cancelamento ocupa o lugar desta; fechar volta à lista.
  if (cancelando?.tipo === 'PACOTE') return <CancelarPacote clientPackageId={cancelando.id} onFechar={onVoltar} />
  if (cancelando?.tipo === 'PLANO') return <CancelarPlano planId={cancelando.id} onFechar={onVoltar} />
  if (cancelando?.tipo === 'SESSAO') return <CancelarUnidadePrePaga unidadeId={cancelando.id} onFechar={onVoltar} onCancelada={aviso => toast.success(aviso)} />
  const titulo = cancelar ? 'Cancelar esta venda de produto?' : produto ? 'Estornar esta venda de produto?' : semDinheiro ? 'Desfazer este pagamento?' : 'Estornar este lançamento?'
  return (
    <JanelaModal rotulo={titulo} largura={440} travado={estornando} onFechar={onVoltar}>
      <div style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>{titulo}</h2>
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
          <strong style={{ color: 'var(--text)' }}>{alvo.descricao}</strong>{produto ? (venda ? ` · ${formatBRL(venda.total)}` : '') : ` · ${formatBRL(alvo.valor)}`}
        </p>
        {produto && venda && (
          <p data-venda-do-estorno style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>{venda.texto}</p>
        )}
        {venda && cartaoEmParte && (
          <>
            <EscolhaDaDevolucao prefixo="estorno-venda" soEstorno devolver={venda.total} parcial={cartaoEmParte} fidelidade={false}
              estado={escolha} aoMudar={setEscolha} desligado={estornando} opcoesDeVezes={opcoesDeVezes} />
            <p data-o-que-fica style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>
              {textoDoQueFicaNoEstorno(cartaoEmParte.fica, escolha.novoMetodo, escolha.novoVezes)}
            </p>
          </>
        )}
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
          {cancelar
            ? 'Cancela a venda inteira: o que estava a receber deixa de existir (e o que já tiver sido pago volta à cliente na mesma forma), e a venda sai das Vendas e do custo. Não se desfaz.'
            : produto
            ? 'Estorna a venda inteira: o que foi pago volta à cliente na mesma forma de pagamento, o que estava a receber é cancelado e a venda sai das Vendas e do custo. Não se desfaz.'
            : semDinheiro
            ? `${pagoSemDinheiro}. Nenhum dinheiro volta: o voucher volta a valer e os pontos usados voltam ao saldo da cliente. Não se desfaz.`
            : 'O estorno cria um lançamento ao contrário, na mesma forma de pagamento, e marca este como estornado. Não se desfaz.'}
        </p>
        {/* A51 da 5ª simulação: a janela não dizia que a cobrança do atendimento reabre. */}
        {alvo.doAtendimento && !produto && (
          <p data-cobranca-reabre style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>
            O atendimento volta a receber: a cobrança dele reabre, e a comanda dele volta a ficar aberta no PDV.
          </p>
        )}
        {reabre && !produto && (
          <p data-venda-reabre style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>{reabre}</p>
        )}
        {aCancelar && !produto && (
          <div data-cancelar-pelo-estorno style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {aCancelar.tipo === 'PACOTE' && (
              <button type="button" className="btn-secondary" disabled={estornando}
                onClick={() => setCancelando({ tipo: 'PACOTE', id: aCancelar.id })}>Cancelar pacote</button>
            )}
            {aCancelar.tipo === 'PLANO' && (
              <button type="button" className="btn-secondary" disabled={estornando}
                onClick={() => setCancelando({ tipo: 'PLANO', id: aCancelar.id })}>Cancelar plano</button>
            )}
            {aCancelar.tipo === 'PRE_PAGO' && aCancelar.sessoes.map(u => (
              <button key={u.id} type="button" className="btn-secondary" disabled={estornando}
                onClick={() => setCancelando({ tipo: 'SESSAO', id: u.id })}>Cancelar a sessão {u.numero}</button>
            ))}
          </div>
        )}
        {comissaoETaxa && (
          <p data-comissao-e-taxa-do-estorno style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600 }}>{comissaoETaxa}</p>
        )}
        {pontos && (
          <p data-pontos-do-estorno style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', background: 'var(--warning-soft)', borderRadius: 'var(--radius-field-token)', padding: '10px 12px', lineHeight: 1.45 }}>
            {pontos}
          </p>
        )}
        {produto && (
          <div role="radiogroup" aria-labelledby="estorno-produto-voltou" data-produto-voltou
            style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span id="estorno-produto-voltou" className="field-label">O produto voltou ao estoque? *</span>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text)', cursor: 'pointer' }}>
              <input type="radio" name="estorno-produto-voltou" checked={voltou === true} disabled={estornando}
                onChange={() => setVoltou(true)} style={{ accentColor: 'var(--brand)', marginTop: 3 }} />
              <span>Sim, voltou ao estoque <span style={{ color: 'var(--text-muted)' }}>— entra de novo nos lotes de onde saiu</span></span>
            </label>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text)', cursor: 'pointer' }}>
              <input type="radio" name="estorno-produto-voltou" checked={voltou === false} disabled={estornando}
                onChange={() => setVoltou(false)} style={{ accentColor: 'var(--brand)', marginTop: 3 }} />
              <span>Não voltou <span style={{ color: 'var(--text-muted)' }}>— o estoque fica como está, e o produto entra nas perdas</span></span>
            </label>
          </div>
        )}
        {produto && !cancelar && onDevolverParte && (
          <p data-devolver-so-parte style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
            Voltou só uma parte (um dos produtos, ou menos unidades)?
            <button type="button" className="btn-secondary" disabled={estornando} onClick={onDevolverParte}>Devolver só parte da venda</button>
          </p>
        )}
        <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span className="field-label">{cancelar ? 'Motivo do cancelamento *' : 'Motivo do estorno *'}</span>
          <textarea className="field" rows={2} maxLength={500} value={motivo} disabled={estornando}
            onChange={e => setMotivo(e.target.value)}
            placeholder={produto ? 'Ex.: a cliente devolveu lacrado' : 'Ex.: a cliente desistiu do pacote'} />
        </label>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn-secondary" disabled={estornando} onClick={onVoltar}>Voltar</button>
          <button type="button" className="btn-primary" disabled={estornando || !pronto}
            onClick={() => onConfirmar(motivo.trim(), produto ? voltou ?? undefined : undefined,
              venda && cartaoEmParte ? escolhaParaAAcao(venda.total, cartaoEmParte, escolha).novo : undefined,
              produto && venda ? venda.total : undefined)}>
            {estornando ? (cancelar ? 'Cancelando…' : 'Estornando…') : cancelar ? 'Confirmar cancelamento' : 'Confirmar estorno'}
          </button>
        </div>
      </div>
    </JanelaModal>
  )
}
