/**
 * As contas do Supabase na aba Custos (desenho de 2026-12-26), sem rede. O
 * formato é o do esquema público da API v2 de cobrança, que é EXPERIMENTAL:
 * o que não se reconhece vira "sem valor" com o motivo, nunca um palpite.
 *
 * A organização tem outro projeto ativo. A regra (decisão do Claude): o
 * servidor (compute) dos outros sai; a mensalidade, o crédito de compute e o
 * consumo com franquia da organização ficam com o BellarisOS.
 */
type Desconto = { type: string; amount?: string; percent?: string; quantity?: number; interval?: string }
type Preco =
  | { model: 'unit'; unit_price: string }
  | { model: 'package'; package_size: number; package_price: string }
  | { model: 'tiered'; tiers: { up_to: number | null; unit_price: string }[] }
export interface Tarifa {
  meter: string; variant: string | null; display_name: string
  unit: { name: string; base_units: number }
  price: Preco | null
  included: { quantity: number; scope: 'organization' | 'project' } | null
  discounts: Desconto[]
  overage_behaviour: string
  effective_to: string | null
}
interface Alcance { charge_types?: { type: string }[]; meters?: { id: string }[]; rates?: { meter: string; variant: string | null }[]; fees?: { id: string }[] }
export interface Assinatura {
  billing_cycle: { start: string; end: string }
  rates: Tarifa[]
  fees: { id: string; type: string; amount: string; quantity: number; interval: string; discounts: Desconto[]; effective_to: string | null }[]
  discounts: (Desconto & { applies_to: Alcance & { all?: boolean; exclude?: Alcance }; effective_to: string | null })[]
  minimums: { amount: string }[]
}
export interface Uso { quantity: number; variants: { variant: string; quantity: number }[] }
export type Valor = { usd: number } | { motivo: string }

export const SERVIDOR = 'compute_hours'

const numero = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : null
}
const vale = (x: { effective_to: string | null }, agora: Date) => !x.effective_to || Date.parse(x.effective_to) > agora.getTime()
const cobrada = (t: Tarifa) => t.overage_behaviour === 'billed'

/** O preço de uma quantidade (na unidade base do medidor), já sem a franquia. null: preço que não se reconhece. */
export function valorDaTarifa(t: Tarifa, quantidade: number): number | null {
  if (!cobrada(t)) return 0
  const passou = Math.max(0, quantidade - (t.included?.quantity ?? 0))
  const base = t.unit.base_units
  if (!(base > 0) || !t.price) return null
  if (t.price.model === 'unit') {
    const p = numero(t.price.unit_price)
    return p === null ? null : passou / base * p
  }
  if (t.price.model === 'package') {
    const p = numero(t.price.package_price)
    return p === null || !(t.price.package_size > 0) ? null : Math.ceil(passou / t.price.package_size) * p
  }
  if (t.price.model === 'tiered') {
    let soma = 0
    let desde = 0
    for (const faixa of t.price.tiers) {
      const p = numero(faixa.unit_price)
      if (p === null) return null
      const ate = faixa.up_to ?? Infinity
      soma += Math.max(0, Math.min(passou, ate) - desde) / base * p
      desde = ate
    }
    return passou > desde ? null : soma
  }
  return null
}

const quantidadeDe = (t: Tarifa, u: Uso) => t.variant === null ? u.quantity : u.variants.find(v => v.variant === t.variant)?.quantity ?? 0

/** O consumo tem tamanho que nenhuma tarifa cobre, ou não diz o tamanho de tudo? Então o valor sairia pela metade. */
function tamanhoSemPreco(tarifas: Tarifa[], u: Uso): string | null {
  if (tarifas.some(t => t.variant === null)) return null
  const comTamanho = u.variants.reduce((s, v) => s + v.quantity, 0)
  if (!(Math.abs(comTamanho - u.quantity) <= Math.abs(u.quantity) * 0.01)) return 'sem tamanho'
  return u.variants.find(v => v.quantity > 0 && !tarifas.some(t => t.variant === v.variant))?.variant ?? null
}

/** O que falta medir no ciclo aberto: a conta inteira onde a franquia é da organização; no resto, só o nosso projeto. */
export function medidoresDoCiclo(a: Assinatura, agora: Date): { medidor: string; daConta: boolean }[] {
  const m = new Map<string, boolean>()
  for (const t of a.rates) {
    if (cobrada(t) && vale(t, agora)) m.set(t.meter, (m.get(t.meter) ?? false) || t.included?.scope === 'organization')
  }
  return [...m].map(([medidor, daConta]) => ({ medidor, daConta }))
}

const semDescontos = (valor: number, descontos: Desconto[]): number | null => {
  let v = valor
  for (const d of descontos) {
    const n = d.type === 'amount' && d.interval === 'billing_cycle' ? numero(d.amount) : d.type === 'percentage' ? numero(d.percent) : null
    if (n === null) return null
    v -= d.type === 'amount' ? Math.min(v, n) : v * n / 100
  }
  return v
}

interface Cobranca { tipo: 'usage' | 'fee'; medidor?: string; variante?: string | null; taxa?: string; usd: number }
const alcanca = (a: Alcance, c: Cobranca) =>
  !!a.charge_types?.some(x => x.type === c.tipo)
  || !!a.meters?.some(x => x.id === c.medidor)
  || !!a.rates?.some(x => x.meter === c.medidor && x.variant === c.variante)
  || !!a.fees?.some(x => x.id === c.taxa)

const MESES_DO_INTERVALO: Record<string, number> = { month: 1, quarter: 3, year: 12 }

/** O ciclo aberto, até agora: mensalidade, consumo e descontos. */
export function estimativaDoCiclo(a: Assinatura, usos: Record<string, Uso>, agora: Date): Valor {
  if (a.minimums.some(m => numero(m.amount) !== 0)) return { motivo: 'A assinatura do Supabase tem um valor mínimo que a conta não cobre.' }
  const cobrancas: Cobranca[] = []
  for (const f of a.fees.filter(x => vale(x, agora))) {
    const valor = numero(f.amount)
    const meses = MESES_DO_INTERVALO[f.interval]
    const usd = valor === null || !meses ? null : semDescontos(valor * f.quantity / meses, f.discounts)
    if (usd === null) return { motivo: `Não reconheço a taxa ${f.id} do Supabase.` }
    cobrancas.push({ tipo: 'fee', taxa: f.id, usd })
  }
  const tarifas = a.rates.filter(t => cobrada(t) && vale(t, agora))
  for (const { medidor } of medidoresDoCiclo(a, agora)) {
    const uso = usos[medidor]
    if (!uso) return { motivo: `O Supabase não informou o consumo de ${medidor}.` }
    const doMedidor = tarifas.filter(t => t.meter === medidor)
    const sem = tamanhoSemPreco(doMedidor, uso)
    if (sem) return { motivo: `O Supabase não informou o preço de ${medidor} ${sem}.` }
    for (const t of doMedidor) {
      const bruto = valorDaTarifa(t, quantidadeDe(t, uso))
      const usd = bruto === null ? null : semDescontos(bruto, t.discounts)
      if (usd === null) return { motivo: `Não reconheço o preço de ${t.display_name} do Supabase.` }
      cobrancas.push({ tipo: 'usage', medidor, variante: t.variant, usd })
    }
  }
  let total = cobrancas.reduce((s, c) => s + c.usd, 0)
  for (const d of a.discounts.filter(x => vale(x, agora))) {
    const alvo = cobrancas.filter(c => (d.applies_to.all || alcanca(d.applies_to, c)) && !(d.applies_to.exclude && alcanca(d.applies_to.exclude, c)))
      .reduce((s, c) => s + c.usd, 0)
    const depois = semDescontos(alvo, [d])
    if (depois === null) return { motivo: 'A assinatura do Supabase tem um desconto que a conta não cobre.' }
    total -= alvo - depois
  }
  return Number.isFinite(total) ? { usd: Math.max(0, total) } : { motivo: 'O Supabase mudou a resposta da cobrança.' }
}

/** A fatura fechada: o total menos o servidor dos outros projetos, no ciclo que ela cobra. */
export function parteDaFatura(total: number, tarifas: Tarifa[], daConta: Uso, nosso: Uso): Valor {
  const doServidor = tarifas.filter(t => t.meter === SERVIDOR && cobrada(t))
  const sem = tamanhoSemPreco(doServidor, daConta) ?? tamanhoSemPreco(doServidor, nosso)
  if (doServidor.length === 0 || sem) return { motivo: `O Supabase não informou o preço do servidor${sem ? ` ${sem}` : ''}.` }
  let outros = 0
  for (const t of doServidor) {
    const v = valorDaTarifa({ ...t, included: null }, Math.max(0, quantidadeDe(t, daConta) - quantidadeDe(t, nosso)))
    if (v === null) return { motivo: `Não reconheço o preço de ${t.display_name} do Supabase.` }
    outros += v
  }
  const usd = total - outros
  if (!(usd >= 0)) return { motivo: 'A fatura do Supabase é menor que o servidor dos outros projetos.' }
  return { usd }
}
