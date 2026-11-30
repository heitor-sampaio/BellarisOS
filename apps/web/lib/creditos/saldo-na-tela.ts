import { formatBRL } from '@estetica-os/utils'

/**
 * O que a tela de cobrança diz quando a forma é o CRÉDITO NA CLÍNICA (A36 da
 * 8ª simulação, 2026-11-06; princípio 3): "Crédito interno" não mostrava o
 * saldo da cliente nem o que sobra. O saldo é o do banco
 * (`getCreditoInternoDoCliente`, a conta da ficha); aqui só a subtração em
 * centavos para o texto. Sem saldo que cubra, o banco recusa o pagamento
 * (`trg_credito_interno_uso`) — a tela avisa antes.
 *
 * A5 da 52ª (CI-04: "ou quanto falta, se não cobre"): sem saldo nenhum, a
 * frase era "A cliente não tem crédito interno", sem o quanto falta. Agora é a
 * mesma do saldo menor: o saldo, o pagamento e o que falta.
 */
export function textoDoSaldoDoCredito(saldo: number, valor: number): { texto: string; cobre: boolean } {
  const s = Math.max(Math.round(saldo * 100), 0)
  const v = Math.round(Math.max(valor, 0) * 100)
  if (v > s || s <= 0) {
    return { texto: `Crédito interno: ${formatBRL(s / 100)} — não cobre ${formatBRL(v / 100)} (faltam ${formatBRL((v - s) / 100)}).`, cobre: false }
  }
  return { texto: `Crédito interno: ${formatBRL(s / 100)} · depois deste pagamento: ${formatBRL((s - v) / 100)}`, cobre: true }
}

