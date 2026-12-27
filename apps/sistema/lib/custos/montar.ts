import type { CustosDoSupabase } from './ler-supabase'
import type { SupabaseCalculado } from './servidor-do-supabase'

/**
 * A aba Custos (desenho de 2026-12-26): junta os automáticos e os digitados
 * por mês. O digitado vale sobre o automático; o que falta é "—" com o motivo,
 * nunca zero, e o total diz o que não somou.
 */
export const SERVICOS_FIXOS = ['Supabase', 'OpenAI', 'Railway'] as const
export type Moeda = 'USD' | 'BRL'
export type Origem = 'digitado' | 'fatura' | 'calculado' | 'ate-agora' | 'real' | 'estimado'
export interface Automatico { usd: number; origem: Origem; fecha?: string; lidoEm?: string }
export interface Digitado { id: string; mes: string; servico: string; centavos: number; moeda: Moeda }

export interface EntradaDosCustos {
  /** `AAAA-MM-01`, do mais novo ao mais antigo. */
  meses: string[]
  cotacao: number
  agora: Date
  /** Redes pagantes no fim de cada mês. */
  pagantes: Record<string, number>
  railway: Record<string, Automatico>
  supabase: CustosDoSupabase
  /** O que vale quando a cobrança do Supabase não vem. */
  supabaseCalculado?: SupabaseCalculado
  openai: Record<string, Automatico>
  digitados: Digitado[]
}

export interface LinhaDoCusto {
  servico: string; usd: number | null; origem: Origem | null; motivo: string | null
  fecha: string | null; lidoEm: string | null
  /** A leitura parou: o valor do ciclo aberto tem mais de dois dias. */
  antiga: boolean
  /** Só o digitado: para editar e apagar. */
  id: string | null; centavos: number | null; moeda: Moeda | null
}
export interface MesDeCustos {
  mes: string; linhas: LinhaDoCusto[]
  total: number | null; faltando: string[]
  pagantes: number; porRede: number | null
}

const DOIS_DIAS = 2 * 24 * 60 * 60 * 1000
const chave = (s: string) => s.toLocaleLowerCase('pt-BR')
const VAZIA = { usd: null, origem: null, motivo: null, fecha: null, lidoEm: null, antiga: false, id: null, centavos: null, moeda: null }

export function montarCustos(e: EntradaDosCustos): MesDeCustos[] {
  return e.meses.map(mes => {
    const digitados = e.digitados.filter(d => d.mes === mes).map((d): LinhaDoCusto => ({
      ...VAZIA, servico: nomeDoServico(d.servico) ?? d.servico, origem: 'digitado', id: d.id, centavos: d.centavos, moeda: d.moeda,
      usd: d.moeda === 'USD' ? d.centavos / 100 : d.centavos / 100 / e.cotacao,
    }))
    const automatica = (servico: string): LinhaDoCusto => {
      let a: Automatico | undefined
      let motivo: string | null = null
      if (servico === 'Railway') a = e.railway[mes]
      else if (servico === 'OpenAI') a = e.openai[mes]
      else if (e.supabase && 'erro' in e.supabase) motivo = e.supabase.erro
      else {
        const m = e.supabase?.porMes[mes]
        if (m && 'motivo' in m) motivo = m.motivo
        else a = m
      }
      const calculado = servico === 'Supabase' && !a ? e.supabaseCalculado?.[mes] : undefined
      if (calculado && 'usd' in calculado) a = calculado
      else if (calculado) motivo ??= calculado.motivo
      if (!a) return { ...VAZIA, servico, motivo }
      return {
        ...VAZIA, servico, usd: a.usd, origem: a.origem, fecha: a.fecha ?? null, lidoEm: a.lidoEm ?? null,
        antiga: (a.origem === 'ate-agora' || a.origem === 'calculado') && !!a.lidoEm && e.agora.getTime() - Date.parse(a.lidoEm) > DOIS_DIAS,
      }
    }
    const fixas = SERVICOS_FIXOS.map(s => digitados.find(d => d.servico === s) ?? automatica(s))
    const outras = digitados.filter(d => !(SERVICOS_FIXOS as readonly string[]).includes(d.servico))
      .sort((a, b) => a.servico.localeCompare(b.servico, 'pt-BR'))
    const linhas = [...fixas, ...outras]
    const comValor = linhas.filter(l => l.usd !== null)
    const total = comValor.length ? comValor.reduce((s, l) => s + l.usd!, 0) : null
    const pagantes = e.pagantes[mes] ?? 0
    return {
      mes, linhas, total, pagantes,
      faltando: fixas.filter(l => l.usd === null).map(l => l.servico),
      porRede: total !== null && pagantes > 0 ? total / pagantes : null,
    }
  })
}

const ARTIGO: Record<string, string> = { Supabase: 'o', OpenAI: 'a', Railway: 'a' }

/** "falta a Railway"; null quando o total está completo. */
export function faltaDe(servicos: string[]): string | null {
  if (servicos.length === 0) return null
  const nomes = servicos.map(s => `${ARTIGO[s] ?? 'o'} ${s}`)
  return `${nomes.length === 1 ? 'falta' : 'faltam'} ${new Intl.ListFormat('pt-BR').format(nomes)}`
}

/** O histórico (do mais novo ao mais antigo) sem os meses vazios antes do primeiro custo; o corrente fica sempre. */
export function semOsVaziosDoFim(meses: MesDeCustos[]): MesDeCustos[] {
  return meses.slice(0, Math.max(1, meses.findLastIndex(m => m.total !== null) + 1))
}

/** O nome como fica gravado: o fixo com o nome dele; o livre, aparado. null: curto ou longo demais. */
export function nomeDoServico(texto: string): string | null {
  const limpo = texto.trim().replace(/\s+/g, ' ')
  if (limpo.length < 2 || limpo.length > 60) return null
  return SERVICOS_FIXOS.find(s => chave(s) === chave(limpo)) ?? limpo
}

const TETO_EM_CENTAVOS = 1_000_000_000

/** "1.234,56" e também "10.86", como vem copiado de uma fatura em dólar. */
export function centavosDigitados(texto: string): number | null {
  const t = texto.replace(/US\$|R\$|\s/g, '')
  const n = /^\d+([.]\d{1,2})?$/.test(t) ? Number(t)
    : /^\d+,\d{1,2}$/.test(t) || /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.'))
    : NaN
  const c = Math.round(n * 100)
  return Number.isFinite(c) && c <= TETO_EM_CENTAVOS ? c : null
}
