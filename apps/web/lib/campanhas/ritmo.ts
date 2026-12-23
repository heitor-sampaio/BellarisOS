import { addDaysTZ, dayKeyTZ, horaNoFuso, instanteNoFuso } from '@/lib/datetime'

/**
 * O ritmo da campanha por WhatsApp (o Heitor, 23/12: "vamos permitir a
 * configuracao de um ritmo fixo, ou, variavel randomico"). Puro.
 */

/** Segundos até o próximo envio, sorteados na hora, com os dois extremos. */
export function sortearIntervalo(min: number, max: number, sorte: () => number = Math.random): number {
  return Math.min(max, min + Math.floor(sorte() * (max - min + 1)))
}

/** Nulo = pode enviar agora; senão, quando o horário abre. O fim não entra. */
export function proximaAbertura(agora: Date, inicio: string, fim: string, fuso: string): Date | null {
  const hora = horaNoFuso(agora, fuso)
  if (hora >= inicio && hora < fim) return null
  const dia = hora < inicio ? agora : addDaysTZ(agora, 1, fuso)
  return instanteNoFuso(dayKeyTZ(dia, fuso), inicio, fuso)
}

export interface DadosDaPrevisao {
  faltam: number
  intervaloMin: number; intervaloMax: number
  horaInicio: string; horaFim: string
  maxPorDia: number | null
  /** Pessoas a cada 24 horas que a Meta deixa; nulo = não se aplica. */
  limiteEm24h: number | null
  /** As que o número já mandou hoje por campanha. */
  enviadasHoje: number
  agora: Date
  fuso: string
}

/** Quando a última sai, pelo ritmo médio, dia a dia. */
export function preverTermino(e: DadosDaPrevisao): Date {
  if (e.faltam <= 0) return e.agora
  const passo = ((e.intervaloMin + e.intervaloMax) / 2) * 1000
  const teto = Math.min(e.maxPorDia ?? Infinity, e.limiteEm24h ?? Infinity)
  let faltam = e.faltam
  let hojeJa = e.enviadasHoje
  let inicio = proximaAbertura(e.agora, e.horaInicio, e.horaFim, e.fuso) ?? e.agora
  if (dayKeyTZ(inicio, e.fuso) !== dayKeyTZ(e.agora, e.fuso)) hojeJa = 0
  // Cada volta é um dia, e cada dia leva ao menos uma: termina.
  for (;;) {
    const fecha = instanteNoFuso(dayKeyTZ(inicio, e.fuso), e.horaFim, e.fuso)
    const noTempo = Math.max(1, Math.ceil((fecha.getTime() - inicio.getTime()) / passo))
    const cabem = Math.max(0, Math.min(noTempo, teto - hojeJa))
    if (faltam <= cabem) return new Date(inicio.getTime() + (faltam - 1) * passo)
    faltam -= cabem
    hojeJa = 0
    inicio = instanteNoFuso(dayKeyTZ(addDaysTZ(inicio, 1, e.fuso), e.fuso), e.horaInicio, e.fuso)
  }
}
