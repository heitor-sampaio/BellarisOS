import { noFuso, BUSINESS_TZ } from '@/lib/datetime'
import { relogioForaDeBrasilia } from '@/lib/unidades/hora-da-unidade'

/**
 * Resolução do período selecionado nos filtros dos indicadores.
 *
 * Duas regras que antes não valiam e distorciam todos os deltas:
 *  1. A janela é montada no fuso do negócio, não no do servidor.
 *  2. O período anterior tem a MESMA duração já decorrida do atual. Antes o
 *     mês corrente parcial era comparado com o mês anterior inteiro, então
 *     todo "% vs. anterior" nascia negativo no começo do mês.
 */

export type PeriodKey =
  | 'today' | 'week' | '7d' | '15d' | '30d' | 'month' | 'last_month'
  | 'quarter' | 'all' | 'custom'

export type ResolvedPeriod = {
  key:         PeriodKey
  from:        Date
  /** Fim da janela realizada: nunca passa de agora. Use para receita e caixa. */
  to:          Date
  /**
   * Fim natural do período (fim do dia/mês escolhido), mesmo no futuro.
   * Use para métricas de agenda, que precisam enxergar o que já está marcado
   * para os próximos dias — com `to` elas cresciam ao longo do dia sozinhas.
   */
  fullTo:      Date
  prevFrom:    Date
  /** Fim do trecho anterior DECORRIDO (o mesmo tamanho do `to`): para o que conta até agora. */
  prevTo:      Date
  /**
   * Fim do período anterior INTEIRO (o mês anterior todo, ontem todo): para o
   * que vai até o fim do período, como o "A receber" e o "A pagar" pelo
   * vencimento (C46 da F68 — comparavam o período inteiro com o pedaço
   * decorrido do anterior).
   */
  prevFullTo:  Date
  /** Há base de comparação? 'all' não tem período anterior. */
  comparable:  boolean
  label:       string
  granularity: 'hour' | 'day' | 'month'
}

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

const fmtDay = (d: Date, tz: string) => {
  const p = noFuso(tz).parts(d)
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`
}

const PERIOD_KEYS: readonly string[] = [
  'today', 'week', '7d', '15d', '30d', 'month', 'last_month', 'quarter', 'all', 'custom',
]

export function isPeriodKey(v: string | undefined): v is PeriodKey {
  return v !== undefined && PERIOD_KEYS.includes(v)
}

export function resolvePeriod(
  rawPeriod?: string,
  rawFrom?: string,
  rawTo?: string,
  now: Date = new Date(),
  /** O fuso da unidade (F62); sem ele, o de Brasília. */
  tz: string = BUSINESS_TZ,
): ResolvedPeriod {
  const key: PeriodKey = isPeriodKey(rawPeriod) ? rawPeriod : 'month'
  const f = noFuso(tz)
  const startOfDayTZ = f.startOfDay, endOfDayTZ = f.endOfDay
  const startOfMonthTZ = f.startOfMonth, endOfMonthTZ = f.endOfMonth
  const addDaysTZ = f.addDays, addMonthsTZ = f.addMonths
  const partsInTZ = f.parts, weekdayTZ = f.weekday, zonedToUtc = f.zonedToUtc
  const p = partsInTZ(now)

  let from: Date
  let to = now
  let fullTo: Date | null = null
  let label: string
  let granularity: ResolvedPeriod['granularity'] = 'day'

  switch (key) {
    case 'today':
      from   = startOfDayTZ(now)
      fullTo = endOfDayTZ(now)
      granularity = 'hour'
      label = `Hoje, ${p.day} de ${MONTHS[p.month - 1]}`
      break

    case '7d':
    case '15d':
    case '30d': {
      const days = key === '7d' ? 7 : key === '15d' ? 15 : 30
      // "últimos N dias" = hoje + os N-1 dias anteriores; antes eram N+1 dias.
      from  = startOfDayTZ(addDaysTZ(now, -(days - 1)))
      label = `Últimos ${days} dias`
      break
    }

    case 'quarter':
      from  = startOfDayTZ(addDaysTZ(now, -89))
      label = 'Últimos 90 dias'
      break

    case 'week': {
      // Semana começa na segunda-feira.
      const wd = weekdayTZ(now)
      from  = startOfDayTZ(addDaysTZ(now, -((wd + 6) % 7)))
      label = 'Esta semana'
      break
    }

    case 'last_month': {
      const ref = addMonthsTZ(now, -1)
      from  = startOfMonthTZ(ref)
      to    = endOfMonthTZ(ref)
      label = `${MONTHS[partsInTZ(ref).month - 1]!.replace(/^\w/, c => c.toUpperCase())} de ${partsInTZ(ref).year}`
      break
    }

    case 'all':
      from        = zonedToUtc(2000, 1, 1)
      granularity = 'month'
      label       = 'Todo período'
      break

    case 'custom': {
      if (rawFrom && rawTo) {
        // A8 da 54ª (princípio 3): o "até" antes do "de" vale do menor para o
        // maior — invertido, a janela ficava vazia e a tela dizia R$ 0,00.
        const [de, ate] = intervaloEmOrdem(rawFrom, rawTo) as [string, string]
        const [fy, fm, fd] = de.split('-').map(Number)
        const [ty, tm, td] = ate.split('-').map(Number)
        from  = zonedToUtc(fy!, fm!, fd!)
        to    = zonedToUtc(ty!, tm!, td!, 23, 59, 59, 999)
        label = `${fmtDay(from, tz)} – ${fmtDay(to, tz)}`
      } else {
        // D4 da 55ª (PI-01, decisão do Claude, 01/12): sem as duas datas, é o
        // "Este mês" (o rótulo já dizia o mês) e compara como ele.
        from   = startOfMonthTZ(now)
        fullTo = endOfMonthTZ(now)
        label  = `${MONTHS[p.month - 1]!.replace(/^\w/, c => c.toUpperCase())} de ${p.year}`
      }
      break
    }

    case 'month':
    default:
      from   = startOfMonthTZ(now)
      fullTo = endOfMonthTZ(now)
      label  = `${MONTHS[p.month - 1]!.replace(/^\w/, c => c.toUpperCase())} de ${p.year}`
      break
  }

  // Janela anterior de mesma duração decorrida, para o delta ser comparável.
  const elapsed = to.getTime() - from.getTime()
  let prevFrom: Date
  let prevTo:   Date
  let prevFullTo: Date

  if (key === 'last_month') {
    // Período fechado: compara com o mês inteiro anterior a ele.
    const ref = addMonthsTZ(now, -2)
    prevFrom  = startOfMonthTZ(ref)
    prevTo    = endOfMonthTZ(ref)
    prevFullTo = prevTo
  } else if (key === 'month' || (key === 'custom' && !(rawFrom && rawTo))) {
    prevFrom = startOfMonthTZ(addMonthsTZ(now, -1))
    // Mesmo trecho do mês anterior, sem estourar o fim dele.
    prevTo   = new Date(Math.min(prevFrom.getTime() + elapsed, endOfMonthTZ(prevFrom).getTime()))
    prevFullTo = endOfMonthTZ(prevFrom)
  } else if (key === 'week') {
    // O mesmo trecho da semana passada (o Heitor, 17/12, fora da lista:
    // "Corrigir"): da segunda passada até o mesmo dia e hora. Era a janela
    // logo antes desta segunda, do mesmo tamanho (na sexta, de quarta a domingo).
    prevFrom   = startOfDayTZ(addDaysTZ(from, -7))
    prevFullTo = new Date(from.getTime() - 1)
    prevTo     = new Date(Math.min(prevFrom.getTime() + elapsed, prevFullTo.getTime()))
  } else if (key === 'today') {
    const yesterday = addDaysTZ(now, -1)
    prevFrom = startOfDayTZ(yesterday)
    prevTo   = new Date(Math.min(prevFrom.getTime() + elapsed, endOfDayTZ(yesterday).getTime()))
    prevFullTo = endOfDayTZ(yesterday)
  } else if (key === 'custom' && rawFrom && rawTo) {
    // D2 da 54ª (PI-01; Decisão E3, decisão do Claude, 01/12): o mesmo pedaço
    // dos dias de antes, pelo tempo DECORRIDO. O personalizado fecha às 23:59
    // do último dia, mesmo quando ele é hoje (ou depois): medido até o fim, o
    // "01/12 a 01/12" das 02:30 comparava com o 30/11 inteiro, e o atalho
    // "Hoje", na mesma hora, com 30/11 até as 02:30. Encerrado, o decorrido é
    // o período todo, e o anterior são os mesmos dias antes dele, inteiros.
    const dias = Math.round((to.getTime() + 1 - from.getTime()) / 86_400_000)
    prevFrom   = startOfDayTZ(addDaysTZ(from, -dias))
    prevFullTo = new Date(from.getTime() - 1)
    const decorrido = Math.max(0, Math.min(to.getTime(), now.getTime()) - from.getTime())
    prevTo     = new Date(Math.min(prevFrom.getTime() + decorrido, prevFullTo.getTime()))
  } else {
    // A janela móvel: o anterior acaba onde o atual começa.
    prevTo   = new Date(from.getTime() - 1)
    prevFrom = new Date(prevTo.getTime() - elapsed)
    prevFullTo = prevTo
  }

  return {
    key, from, to,
    // Sem fim natural definido: aberto até agora vai até o fim de hoje; o que
    // tem fim escolhido (o personalizado) fecha nele. Era `to > now ? to :
    // hoje`, e o personalizado JÁ ENCERRADO caía no "hoje": a lista de março
    // de 2021 trazia tudo até agora (achado no relatório de vendas, 2026-10-14).
    fullTo: fullTo ?? (to.getTime() === now.getTime() ? endOfDayTZ(now) : to),
    prevFrom, prevTo, prevFullTo, comparable: key !== 'all', label, granularity,
  }
}

/**
 * As datas do personalizado ("AAAA-MM-DD") na ordem: o "até" antes do "de"
 * troca os dois (A8 da 54ª). Puro: os seletores de período e `resolvePeriod`
 * usam o mesmo.
 */
export function intervaloEmOrdem(de?: string, ate?: string): [string | undefined, string | undefined] {
  return de && ate && ate < de ? [ate, de] : [de, ate]
}

/**
 * O período com que a variação compara, curto, para o lado do "vs" (A7 da
 * 54ª; PI-01): "ontem até 02:30", "01/11 a 15/11 até 10:00", "01/10 a 31/10".
 * No relógio do recorte; o dia de outro ano leva o ano. Nulo sem comparação.
 */
export function rotuloDoAnterior(p: ResolvedPeriod, tz: string = BUSINESS_TZ, agora: Date = new Date()): string | null {
  if (!p.comparable) return null
  const f = noFuso(tz)
  const doMinuto = (d: Date) => new Date(Math.round(d.getTime() / 60_000) * 60_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  const hoje = f.parts(agora)
  const ontem = f.dayKey(f.addDays(agora, -1))
  const dia = (d: Date) => {
    if (f.dayKey(d) === ontem) return 'ontem'
    const q = f.parts(d)
    return `${pad(q.day)}/${pad(q.month)}${q.year === hoje.year ? '' : `/${q.year}`}`
  }
  const hora = (d: Date) => { const q = f.parts(d); return `${pad(q.hour)}:${pad(q.minute)}` }

  const inicio = doMinuto(p.prevFrom)
  const fim = p.prevTo
  const comecaNoDia = inicio.getTime() === f.startOfDay(inicio).getTime()
  // O fim às 23:59:59 é o dia inteiro: sem hora.
  const fimDoDia = fim.getTime() >= f.endOfDay(fim).getTime() - 999
  const mesmoDia = f.dayKey(inicio) === f.dayKey(fim)
  const deInicio = comecaNoDia ? dia(inicio) : `${dia(inicio)} ${hora(inicio)}`

  if (fimDoDia) return mesmoDia && comecaNoDia ? dia(inicio) : `${deInicio} a ${dia(fim)}`
  if (mesmoDia) return comecaNoDia ? `${dia(inicio)} até ${hora(doMinuto(fim))}` : `${dia(inicio)} das ${hora(inicio)} às ${hora(doMinuto(fim))}`
  return `${deInicio} a ${dia(fim)} até ${hora(doMinuto(fim))}`
}

/**
 * O rótulo do anterior INTEIRO (PI-05): o "A pagar" do Financeiro compara o
 * período todo com o de antes todo, e não com o pedaço decorrido dos cartões do caixa.
 */
export function rotuloDoAnteriorInteiro(p: ResolvedPeriod, tz: string = BUSINESS_TZ, agora: Date = new Date()): string | null {
  return rotuloDoAnterior({ ...p, prevTo: p.prevFullTo }, tz, agora)
}

/**
 * A janela vai só até agora? No período em curso, sim; no fechado (o mês
 * anterior, o personalizado com as duas datas) a conta vai até o fim dele.
 */
export function contaAteAgora(p: ResolvedPeriod): boolean {
  return p.fullTo.getTime() > p.to.getTime()
}

/**
 * O rótulo do anterior com o relógio do recorte (A1 da 57ª; FU-04): "ontem até
 * 14:45 · Horário de Manaus". O mesmo rótulo curto da `NotaDoFuso`, junto da
 * hora; em Brasília, nada. Sem hora (os dias inteiros), nada a dizer.
 */
export function anteriorComORelogio(rotulo: string | null, fuso: string): string | null {
  if (!rotulo || !/\d{2}:\d{2}/.test(rotulo)) return rotulo
  const relogio = relogioForaDeBrasilia(fuso)
  return relogio ? `${rotulo} · ${relogio}` : rotulo
}

/**
 * Variação percentual entre dois períodos.
 * Retorna null quando não há base (antes isso virava "▲ 100%" inventado).
 */
export function delta(current: number, previous: number): { value: number; up: boolean } | null {
  if (!previous) return null
  const d = ((current - previous) / previous) * 100
  return { value: Math.abs(d), up: d >= 0 }
}

/** Divisão segura: null quando não há denominador, para a UI mostrar "—". */
export function ratio(numerator: number, denominator: number): number | null {
  if (!denominator) return null
  return numerator / denominator
}

/** Percentual seguro (0–100), null sem denominador. */
export function percent(numerator: number, denominator: number): number | null {
  const r = ratio(numerator, denominator)
  return r === null ? null : r * 100
}
