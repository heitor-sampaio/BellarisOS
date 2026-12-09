/**
 * "há 39 min", "há 2h", "há 2d" ou "agora" (A1 da 78ª simulação; princípio 3): o cartão dos
 * planos propostos dizia "agora" para tudo abaixo de uma hora.
 */
export function haQuantoTempo(dataIso: string, agora: number = Date.now()): string {
  const min = Math.floor((agora - new Date(dataIso).getTime()) / 60_000)
  const h = Math.floor(min / 60)
  const d = Math.floor(h / 24)
  if (d > 0) return `há ${d}d`
  if (h > 0) return `há ${h}h`
  if (min > 0) return `há ${min} min`
  return 'agora'
}
