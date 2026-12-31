import { diaNoFuso, diasEntreDias } from '@estetica-os/nucleo/lib/redes/dias-do-teste'

/** "Em 7 dias" no Início: hoje e os seis dias antes, no calendário de Brasília. */
const DIAS = 7
const naSemana = (quando: string, agora: Date) => diasEntreDias(diaNoFuso(quando), diaNoFuso(agora)) < DIAS

export const acessosRecentes = (acessos: (string | null)[], agora: Date) => acessos.filter(a => a !== null && naSemana(a, agora)).length
export const novasNaSemana = (criadas: string[], agora: Date) => criadas.filter(c => naSemana(c, agora)).length

/** Em centavos. Os custos vêm em dólar; sem eles não há resultado a mostrar. */
export function resultadoDoMes(recebido: number, custosUsd: number | null, cotacao: number): { custos: number | null; resultado: number | null } {
  if (custosUsd === null) return { custos: null, resultado: null }
  const custos = Math.round(custosUsd * cotacao * 100)
  return { custos, resultado: recebido - custos }
}
