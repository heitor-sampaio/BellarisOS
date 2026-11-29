/**
 * A conta em R$ do Ajuste, antes de aplicar (A2 da 49ª; ES-26, "mostra a conta
 * antes de aplicar"; princípio 3) — puro. O custo vem do banco
 * (`estoque_custo_do_ajuste`, o mesmo que o ajuste grava): por unidade de
 * CONSUMO quando o produto tem uma, senão por embalagem. A tela o diz na unidade
 * da contagem: "a R$ 41,00/frasco = R$ 41,00".
 */
export interface EntradaDaContaDoAjuste {
  /** A variação, na unidade da contagem (com sinal). */
  delta:           number
  /** O custo por unidade de consumo (ou por embalagem, sem ela); nulo = sem custo. */
  custoPorConsumo: number | null
  /** Quanto a embalagem rende; nulo = o produto não tem unidade de consumo. */
  rende:           number | null
  /** A contagem está na unidade de consumo. */
  emConsumo:       boolean
  /** A unidade da contagem ("frasco", "ml", "un"). */
  unidade:         string
}

const reais = (n: number, casas: number) =>
  `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: casas })}`

/** A variação no movimento (a unidade de consumo, quando o produto tem). */
export function deltaNoMovimento(e: Pick<EntradaDaContaDoAjuste, 'delta' | 'rende' | 'emConsumo'>): number {
  return e.rende && !e.emConsumo ? e.delta * e.rende : e.delta
}

export function contaDoAjuste(e: EntradaDaContaDoAjuste): string | null {
  if (e.custoPorConsumo == null || !Number.isFinite(e.custoPorConsumo) || !e.delta) return null
  const porUnidade = e.rende && !e.emConsumo ? e.custoPorConsumo * e.rende : e.custoPorConsumo
  // O custo por unidade de consumo tem até 4 casas (D6 da 11ª); o total, centavos.
  return `a ${reais(porUnidade, 4)}/${e.unidade} = ${reais(Math.abs(e.delta) * porUnidade, 2)}`
}
