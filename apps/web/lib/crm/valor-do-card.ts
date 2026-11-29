import { parseDinheiro } from '@estetica-os/utils'
import { acimaDoRegistro } from '@/lib/acima-do-comum'
import { passaDoRegistro } from '@/lib/financeiro/limites-do-registro'

/**
 * numeric(12,2): `leads.value`, o valor estimado da oportunidade — até
 * 9.999.999.999,99. Acima disso o banco respondia "numeric field overflow",
 * em inglês (o Heitor, 25/11: "Se não for impossível, ainda que improvável,
 * pode ser feito."; o impossível é o tipo da coluna, decisão do Claude, 25/11).
 * A janela (`lerValorEstimado`), o núcleo (`criarOportunidadeCore`) e o
 * Copilot leem daqui.
 */
export const LIMITE_DO_VALOR_DA_OPORTUNIDADE = 9_999_999_999.99
export const RECUSA_DO_VALOR_DA_OPORTUNIDADE = acimaDoRegistro(LIMITE_DO_VALOR_DA_OPORTUNIDADE, 'reais')

/** O valor estimado impossível — o negativo e o que o registro não guarda —, ou `null`. */
export function recusaDoValorEstimado(valor: number): string | null {
  if (valor < 0) return 'O valor estimado não pode ser negativo.'
  return passaDoRegistro(valor, LIMITE_DO_VALOR_DA_OPORTUNIDADE, 2) ? RECUSA_DO_VALOR_DA_OPORTUNIDADE : null
}

/**
 * O valor que o card da oportunidade mostra (D1 da 30ª simulação;
 * crm-inbox:OP-01, "o card tem … valor"; princípios 3 e 4). Puro: o quadro e
 * o teste usam.
 *
 * Na ordem: o VENDIDO da cliente ligada (OP-30), senão o valor estimado da
 * oportunidade (`leads.value`: a importação o traz — IM-07 — e a janela o
 * edita), senão a soma dos preços de tabela dos procedimentos de interesse. A
 * linha diz qual dos três é (decisão do Claude, 25/11, princípio 3): até aqui
 * o preço de tabela aparecia sozinho, como se fosse o valor dela, e o estimado
 * gravado nunca aparecia. Sem nenhum dos três, nada (princípio 4: não se chuta).
 */
export type TipoDoValor = 'vendido' | 'estimado' | 'tabela'

const ROTULO: Record<TipoDoValor, string> = { vendido: 'vendido', estimado: 'estimado', tabela: 'de tabela' }

export function valorDoCard(lead: {
  compra_valor?: number | null
  value?: number | string | null
  lead_procedures: { procedures: { price: number } | null }[]
}): { valor: number; tipo: TipoDoValor; rotulo: string } | null {
  const com = (valor: number, tipo: TipoDoValor) => ({ valor, tipo, rotulo: ROTULO[tipo] })
  // Houve compra, mesmo cancelada: o vendido que ficou, ainda que R$ 0,00 (D5 da 48ª, OP-30).
  if (lead.compra_valor != null && Number.isFinite(lead.compra_valor)) return com(lead.compra_valor, 'vendido')
  const estimado = lead.value == null || lead.value === '' ? null : Number(lead.value)
  if (estimado != null && Number.isFinite(estimado)) return com(estimado, 'estimado')
  const tabela = lead.lead_procedures.reduce((s, lp) => s + (lp.procedures?.price ?? 0), 0)
  return tabela > 0 ? com(tabela, 'tabela') : null
}

/**
 * O valor estimado digitado na janela: vazio é NULO ("ainda sem proposta" —
 * zero seria "negociado por nada"); o ilegível e o negativo são recusados com
 * o motivo, em vez de virar nulo e apagar o que estava (princípio 2: só o
 * impossível se recusa) — e o que o registro não guarda.
 */
export function lerValorEstimado(bruto: string | null | undefined): { valor: number | null } | { error: string } {
  const texto = (bruto ?? '').trim()
  if (!texto) return { valor: null }
  const numero = parseDinheiro(texto)
  if (!Number.isFinite(numero)) return { error: 'Valor estimado inválido. Use só números, como 1.500,00.' }
  const recusa = recusaDoValorEstimado(numero)
  if (recusa) return { error: recusa }
  return { valor: numero }
}
