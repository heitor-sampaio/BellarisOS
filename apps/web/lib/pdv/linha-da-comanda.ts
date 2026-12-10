import { formatBRL } from '@estetica-os/utils'

/**
 * A linha da comanda do PDV (D3 e A5 da 21ª simulação; princípio 3): a coluna
 * da quantidade era o "1" fixo — a venda de 2 Sérum dizia "1 · R$ 300,00", e o
 * plano de 3 sessões "1 · R$ 540,00". A linha diz o que foi vendido:
 * - a venda de produto: as unidades e o preço de cada ("2 × R$ 150,00"); o kit
 *   de vários produtos é um (a descrição já os lista);
 * - o pré-pago: as unidades do procedimento;
 * - o plano: as sessões, e o que há nelas ("3 sessões: 2 × Limpeza, 1 × Peeling");
 * - o atendimento, o pacote e o crédito: um.
 *
 * A15 da 24ª (princípio 3): a venda com desconto dizia o item a R$ 117, sem
 * a linha do desconto de R$ 3 — a linha devolve o `desconto` da venda (o
 * gravado; sem ele, a conta do unitário), e a comanda mostra o item cheio e o
 * desconto numa linha própria. O detalhe fica só com o unitário.
 *
 * Puro: a leitura mora em `./linha-da-comanda-leitura` (servidor).
 */
export type VendaDaLinha =
  | { tipo: 'PRODUTO'; quantidade: number; precoUnitario: number | null; total: number; itens: number; desconto?: number; devolvido?: DevolvidoDaVenda }
  | { tipo: 'PRE_PAGO'; quantidade: number; precoUnitario: number | null; total: number; desconto?: number; devolvido?: DevolvidoDaVenda }
  | { tipo: 'PLANO'; sessoes: { procedimentos: string[] }[]; devolvido?: DevolvidoDaVenda }
  | { tipo: 'PACOTE'; desconto: number; devolvido?: DevolvidoDaVenda }
  | { tipo: 'CREDITO'; devolvido?: DevolvidoDaVenda }

/**
 * D9 da 29ª (PR-08: depois da devolução de parte, a venda "passa a valer o
 * vendido menos o devolvido … em tudo o que a usa"): o que já voltou da venda
 * de produto — o valor (`product_sales.valor_devolvido`) e o que voltou
 * ("1× Sérum", de `product_sale_items.devolvidas`).
 *
 * D3 da 61ª (PP-03, princípio 3; decisão do Claude, 02/12): e o que saiu das
 * outras vendas desfeitas em parte — as sessões canceladas do pré-pago
 * ("Cancelado: 1 sessão"), o devolvido do crédito, o cancelado do pacote e do
 * plano. Essas levam sempre o `rotulo`; o produto, não (sem ele, "Devolvido").
 */
export interface DevolvidoDaVenda { valor: number; itens: string | null; rotulo?: 'Devolvido' | 'Cancelado' }

/** "Devolvido: 1× Sérum", "Cancelado: 1 sessão", "Devolvido". */
export function rotuloDoDevolvido(d: DevolvidoDaVenda): string {
  const rotulo = d.rotulo ?? 'Devolvido'
  return d.itens ? `${rotulo}: ${d.itens}` : rotulo
}

/**
 * A linha do que saiu, na comanda da venda e do plano (D3 da 61ª): a mesma
 * régua do banco (`pdv_comandas`), que só tira o que saiu da comanda viva — a
 * venda estornada inteira e a comanda cancelada seguem com o valor de antes, e
 * então a linha não aparece. A venda de produto devolvida em parte (o devolvido
 * sem `rotulo`) tem a linha sempre: o valor dela é o vendido menos o devolvido
 * em qualquer situação (D9 da 29ª).
 */
export function devolvidoDaComanda(
  c: { origem: string; estornada: boolean; canceladaEm: string | null },
  linha: LinhaDaComanda | null | undefined,
): DevolvidoDaVenda | null {
  const d = linha?.devolvido
  if (!d || (c.origem !== 'VENDA' && c.origem !== 'PLANO')) return null
  if (!d.rotulo) return d
  return c.estornada || c.canceladaEm ? null : d
}

export interface LinhaDaComanda {
  quantidade: number
  /** "2 × R$ 150,00", "3 sessões: 3 × Limpeza" — ou nulo. */
  detalhe:    string | null
  /** O desconto da venda, em reais (só quando há). */
  desconto?:  number
  /**
   * D9 da 29ª: a venda de produto devolvida em parte — a linha segue dizendo o
   * vendido, e a comanda mostra o devolvido numa linha própria (só quando há).
   * D3 da 61ª: e o que saiu do pré-pago, do crédito, do pacote e do plano.
   */
  devolvido?: DevolvidoDaVenda
  /**
   * D1 da 83ª (PD-03, princípio 3): o que a fidelidade pagou na venda e no plano — o todo (`loyalty_discount` dos
   * pagamentos vivos), o voucher e a parte dos pontos. A comanda mostra o item cheio e as linhas à parte (só quando há).
   */
  fidelidade?: { valor: number; voucher: string | null; pontos: number }
  /**
   * D1 da 84ª (PD-03): o valor da comanda (`pdv_comandas`) é o VENDIDO, com o que a fidelidade pagou
   * dentro — a venda de produto sempre; o pré-pago, o crédito e o pacote quando algo foi desfeito.
   * Sem a marca, ele já é o cobrado (os lançamentos).
   */
  valeOVendido?: true
}

/** D1 da 84ª: o que a comanda cobrou — o vendido menos o que a fidelidade pagou, quando ela vale o vendido. */
export function cobradoDaComanda(valor: number, l: LinhaDaComanda, pagoComFidelidade: number): number {
  if (!l.valeOVendido) return valor
  return Math.max(0, Math.round(valor * 100) - Math.round(pagoComFidelidade * 100)) / 100
}

const centavos = (v: number) => Math.round(v * 100)

function unitario(quantidade: number, preco: number | null): string | null {
  if (!(quantidade > 1) || preco == null || !(preco > 0)) return null
  return `${quantidade} × ${formatBRL(preco)}`
}

/** O desconto da venda: o gravado; sem ele, o cheio (unitário × quantidade) menos o vendido. */
function descontoDaVenda(quantidade: number, preco: number | null, total: number, gravado: number | undefined): number {
  if (gravado != null) return Math.max(0, centavos(gravado)) / 100
  if (preco == null || !(preco > 0)) return 0
  return Math.max(0, centavos(preco) * quantidade - centavos(total)) / 100
}

const comDesconto = (l: LinhaDaComanda, desconto: number): LinhaDaComanda => (desconto > 0 ? { ...l, desconto } : l)
const comDevolvido = (l: LinhaDaComanda, d: DevolvidoDaVenda | undefined): LinhaDaComanda =>
  (d && centavos(d.valor) > 0 ? { ...l, devolvido: { ...d, valor: centavos(d.valor) / 100 } } : l)

/**
 * D1 da 84ª: o valor da comanda (`pdv_comandas`) é o vendido — a venda de produto sempre; o
 * pré-pago, o crédito e o pacote quando algo foi desfeito (a régua da D3 da 61ª).
 */
export function valeOVendido(v: VendaDaLinha | null): boolean {
  if (!v || v.tipo === 'PLANO') return false
  return v.tipo === 'PRODUTO' || centavos(v.devolvido?.valor ?? 0) > 0
}

export function linhaDaComanda(v: VendaDaLinha | null): LinhaDaComanda {
  if (!v) return { quantidade: 1, detalhe: null }
  if (v.tipo === 'CREDITO') return comDevolvido({ quantidade: 1, detalhe: null }, v.devolvido)
  if (v.tipo === 'PACOTE') return comDevolvido(comDesconto({ quantidade: 1, detalhe: null }, Math.max(0, centavos(v.desconto)) / 100), v.devolvido)
  if (v.tipo === 'PLANO') {
    const n = v.sessoes.length
    if (!n) return comDevolvido({ quantidade: 1, detalhe: null }, v.devolvido)
    const conta = new Map<string, number>()
    for (const s of v.sessoes) for (const p of s.procedimentos) conta.set(p, (conta.get(p) ?? 0) + 1)
    const itens = [...conta].sort((a, b) => b[1] - a[1]).map(([nome, q]) => `${q} × ${nome}`)
    return comDevolvido({ quantidade: n, detalhe: `${n} ${n === 1 ? 'sessão' : 'sessões'}${itens.length ? `: ${itens.join(', ')}` : ''}` }, v.devolvido)
  }
  const devolvido = v.devolvido
  if (v.tipo === 'PRODUTO' && v.itens > 1) {
    return comDevolvido(comDesconto({ quantidade: 1, detalhe: null }, Math.max(0, centavos(v.desconto ?? 0)) / 100), devolvido)
  }
  const quantidade = Math.max(1, Math.trunc(v.quantidade) || 1)
  return comDevolvido(
    comDesconto({ quantidade, detalhe: unitario(quantidade, v.precoUnitario) }, descontoDaVenda(quantidade, v.precoUnitario, v.total, v.desconto)),
    devolvido)
}
