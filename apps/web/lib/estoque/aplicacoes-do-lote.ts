import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, lerTodas } from '@/lib/db'
import { nomesDosRegistros } from '@/lib/nomes-dos-registros'
import { devolucaoDaVenda, devolvidasNoLote, type DevolucaoDaVenda, type VoltaAoLote } from '@/lib/estoque/devolucao-no-lote'

/**
 * "Em quem foi aplicado o lote X" (A40 da 7ª simulação, 2026-11-05: não havia
 * lista de clientes por lote para recall). A ligação já existe: cada baixa
 * deixa em `stock_movement_batches` de qual lote saiu (o gatilho do lote, FEFO
 * — a regra fica). Daqui sai cada saída do lote que foi PARA UMA CLIENTE: o
 * insumo de um atendimento (`PROCEDURE_USAGE`, com a cliente, o dia e a
 * profissional) e a venda de produto (`SALE`, com quem vendeu).
 *
 * Só leitura, pelo servidor (o lote e os nomes por `nomesDosRegistros`, com a
 * rede). Quem pode ver é da action (`actions/stock.ts`).
 */
export interface AplicacaoDoLote {
  movimentoId:  string
  tipo:         'ATENDIMENTO' | 'VENDA'
  /**
   * QUANDO saiu: a hora da aplicação — a conclusão do atendimento (sem ela, a
   * da baixa: a desistência no meio) — ou a da venda. Era a hora MARCADA (A12
   * da 9ª simulação: "02:00" para a aplicação das 00:15); no recall vale a real.
   */
  quando:       string
  cliente:      string
  /** A profissional do atendimento, ou quem vendeu. */
  quem:         string | null
  /**
   * O que saiu DESTE lote, na unidade de consumo ("44 U"): a ligação do lote
   * (em embalagens) × o rendimento. Era a baixa inteira do atendimento (D6 da
   * 9ª: a Carolina recebeu 44 U do A1 e 6 U do B2, e o B2 dizia 50 U).
   */
  quantidade:   number
  unidade:      string
  /**
   * A5 da 38ª (ES-25): a venda que voltou ao estoque (o estorno com "O produto
   * voltou") ou teve parte devolvida — as unidades já na unidade da linha. Nulo:
   * nada voltou (o atendimento, a venda viva, a estornada que não voltou).
   */
  devolucao?:   DevolucaoDaVenda | null
}

type Admin = ReturnType<typeof createAdminClient>

export async function aplicacoesDoLote(admin: Admin, tenantId: string, loteId: string, unidade: string, fator = 1): Promise<AplicacaoDoLote[]> {
  type Ligacao = { movement_id: string; quantity: number | string; stock_movements: { id: string; type: string; quantity: number | string; created_at: string; appointment_id: string | null } | null }
  const ligacoes = await lerTodas<Ligacao>((de, ate) => admin.from('stock_movement_batches')
    .select('movement_id, quantity, stock_movements!inner(id, type, quantity, created_at, appointment_id)')
    .eq('batch_id', loteId)
    .in('stock_movements.type', ['PROCEDURE_USAGE', 'SALE'])
    .order('movement_id').range(de, ate) as unknown as PromiseLike<{ data: Ligacao[] | null; error: { message: string } | null }>,
  'carregar as saídas do lote')
  // O que saiu deste lote em cada movimento, em consumo (a ligação é em embalagens).
  const doLote = new Map(ligacoes.map(l => [l.movement_id, Math.round(Number(l.quantity) * (fator > 0 ? fator : 1) * 1000) / 1000]))
  const movimentos = ligacoes.map(l => l.stock_movements).filter((m): m is NonNullable<Ligacao['stock_movements']> => !!m)
  if (!movimentos.length) return []

  const doAtendimento = movimentos.filter(m => m.type === 'PROCEDURE_USAGE' && m.appointment_id)
  const daVenda = movimentos.filter(m => m.type === 'SALE')
  const LOTE = 150
  const emLotes = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / LOTE) }, (_, i) => xs.slice(i * LOTE, (i + 1) * LOTE))

  const [atendimentos, itens, vendasAntigas] = await Promise.all([
    Promise.all(emLotes([...new Set(doAtendimento.map(m => m.appointment_id!))]).map(ids => ler(admin.from('appointments')
      .select('id, client_id, professional_id, scheduled_at, completed_at, branches!inner(tenant_id)')
      .in('id', ids).eq('branches.tenant_id', tenantId), 'ler os atendimentos do lote'))),
    Promise.all(emLotes(daVenda.map(m => m.id)).map(ids => ler(admin.from('product_sale_items')
      .select('id, stock_movement_id, devolvidas, devolucao_movement_id, product_sales!inner(client_id, sold_at, sold_by, tenant_id, estornada_em, produto_voltou)')
      .in('stock_movement_id', ids).eq('product_sales.tenant_id', tenantId), 'ler as vendas do lote'))),
    Promise.all(emLotes(daVenda.map(m => m.id)).map(ids => ler(admin.from('product_sales')
      .select('stock_movement_id, client_id, sold_at, sold_by, estornada_em, produto_voltou, devolvidas:unidades_devolvidas, devolucao_movement_id')
      .in('stock_movement_id', ids).eq('tenant_id', tenantId), 'ler as vendas antigas do lote'))),
  ])
  type Atend = { id: string; client_id: string | null; professional_id: string | null; scheduled_at: string; completed_at: string | null }
  type Venda = {
    client_id: string | null; sold_at: string; sold_by: string | null; estornada_em: string | null; produto_voltou: boolean | null
    devolvidas: number | null; devolucao_movement_id: string | null
    /** A linha da venda (o kit tem uma por produto); a venda antiga não tem. */
    itemId?: string
  }
  const porAtendimento = new Map((atendimentos.flat().filter(Boolean) as Atend[]).map(a => [a.id, a]))
  const porVenda = new Map<string, Venda>()
  for (const v of (vendasAntigas.flat().filter(Boolean) as (Venda & { stock_movement_id: string })[])) porVenda.set(v.stock_movement_id, v)
  type Item = { id: string; stock_movement_id: string; devolvidas: number | null; devolucao_movement_id: string | null
    product_sales: Omit<Venda, 'devolvidas' | 'devolucao_movement_id'> }
  // A5 da 38ª: a devolução é da LINHA da venda (o kit tem uma por produto).
  for (const i of (itens.flat().filter(Boolean) as unknown as Item[])) {
    porVenda.set(i.stock_movement_id, { ...i.product_sales, devolvidas: i.devolvidas, devolucao_movement_id: i.devolucao_movement_id, itemId: i.id })
  }
  // O dia da devolução de parte é o do movimento dela.
  const idsDasDevolucoes = [...new Set([...porVenda.values()].map(v => v.devolucao_movement_id).filter(Boolean) as string[])]
  const devolvidaEm = new Map<string, string>()
  for (const ids of emLotes(idsDasDevolucoes)) {
    const movs = await ler(admin.from('stock_movements').select('id, created_at, branches!inner(tenant_id)').in('id', ids).eq('branches.tenant_id', tenantId), 'ler as devoluções do lote') as { id: string; created_at: string }[] | null
    for (const m of movs ?? []) devolvidaEm.set(m.id, m.created_at)
  }
  const f = fator > 0 ? fator : 1

  // Decisão A1 da 54ª: cada devolução de parte da linha e o que ela pôs em cada
  // lote (a ligação da devolução). O lote diz só o que voltou a ele.
  const itemIds = [...porVenda.values()].map(v => v.itemId).filter(Boolean) as string[]
  type Volta = { item_id: string; movement_id: string | null; created_at: string }
  const voltasDoItem = new Map<string, { id: string; quando: string }[]>()
  for (const ids of emLotes(itemIds)) {
    const linhas = await ler(admin.from('product_sale_returns').select('item_id, movement_id, created_at')
      .in('item_id', ids).eq('tenant_id', tenantId).not('movement_id', 'is', null), 'ler as devoluções das vendas do lote') as Volta[] | null
    for (const r of linhas ?? []) (voltasDoItem.get(r.item_id) ?? voltasDoItem.set(r.item_id, []).get(r.item_id)!).push({ id: r.movement_id!, quando: r.created_at })
  }
  const movimentosDaVolta = (v: Venda): { id: string; quando: string }[] => {
    const doItem = v.itemId ? voltasDoItem.get(v.itemId) : undefined
    if (doItem?.length) return doItem
    const id = v.devolucao_movement_id
    return id ? [{ id, quando: devolvidaEm.get(id) ?? '' }] : []
  }
  const idsDaVolta = [...new Set([...porVenda.values()].flatMap(v => movimentosDaVolta(v).map(m => m.id)))]
  type LigacaoDaVolta = { movement_id: string; batch_id: string; quantity: number | string }
  const ligacoesDaVolta = new Map<string, LigacaoDaVolta[]>()
  for (const ids of emLotes(idsDaVolta)) {
    const ligs = await ler(admin.from('stock_movement_batches').select('movement_id, batch_id, quantity').in('movement_id', ids), 'ler os lotes das devoluções') as LigacaoDaVolta[] | null
    for (const l of ligs ?? []) (ligacoesDaVolta.get(l.movement_id) ?? ligacoesDaVolta.set(l.movement_id, []).get(l.movement_id)!).push(l)
  }
  const voltasAoLote = (v: Venda): VoltaAoLote[] => movimentosDaVolta(v).map(m => {
    const ligs = ligacoesDaVolta.get(m.id) ?? []
    const noLote = ligs.filter(l => l.batch_id === loteId).reduce((s, l) => s + Number(l.quantity), 0)
    return { quando: m.quando, noLote: Math.round(noLote * f * 1000) / 1000, ligada: ligs.length > 0 }
  })

  const nomes = await nomesDosRegistros(tenantId, {
    clientes: [...[...porAtendimento.values()].map(a => a.client_id), ...[...porVenda.values()].map(v => v.client_id)],
    membros:  [...[...porAtendimento.values()].map(a => a.professional_id), ...[...porVenda.values()].map(v => v.sold_by)],
  })

  const saida: AplicacaoDoLote[] = []
  for (const m of movimentos) {
    const quantidade = doLote.get(m.id) ?? Math.abs(Number(m.quantity))
    if (m.type === 'PROCEDURE_USAGE') {
      const a = m.appointment_id ? porAtendimento.get(m.appointment_id) : null
      if (!a?.client_id) continue
      saida.push({ movimentoId: m.id, tipo: 'ATENDIMENTO', quando: a.completed_at ?? m.created_at, cliente: nomes.clientes[a.client_id] ?? 'Cliente',
        quem: a.professional_id ? nomes.membros[a.professional_id] ?? null : null, quantidade, unidade })
    } else {
      const v = porVenda.get(m.id)
      if (!v?.client_id) continue
      saida.push({ movimentoId: m.id, tipo: 'VENDA', quando: v.sold_at, cliente: nomes.clientes[v.client_id] ?? 'Cliente',
        quem: v.sold_by ? nomes.membros[v.sold_by] ?? null : null, quantidade, unidade,
        // As unidades devolvidas (embalagens) na unidade da linha, como a quantidade.
        devolucao: devolucaoDaVenda({ estornadaEm: v.estornada_em, produtoVoltou: v.produto_voltou,
          ...devolvidasNoLote({
            devolvidas: v.devolvidas != null ? Math.round(Number(v.devolvidas) * f * 1000) / 1000 : null,
            devolvidaEm: v.devolucao_movement_id ? devolvidaEm.get(v.devolucao_movement_id) ?? null : null,
          }, voltasAoLote(v)) }) })
    }
  }
  return saida.sort((x, y) => y.quando.localeCompare(x.quando))
}
