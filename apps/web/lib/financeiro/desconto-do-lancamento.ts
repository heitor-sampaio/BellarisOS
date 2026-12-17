import 'server-only'
import { formatBRL } from '@estetica-os/utils'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas } from '@/lib/db'

/**
 * O desconto embaixo do valor, na lista do Financeiro (fin-01 da revisão,
 * 2026-11-02: "a Bruna dá R$ 20 de desconto com o motivo 'cliente antiga'; no
 * Financeiro, a linha mostra só o valor").
 *
 * - O atendimento avulso guarda o desconto no próprio lançamento
 *   (`sale_discount`) e o motivo em `desconto_motivo`.
 * - A VENDA (produto, pacote, pré-pago, plano) guarda o desconto na venda; o
 *   motivo vai só no PRIMEIRO lançamento dela. A lista mostra o desconto da
 *   venda nesse lançamento — um por venda, não um por parcela. Sem motivo
 *   também (AG-56; o Heitor, 17/12, fora da lista: "Corrigir" — o pré-pago de
 *   R$ 180 com R$ 20 de desconto, sem motivo, não dizia o desconto): no
 *   primeiro lançamento da venda (a primeira parcela; o estorno não conta),
 *   lido no banco, para a lista e o recibo da parcela 2 não o repetirem.
 *
 * Só leitura, para a tela; nada aqui entra numa conta.
 */
export interface LancamentoComDesconto {
  sale_discount?:     number | string | null
  desconto_motivo?:   string | null
  product_sale_id?:   string | null
  client_package_id?: string | null
  procedure_sale_id?: string | null
  treatment_plan_id?: string | null
  parcela_numero?:    number | null
  created_at?:        string | null
  category?:          string | null
}

/** "Desconto R$ 20,00 · cliente antiga", "Desconto R$ 20,00" ou "Desconto · cliente antiga". */
export function textoDoDesconto(valor: number | null, motivo: string | null): string | null {
  const m = motivo?.trim() || null
  if (valor && valor > 0) return m ? `Desconto ${formatBRL(valor)} · ${m}` : `Desconto ${formatBRL(valor)}`
  return m ? `Desconto · ${m}` : null
}

const COLUNAS_DA_VENDA = ['product_sale_id', 'client_package_id', 'procedure_sale_id', 'treatment_plan_id'] as const
type ColunaDaVenda = typeof COLUNAS_DA_VENDA[number]

const vendaDe = (l: LancamentoComDesconto): string | null =>
  l.product_sale_id ?? l.client_package_id ?? l.procedure_sale_id ?? l.treatment_plan_id ?? null
const avulsoDe = (l: LancamentoComDesconto) => Number(l.sale_discount ?? 0)

/** A ordem do "primeiro lançamento da venda": a parcela, o instante, o id. */
function antes(a: { id: string; parcela_numero?: number | null; created_at?: string | null }, b: typeof a): boolean {
  const pa = a.parcela_numero ?? 0, pb = b.parcela_numero ?? 0
  if (pa !== pb) return pa < pb
  const ca = a.created_at ?? '', cb = b.created_at ?? ''
  if (ca !== cb) return ca < cb
  return a.id < b.id
}

function emLotes<T>(lista: T[], tamanho = 100): T[][] {
  const lotes: T[][] = []
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho))
  return lotes
}

/**
 * O texto do desconto de cada lançamento (por id), lendo o desconto das vendas
 * dos lançamentos e, para a venda sem motivo, o primeiro lançamento dela. Os
 * lançamentos já são os da tela (o alcance foi conferido por quem os leu).
 */
export async function descontosDosLancamentos<T extends LancamentoComDesconto & { id: string }>(linhas: T[]): Promise<Record<string, string>> {
  const daVenda = linhas.filter(l => !(avulsoDe(l) > 0) && vendaDe(l))
  const ids = (k: ColunaDaVenda) => [...new Set(daVenda.map(l => l[k] as string | null).filter((v): v is string => !!v))]
  const admin = createAdminClient()
  const ler2 = async (tabela: string, lista: string[]) => {
    const saida: { id: string; desconto: number | string | null }[] = []
    for (const lote of emLotes(lista)) {
      saida.push(...(((await ler(admin.from(tabela).select('id, desconto').in('id', lote), `ler o desconto de ${tabela}`)) ?? []) as { id: string; desconto: number | string | null }[]))
    }
    return saida
  }
  const [produtos, pacotes, prePagos, planos] = await Promise.all([
    ler2('product_sales', ids('product_sale_id')),
    ler2('client_packages', ids('client_package_id')),
    ler2('procedure_sales', ids('procedure_sale_id')),
    ler2('treatment_plans', ids('treatment_plan_id')),
  ])
  const valor = new Map<string, number>()
  for (const r of [...produtos, ...pacotes, ...prePagos, ...planos]) valor.set(r.id, Number(r.desconto ?? 0))

  // A venda com desconto e sem o lançamento do motivo na lista: o primeiro
  // lançamento dela, no banco (a parcela 2 sozinha, no recibo, não o repete).
  const comMotivo = new Set(daVenda.filter(l => l.desconto_motivo).map(vendaDe))
  const semMotivo = (k: ColunaDaVenda) => ids(k).filter(v => (valor.get(v) ?? 0) > 0 && !comMotivo.has(v))
  type Tx = { id: string; parcela_numero: number | null; created_at: string | null } & Partial<Record<ColunaDaVenda, string | null>>
  const primeiro = new Map<string, Tx>()
  for (const k of COLUNAS_DA_VENDA) {
    for (const lote of emLotes(semMotivo(k))) {
      const txs = await lerTodas<Tx>((de, ate) => admin.from('financial_transactions')
        .select(`id, parcela_numero, created_at, ${k}`).in(k, lote).eq('type', 'INCOME')
        .or('category.is.null,category.neq.Estorno').order('id').range(de, ate), 'ler o primeiro lançamento das vendas')
      for (const t of txs) {
        const v = t[k] as string
        const atual = primeiro.get(v)
        if (!atual || antes(t, atual)) primeiro.set(v, t)
      }
    }
  }
  return textosDosDescontos(linhas, valor, new Map([...primeiro].map(([v, t]) => [v, t.id])))
}

/**
 * A conta de `descontosDosLancamentos`, sem o banco: o avulso pelo próprio
 * `sale_discount`; a venda pelo desconto gravado nela (`valor`, por id da
 * venda), no lançamento que leva o motivo — ou, sem motivo na lista, no
 * primeiro lançamento da venda (`primeiroDaVenda`, do banco; sem ele, o
 * primeiro da lista, fora o estorno).
 */
export function textosDosDescontos<T extends LancamentoComDesconto & { id: string }>(
  linhas: readonly T[], valor: ReadonlyMap<string, number>, primeiroDaVenda?: ReadonlyMap<string, string>,
): Record<string, string> {
  const comMotivo = new Set(linhas.filter(l => !(avulsoDe(l) > 0) && l.desconto_motivo).map(vendaDe).filter(Boolean))
  const primeiro = new Map(primeiroDaVenda ?? [])
  if (!primeiroDaVenda) {
    const daLista = new Map<string, T>()
    for (const l of linhas) {
      const v = vendaDe(l)
      if (!v || avulsoDe(l) > 0 || l.category === 'Estorno') continue
      const atual = daLista.get(v)
      if (!atual || antes(l, atual)) daLista.set(v, l)
    }
    for (const [v, l] of daLista) primeiro.set(v, l.id)
  }
  const saida: Record<string, string> = {}
  for (const l of linhas) {
    const avulso = avulsoDe(l)
    const venda = vendaDe(l)
    const texto = avulso > 0
      ? textoDoDesconto(avulso, l.desconto_motivo ?? null)
      : l.desconto_motivo ? textoDoDesconto(venda ? valor.get(venda) ?? null : null, l.desconto_motivo)
      : venda && !comMotivo.has(venda) && primeiro.get(venda) === l.id ? textoDoDesconto(valor.get(venda) ?? null, null)
      : null
    if (texto) saida[l.id] = texto
  }
  return saida
}
