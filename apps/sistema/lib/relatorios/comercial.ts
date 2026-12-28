/**
 * Os relatórios comerciais do sistema (o Heitor, 02/12/2026: "quero saber MMR,
 * LTV e todas as informações de controle comercial do sistema em relação a
 * assinantes e tudo mais").
 *
 * O banco agrega (`plataforma_relatorio_comercial`, sem o teto de 1000 linhas
 * do PostgREST); as contas derivadas moram aqui, uma só. Dinheiro em centavos.
 *
 * As definições (decisão do Claude, 02/12, a regra de negócio comum de quem
 * vende assinatura; o Heitor pode mudar):
 * - MRR: a mesma regra do Painel (rede ligada, em dia ou em atraso, cobrança
 *   ligada no Asaas). Cortesia e "sem cobrança" não entram.
 * - Ticket médio: MRR ÷ redes pagantes.
 * - Churn mensal: redes que deixaram de pagar ÷ redes pagantes no começo do
 *   mês, somados os 6 meses FECHADOS (o corrente é parcial e não entra).
 * - LTV: ticket médio ÷ churn mensal. Sem perda nenhuma, não há LTV a
 *   mostrar (seria infinito): a tela diz "—".
 * - Copilot (o Heitor, 02/12: "inclui nos relatorios, gasto e custo médio de
 *   tokens por rede"): o gasto do mês é o MESMO dos Custos (`gastoDoCopilotPorMes`):
 *   o real da OpenAI quando há, o estimado quando não (28/12). O custo médio é o
 *   das redes que contam e usaram no mês; com o real, ele se rateia na proporção
 *   do estimado, porque a fatura é de todas as redes. Sem custo registrado, sem
 *   dado (nunca zero).
 * - Conversão do teste: das redes cujo teste acabou (ou que saíram dele) nos
 *   últimos 12 meses, quantas já pagaram uma fatura.
 */

const MESES_DO_CHURN = 6

export interface MesDoBanco {
  /** 'AAAA-MM', em Brasília. */
  mes: string
  /** O mês já acabou (o corrente é parcial). */
  fechado: boolean
  mrr_fim: number
  pagantes_inicio: number
  pagantes_fim: number
  /** MRR de rede que pagou pela primeira vez no mês. */
  novo: number
  /** MRR de rede que já tinha pago, parou e voltou. */
  reativado: number
  expansao: number
  contracao: number
  /** MRR das redes que deixaram de pagar (cancelada, suspensa, cortesia, desligada). */
  perdido: number
  perdidas: number
  testes_iniciados: number
  convertidas: number
  recebido: number
  copilot_tokens: number
  /** Custo estimado em dólar; nulo quando nada do mês tem custo registrado. */
  copilot_usd: number | null
  /** Redes que usaram o Copilot no mês. */
  copilot_redes: number
}

export interface RelatorioDoBanco {
  agora: {
    mrr: number; pagantes: number
    em_atraso: number; mrr_em_atraso: number; vencido: number
    cortesia: number; sem_cobranca: number; valor_sem_cobranca: number
    em_teste: number; testes_encerrados_12m: number; convertidas_12m: number
  }
  por_plano: { plano: string | null; pagantes: number; mrr: number }[]
  meses: MesDoBanco[]
}

export interface MesDoRelatorio extends MesDoBanco {
  rotulo: string
  aberto: boolean
  /** O quanto o MRR andou no mês: novo + reativado + expansão − contração − perdido. */
  saldo: number
  copilotMedioUsd: number | null
  copilotTokensMedio: number | null
}

export interface PlanoDoRelatorio {
  plano: string
  pagantes: number
  mrr: number
  /** A parte do MRR (0 a 1). */
  parte: number
  ticketMedio: number
}

export interface Relatorio {
  mrr: number
  arr: number
  pagantes: number
  ticketMedio: number | null
  churnMensal: number | null
  ltv: number | null
  conversao: number | null
  /** O Copilot no mês corrente. */
  copilot: { usd: number | null; tokens: number; redes: number; medioUsd: number | null }
  /** O gasto do mês corrente é a estimativa (sem a leitura da OpenAI). */
  copilotEstimado: boolean
  agora: RelatorioDoBanco['agora']
  meses: MesDoRelatorio[]
  porPlano: PlanoDoRelatorio[]
}

const NOMES_DOS_MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function rotuloDoMes(mes: string): string {
  const [ano, m] = mes.split('-')
  return `${NOMES_DOS_MESES[Number(m) - 1]}/${ano}`
}

export function porcentagem(x: number | null): string {
  if (x == null) return '—'
  return `${(x * 100).toFixed(1).replace('.', ',')}%`
}

function churnDosMeses(meses: MesDoBanco[]): number | null {
  const fechados = meses.filter(m => m.fechado)
    .sort((a, b) => b.mes.localeCompare(a.mes))
    .slice(0, MESES_DO_CHURN)
  const base = fechados.reduce((s, m) => s + m.pagantes_inicio, 0)
  if (base === 0) return null
  return fechados.reduce((s, m) => s + m.perdidas, 0) / base
}

function medioDoCopilot(m: MesDoBanco): number | null {
  return m.copilot_usd != null && m.copilot_redes > 0 ? m.copilot_usd / m.copilot_redes : null
}

/** O gasto dos Custos e o estimado de TODAS as redes, por mês ('AAAA-MM-01'). */
export interface GastoDosCustos {
  gasto: Record<string, { usd: number; origem: string }>
  estimado: Record<string, number | null>
}

/** O mês com o gasto dos Custos no lugar do estimado do banco. */
function comOGasto(m: MesDoBanco, custos: GastoDosCustos | undefined): MesDoBanco & { copilotMedioUsd: number | null } {
  const medio = medioDoCopilot(m)
  if (!custos) return { ...m, copilotMedioUsd: medio }
  const usd = custos.gasto[`${m.mes}-01`]?.usd ?? null
  const base = custos.estimado[`${m.mes}-01`]
  return { ...m, copilot_usd: usd, copilotMedioUsd: usd !== null && medio !== null && base ? (medio * usd) / base : null }
}

export function montarRelatorio(d: RelatorioDoBanco, custos?: GastoDosCustos): Relatorio {
  const { mrr, pagantes } = d.agora
  const ticketMedio = pagantes > 0 ? Math.round(mrr / pagantes) : null
  const churnMensal = churnDosMeses(d.meses)
  const ltv = ticketMedio != null && churnMensal ? Math.round(ticketMedio / churnMensal) : null
  const conversao = d.agora.testes_encerrados_12m > 0 ? d.agora.convertidas_12m / d.agora.testes_encerrados_12m : null

  const meses = d.meses.map(m => comOGasto(m, custos))
  const corrente = meses.find(m => !m.fechado)
  const totalDosPlanos = d.por_plano.reduce((s, p) => s + p.mrr, 0)
  return {
    mrr, arr: mrr * 12, pagantes, ticketMedio, churnMensal, ltv, conversao,
    copilot: {
      usd: corrente?.copilot_usd ?? null,
      tokens: corrente?.copilot_tokens ?? 0,
      redes: corrente?.copilot_redes ?? 0,
      medioUsd: corrente?.copilotMedioUsd ?? null,
    },
    copilotEstimado: !custos || custos.gasto[`${corrente?.mes}-01`]?.origem === 'estimado',
    agora: d.agora,
    meses: meses.sort((a, b) => b.mes.localeCompare(a.mes)).map(m => ({
      ...m,
      rotulo: rotuloDoMes(m.mes),
      aberto: !m.fechado,
      saldo: m.novo + m.reativado + m.expansao - m.contracao - m.perdido,
      copilotTokensMedio: m.copilot_redes > 0 ? Math.round(m.copilot_tokens / m.copilot_redes) : null,
    })),
    porPlano: d.por_plano.map(p => ({
      plano: p.plano ?? 'Sem plano',
      pagantes: p.pagantes,
      mrr: p.mrr,
      parte: totalDosPlanos > 0 ? p.mrr / totalDosPlanos : 0,
      ticketMedio: p.pagantes > 0 ? Math.round(p.mrr / p.pagantes) : 0,
    })),
  }
}
