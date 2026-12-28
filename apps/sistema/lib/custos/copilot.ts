import type { CustoReal } from '@estetica-os/nucleo/lib/planos/custo-real-da-openai'
import type { Automatico } from './montar'

/**
 * O gasto com o Copilot, mês a mês ('AAAA-MM-01'): a leitura da OpenAI quando há,
 * o estimado quando não. A mesma conta serve os Custos e a Receita, para o número
 * ser um só nas duas telas.
 */
export function gastoDoCopilotPorMes(
  real: CustoReal, estimado: { mes: string; custoUsd: number | null }[], atual: string,
): Record<string, Automatico> {
  const gasto: Record<string, Automatico> = {}
  for (const { mes, custoUsd } of estimado) {
    if (real && 'porMes' in real) {
      // A OpenAI devolve zero nos dias sem uso: o mês fechado sem gasto não é um custo.
      if (real.porMes[mes] || mes === atual) gasto[mes] = { usd: real.porMes[mes] ?? 0, origem: mes === atual ? 'ate-agora' : 'real' }
    } else if (custoUsd !== null) gasto[mes] = { usd: custoUsd, origem: 'estimado' }
  }
  return gasto
}
