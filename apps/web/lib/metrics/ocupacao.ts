import { ocupacaoEmPct, capacidadeEmMinutos, type Horario, type BlocoOcupado } from '@/lib/agenda/horario'
import { startOfDayTZ, endOfDayTZ } from '@/lib/datetime'

/**
 * A ocupação de UM dia de uma agenda já carregada na tela (a "Minha agenda"
 * da profissional) — a MESMA conta da agenda da unidade e do dashboard
 * (§13.1, `ocupacaoEmPct`): os minutos agendados no dia de Brasília, sem
 * cancelados nem faltas (os concluídos contam), ÷ a capacidade do horário —
 * unidade ∩ profissional, menos o que ela tem agendado em outra unidade.
 *
 * A "Minha agenda" dividia por um dia FIXO de 8 h, na tela: a Camila, que
 * atende das 18:00 às 23:30, via 32% em vez de 47% (D11 da simulação de
 * 2026-10-29). Puro, sem servidor: roda no navegador.
 */
export function ocupacaoDoDia(
  eventos: AgendamentoQueOcupa[],
  horarios: { unidade: Horario | null; profissional: Horario | null; ocupadoFora?: BlocoOcupado[] },
  dia: Date,
  /** O fuso da unidade (F62); sem ele, o de Brasília. */
  fuso?: string,
): number | null {
  const de = startOfDayTZ(dia, fuso), ate = endOfDayTZ(dia, fuso)
  // Todos são dela: a sobreposição conta uma vez, e o de fora (ou o bloqueio)
  // que cai sobre um deles não sai da capacidade (o Heitor, 17/12, fora da lista).
  const dela = eventos.map(e => ({ ...e, profissionalId: e.profissionalId ?? 'ela' }))
  const minutos = minutosAgendadosNoPeriodo(dela, de, ate)
  return ocupacaoEmPct(minutos, horarios.unidade, [horarios.profissional], de, ate,
    [foraSemOQueOcupaAqui(horarios.ocupadoFora ?? [], dela)], fuso)
}

/** Um agendamento como as agendas o têm: o início, a duração, a situação e a conclusão. */
export interface AgendamentoQueOcupa {
  start: string; durationMin: number; status: string; completedAt?: string | null
  /** Quem atende: os da MESMA pessoa que se sobrepõem contam a sobreposição uma vez (o Heitor, 17/12, fora da lista). */
  profissionalId?: string | null
}

/**
 * Os minutos que UM agendamento ocupa dentro do período [de, ate] (`ate` é o
 * último instante, como o de `endOfDayTZ`). O procedimento não tem duração
 * máxima (25/11): o que atravessa a meia-noite, ou dura dias, ocupa cada dia
 * um pedaço — o MESMO trecho que as agendas desenham
 * (`trechoDoAgendamentoNoDia`). A ocupação somava a duração inteira no dia do
 * início: o de 30 h dava mais de 100% num dia e 0% no seguinte (princípio 3).
 * Só o RECORTE pelo dia é novo; a definição não muda (§13.1): conta a duração
 * MARCADA, o concluído inclusive (também o concluído adiantado), e o cancelado
 * e a falta não ocupam nada.
 */
export function minutosNoPeriodo(a: AgendamentoQueOcupa, de: Date, ate: Date): number {
  if (a.status === 'CANCELLED' || a.status === 'NO_SHOW') return 0
  const ini = new Date(a.start).getTime()
  if (Number.isNaN(ini)) return 0
  const fim = ini + (a.durationMin || 0) * 60_000
  const dentro = Math.min(fim, ate.getTime() + 1) - Math.max(ini, de.getTime())
  return dentro > 0 ? dentro / 60_000 : 0
}

/** O trecho [início, fim) em ms que o agendamento ocupa no período; nulo se nada (o cancelado e a falta, nada). */
function trechoNoPeriodo(a: AgendamentoQueOcupa, de: Date, ate: Date): [number, number] | null {
  if (a.status === 'CANCELLED' || a.status === 'NO_SHOW') return null
  const ini = new Date(a.start).getTime()
  if (Number.isNaN(ini)) return null
  const fimDele = ini + (a.durationMin || 0) * 60_000
  const comeco = Math.max(ini, de.getTime()), fim = Math.min(fimDele, ate.getTime() + 1)
  return fim > comeco ? [comeco, fim] : null
}

/** Os trechos fundidos: o que se sobrepõe vira um só. */
function fundir(trechos: [number, number][]): [number, number][] {
  const ordem = [...trechos].sort((a, b) => a[0] - b[0])
  const saida: [number, number][] = []
  for (const [i, f] of ordem) {
    const ultimo = saida[saida.length - 1]
    if (ultimo && i <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], f)
    else saida.push([i, f])
  }
  return saida
}

/**
 * Os minutos agendados no período (a parte de cima da ocupação), sem
 * cancelados nem faltas. Da MESMA pessoa, o tempo ocupado: os que se
 * sobrepõem contam a sobreposição uma vez (o Heitor, 17/12, fora da lista:
 * "Corrigir"; dois atendimentos dela às 10:00 somavam 2 h numa hora). Sem
 * quem atende, cada um conta o seu trecho.
 */
export function minutosAgendadosNoPeriodo(eventos: readonly AgendamentoQueOcupa[], de: Date, ate: Date): number {
  const porPessoa = new Map<string, [number, number][]>()
  let soltos = 0
  for (const e of eventos) {
    if (!e.profissionalId) { soltos += minutosNoPeriodo(e, de, ate); continue }
    const t = trechoNoPeriodo(e, de, ate)
    if (t) porPessoa.set(e.profissionalId, [...(porPessoa.get(e.profissionalId) ?? []), t])
  }
  let ms = 0
  for (const trechos of porPessoa.values()) for (const [i, f] of fundir(trechos)) ms += f - i
  return soltos + ms / 60_000
}

/**
 * O "ocupado fora" de UMA pessoa (o que ela tem em outra unidade, o tempo
 * bloqueado) sem o que ela já tem agendado AQUI no mesmo horário (o Heitor,
 * 17/12, fora da lista: "Corrigir"). A hora ocupada aqui já conta nos minutos
 * agendados; tirá-la também da capacidade a contava duas vezes — com um
 * atendimento dela em cada unidade às 10:00, as duas somavam a hora em cima e
 * a tiravam embaixo. `aqui` são os agendamentos DELA nesta unidade; o
 * cancelado e a falta não protegem nada. O bloco que não cruza nenhum segue
 * igual; o que cruza vira os pedaços de fora.
 */
export function foraSemOQueOcupaAqui<B extends BlocoOcupado>(blocos: readonly B[], aqui: readonly AgendamentoQueOcupa[]): B[] {
  const ocupados = fundir(aqui.map(a => trechoNoPeriodo(a, new Date(-8.64e15), new Date(8.64e15 - 1))).filter((t): t is [number, number] => t !== null))
  if (!ocupados.length) return [...blocos]
  const saida: B[] = []
  for (const b of blocos) {
    const ini = new Date(b.inicio).getTime()
    if (Number.isNaN(ini) || !(b.minutos > 0)) { saida.push(b); continue }
    const fim = ini + b.minutos * 60_000
    if (!ocupados.some(([i, f]) => i < fim && f > ini)) { saida.push(b); continue }
    let cursor = ini
    for (const [i, f] of ocupados) {
      if (f <= cursor || i >= fim) continue
      if (i > cursor) saida.push({ ...b, inicio: new Date(cursor).toISOString(), minutos: (i - cursor) / 60_000 })
      cursor = Math.max(cursor, f)
      if (cursor >= fim) break
    }
    if (cursor < fim) saida.push({ ...b, inicio: new Date(cursor).toISOString(), minutos: (fim - cursor) / 60_000 })
  }
  return saida
}

/**
 * A base da ocupação, em palavras (A53 da 9ª simulação, 2026-11-07: "13%" sem
 * a conta, e a Carolina não conseguiu prová-la): "340 min agendados de 2.720
 * min abertos (o horário de 4 profissionais que atendem)". Os números já vêm
 * contados (a capacidade é a de `capacidadeEmMinutos`); aqui é só o texto.
 */
export function baseDaOcupacao(n: { agendados: number; abertos: number; profissionais: number; descontos?: DescontoDaOcupacao[] }): string {
  const min = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} min`
  const quem = n.profissionais === 1 ? '1 profissional que atende' : `${n.profissionais} profissionais que atendem`
  // A9 da 13ª (princípio 3): o que saiu da capacidade, dito — "menos 140 min
  // de Patrícia atendendo em Água Verde". Sem isso, os minutos abertos não fechavam com
  // o horário que a tela mostra.
  const partes = (n.descontos ?? []).filter(d => d.minutos > 0)
    // A13 da 16ª: "de" (sem gênero) e "atendendo em" (a unidade fora do alcance vem como "outra unidade").
    .map(d => d.onde ? `${min(d.minutos)} de ${d.quem} atendendo em ${d.onde}` : `${min(d.minutos)} bloqueados de ${d.quem}`)
  const menos = partes.length
    ? `, menos ${partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`}`
    : ''
  return `${min(n.agendados)} agendados de ${min(n.abertos)} abertos (o horário de ${quem}${menos})`
}

/** Um desconto da capacidade: quanto, de quem, e onde (nulo = bloqueio). */
export interface DescontoDaOcupacao { minutos: number; quem: string; onde: string | null }

/**
 * O que saiu da capacidade de cada profissional, por outra unidade e pelo
 * bloqueio (A9 da 13ª). A MESMA conta de `capacidadeEmMinutos`, acumulada um
 * grupo de cada vez: o bloqueio que cai sobre o da outra unidade não sai duas
 * vezes, e a soma dos descontos é exatamente o que a capacidade perdeu.
 */
export function descontosDaOcupacao(
  unidade: Horario | null,
  profissionais: { nome: string; horario: Horario | null; blocos: BlocoOcupado[] }[],
  de: Date, ate: Date,
  /** O fuso da unidade (F62). */
  fuso?: string,
): DescontoDaOcupacao[] {
  const saida: DescontoDaOcupacao[] = []
  for (const p of profissionais) {
    if (!p.blocos.length) continue
    // A outra unidade primeiro (na ordem em que aparecem), o bloqueio por último.
    const grupos = new Map<string, BlocoOcupado[]>()
    for (const b of p.blocos) grupos.set(b.onde ?? '', [...(grupos.get(b.onde ?? '') ?? []), b])
    const ordem = [...grupos.keys()].sort((a, b) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0))
    let antes = capacidadeEmMinutos(unidade, [p.horario], de, ate, [[]], fuso)
    const acumulados: BlocoOcupado[] = []
    for (const onde of ordem) {
      acumulados.push(...grupos.get(onde)!)
      const depois = capacidadeEmMinutos(unidade, [p.horario], de, ate, [acumulados], fuso)
      if (antes - depois > 0) saida.push({ minutos: antes - depois, quem: p.nome, onde: onde || null })
      antes = depois
    }
  }
  return saida
}

/**
 * O texto da ocupação (D5 da 50ª; DI-06, OC-04; princípio 4): sem capacidade
 * (`ocupacaoEmPct` nulo — ninguém atende no período), "—"; nunca "0%", que diz
 * que o dia foi vazio (a Minha agenda já dizia "—"). A agenda da unidade escreve por aqui.
 */
export function textoDaOcupacao(pct: number | null): string {
  return pct === null ? '—' : `${pct}%`
}
