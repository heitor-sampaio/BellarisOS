import { mesDeBrasilia } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'

/**
 * O custo da Railway (desenho de 2026-12-26). O consumo chega do serviço
 * Custos Cron (`scripts/custos-railway.mjs`), o único com a chave: ela também
 * altera e apaga serviços, e não entra em app nenhum.
 *
 * - Ciclo aberto: o consumo do projeto BellarisOS pela tabela de preços.
 * - Ciclo fechado: a fatura da CONTA (que tem outro projeto) rateada pela parte
 *   do BellarisOS no consumo. A mensalidade não soma: já vem descontada em
 *   consumo incluído.
 */

/** A tabela do CLI oficial (railwayapp/cli, src/commands/usage.rs), conferida em 2026-12-26: o mês tem 43.200 minutos. */
const MINUTOS_NO_MES = 43_200
const PRECOS: Record<string, number> = {
  MEMORY_USAGE_GB: 10 / MINUTOS_NO_MES,
  CPU_USAGE:       20 / MINUTOS_NO_MES,
  NETWORK_TX_GB:   0.05,
  DISK_USAGE_GB:   0.15 / MINUTOS_NO_MES,
  BACKUP_USAGE_GB: 0.15 / MINUTOS_NO_MES,
}
const MENSALIDADE_USD = 5
/** Fatura mais longe que isto do consumo calculado traz outra coisa (ou outra unidade): não serve para ratear. */
const TOLERANCIA = 0.25

export type Medidas = Record<string, number>
export interface CicloDaRailway {
  inicio: string; fim: string; fechado: boolean
  projeto: Medidas; conta: Medidas
  faturaCentavos: number | null
}
export interface ValorDoCiclo { usd: number; origem: 'fatura' | 'calculado' | 'ate-agora' }

/** Medida que a tabela não conhece: sem valor (null), nunca um pedaço da conta. */
export function valorDoConsumo(m: Medidas): number | null {
  let soma = 0
  for (const [medida, quantidade] of Object.entries(m)) {
    const preco = PRECOS[medida]
    if (preco === undefined) return null
    soma += quantidade * preco
  }
  return soma
}

export function valorDoCiclo(c: CicloDaRailway): ValorDoCiclo | null {
  const projeto = valorDoConsumo(c.projeto)
  const conta = valorDoConsumo(c.conta)
  if (projeto === null || conta === null) return null
  if (!c.fechado) return { usd: projeto, origem: 'ate-agora' }
  if (c.faturaCentavos !== null && conta > 0) {
    const fatura = c.faturaCentavos / 100
    const esperado = Math.max(MENSALIDADE_USD, conta)
    if (Math.abs(fatura - esperado) / esperado <= TOLERANCIA) return { usd: fatura * projeto / conta, origem: 'fatura' }
  }
  return { usd: projeto, origem: 'calculado' }
}

/** O mês do custo (`AAAA-MM-01`) é o do dia em que o ciclo fecha, em Brasília. */
export const mesDoCiclo = (fim: string): string => mesDeBrasilia(new Date(fim))

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
function medidas(v: unknown): Medidas | null {
  if (!objeto(v)) return null
  for (const [k, q] of Object.entries(v)) {
    if (PRECOS[k] === undefined || typeof q !== 'number' || !Number.isFinite(q) || q < 0) return null
  }
  return v as Medidas
}
const data = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))

/** O corpo que o serviço manda, conferido; null se algo não fecha (a leitura ruim não apaga a boa). */
export function conferirCiclos(corpo: unknown): CicloDaRailway[] | null {
  if (!objeto(corpo) || !Array.isArray(corpo.ciclos) || corpo.ciclos.length === 0 || corpo.ciclos.length > 12) return null
  const ciclos: CicloDaRailway[] = []
  for (const c of corpo.ciclos as unknown[]) {
    if (!objeto(c) || !data(c.inicio) || !data(c.fim) || Date.parse(c.fim) <= Date.parse(c.inicio) || typeof c.fechado !== 'boolean') return null
    const projeto = medidas(c.projeto)
    const conta = medidas(c.conta)
    // O projeto sem consumo nenhum é leitura errada (o id trocado): gravaria zero no lugar do valor bom.
    if (!projeto || !conta || !Object.values(projeto).some(q => q > 0)) return null
    if (Object.entries(projeto).some(([k, q]) => q > (conta[k] ?? 0) + 1e-6)) return null
    const f = c.faturaCentavos
    if (f !== null && !(typeof f === 'number' && Number.isInteger(f) && f >= 0)) return null
    ciclos.push({ inicio: c.inicio, fim: c.fim, fechado: c.fechado, projeto, conta, faturaCentavos: f as number | null })
  }
  return ciclos
}
