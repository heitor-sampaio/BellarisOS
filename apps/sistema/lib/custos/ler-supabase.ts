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

/** O que se cola no painel vem às vezes com espaço ou quebra de linha: no endereço, isso já é outra organização (403). */
const chave = () => process.env.SUPABASE_BILLING_TOKEN?.trim() ?? ''
const organizacao = () => process.env.SUPABASE_ORG_SLUG?.trim() ?? ''

/** A recusa vai ao log com a consulta e o motivo do Supabase (sem a chave); a tela diz só de que lado está. */
async function recusa(r: Response, caminho: string): Promise<ErroDoSupabase> {
  const motivo = (await r.text().catch(() => '')).split(chave()).join('***').slice(0, 500)
  console.error(`[custos-do-supabase] ${r.status} em ${caminho}: ${motivo}`)
  // A consulta está na documentação antes de abrir: a chave está certa, e o valor calculado fica no lugar.
  if (/not available yet/i.test(motivo)) return new ErroDoSupabase('O Supabase ainda não liberou a leitura da cobrança.')
  return new ErroDoSupabase(r.status === 401 ? 'O Supabase não reconheceu a chave de cobrança.' : 'A chave do Supabase não tem acesso à cobrança desta organização.')
}

/** Doze faturas dão dezenas de consultas: quatro por vez, para não bater no limite da API. */
const AO_MESMO_TEMPO = 4
let emCurso = 0
const espera: (() => void)[] = []
async function pedir<T>(caminho: string, q: Record<string, string> = {}): Promise<T> {
  if (emCurso >= AO_MESMO_TEMPO) await new Promise<void>(ok => espera.push(ok))
  else emCurso++
  try {
    return await pedirAgora<T>(caminho, q)
  } finally {
    const proximo = espera.shift()
    if (proximo) proximo()
    else emCurso--
  }
}

async function pedirAgora<T>(caminho: string, q: Record<string, string> = {}): Promise<T> {
  const base = (process.env.SUPABASE_API_BASE_TESTE || URL_DA_API).replace(/\/+$/, '')
  const busca = new URLSearchParams(q).toString()
  let r: Response
  try {
    r = await fetch(`${base}/v2/organizations/${encodeURIComponent(organizacao())}${caminho}${busca ? `?${busca}` : ''}`, {
      headers: { authorization: `Bearer ${chave()}` }, cache: 'no-store', signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new ErroDoSupabase('Não consegui falar com o Supabase agora.')
  }
  if (r.status === 401 || r.status === 403) throw await recusa(r, caminho)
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

/** `n` meses depois (ou antes), no mesmo dia (ou no último do mês, se ele não existe). */
function maisMeses(iso: string, n: number): string {
  const d = new Date(iso)
  const dia = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + n)
  d.setUTCDate(Math.min(dia, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()))
  return d.toISOString()
}

const TRES_DIAS = 3 * 24 * 60 * 60 * 1000
/** O ciclo que a fatura fecha: o aniversário da cobrança a até três dias dela. null: fatura avulsa (um crédito, uma troca de plano). */
function cicloDaFatura(emitida: string, inicioDoAberto: string): { n: number; fim: string } | null {
  for (let n = 0; n <= 14; n++) {
    const fim = maisMeses(inicioDoAberto, -n)
    if (Math.abs(Date.parse(fim) - Date.parse(emitida)) <= TRES_DIAS) return { n, fim }
  }
  return null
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

  const { start, end } = a.billing_cycle
  /** Por mês: o que as faturas somam, e o ciclo que uma delas fecha. */
  const doMes = new Map<string, { total: number; ciclo: { n: number; fim: string } | null }>()
  for (const { attributes: f } of lidas) {
    const total = Number(f?.total)
    if (f?.status === 'void') continue
    if (!f?.invoice_date || !Number.isFinite(total)) throw new ErroDoSupabase('O Supabase mudou a resposta das faturas.')
    const mes = mesDeBrasilia(new Date(f.invoice_date))
    const x = doMes.get(mes)
    doMes.set(mes, { total: (x?.total ?? 0) + total, ciclo: x?.ciclo ?? cicloDaFatura(f.invoice_date, start) })
  }

  const porMes: Record<string, MesDoSupabase> = {}
  const fechados = [...doMes].map(async ([mes, f]) => {
    const c = f.ciclo
    if (!c) {
      porMes[mes] = { usd: f.total, origem: 'fatura' }
      return
    }
    const inicio = maisMeses(start, -c.n - 1)
    const v = await semRecusa(async () => {
      const [conta, nosso] = await Promise.all([medir(SERVIDOR, inicio, c.fim), medir(SERVIDOR, inicio, c.fim, projeto)])
      return parteDaFatura(f.total, a.rates.filter(t => !t.effective_to || t.effective_to > c.fim), conta, nosso)
    })
    porMes[mes] = 'usd' in v ? { usd: v.usd, origem: 'fatura' } : v
  })
  await Promise.all(fechados)
  const mes = mesDeBrasilia(new Date(end))
  if (!doMes.get(mes)?.ciclo) {
    const v = await semRecusa(async () => {
      const usos = await Promise.all(medidoresDoCiclo(a, agora).map(async m =>
        [m.medidor, await medir(m.medidor, start, agora.toISOString(), m.daConta ? undefined : projeto)] as const))
      return estimativaDoCiclo(a, Object.fromEntries(usos), agora)
    })
    porMes[mes] = 'usd' in v ? { usd: v.usd + (doMes.get(mes)?.total ?? 0), origem: 'ate-agora', fecha: end } : v
  }
  return { porMes }
}

const configurado = () => !!chave() && !!organizacao()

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
  comErro(unstable_cache(() => lerOuLancar(desde, projeto, new Date()), ['supabase-custos', organizacao(), projeto, desde], { revalidate: 3600 }))
