// Os módulos certos, não o índice: o índice dos locales carrega todos.
import { format } from 'date-fns/format'
import { ptBR } from 'date-fns/locale/pt-BR'
import { addDaysTZ, addMonthsTZ, dayKeyTZ, monthKeyTZ, naParede, partsInTZ, startOfDayTZ, zonedToUtc } from '@/lib/datetime'
import type { SeriesPoint } from '@/lib/metrics/queries'

/** Um ponto do gráfico "Evolução do Período", pronto para desenhar. */
export interface PontoDaEvolucao {
  /** A hora (0–23) ou o dia do período (1…n): o eixo do gráfico. */
  day:     number
  /**
   * O que o ponto É, para o tooltip e o eixo (A44 da 6ª simulação: o hover
   * dizia "Dia 3" para as 03h do "Hoje"): "03h" por hora; a DATA ("04/11"),
   * no fuso do negócio, por dia.
   */
  rotulo:  string
  revenue: number
  cost:    number
  profit:  number
}

/** As parcelas do estoque no resultado, por fatia (`metrics_series_do_resultado`). */
/**
 * As parcelas do resultado por fatia: as do estoque (`metrics_series_do_resultado`)
 * e, desde 2026-11-04, as taxas da maquininha, as comissões lançadas e a despesa
 * do fechamento delas (`metrics_series_dos_custos_da_venda`).
 */
export interface FatiaDoResultado {
  bucket: string; compraDeEstoque: number; consumoDeInsumo: number
  taxasDaMaquininha?: number; comissoes?: number; despesaDeComissoes?: number
  /** O fuso em que o banco montou a fatia (D1 da 54ª): ela se lê nele. */
  fuso?: string
}

/**
 * Os pontos do gráfico de evolução (Relatórios e dashboard da rede), a partir
 * da série do banco (`metrics_series`, a mesma regra do KPI: pago, sem
 * estorno, eixo em `paid_at`, fuso do negócio). Puro: só põe cada fatia no seu
 * lugar do eixo — a tela não soma nada (§13.1).
 *
 * O CUSTO é o do LUCRO (decisão do Heitor, 2026-10-29; `resultadoDoPeriodo`):
 * a despesa paga SEM a compra de estoque (que fica no caixa) mais o insumo
 * consumido — `doResultado`, de `metrics_series_do_resultado`. Assim a linha
 * do lucro soma o cartão de lucro. Sem `doResultado`, o custo é a despesa paga
 * (era a regra de 2026-10-27, D2, quando o consumo era só informativo).
 */
export function pontosDaEvolucao(
  serie: SeriesPoint[],
  janela: { granularidade: 'hour' | 'day'; de: Date; ate: Date },
  doResultado: FatiaDoResultado[] = [],
  /** O fuso do recorte (F62): o mesmo em que o banco montou as barras. Sem ele, o de Brasília. */
  fuso?: string,
): PontoDaEvolucao[] {
  // D1 da 54ª: cada fatia se lê no fuso em que o banco a montou (o do recorte
  // da consulta); sem ele, no da tela.
  const chave = (p: { bucket: string; fuso?: string }) =>
    janela.granularidade === 'hour' ? String(partsInTZ(new Date(p.bucket), p.fuso ?? fuso).hour) : dayKeyTZ(p.bucket, p.fuso ?? fuso)
  const porFatia = new Map(serie.map(p => [chave(p), p]))
  const estoquePorFatia = new Map(doResultado.map(p => [chave(p), p]))
  const ponto = (k: string, day: number, rotulo: string): PontoDaEvolucao => {
    const p       = porFatia.get(k)
    const e       = estoquePorFatia.get(k)
    const revenue = p?.revenue ?? 0
    // O custo do LUCRO: a despesa sem a compra de estoque e sem o fechamento das
    // comissões, mais o insumo, as taxas da maquininha e as comissões lançadas.
    const centavos = (v: number | undefined) => Math.round((v ?? 0) * 100)
    const cost    = (centavos(p?.expenses) - centavos(e?.compraDeEstoque) - centavos(e?.despesaDeComissoes)
      + centavos(e?.consumoDeInsumo) + centavos(e?.taxasDaMaquininha) + centavos(e?.comissoes)) / 100
    return { day, rotulo, revenue, cost, profit: revenue - cost }
  }

  if (janela.granularidade === 'hour') {
    return Array.from({ length: 24 }, (_, h) => ponto(String(h), h, `${String(h).padStart(2, '0')}h`))
  }
  const MS_DIA = 86_400_000
  const dias = Math.max(1, Math.floor((janela.ate.getTime() - janela.de.getTime()) / MS_DIA) + 1)
  return Array.from({ length: dias }, (_, i) => {
    const k = dayKeyTZ(startOfDayTZ(addDaysTZ(janela.de, i, fuso), fuso), fuso)
    return ponto(k, i + 1, `${k.slice(8, 10)}/${k.slice(5, 7)}`)
  })
}

/**
 * Os meses do gráfico de faturamento do dashboard da unidade, do mais antigo
 * ao atual, a partir da série mensal do banco (`metrics_series`). Puro.
 *
 * D1 da 54ª: o mês de cada fatia se lê no fuso em que o banco a montou (o do
 * recorte das unidades do dinheiro); os meses do eixo, no fuso da tela. Lida
 * no fuso da tela, a fatia de dezembro montada em Brasília caía em novembro
 * numa unidade de Manaus.
 */
export function mesesDoFaturamento(serie: SeriesPoint[], agora: Date, fuso: string, meses = 6): { label: string; value: number }[] {
  const porMes = new Map(serie.map(p => [monthKeyTZ(p.bucket, p.fuso ?? fuso), p.revenue]))
  return Array.from({ length: meses }, (_, i) => {
    const mes = addMonthsTZ(agora, -(meses - 1 - i), fuso)
    return {
      label: format(naParede(mes, fuso), 'MMM', { locale: ptBR }),
      value: porMes.get(monthKeyTZ(mes, fuso)) ?? 0,
    }
  })
}

/**
 * O começo da janela da série dos meses de `mesesDoFaturamento`. Puro.
 *
 * O mês mais antigo é o do eixo (no fuso da tela); a janela começa na virada
 * dele no relógio de cada unidade do dinheiro, a mais cedo (FU-03; a mesma
 * classe do D1 da 54ª): o banco põe cada venda no mês da unidade dela, e a
 * virada de Manaus deixava fora a venda de 00:30 de Brasília do dia 1º. O que
 * a janela traz a mais (o fim do mês anterior em outro relógio) cai fora do eixo.
 */
export function inicioDosMeses(agora: Date, fuso: string, fusosDasUnidades: readonly string[] = [], meses = 6): Date {
  const { year, month } = partsInTZ(addMonthsTZ(agora, -(meses - 1), fuso), fuso)
  return new Date(Math.min(...[fuso, ...fusosDasUnidades].map(f => zonedToUtc(year, month, 1, 0, 0, 0, 0, f).getTime())))
}

/**
 * A variação do semestre do gráfico de 6 meses (C46 da F68): o último mês
 * FECHADO contra o primeiro, com os meses no rótulo ("de jun a out"). Era o
 * mês corrente — pela metade — menos um mês inteiro, feita na tela: no começo
 * do mês o selo sumia, e o que ele comparava não aparecia em lugar nenhum.
 * Nulo sem dois meses fechados.
 */
export function variacaoDoSemestre(serie: { label: string; value: number }[]): { valor: number; de: string; ate: string } | null {
  if (serie.length < 3) return null
  const primeiro = serie[0]!
  const ultimoFechado = serie[serie.length - 2]!
  return {
    valor: Math.round((ultimoFechado.value - primeiro.value) * 100) / 100,
    de: primeiro.label, ate: ultimoFechado.label,
  }
}

/**
 * Os totais da legenda do gráfico de evolução (IND-05 da varredura de 18/11 —
 * a tela somava a série com `reduce`): a receita e o custo somados em
 * centavos, e o lucro, a diferença. Mesma conta do resultado do período.
 */
export function totaisDaEvolucao(pontos: { revenue: number; cost: number }[]): { revenue: number; cost: number; profit: number } {
  const centavos = (v: number) => Math.round(v * 100)
  const receita = pontos.reduce((s, p) => s + centavos(p.revenue), 0)
  const custo   = pontos.reduce((s, p) => s + centavos(p.cost), 0)
  return { revenue: receita / 100, cost: custo / 100, profit: (receita - custo) / 100 }
}
