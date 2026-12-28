/** Os avisos da Meta sobre a CONTA, sem o número: só dizem que é hora de ler de novo. */
const CAMPOS = new Set(['account_update', 'account_review_update', 'phone_number_quality_update', 'business_capability_update'])

/** As contas (WABA) de que a entrega fala, sem repetir. */
export function contasAvisadas(corpo: unknown): string[] {
  const entradas = (corpo as { entry?: unknown } | null)?.entry
  if (!Array.isArray(entradas)) return []
  return [...new Set(entradas.flatMap((e: { id?: unknown; changes?: unknown } | null) =>
    typeof e?.id === 'string' && Array.isArray(e.changes) && e.changes.some((c: { field?: unknown } | null) => CAMPOS.has(String(c?.field))) ? [e.id] : []))]
}
