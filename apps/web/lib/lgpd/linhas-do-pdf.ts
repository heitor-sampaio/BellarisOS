import { formatBRL } from '@estetica-os/utils'
import { rotuloDaForma } from '@/lib/financeiro/formas'

/**
 * As linhas do PDF do pacote da LGPD que precisam dizer o mesmo que o JSON
 * (princípio 3: o PDF e o JSON são o mesmo pacote). Puro, para o teste.
 */

export type TransacaoDoPacote = {
  created_at: string; paid_at: string | null; type: string; description: string | null
  amount: number | string | null; payment_method: string | null; is_paid: boolean | null
}

/**
 * A transação no PDF, com a forma de pagamento do JSON (`formaDePagamento`,
 * o mesmo `rotuloDaForma`); sem forma, o JSON diz nulo e a linha não diz nada
 * (D7 da 51ª, decisão do Claude, 30/11).
 */
export function linhaDaTransacaoNoPdf(t: TransacaoDoPacote, unidade: string, fmtDate: (v: string | null | undefined) => string): string {
  const forma = t.payment_method ? ` — ${rotuloDaForma(t.payment_method)}` : ''
  return `${fmtDate(t.paid_at ?? t.created_at)} — ${t.type === 'INCOME' ? 'Receita' : 'Despesa'} — ${String(t.description ?? '')} — ${formatBRL(Number(t.amount ?? 0))}${forma} — ${t.is_paid ? 'pago' : 'em aberto'} — unidade: ${unidade}`
}

/**
 * "pela equipe", "pela cliente, pelo app" a partir do rótulo de quem respondeu
 * ("a equipe", "a cliente, pelo app" — o do JSON, `respondidaPor`). O PDF
 * escrevia "por a equipe" (D10 da 51ª).
 */
export function porQuem(rotulo: string): string {
  const m = /^(as|os|a|o) (.*)$/.exec(rotulo)
  if (!m) return `por ${rotulo}`
  const contracao: Record<string, string> = { a: 'pela', o: 'pelo', as: 'pelas', os: 'pelos' }
  return `${contracao[m[1]!]} ${m[2]}`
}
