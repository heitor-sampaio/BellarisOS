import { mesDeBrasilia } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'

/**
 * O Supabase CALCULADO, enquanto a API de cobrança dele responde "not
 * available yet" (26/12/2026): mensalidade + horas do nosso servidor − crédito
 * de servidor. O tamanho vem do limite de conexões que o próprio banco informa
 * (`platform_custos_servidor`, uma leitura por dia). A fatura vale sobre isto.
 *
 * Trocou de plano, de preço ou desligou o limite de gastos? Estes números mudam
 * aqui (supabase.com/docs/guides/platform/compute-and-disk).
 */
const MENSALIDADE = 25
const CREDITO_DE_SERVIDOR = 10
/** O dia do mês (UTC) em que o ciclo da organização recomeça. */
const DIA_DO_CICLO = 10
/** US$ por hora pelo limite de conexões. De 12XL em diante o limite se repete, e não dá para saber qual é. */
const POR_HORA: Record<number, number> = { 60: 0.01344, 90: 0.0206, 120: 0.0822, 160: 0.1517, 240: 0.2877, 380: 0.562, 480: 1.32, 490: 2.562 }

export interface LeituraDoServidor { dia: string; conexoes: number; lidoEm: string }
export type SupabaseCalculado = Record<string, { usd: number; origem: 'calculado'; fecha?: string; lidoEm?: string } | { motivo: string }>

const HORA = 60 * 60 * 1000
const DIA = 24 * HORA

export function custoPeloServidor(leituras: LeituraDoServidor[], agora: Date): SupabaseCalculado {
  const lidas = [...leituras].sort((a, b) => a.dia.localeCompare(b.dia))
  const primeira = lidas[0]
  if (!primeira) return {}
  const porMes: SupabaseCalculado = {}
  const p = new Date(`${primeira.dia}T00:00:00Z`)
  let inicio = Date.UTC(p.getUTCFullYear(), p.getUTCMonth() - (p.getUTCDate() < DIA_DO_CICLO ? 1 : 0), DIA_DO_CICLO)
  while (inicio < agora.getTime()) {
    const i = new Date(inicio)
    const fim = Date.UTC(i.getUTCFullYear(), i.getUTCMonth() + 1, DIA_DO_CICLO)
    const aberto = fim > agora.getTime()
    const servidor = Date.parse(`${primeira.dia}T00:00:00Z`) > inicio
      ? 'O tamanho do servidor não foi lido no ciclo inteiro.'
      : valorDoServidor(lidas, inicio, Math.min(fim, agora.getTime()))
    porMes[mesDeBrasilia(new Date(fim))] = typeof servidor === 'string' ? { motivo: servidor } : {
      usd: MENSALIDADE + Math.max(0, servidor - CREDITO_DE_SERVIDOR), origem: 'calculado',
      ...(aberto ? { fecha: new Date(fim).toISOString(), lidoEm: lidas.at(-1)!.lidoEm } : {}),
    }
    inicio = fim
  }
  return porMes
}

/** As horas de cada dia pelo tamanho dele; o dia sem leitura vale o anterior. Texto: o motivo de não ter valor. */
function valorDoServidor(lidas: LeituraDoServidor[], inicio: number, fim: number): number | string {
  let usd = 0
  for (let d = inicio; d < fim; d += DIA) {
    const dia = new Date(d).toISOString().slice(0, 10)
    const { conexoes } = lidas.findLast(l => l.dia <= dia)!
    const preco = POR_HORA[conexoes]
    if (preco === undefined) return `Não reconheço o tamanho do servidor do Supabase (${conexoes} conexões).`
    // A hora começada é cobrada inteira.
    usd += Math.ceil(Math.min(DIA, fim - d) / HORA) * preco
  }
  return usd
}
