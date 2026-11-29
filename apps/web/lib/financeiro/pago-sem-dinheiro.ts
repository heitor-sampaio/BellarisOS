import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { textoDoPagoSemDinheiro, valorDoResgateNaDescricao } from '@/lib/financeiro/texto-do-pago-sem-dinheiro'

// O texto mora num arquivo puro (o PDV, no navegador, usa o mesmo — A8 da 46ª).
export { textoDoPagoSemDinheiro }

/**
 * O pagamento de R$ 0 — pago todo com o voucher ou com os pontos (A23 da 10ª
 * simulação, 2026-11-10): a lista dizia "Receita · Pago · + R$ 0,00", com
 * "Estornar", e ninguém sabia o que era. A linha passa a dizer "Pago com o
 * voucher “Limpeza grátis”: R$ 180,00" (ou "Pago com pontos: R$ 180,00"), e o
 * estorno se chama "Desfazer o pagamento": nenhum dinheiro volta — o voucher
 * volta a valer e os pontos voltam ao saldo (fidelidade.md: "estorno do
 * pagamento o reativa"). Só leitura, para a tela.
 */
export interface LancamentoSemDinheiro {
  id:                string
  type:              string
  is_paid:           boolean
  amount:            number | string
  loyalty_discount?: number | string | null
  notes?:            string | null
}

/** O texto da linha (por id), só dos pagamentos de R$ 0 com desconto de fidelidade. */
export async function pagosSemDinheiro<T extends LancamentoSemDinheiro>(linhas: T[]): Promise<Record<string, string>> {
  return textosDaFidelidade(linhas.filter(l => l.type === 'INCOME' && l.is_paid && Number(l.amount) === 0 && Number(l.loyalty_discount ?? 0) > 0))
}

/**
 * PD-03 (D10 da 42ª): o pago com pontos ou voucher aparece à parte na linha também quando o pagamento tem
 * dinheiro junto ("Pago com pontos: R$ 30,00" embaixo do Pix). Os recebimentos vivos com pontos ou voucher.
 */
export function linhasPagasComFidelidade<T extends LancamentoSemDinheiro>(linhas: readonly T[]): T[] {
  return linhas.filter(l => l.type === 'INCOME' && l.is_paid && l.notes !== 'Estornada' && Number(l.loyalty_discount ?? 0) > 0)
}

/** O texto da linha (por id) de todo recebimento vivo com pontos ou voucher, com ou sem dinheiro junto. */
export async function pagosComFidelidade<T extends LancamentoSemDinheiro>(linhas: readonly T[]): Promise<Record<string, string>> {
  return textosDaFidelidade(linhasPagasComFidelidade(linhas))
}

async function textosDaFidelidade<T extends LancamentoSemDinheiro>(alvo: readonly T[]): Promise<Record<string, string>> {
  const saida: Record<string, string> = {}
  if (!alvo.length) return saida
  const admin = createAdminClient()
  const vouchers = ((await ler(admin.from('loyalty_vouchers').select('name, used_transaction_id')
    .in('used_transaction_id', alvo.map(l => l.id)), 'ler os vouchers dos pagamentos')) ?? []) as { name: string; used_transaction_id: string }[]
  const voucherDe = new Map(vouchers.map(v => [v.used_transaction_id, v.name]))
  // D3 da 49ª (PD-03): com voucher e pontos no mesmo pagamento, cada um à parte — a parte dos pontos é a do resgate.
  const comVoucher = alvo.filter(l => voucherDe.has(l.id)).map(l => l.id)
  const pontosDe = comVoucher.length ? await pontosDosPagamentos(admin, comVoucher) : new Map<string, number>()
  for (const l of alvo) saida[l.id] = textoDoPagoSemDinheiro(Number(l.loyalty_discount), voucherDe.get(l.id) ?? null, pontosDe.get(l.id))
  return saida
}

/**
 * D3 da 49ª (PD-03): quanto os PONTOS pagaram em cada pagamento — o lançamento guarda o voucher e os pontos juntos
 * (`loyalty_discount`), e o resgate dos pontos fica no mesmo pagamento (`loyalty_transactions` RESGATE, com o valor
 * na descrição que o banco grava). Só leitura.
 */
export async function pontosDosPagamentos(admin: ReturnType<typeof createAdminClient>, ids: readonly string[]): Promise<Map<string, number>> {
  const saida = new Map<string, number>()
  for (let i = 0; i < ids.length; i += 150) {
    const resgates = ((await ler(admin.from('loyalty_transactions').select('transaction_id, description')
      .eq('kind', 'RESGATE').in('transaction_id', ids.slice(i, i + 150)), 'ler os pontos dos pagamentos')) ?? []) as
      { transaction_id: string; description: string | null }[]
    for (const r of resgates) {
      const valor = valorDoResgateNaDescricao(r.description)
      if (valor != null) saida.set(r.transaction_id, Math.round(((saida.get(r.transaction_id) ?? 0) + valor) * 100) / 100)
    }
  }
  return saida
}

