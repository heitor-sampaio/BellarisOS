const NIVEL: Record<string, number> = { TIER_250: 250, TIER_2K: 2_000, TIER_10K: 10_000, TIER_100K: 100_000, TIER_UNLIMITED: -1 }

/** Pessoas a cada 24 horas que a Meta deixa abordar (-1 = sem limite). Nulo: um valor que não conhecemos, e não se chuta. */
export function lerNivel(valor: unknown): number | null {
  if (typeof valor === 'string' && valor in NIVEL) return NIVEL[valor]!
  const n = typeof valor === 'number' ? valor : typeof valor === 'string' && /^\d+$/.test(valor) ? Number(valor) : 0
  return Number.isInteger(n) && n > 0 ? n : null
}
