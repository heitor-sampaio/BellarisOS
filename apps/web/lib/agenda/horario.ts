/**
 * O horário de funcionamento — da UNIDADE e, dentro dele, do PROFISSIONAL
 * (2026-10-21, decisão do Heitor: por unidade, dia e profissional).
 *
 * Até aqui não havia cadastro: os livres eram fixos em 08–20, a grade da
 * agenda em 07–20 e a ocupação contava 8 h por profissional — três contas
 * diferentes, e a agenda e o dashboard davam ocupações diferentes (D11/D12 da
 * simulação de um dia de clínica). Tudo passa por aqui: os livres
 * (`computeAvailableSlots`), a grade e a capacidade da ocupação.
 *
 * Puro (sem banco): roda no servidor e no navegador.
 *
 * Forma: `{ dias: { "0".."6": [{ de: "HH:MM", ate: "HH:MM" }, …] } }`, 0 =
 * domingo. Dia com lista vazia = fechado; a pausa é o intervalo entre dois
 * períodos. Unidade SEM cadastro = o padrão (segunda a sábado, 08–20);
 * profissional sem cadastro = segue a unidade; dia ausente no cadastro do
 * profissional = segue a unidade naquele dia.
 */

/** O fuso de quem não diz o seu (F62): o horário de Brasília. */
const FUSO_DE_BRASILIA = 'America/Sao_Paulo'

export interface Intervalo { de: string; ate: string }
export type DiaDaSemana = 0 | 1 | 2 | 3 | 4 | 5 | 6
/** Chave = o dia da semana ("0" = domingo … "6"); lista vazia = fechado. */
export interface Horario { dias: { [dia: string]: Intervalo[] | undefined } }

const COMERCIAL: Intervalo[] = [{ de: '08:00', ate: '20:00' }]
export const HORARIO_PADRAO: Horario = { dias: { 0: [], 1: COMERCIAL, 2: COMERCIAL, 3: COMERCIAL, 4: COMERCIAL, 5: COMERCIAL, 6: COMERCIAL } }

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$|^24:00$/
/** O fim do dia: gravado 24:00; o campo de hora (que não aceita 24:00) o mostra 23:59. */
export const MEIA_NOITE = '24:00'
export const FIM_NO_CAMPO = '23:59'
const minutos = (h: string) => { const [a, b] = h.split(':').map(Number); return a! * 60 + b! }
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

function doDia(h: Horario, dia: number): Intervalo[] | undefined {
  const d = h.dias as Record<string, Intervalo[] | undefined>
  return d[String(dia)]
}

/** O que veio do navegador (ou do banco), conferido; nulo se não for um horário válido. */
export function normalizarHorario(v: unknown): Horario | null {
  if (!v || typeof v !== 'object') return null
  const dias = (v as { dias?: unknown }).dias
  if (!dias || typeof dias !== 'object') return null
  const saida: Horario = { dias: {} }
  for (const [k, lista] of Object.entries(dias as Record<string, unknown>)) {
    if (!/^[0-6]$/.test(k) || !Array.isArray(lista)) return null
    const ints: Intervalo[] = []
    for (const i of lista) {
      const de = (i as Intervalo | null)?.de, ate = (i as Intervalo | null)?.ate
      if (typeof de !== 'string' || typeof ate !== 'string' || !HORA.test(de) || !HORA.test(ate)) return null
      if (minutos(ate) <= minutos(de)) return null
      // A4 da 29ª (princípios 3 e 7): o campo de hora não aceita "24:00", e quem
      // atende até a meia-noite digita 23:59 — o fim do dia é um formato só, o 24:00
      // (decisão do Claude, 25/11).
      ints.push({ de, ate: ate === FIM_NO_CAMPO ? MEIA_NOITE : ate })
    }
    ints.sort((a, b) => minutos(a.de) - minutos(b.de))
    for (let j = 1; j < ints.length; j++) if (minutos(ints[j]!.de) < minutos(ints[j - 1]!.ate)) return null
    ;(saida.dias as Record<string, Intervalo[]>)[k] = ints
  }
  return saida
}

/**
 * De onde parte o horário PRÓPRIO de quem deixa de seguir a unidade (J-9,
 * 2026-10-30): o horário da unidade do membro — a dona que só tira a quarta
 * não redigita a semana, nem ganha o sábado em que a unidade não abre. O
 * membro da REDE (atende em todas) parte da unidade quando a rede tem uma só;
 * com várias, da UNIÃO dos horários delas (A11 da 6ª simulação, princípio 4:
 * partia do 08–20 com as unidades em 24 h e em 06–22 — um horário que
 * nenhuma tinha). Unidade sem cadastro: o padrão (é o horário dela).
 */
export function horarioDeQuemDeixaDeSeguir(unidades: { id: string; horario?: unknown }[], branchId: string | null): Horario {
  if (!branchId && unidades.length > 1) {
    return uniaoDosHorarios(unidades.map(u => normalizarHorario(u.horario) ?? HORARIO_PADRAO))
  }
  const unidade = branchId ? unidades.find(u => u.id === branchId) : unidades.length === 1 ? unidades[0] : undefined
  return normalizarHorario(unidade?.horario) ?? HORARIO_PADRAO
}

/** Os horários juntos, dia a dia: os períodos que se tocam ou se cruzam viram um só. */
export function uniaoDosHorarios(horarios: Horario[]): Horario {
  const saida: Horario = { dias: {} }
  const dias = new Set(horarios.flatMap(h => Object.keys(h.dias)))
  for (const dia of [...dias].sort()) {
    const todos = horarios.flatMap(h => doDia(h, Number(dia)) ?? [])
      .map(i => [minutos(i.de), minutos(i.ate)] as const).sort((a, b) => a[0] - b[0])
    const juntos: [number, number][] = []
    for (const [de, ate] of todos) {
      const ultimo = juntos[juntos.length - 1]
      if (ultimo && de <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], ate)
      else juntos.push([de, ate])
    }
    ;(saida.dias as Record<string, Intervalo[]>)[dia] = juntos.map(([de, ate]) => ({ de: hhmm(de), ate: hhmm(ate) }))
  }
  return saida
}

/**
 * O campo `horario` de um formulário (editor de horário da unidade e passo da
 * unidade do setup): ausente = não mexe (undefined); vazio = sem cadastro
 * (null); válido = normalizado; inválido = `{ erro }`.
 */
export function lerHorarioDoForm(formData: FormData): Horario | null | undefined | { erro: string } {
  const bruto = formData.get('horario')
  if (typeof bruto !== 'string') return undefined
  if (!bruto.trim()) return null
  let h: Horario | null = null
  try { h = normalizarHorario(JSON.parse(bruto)) } catch { h = null }
  return h ?? { erro: 'Horário inválido: confira se cada período fecha depois de abrir e se não há períodos sobrepostos.' }
}

/**
 * O período que o editor de horário põe ao abrir um dia (marcar o dia, ou o
 * "Escolher o horário" que sai das 24 horas): o da BASE nesse dia — na Equipe,
 * o horário da unidade (A12 da 32ª; princípio 3: abria 08:00–20:00, que a
 * unidade não tinha). A base fechada nesse dia, ou o dia inteiro quando se sai
 * das 24 horas (`semDiaInteiro`): o comercial. Sem base, o padrão. Uma cópia.
 * Decisão do Claude, 26/11. Puro.
 */
export function periodoAoAbrirODia(base: Horario | null | undefined, chave: string, opcoes: { semDiaInteiro?: boolean } = {}): Intervalo[] {
  const doDiaNaBase = (base ?? HORARIO_PADRAO).dias[chave] ?? []
  const inteiro = doDiaNaBase.length === 1 && doDiaNaBase[0]!.de === '00:00' && doDiaNaBase[0]!.ate === MEIA_NOITE
  if (doDiaNaBase.length === 0 || (opcoes.semDiaInteiro && inteiro)) return COMERCIAL.map(i => ({ ...i }))
  return doDiaNaBase.map(i => ({ ...i }))
}

/** Os períodos em que se atende naquele dia da semana: a unidade ∩ o profissional. */
export function intervalosDoDia(unidade: Horario | null, profissional: Horario | null, dia: number): Intervalo[] {
  const daUnidade = doDia(unidade ?? HORARIO_PADRAO, dia) ?? (unidade ? [] : doDia(HORARIO_PADRAO, dia) ?? [])
  const doProf = profissional ? doDia(profissional, dia) : undefined
  if (!doProf) return daUnidade
  const saida: Intervalo[] = []
  for (const u of daUnidade) for (const p of doProf) {
    const de = Math.max(minutos(u.de), minutos(p.de)), ate = Math.min(minutos(u.ate), minutos(p.ate))
    if (ate > de) saida.push({ de: hhmm(de), ate: hhmm(ate) })
  }
  return saida.sort((a, b) => minutos(a.de) - minutos(b.de))
}

/** Os inícios (de `passo` em `passo` minutos) em que `duracao` cabe INTEIRA num período. */
export function slotsDoDia(intervalos: Intervalo[], duracao: number, passo = 30): string[] {
  const saida: string[] = []
  for (const i of intervalos) {
    for (let m = minutos(i.de); m + duracao <= minutos(i.ate); m += passo) saida.push(hhmm(m))
  }
  return saida
}

/** Os períodos em texto, para quem agenda: "10:00–12:00 e 13:00–18:00" (vazio = não atende). */
export function textoDosIntervalos(intervalos: Intervalo[]): string {
  return intervalos.map(i => `${i.de}–${i.ate}`).join(' e ')
}

/**
 * O atendimento [inicio, fim) — em minutos do dia — cabe INTEIRO num período
 * de trabalho? Fora disso é ENCAIXE: a equipe pode marcar (§9.1), a tela
 * avisa (J-30, 2026-10-30).
 */
export function cabeNoHorario(intervalos: Intervalo[], inicioMin: number, fimMin: number): boolean {
  return intervalos.some(i => inicioMin >= minutos(i.de) && fimMin <= minutos(i.ate))
}

/**
 * O aviso do encaixe fora do horário de quem atende (A37 da 24ª, princípio 3):
 * o atendimento que passa da meia-noite num dia de 00:00–24:00 dizia "Fora do
 * horário de atendimento (00:00–24:00)" — o motivo é a virada do dia, e o
 * aviso diz isso.
 *
 * `daUnidade` (A7 da 26ª; §9.1, "o horário de funcionamento é da UNIDADE e,
 * dentro dele, do PROFISSIONAL"): o horário da unidade no dia. Fora dele
 * também, o aviso diz — o das 23:30 dizia só o do profissional (08:00–17:00),
 * sem dizer que a unidade fecha às 22:00.
 */
export function avisoForaDoHorario(nome: string, intervalos: Intervalo[], inicioMin: number, duracaoMin: number, daUnidade?: Intervalo[]): string | null {
  const fim = inicioMin + duracaoMin
  if (cabeNoHorario(intervalos, inicioMin, fim)) return null
  const foraDaUnidade = daUnidade !== undefined && !cabeNoHorario(daUnidade, inicioMin, fim)
  if (daUnidade !== undefined && daUnidade.length === 0) return 'A unidade não abre neste dia. O encaixe é permitido.'
  // A2 da 44ª (princípio 3; decisão do Claude, 28/11): a unidade aberta até 24:00 e o
  // atendimento que passa da meia-noite — o motivo é a virada do dia, não um intervalo
  // ("00:00–24:00") que contém o horário.
  const passaDaMeiaNoite = `o atendimento passa da meia-noite (fim às ${hhmm(fim - 24 * 60)})`
  const daUnidadeSoPelaVirada = foraDaUnidade && fim > 24 * 60 && cabeNoHorario(daUnidade!, inicioMin, 24 * 60)
  if (!intervalos.length) {
    if (daUnidadeSoPelaVirada) return `${nome} não atende neste dia, e ${passaDaMeiaNoite}. O encaixe é permitido.`
    return foraDaUnidade
      ? `${nome} não atende neste dia, e é fora do horário da unidade (${textoDosIntervalos(daUnidade!)}). O encaixe é permitido.`
      : `${nome} não atende neste dia. O encaixe é permitido.`
  }
  if (fim > 24 * 60 && cabeNoHorario(intervalos, inicioMin, 24 * 60)) {
    return `Passa da meia-noite (fim às ${hhmm(fim - 24 * 60)}): o horário de atendimento de ${nome} vai até 24:00. O encaixe é permitido.`
  }
  if (daUnidadeSoPelaVirada) {
    return `Fora do horário de atendimento de ${nome} (${textoDosIntervalos(intervalos)}), e ${passaDaMeiaNoite}. O encaixe é permitido.`
  }
  return foraDaUnidade
    ? `Fora do horário de atendimento de ${nome} (${textoDosIntervalos(intervalos)}) e do horário da unidade (${textoDosIntervalos(daUnidade!)}). O encaixe é permitido.`
    : `Fora do horário de atendimento de ${nome} (${textoDosIntervalos(intervalos)}). O encaixe é permitido.`
}

/**
 * As faixas de [janelaDe, janelaAte) — minutos do dia — FORA dos períodos de
 * trabalho: o que a coluna da profissional sombreia na grade do dia (J-30).
 */
export function forasDoHorario(intervalos: Intervalo[], janelaDe: number, janelaAte: number): { de: number; ate: number }[] {
  const saida: { de: number; ate: number }[] = []
  let cursor = janelaDe
  for (const i of [...intervalos].sort((a, b) => minutos(a.de) - minutos(b.de))) {
    const de = Math.max(janelaDe, minutos(i.de)), ate = Math.min(janelaAte, minutos(i.ate))
    if (ate <= de) continue
    if (de > cursor) saida.push({ de: cursor, ate: de })
    cursor = Math.max(cursor, ate)
  }
  if (cursor < janelaAte) saida.push({ de: cursor, ate: janelaAte })
  return saida
}

export function minutosDoDia(intervalos: Intervalo[]): number {
  return intervalos.reduce((s, i) => s + minutos(i.ate) - minutos(i.de), 0)
}

/** O dia da semana de uma data AAAA-MM-DD (do calendário, sem fuso). */
export function diaDaSemana(data: string): number {
  return new Date(`${data.slice(0, 10)}T12:00:00Z`).getUTCDay()
}

/**
 * O agendamento cai FORA do horário da unidade (o encaixe, §9.1)? Pelo
 * relógio da unidade (F62; sem o fuso, o de Brasília): o dia e os minutos do início, até o fim. A agenda da
 * rede o marca "Encaixe" (A26 da 6ª simulação: o das 03:00 da Casa Forte,
 * fechada de madrugada, ficava sem destaque). O que atravessa a meia-noite
 * conta como fora.
 */
export function foraDoHorarioDaUnidade(unidade: Horario | null, inicioIso: string, duracaoMin: number, fuso = FUSO_DE_BRASILIA): boolean {
  return foraDoHorarioDeQuemAtende(unidade, null, inicioIso, duracaoMin, fuso)
}

/**
 * O atendimento cai FORA do horário de quem atende naquela unidade (a unidade
 * ∩ ela; sem horário próprio, o da unidade; a unidade fechada no dia, fora)? É
 * a mesma conta do aviso do encaixe (`avisoForaDoHorario`, em
 * `avisosDoHorarioCore`: `cabeNoHorario` sobre `intervalosDoDia`), no relógio
 * da unidade. As listas da agenda NÃO oferecem quem está fora (R15, o Heitor,
 * 26/11, na página de perguntas: "Não: quem está fora do horário também some
 * das listas (o encaixe só pelo campo de horário)") — `indisponibilidadeNoHorario`
 * e o repasse da desativação. O que atravessa a meia-noite conta como fora.
 */
export function foraDoHorarioDeQuemAtende(unidade: Horario | null, profissional: Horario | null, inicioIso: string, duracaoMin: number, fuso = FUSO_DE_BRASILIA): boolean {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(inicioIso))
  const v = (t: string) => partes.find(p => p.type === t)?.value ?? '00'
  const data = `${v('year')}-${v('month')}-${v('day')}`
  const inicio = (Number(v('hour')) % 24) * 60 + Number(v('minute'))
  return !cabeNoHorario(intervalosDoDia(unidade, profissional, diaDaSemana(data)), inicio, inicio + Math.max(1, duracaoMin))
}

const NOME_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
/** Segunda primeiro, domingo no fim — a semana de quem agenda. */
const ORDEM_DA_SEMANA = [1, 2, 3, 4, 5, 6, 0]

/**
 * Quando a profissional atende, em texto curto, para quem agenda (J-60): a
 * unidade ∩ ela, dia a dia, com os dias SEGUIDOS de mesmo horário juntos —
 * "Seg a sex, 18:00–22:00", "Sáb, 09:00–13:00". Dia fechado não aparece.
 */
export function resumoDoHorario(unidade: Horario | null, profissional: Horario | null): string[] {
  const texto = (ints: Intervalo[]) => ints.map(i => `${i.de}–${i.ate}`).join(' e ')
  const grupos: { dias: number[]; texto: string }[] = []
  let anterior: string | null = null
  for (const d of ORDEM_DA_SEMANA) {
    const ints = intervalosDoDia(unidade, profissional, d)
    const t = ints.length ? texto(ints) : null
    if (t && t === anterior) grupos[grupos.length - 1]!.dias.push(d)
    else if (t) grupos.push({ dias: [d], texto: t })
    anterior = t
  }
  return grupos.map(g => {
    const primeiro = NOME_CURTO[g.dias[0]!]!
    const ultimo = NOME_CURTO[g.dias[g.dias.length - 1]!]!.toLowerCase()
    const dias = g.dias.length === 1 ? primeiro : g.dias.length === 2 ? `${primeiro} e ${ultimo}` : `${primeiro} a ${ultimo}`
    return `${dias}, ${g.texto}`
  })
}

const diaNoFuso = (d: Date, fuso = FUSO_DE_BRASILIA) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(d)
const proximoDia = (dia: string) => new Date(new Date(`${dia}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10)

/** Um agendamento de OUTRA unidade da profissional: o início (instante) e a duração. */
export interface BlocoOcupado {
  inicio: string; minutos: number
  /** A outra unidade em que ela está (A9 da 13ª: a base da ocupação diz onde). Sem ela, é bloqueio. */
  onde?: string
}

/** Os blocos, recortados por dia do fuso da unidade: `dia → [de, ate)` em minutos do dia, fundidos. */
function ocupadoPorDia(blocos: BlocoOcupado[], fuso = FUSO_DE_BRASILIA): Map<string, [number, number][]> {
  const porDia = new Map<string, [number, number][]>()
  const hora = new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  for (const b of blocos) {
    const inicio = new Date(b.inicio)
    if (Number.isNaN(inicio.getTime()) || !(b.minutos > 0)) continue
    let dia = diaNoFuso(inicio, fuso)
    let de = minutos(hora.format(inicio))
    let resta = b.minutos
    // Passa da meia-noite: o resto cai no dia seguinte.
    for (let guarda = 0; resta > 0 && guarda < 400; guarda++) {
      const ate = Math.min(de + resta, 24 * 60)
      const lista = porDia.get(dia) ?? []
      lista.push([de, ate])
      porDia.set(dia, lista)
      resta -= ate - de
      dia = proximoDia(dia); de = 0
    }
  }
  for (const [dia, lista] of porDia) {
    lista.sort((a, b) => a[0] - b[0])
    const fundidos: [number, number][] = []
    for (const [de, ate] of lista) {
      const ultimo = fundidos[fundidos.length - 1]
      if (ultimo && de <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], ate)
      else fundidos.push([de, ate])
    }
    porDia.set(dia, fundidos)
  }
  return porDia
}

/** Os minutos dos períodos de atendimento que um bloco ocupado cobre. */
function minutosCobertos(intervalos: Intervalo[], ocupados: [number, number][]): number {
  let total = 0
  for (const i of intervalos) for (const [de, ate] of ocupados) {
    total += Math.max(0, Math.min(minutos(i.ate), ate) - Math.max(minutos(i.de), de))
  }
  return total
}

/**
 * A capacidade de atendimento, em minutos, entre duas datas (os dias do
 * calendário de Brasília, inclusivos): a soma, por profissional e por dia, dos
 * minutos em que ele atende na unidade.
 *
 * `ocupadoFora[i]` são os agendamentos do profissional `i` em OUTRAS unidades
 * (o da rede atende em todas — D1): o tempo deles sai da capacidade daqui.
 * Sem isso ela aparecia livre em duas unidades ao mesmo tempo, e somadas as
 * unidades a capacidade dela entrava em dobro (decisão do Heitor, 2026-10-28).
 */
export function capacidadeEmMinutos(
  unidade: Horario | null, profissionais: (Horario | null)[], de: Date, ate: Date,
  ocupadoFora: BlocoOcupado[][] = [],
  /** O fuso da unidade (F62): o dia de cada bloco ocupado é o do relógio dela. */
  fuso = FUSO_DE_BRASILIA,
): number {
  const fora = profissionais.map((_, i) => ocupadoPorDia(ocupadoFora[i] ?? [], fuso))
  const fim = diaNoFuso(ate, fuso)
  let dia = diaNoFuso(de, fuso)
  let total = 0
  for (let guarda = 0; dia <= fim && guarda < 400; guarda++) {
    const semana = diaDaSemana(dia)
    profissionais.forEach((p, i) => {
      const intervalos = intervalosDoDia(unidade, p, semana)
      total += minutosDoDia(intervalos) - minutosCobertos(intervalos, fora[i]!.get(dia) ?? [])
    })
    dia = proximoDia(dia)
  }
  return total
}

/**
 * As horas da grade de UM dia, pelos intervalos dele (a "Minha agenda" —
 * "Reforça", item 8 da 5ª simulação: unidade ∩ ela). Nulo = não atende.
 */
export function janelaDoDia(intervalos: Intervalo[]): { inicio: number; fim: number } | null {
  if (!intervalos.length) return null
  const de = Math.min(...intervalos.map(i => minutos(i.de)))
  const ate = Math.max(...intervalos.map(i => minutos(i.ate)))
  return ate > de ? { inicio: Math.floor(de / 60), fim: Math.ceil(ate / 60) } : null
}

/**
 * As horas da grade da agenda: da primeira abertura ao último fechamento.
 * Com `dia` (0 = domingo), a grade do DIA (AG-03; D12 da 42ª: a unidade 24 h
 * na semana e até 09:30 no sábado abria o sábado de 00:00 a 24:00): o horário
 * de cada unidade naquele dia, do mais cedo ao mais tarde. No dia fechado em
 * todas, a janela da semana (decisão do Claude, 28/11: o encaixe tem onde cair).
 * Sem `dia`, a semana inteira.
 */
export function janelaDaGrade(horarios: (Horario | null)[], dia?: number): { inicio: number; fim: number } {
  const lista = horarios.length ? horarios : [null]
  const conta = (dias: number[]) => {
    let inicio = 24 * 60, fim = 0
    for (const h of lista) for (const d of dias) {
      for (const i of intervalosDoDia(h, null, d)) { inicio = Math.min(inicio, minutos(i.de)); fim = Math.max(fim, minutos(i.ate)) }
    }
    return fim > inicio ? { inicio: Math.floor(inicio / 60), fim: Math.ceil(fim / 60) } : null
  }
  return (dia !== undefined ? conta([dia]) : null) ?? conta([0, 1, 2, 3, 4, 5, 6]) ?? { inicio: 8, fim: 20 }
}

/**
 * A ocupação em percentual inteiro (até 100): minutos agendados ÷ a capacidade
 * do horário. Nulo sem capacidade (sem profissional, ou tudo fechado) — a tela
 * mostra "—" em vez de 0%. A definição é a de lib/metrics (`occupancyPct`),
 * que chama esta; mora aqui para a agenda (no navegador) usar a mesma conta.
 */
export function ocupacaoEmPct(
  minutosAgendados: number, unidade: Horario | null, profissionais: (Horario | null)[], de: Date, ate: Date,
  ocupadoFora: BlocoOcupado[][] = [],
  fuso = FUSO_DE_BRASILIA,
): number | null {
  if (!profissionais.length) return null
  const capacidade = capacidadeEmMinutos(unidade, profissionais, de, ate, ocupadoFora, fuso)
  if (!capacidade) return null
  return Math.min(Math.round((minutosAgendados / capacidade) * 100), 100)
}

/**
 * O domingo está fechado no horário do formulário (o JSON do campo oculto do
 * `EditorDeHorario`; nulo = o padrão, que fecha o domingo)? É o que decide o
 * aviso "O domingo vem fechado" do /setup (A24 da 18ª simulação; princípio 3):
 * com "Aberta 24 horas" ligado ele seguia lá, com o domingo já aberto.
 */
export function domingoFechadoNoHorario(json: string | null): boolean {
  if (!json) return true
  try {
    const h = JSON.parse(json) as { dias?: Record<string, unknown[] | undefined> }
    return !(h?.dias?.['0']?.length)
  } catch {
    return true
  }
}
