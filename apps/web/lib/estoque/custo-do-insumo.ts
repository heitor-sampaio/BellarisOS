import { parseDecimal } from '@estetica-os/utils'

/**
 * O custo por unidade de CONSUMO do insumo do procedimento (D6 da 11ª
 * simulação, 2026-11-10): a cera a R$ 0,038/g virava R$ 0,04 — o campo
 * formatava com 2 casas e o banco guardava 2 (`procedure_products.unit_cost`,
 * numeric(12,4) desde 20261110005401). Até 4 casas, pelo menos 2: "0,038",
 * "0,0395", "380,00".
 */
export const CASAS_DO_CUSTO_DO_INSUMO = 4

export function custoDoInsumoNoCampo(n: number): string {
  if (!Number.isFinite(n)) return ''
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: CASAS_DO_CUSTO_DO_INSUMO })
}

/** O que se digita no campo, com até 4 casas (NaN = não se lê sem adivinhar). */
export function lerCustoDoInsumo(texto: string): number {
  return parseDecimal(texto, CASAS_DO_CUSTO_DO_INSUMO)
}

/** O que a calculadora lê do produto do insumo. */
export interface ProdutoDoInsumo {
  cost_price?:        number | string | null
  units_per_package?: number | string | null
  consumption_unit?:  string | null
}

/** O custo de AGORA por unidade de consumo (`custo_de_consumo` do banco): o preço da embalagem ÷ o que ela rende. */
function custoDeConsumo(p: ProdutoDoInsumo | undefined): number {
  if (!p) return 0
  const cp  = Number(p.cost_price ?? 0) || 0
  const upp = Number(p.units_per_package ?? 0) || 0
  return upp > 0 && (p.consumption_unit ?? '').trim() ? cp / upp : cp
}

/**
 * O custo do insumo na calculadora do procedimento (D5 da 49ª; PC-13, ES-18,
 * princípio 3): o último custo de compra do produto — o que o "Corrigir custo" e
 * a entrada nova mudam —, e só sem ele o que a rede digitou no insumo. É a conta
 * da margem do catálogo (`metrics_custo_dos_procedimentos`:
 * `coalesce(nullif(custo_de_consumo(p), 0), pp.unit_cost, 0)`). Até 29/11 o
 * formulário abria com o `procedure_products.unit_cost` gravado quando o insumo
 * foi ligado, e a correção do lote não chegava à calculadora.
 */
export function custoDoInsumoNaCalculadora(p: ProdutoDoInsumo | undefined, gravado: number | string | null | undefined): number {
  const agora = custoDeConsumo(p)
  if (agora > 0) return agora
  return Number(gravado ?? 0) || 0
}

/** Com custo no produto, o do insumo é o dele (o campo não se digita: a conta não leria). */
export function custoDoInsumoEhOUltimo(p: ProdutoDoInsumo | undefined): boolean {
  return custoDeConsumo(p) > 0
}
