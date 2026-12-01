import { formatBRL } from '@estetica-os/utils'
import { lerEntrada } from '@/lib/checkout/entrada'
import { valorDaParte, valorDaPrincipal, type EstadoDaParte } from '@/lib/checkout/varias-formas'

/**
 * O que a tela de cobrança diz quando a forma é o CRÉDITO NA CLÍNICA (A36 da
 * 8ª simulação, 2026-11-06; princípio 3): "Crédito interno" não mostrava o
 * saldo da cliente nem o que sobra. O saldo é o do banco
 * (`getCreditoInternoDoCliente`, a conta da ficha); aqui só a subtração em
 * centavos para o texto. Sem saldo que cubra, o banco recusa o pagamento
 * (`trg_credito_interno_uso`) — a tela avisa antes.
 *
 * R68 (o Heitor, 30/11: "Botão desligado, frase 'Crédito insuficiente'"): sem
 * saldo que cubra — nenhum, ou menor —, a frase é "Crédito insuficiente", e o
 * botão de receber fica desligado (`creditoInsuficiente`). A recusa do banco
 * segue, com o saldo e o que falta: é a defesa.
 */
export function textoDoSaldoDoCredito(saldo: number, valor: number): { texto: string; cobre: boolean } {
  const s = Math.max(Math.round(saldo * 100), 0)
  const v = Math.round(Math.max(valor, 0) * 100)
  if (v > s || s <= 0) return { texto: 'Crédito insuficiente', cobre: false }
  return { texto: `Crédito interno: ${formatBRL(s / 100)} · depois deste pagamento: ${formatBRL((s - v) / 100)}`, cobre: true }
}

const centavos = (v: number) => Math.round(v * 100)

/**
 * Quanto do pagamento vai no crédito interno: a 1ª forma (o valor dela) e cada
 * outra forma no crédito (o valor de cada uma). A conta em centavos.
 */
export function creditoDaPrimeiraEDasOutras(metodo: string, naPrimeira: number, outras: readonly EstadoDaParte[]): number {
  const daPrimeira = metodo === 'INTERNAL_CREDIT' ? centavos(Math.max(0, naPrimeira)) : 0
  const dasOutras = outras.filter(p => p.metodo === 'INTERNAL_CREDIT').reduce((s, p) => s + centavos(valorDaParte(p) ?? 0), 0)
  return (daPrimeira + dasOutras) / 100
}

/**
 * Quanto vai no crédito interno no estado dos campos de pagamento
 * (`CamposDoPagamento`): no à vista, a 1ª forma (dividido, o que falta das
 * outras) e as outras; no crediário, a entrada; no a receber, nada.
 */
export function creditoNoPagamento(
  estado: { forma: string; metodo: string; entrada: string; outras?: readonly EstadoDaParte[] },
  total: number | undefined,
): number {
  if (estado.forma === 'AVISTA') {
    const outras = estado.outras ?? []
    const naPrimeira = total === undefined ? 0 : outras.length ? valorDaPrincipal(total, [...outras]) : total
    return creditoDaPrimeiraEDasOutras(estado.metodo, naPrimeira, outras)
  }
  if (estado.forma === 'PARCELADO') {
    const lida = lerEntrada(estado.entrada)
    return creditoDaPrimeiraEDasOutras(estado.metodo, 'valor' in lida ? lida.valor : 0, [])
  }
  return 0
}

/**
 * O crédito não cobre o que vai nele (R68): o botão de receber se desliga.
 * Sem o saldo lido ainda (nulo), ou nada no crédito, não desliga — o banco
 * recusa de qualquer jeito.
 */
export function creditoInsuficiente(saldo: number | null, noCredito: number): boolean {
  if (saldo === null || centavos(noCredito) <= 0) return false
  return centavos(noCredito) > Math.max(centavos(saldo), 0)
}

/**
 * O botão de receber com o crédito interno (A6 da 54ª; R68, o Heitor, 30/11:
 * "Botão desligado, frase 'Crédito insuficiente'"): desligado enquanto o saldo
 * CARREGA (ficava ligado de 1 a 3 s, até o saldo chegar) e com o saldo que não
 * cobre. Sem frase enquanto carrega. A leitura que falhou (sem saldo, sem
 * carregar) não trava: o banco recusa de qualquer jeito.
 */
export function creditoDesligaOBotao(leitura: { carregando: boolean; saldo: number | null }, noCredito: number): boolean {
  if (centavos(noCredito) <= 0) return false
  return leitura.carregando || creditoInsuficiente(leitura.saldo, noCredito)
}
