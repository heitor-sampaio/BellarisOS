/**
 * As barras do gráfico do financeiro da unidade (receita × despesa no
 * período). Os VALORES vêm de `metrics_series` (lib/metrics, a regra de
 * metrics_core: pago, eixo em paid_at, estorno fora dos dois lados); aqui só
 * se posiciona cada um no seu intervalo e se completam os vazios com zero.
 * Até 2026-10-21 a tela somava a lista de lançamentos (§13.1) — sem tirar o
 * estorno e com o fuso do navegador.
 *
 * Puro: roda no navegador.
 */

export interface BarDatum { label: string; income: number; expense: number }
/** `fuso`: o fuso em que o banco montou a fatia (D1 da 54ª); sem ele, o da tela. */
export interface PontoDaSerie { bucket: string; revenue: number; expenses: number; fuso?: string }

/** Sem o fuso da unidade (F62), o de Brasília. */
const FUSO_PADRAO = 'America/Sao_Paulo'
const rotuloDoDia = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`

/** A granularidade que a série pede para cada período. */
export function granularidadeDoPeriodo(period: string): 'hour' | 'week' | 'day' {
  return period === 'today' ? 'hour' : period === 'quarter' ? 'week' : 'day'
}

export function montarBarras(serie: PontoDaSerie[], period: string, inicioISO: string, agora: Date = new Date(), fuso: string = FUSO_PADRAO): BarDatum[] {
  const gran = granularidadeDoPeriodo(period)
  // No relógio da unidade (F62). Cada fatia, no fuso em que o banco a montou
  // (D1 da 54ª: o do recorte da consulta); o eixo, no da tela.
  const diaDe  = (d: Date, tz: string = fuso) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d)
  const horaDe = (d: Date, tz: string = fuso) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(d)) % 24

  if (gran === 'hour') {
    const horas: BarDatum[] = Array.from({ length: 24 }, (_, h) => ({ label: `${h}h`, income: 0, expense: 0 }))
    for (const p of serie) {
      const h = horaDe(new Date(p.bucket), p.fuso ?? fuso)
      horas[h] = { label: `${h}h`, income: p.revenue, expense: p.expenses }
    }
    return horas
  }

  if (gran === 'week') {
    return [...serie]
      .sort((a, b) => new Date(a.bucket).getTime() - new Date(b.bucket).getTime())
      .map(p => ({ label: rotuloDoDia(diaDe(new Date(p.bucket), p.fuso ?? fuso)), income: p.revenue, expense: p.expenses }))
  }

  const porDia = new Map(serie.map(p => [diaDe(new Date(p.bucket), p.fuso ?? fuso), p]))
  const saida: BarDatum[] = []
  const hoje = diaDe(agora)
  let dia = diaDe(new Date(inicioISO))
  for (let guarda = 0; dia <= hoje && guarda < 400; guarda++) {
    const p = porDia.get(dia)
    saida.push({ label: rotuloDoDia(dia), income: p?.revenue ?? 0, expense: p?.expenses ?? 0 })
    dia = new Date(new Date(`${dia}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10)
  }
  return saida
}

/** O espaço mínimo de um rótulo do eixo ("28/11", "19h"), em px. */
const LARGURA_DO_ROTULO = 28

/**
 * Onde cada grupo (receita | despesa) fica no gráfico, na LARGURA do cartão
 * (D7 da 45ª): o gráfico tinha 26 px por grupo e rolava de lado a partir do
 * começo — no "Hoje" (624 px) e no mês (780 px) a barra de hoje, no fim da
 * série, ficava fora do cartão de ~450 px, e o que se via estava vazio. Aqui o
 * grupo divide a largura; a barra tem até 8 px, e o rótulo do eixo
 * aparece a cada tantos grupos que caibam (o último, hoje, sempre). Pura.
 */
export function geometriaDasBarras(n: number, largura: number): {
  largura: number; larguraDaBarra: number; vao: number
  x: (i: number) => number; mostraRotulo: (i: number) => boolean
} {
  const total = Math.max(1, n)
  const grupo = largura / total
  const larguraDaBarra = Math.min(8, grupo * 0.35)
  const vao = Math.min(4, Math.max(0, grupo - larguraDaBarra * 2) / 2)
  const sobra = Math.max(0, grupo - (larguraDaBarra * 2 + vao)) / 2
  const passo = Math.max(1, Math.ceil(total / Math.max(1, Math.floor(largura / LARGURA_DO_ROTULO))))
  return {
    largura, larguraDaBarra, vao,
    x: i => i * grupo + sobra,
    // Contado de trás para a frente: o último (hoje) sempre tem rótulo.
    mostraRotulo: i => (total - 1 - i) % passo === 0,
  }
}
