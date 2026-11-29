import { dayKeyTZ } from '@/lib/datetime'
import { diaDeClienteDesde, type DesdeDaCliente } from '@/lib/clientes/cliente-desde'

/**
 * Os "clientes novos" do Copilot pela regra do dashboard (sobra da F49, 10ª
 * simulação, 2026-11-10; `indicadores.md`, decisão 1 (c) da 8ª):
 * `coalesce(cliente_desde, created_at)` — a importada com "cliente desde" de
 * 2021, cadastrada hoje, não é nova. Era o `created_at` puro. E a "Última
 * visita" de antes do sistema, quando é mais antiga (o Heitor, 28/11: "Cliente
 * de antes: o painel também não a conta como nova (a lista já faz assim)"):
 * `least(coalesce(cliente_desde, created_at), ultima_visita_antes)`, a régua
 * do painel, da lista (`ehNovaNaLista`) e do "Reativar clientes".
 *
 * O PostgREST não filtra por `coalesce` nem por `least`: a ficha SEM "cliente
 * desde" vale pelo cadastro, e a COM ela, pelo dia dela (um DIA, sem hora — o
 * do início, no fuso da unidade: F62b; sem fuso, o de Brasília); nas duas, a
 * visita de antes, se houver, não pode ser de antes do início.
 */
export function filtroDosClientesNovos(desde: Date, fuso?: string): string {
  const dia = dayKeyTZ(desde, fuso)
  const semVisitaAntiga = `or(ultima_visita_antes.is.null,ultima_visita_antes.gte.${dia})`
  return `and(cliente_desde.is.null,created_at.gte.${desde.toISOString()},${semVisitaAntiga}),and(cliente_desde.gte.${dia},${semVisitaAntiga})`
}

/** A mesma regra, numa linha (o espelho do filtro). */
export function ehClienteNova(c: DesdeDaCliente & { ultimaVisitaAntes?: string | null }, desde: Date, fuso?: string): boolean {
  const antes = c.ultimaVisitaAntes?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null
  if (antes && antes < dayKeyTZ(desde, fuso)) return false
  if (c.clienteDesde) return (diaDeClienteDesde(c, fuso) ?? '') >= dayKeyTZ(desde, fuso)
  return !!c.createdAt && new Date(c.createdAt).getTime() >= desde.getTime()
}
