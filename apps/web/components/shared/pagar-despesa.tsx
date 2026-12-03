'use client'

import { useState } from 'react'
import { formatBRL } from '@estetica-os/utils'
import { JanelaModal } from '@/components/shared/janela-modal'
import { FormasDePagamento } from '@/components/shared/formas-de-pagamento'
import { FORMAS_DA_DESPESA } from '@/lib/financeiro/formas'

/**
 * "Pagar despesa" (A15 da 9ª simulação; decidido pelo princípio 3): o "Pagar"
 * da despesa sem forma baixava sem perguntar, e a conta ficava "—" no CSV e
 * nos relatórios por forma — enquanto a parcela da cliente e a comissão
 * perguntavam. Agora a janela pergunta a forma (com o Boleto, A14), que nasce
 * vazia e é obrigatória, como em toda baixa.
 *
 * A13 da 26ª (decisão do Claude, princípio 3): a despesa que já tem forma
 * também abre a janela — o "Pagar" baixava num clique na forma lançada, sem
 * dizer qual. A forma lançada vem escolhida (`formaInicial`); quem paga
 * confirma ou troca, como na baixa da receita (CX2).
 *
 * R76 (o Heitor, 02/12: "Em blocos, como o Receber (a proposta)"): a forma
 * se escolhe nos blocos do Receber (`FormasDePagamento`), com um bloco para o
 * Boleto. O que se grava não muda.
 */
export function PagarDespesa({ descricao, valor, fornecedor, formaInicial, pendente, aoConfirmar, aoFechar }: {
  descricao: string; valor: number; pendente: boolean
  /** A quem se paga, quando a despesa diz (A2 da 16ª: a janela diz quanto e de quem). */
  fornecedor?: string | null
  /** A forma com que a despesa foi lançada (se é uma das da despesa). */
  formaInicial?: string | null
  aoConfirmar: (forma: string) => void; aoFechar: () => void
}) {
  const [forma, setForma] = useState(() => (FORMAS_DA_DESPESA as readonly string[]).includes(formaInicial ?? '') ? formaInicial! : '')
  return (
    <JanelaModal rotulo="Pagar despesa" largura={400} travado={pendente} onFechar={aoFechar}>
      <div style={{ padding: 'var(--card-pad)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>Pagar despesa</h2>
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
          {/* A12 da 67ª (princípio 7): a linha partia o fornecedor ("R$ 120,00 — [sim]" e o resto
              embaixo). O valor não quebra, e o fornecedor desce inteiro (só quebra se não couber numa linha). */}
          <strong style={{ color: 'var(--text)' }}>{descricao}</strong> · <span data-valor-da-despesa style={{ whiteSpace: 'nowrap' }}>{formatBRL(valor)}</span>
          {fornecedor?.trim() ? <> — <span data-fornecedor-da-despesa style={{ display: 'inline-block', maxWidth: '100%', overflowWrap: 'break-word' }}>{fornecedor.trim()}</span></> : null}
        </p>
        {/* R76 (o Heitor, 02/12: "Em blocos, como o Receber (a proposta)"): as formas em blocos, com o Boleto. */}
        <FormasDePagamento valor={forma} aoMudar={setForma} formas={FORMAS_DA_DESPESA} desligado={pendente} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn-secondary" disabled={pendente} onClick={aoFechar}>Voltar</button>
          <button type="button" className="btn-primary" disabled={pendente || !forma} onClick={() => aoConfirmar(forma)}>
            {pendente ? 'Pagando…' : 'Confirmar pagamento'}
          </button>
        </div>
      </div>
    </JanelaModal>
  )
}
