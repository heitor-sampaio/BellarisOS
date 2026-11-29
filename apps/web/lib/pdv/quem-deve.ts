import { formatBRL } from '@estetica-os/utils'

/**
 * Quem ficou devendo (A10 da 45ª simulação, princípio 7): o Fechamento dizia
 * só "Há 1 comanda aberta", e o "Concluídos sem pagamento" do A receber não
 * dizia de quem era nem levava a lugar nenhum. A linha diz QUEM deve e
 * QUANTO, e leva à comanda. Os valores vêm do banco (`pdv_comandas`,
 * `atendimentos_a_receber`): aqui só se escreve — nada se soma. Puro.
 */
export interface ComandaQueDeve { id: string; cliente: string; valor: number }

/** Quantas comandas o aviso nomeia; as outras viram "e mais N". */
const NOMEADAS = 3

/**
 * "Há 1 comanda aberta: Jamile Azedo, R$ 130,00." · "Há 2 comandas abertas:
 * Ana (R$ 80,00), Bia (R$ 50,00)." · com mais de três, "… e mais 2.". `n` é a
 * contagem do PDV; sem a lista, a frase de sempre.
 */
export function textoDasComandasAbertas(n: number, lista: readonly ComandaQueDeve[]): string {
  const base = `Há ${n} ${n === 1 ? 'comanda aberta' : 'comandas abertas'}`
  if (!lista.length) return `${base}.`
  if (n === 1 && lista.length === 1) return `${base}: ${lista[0]!.cliente}, ${formatBRL(lista[0]!.valor)}.`
  const nomeadas = lista.slice(0, NOMEADAS).map(c => `${c.cliente} (${formatBRL(c.valor)})`).join(', ')
  const resto = n - Math.min(lista.length, NOMEADAS)
  return `${base}: ${nomeadas}${resto > 0 ? ` e mais ${resto}` : ''}.`
}

/** O link do aviso: com uma comanda, ela aberta; com várias, as abertas do PDV. */
export function linkDasComandasAbertas(base: string, unidadeId: string | null, lista: readonly ComandaQueDeve[]): string {
  const q = new URLSearchParams({ ver: 'ABERTAS' })
  if (unidadeId) q.set('unidade', unidadeId)
  if (lista.length === 1) q.set('comanda', lista[0]!.id)
  return `${base}?${q.toString()}`
}

/** Os concluídos sem pagamento (`getTotalDosAtendimentosAReceber`); com um só, quem é. */
export interface ConcluidosSemPagamento {
  n: number
  valor: number
  /** Com um atendimento só: a cliente, a comanda aberta dele e a unidade. */
  unico?: { cliente: string | null; comandaId: string | null; branchId: string } | null
}

/**
 * O link da linha "Concluídos sem pagamento": com um, a comanda dele; com
 * vários, as abertas do PDV (da unidade filtrada, na rede). `pdv` é o PDV do
 * portal (`/<slug>/pdv` ou `/admin/pdv`), nulo para quem não recebe.
 */
export function linkDosConcluidos(pdv: string | null, c: ConcluidosSemPagamento, unidadeId?: string | null): string | null {
  if (!pdv || !(c.n > 0)) return null
  const q = new URLSearchParams({ ver: 'ABERTAS' })
  if (c.n === 1 && c.unico?.comandaId) {
    q.set('unidade', c.unico.branchId)
    q.set('comanda', c.unico.comandaId)
  } else if (unidadeId) q.set('unidade', unidadeId)
  return `${pdv}?${q.toString()}`
}
