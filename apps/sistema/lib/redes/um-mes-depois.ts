/**
 * Um mês depois de um dia (AAAA-MM-DD), como o `date + interval '1 month'` do
 * Postgres que o banco usa no ciclo pago (private.ciclo_pago): o dia que não
 * existe no mês seguinte vira o último dele (31/01 vira 28/02).
 */
export function umMesDepois(dia: string): string {
  const [a, m, d] = dia.split('-').map(Number) as [number, number, number]
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(a, m, Math.min(d, ultimo))).toISOString().slice(0, 10)
}
