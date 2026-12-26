import 'server-only'
import { unstable_cache } from 'next/cache'
import { mesDeBrasilia } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { estimativaDoCiclo, medidoresDoCiclo, parteDaFatura, SERVIDOR, type Assinatura, type Uso, type Valor } from './supabase'

/**
 * A leitura da cobrança do Supabase: o ÚNICO arquivo que fala com a API dele
 * (v2, experimental). Pede `SUPABASE_BILLING_TOKEN` (chave restrita a ler a
 * cobrança, `billing_read`) e `SUPABASE_ORG_SLUG`, só no serviço Sistema.
 * A chave nunca vai ao navegador nem à mensagem de erro.
 */
export type MesDoSupabase = { usd: number; origem: 'fatura' | 'ate-agora'; fecha?: string } | { motivo: string }
export type CustosDoSupabase = { porMes: Record<string, MesDoSupabase> } | { erro: string } | null

const URL_DA_API = 'https://api.supabase.com'
class ErroDoSupabase extends Error {}
/** A API respondeu que ESTE pedido não dá (um período que ela não guarda): só o mês dele fica sem valor. */
class PedidoRecusado extends Error {}

async function pedir<T>(caminho: string, q: Record<string, string> = {}): Promise<T> {
  const base = (process.env.SUPABASE_API_BASE_TESTE || URL_DA_API).replace(/\/+$/, '')
  const busca = new URLSearchParams(q).toString()
  let r: Response
  try {
    r = await fetch(`${base}/v2/organizations/${encodeURIComponent(process.env.SUPABASE_ORG_SLUG!)}${caminho}${busca ? `?${busca}` : ''}`, {
      headers: { authorization: `Bearer ${process.env.SUPABASE_BILLING_TOKEN}` }, cache: 'no-store', signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new ErroDoSupabase('Não consegui falar com o Supabase agora.')
  }
  if (r.status === 401 || r.status === 403) throw new ErroDoSupabase('O Supabase recusou a chave de cobrança.')
  if ([400, 404, 422].includes(r.status)) throw new PedidoRecusado(`O Supabase respondeu ${r.status}.`)
  if (!r.ok) throw new ErroDoSupabase(`O Supabase respondeu ${r.status} ao pedir a cobrança.`)
  return await r.json().catch(() => { throw new ErroDoSupabase('O Supabase respondeu algo que não é a cobrança.') }) as T
}

async function medir(medidor: string, inicio: string, fim: string, projeto?: string): Promise<Uso> {
  const r = await pedir<{ data?: { attributes?: { summary?: Uso } } }>(`/usage/meters/${medidor}`,
    { start_at: inicio, end_at: fim, ...(projeto ? { project_refs: projeto } : {}) })
  const s = r.data?.attributes?.summary
  if (typeof s?.quantity !== 'number') throw new PedidoRecusado(`O Supabase não informou o consumo de ${medidor}.`)
  return { quantity: s.quantity, variants: s.variants ?? [] }
}

/** Um mês antes, no mesmo dia (ou no último do mês, se ele não existe). */
function umMesAntes(iso: string): string {
  const d = new Date(iso)
  const dia = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() - 1)
  d.setUTCDate(Math.min(dia, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()))
  return d.toISOString()
}

async function semRecusa(v: () => Promise<Valor>): Promise<Valor> {
  try {
    return await v()
  } catch (e) {
    if (e instanceof PedidoRecusado) return { motivo: 'O Supabase não tem mais o consumo deste mês.' }
    throw e
  }
}

type Fatura = { attributes: { invoice_date: string; total: string; status: string } }

async function lerOuLancar(desde: string, projeto: string, agora: Date): Promise<{ porMes: Record<string, MesDoSupabase> }> {
  const lidas: Fatura[] = []
  const ler = async () => {
    const a = (await pedir<{ data?: { attributes?: Assinatura } }>('/billing/subscription')).data?.attributes
    if (!a?.billing_cycle?.end || !Array.isArray(a.rates) || !Array.isArray(a.fees) || !Array.isArray(a.discounts) || !Array.isArray(a.minimums)) {
      throw new ErroDoSupabase('O Supabase mudou a resposta da cobrança.')
    }
    return a
  }
  const lerFaturas = async () => {
    // Uma por mês, com folga; o teto evita laço sem fim.
    for (let i = 0; i < 5; i++) {
      const p = await pedir<{ data?: Fatura[]; links?: { next?: string | null } }>('/billing/invoices',
        { start_at: `${desde}T00:00:00Z`, 'page[limit]': '20', 'page[offset]': String(i * 20) })
      if (!Array.isArray(p.data)) throw new ErroDoSupabase('O Supabase mudou a resposta das faturas.')
      lidas.push(...p.data)
      if (!p.links?.next) break
    }
  }
  const [a] = await Promise.all([ler(), lerFaturas()]).catch(e => {
    throw e instanceof PedidoRecusado ? new ErroDoSupabase(e.message) : e
  })

  const doMes = new Map<string, { total: number; ultima: string }>()
  for (const { attributes: f } of lidas) {
    const total = Number(f?.total)
    if (f?.status === 'void') continue
    if (!f?.invoice_date || !Number.isFinite(total)) throw new ErroDoSupabase('O Supabase mudou a resposta das faturas.')
    const mes = mesDeBrasilia(new Date(f.invoice_date))
    const x = doMes.get(mes)
    doMes.set(mes, { total: (x?.total ?? 0) + total, ultima: x && x.ultima > f.invoice_date ? x.ultima : f.invoice_date })
  }

  const porMes: Record<string, MesDoSupabase> = {}
  const fechados = [...doMes].map(async ([mes, f]) => {
    const inicio = umMesAntes(f.ultima)
    const v = await semRecusa(async () => {
      const [conta, nosso] = await Promise.all([medir(SERVIDOR, inicio, f.ultima), medir(SERVIDOR, inicio, f.ultima, projeto)])
      return parteDaFatura(f.total, a.rates, conta, nosso)
    })
    porMes[mes] = 'usd' in v ? { usd: v.usd, origem: 'fatura' } : v
  })
  const aberto = (async () => {
    const { start, end } = a.billing_cycle
    const mes = mesDeBrasilia(new Date(end))
    if (doMes.has(mes)) return
    const v = await semRecusa(async () => {
      const usos = await Promise.all(medidoresDoCiclo(a, agora).map(async m =>
        [m.medidor, await medir(m.medidor, start, agora.toISOString(), m.daConta ? undefined : projeto)] as const))
      return estimativaDoCiclo(a, Object.fromEntries(usos), agora)
    })
    porMes[mes] = 'usd' in v ? { usd: v.usd, origem: 'ate-agora', fecha: end } : v
  })()
  await Promise.all([...fechados, aberto])
  return { porMes }
}

const configurado = () => !!process.env.SUPABASE_BILLING_TOKEN?.trim() && !!process.env.SUPABASE_ORG_SLUG?.trim()

async function comErro(ler: () => Promise<{ porMes: Record<string, MesDoSupabase> }>): Promise<CustosDoSupabase> {
  if (!configurado()) return null
  try {
    return await ler()
  } catch (e) {
    if (e instanceof ErroDoSupabase) return { erro: e.message }
    console.error('[custos-do-supabase]', e instanceof Error ? e.message : 'erro')
    return { erro: 'Não consegui ler a cobrança do Supabase agora.' }
  }
}

export const lerCustosDoSupabase = (desde: string, projeto: string, agora: Date): Promise<CustosDoSupabase> =>
  comErro(() => lerOuLancar(desde, projeto, agora))

/** A leitura da tela, guardada por 1 h; o erro não é guardado (a leitura o lança). */
export const custosDoSupabase = (desde: string, projeto: string): Promise<CustosDoSupabase> =>
  comErro(unstable_cache(() => lerOuLancar(desde, projeto, new Date()), ['supabase-custos', process.env.SUPABASE_ORG_SLUG ?? '', projeto, desde], { revalidate: 3600 }))
