'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { CheckCircle2, RotateCcw } from 'lucide-react'
import { markTransactionPaid, reverseTransaction } from '@/actions/financial'
import { ConfirmarEstorno } from '@/components/shared/confirmar-estorno'
import type { PagamentoDoUsado } from '@/lib/financeiro/pagamento-do-usado'
import { DevolverParteDaVenda } from '@/components/shared/devolver-parte-da-venda'
import { EstornarVendaDeCredito } from '@/components/shared/estornar-venda-de-credito'
import { ReceberNoCartao } from '@/components/shared/receber-no-cartao'
import type { ParteDaBaixa } from '@/lib/financeiro/baixa-em-formas'

/**
 * As ações de um lançamento na aba Financeiro da ficha da cliente — a mesma
 * porta dos dois financeiros, sem sair da ficha (A32 e A35 da 12ª simulação,
 * 2026-11-11):
 * - "Estornar" o pago (a Helena, no celular, só achava o estorno em Financeiro →
 *   Lançamentos, numa página de 20 mil px). A permissão é a do estorno (o
 *   Financeiro em Gerenciar); a janela é a de sempre (`ConfirmarEstorno`, com os
 *   pontos que saem — A30), e a venda de crédito na clínica abre a dela.
 * - "Receber" a parcela em aberto (a Heloísa, da recepção, via a parcela do
 *   crediário sem ação nem aviso). A permissão é a da baixa (Recebimentos); a
 *   janela pergunta a forma (a parcela do crediário nasce sem meio — D6 da 6ª).
 * As actions conferem tudo de novo (rede, unidade ao alcance, permissão).
 */
export function AcoesDoLancamentoDaFicha({ lancamento, slug, podeEstornar, podeReceber, aoEstornar, forma }: {
  lancamento: {
    id: string; descricao: string; valor: number; pago: boolean
    estornada?: boolean; estorno?: boolean; saida?: boolean
    metodo: string | null
    vendaDeProduto?: boolean; vendaDeCredito?: boolean; doAtendimento?: boolean
    /** A3 da 21ª: a parcela recebida antes das anteriores da mesma venda (o aviso do PDV). */
    adiantada?: string | null
  }
  slug: string
  podeEstornar: boolean
  podeReceber: boolean
  /** A2 da 17ª: no PDV, a comanda reaberta pelo estorno vai às Abertas (sem isto, a tela só recarrega). */
  aoEstornar?: () => void
  /** Limite da 21ª: a forma desta linha, quando a parcela foi recebida em várias ("Estornar (Pix)"). */
  forma?: string
}) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [aEstornar, setAEstornar] = useState(false)
  const [creditoAEstornar, setCreditoAEstornar] = useState(false)
  // PR-07 e EX-02 (D1 da 28ª): a venda de produto devolve só parte também aqui — a mesma janela dos financeiros.
  const [aDevolverParte, setADevolverParte] = useState(false)
  const [aReceber, setAReceber] = useState(false)
  const l = lancamento
  const vivo = !l.estornada && !l.estorno && !l.saida
  const mostraEstornar = podeEstornar && vivo && l.pago
  // A23 da 10ª: o pago todo com o voucher ou os pontos é R$ 0,00, sem forma — o nome do botão é o do Financeiro.
  const rotuloDoEstorno = l.pago && l.valor === 0 && !l.metodo ? 'Desfazer o pagamento' : 'Estornar'
  const mostraReceber = podeReceber && vivo && !l.pago

  function estornar(motivo: string, voltou?: boolean, novo?: PagamentoDoUsado | null, esperado?: number) {
    iniciar(async () => {
      const r = await reverseTransaction(l.id, slug, motivo, voltou, novo, esperado)
      if (r?.error) { toast.error(r.error); return }
      setAEstornar(false)
      toast.success('Lançamento estornado.')
      if (aoEstornar) aoEstornar()
      else router.refresh()
    })
  }
  function receber(bandeira: string | null, vezes: number, forma: string | null, maquininha: string | null = null, partes: ParteDaBaixa[] | null = null) {
    iniciar(async () => {
      const r = await markTransactionPaid(l.id, slug, bandeira, vezes, forma, maquininha, partes)
      if (r?.error) { toast.error(r.error); return }
      setAReceber(false)
      toast.success('Recebido.')
      router.refresh()
    })
  }

  if (!mostraEstornar && !mostraReceber) return null
  const botao: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 'var(--text-xs-sz)', fontWeight: 700,
    padding: '5px 10px', borderRadius: 7, cursor: 'pointer', whiteSpace: 'nowrap',
  }
  return (
    <>
      {aEstornar && (
        <ConfirmarEstorno alvo={{ id: l.id, descricao: l.descricao, valor: l.valor, vendaDeProduto: l.vendaDeProduto, doAtendimento: l.doAtendimento }}
          estornando={pendente} onConfirmar={estornar} onVoltar={() => setAEstornar(false)}
          onDevolverParte={l.vendaDeProduto ? () => { setADevolverParte(true); setAEstornar(false) } : undefined} />
      )}
      {aDevolverParte && (
        <DevolverParteDaVenda transacaoId={l.id} onFechar={() => setADevolverParte(false)} />
      )}
      {creditoAEstornar && (
        <EstornarVendaDeCredito transacaoId={l.id} descricao={l.descricao} onFechar={() => { setCreditoAEstornar(false); if (aoEstornar) aoEstornar(); else router.refresh() }} />
      )}
      {aReceber && (
        <ReceberNoCartao descricao={l.descricao} metodo={l.metodo} valor={l.valor} pending={pendente} adiantada={l.adiantada ?? null}
          aoConfirmar={receber} aoFechar={() => setAReceber(false)} />
      )}
      {mostraReceber && (
        <button type="button" data-receber-na-ficha onClick={() => setAReceber(true)}
          style={{ ...botao, border: '1.5px solid var(--success)', background: 'var(--success-bg)', color: 'var(--success)' }}>
          <CheckCircle2 size={12} aria-hidden /> Receber
        </button>
      )}
      {mostraEstornar && (
        <button type="button" data-estornar aria-label={forma ? `${rotuloDoEstorno} (${forma})` : undefined} onClick={() => l.vendaDeCredito ? setCreditoAEstornar(true) : setAEstornar(true)}
          style={{ ...botao, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)' }}>
          <RotateCcw size={12} aria-hidden /> {rotuloDoEstorno}
        </button>
      )}
    </>
  )
}
