import { ratear } from '@/lib/vendas/desconto'

/**
 * As linhas do plano num documento (D2 da 67ª; vendas-financeiro DP-07 e
 * VD-10): cada procedimento pelo preço VENDIDO, o líquido (o subtotal menos o
 * desconto) rateado pela tabela, a mesma conta do desconto do plano (`ratear`,
 * o maior resto em centavos). As linhas somam o total que o contrato diz. As
 * linhas chegam na ordem do plano (sessão, depois procedimento), que decide
 * para onde vai o centavo do resto. Puro.
 */
export interface LinhaDoPlanoNoDocumento {
  procedimentoId: string
  nome:           string
  termo:          string | null
  /** O preço de tabela (antes do desconto do checkout). */
  tabela:         number
}

export function itensDoPlanoNoDocumento(linhas: readonly LinhaDoPlanoNoDocumento[], desconto: number): {
  itens:    { nome: string; sessoes: number; valor: number; termo: string | null }[]
  subtotal: number
  total:    number
} {
  const centavos = (v: number) => Math.round(v * 100)
  const subtotal = linhas.reduce((s, l) => s + centavos(Number(l.tabela) || 0), 0) / 100
  const descontoC = Math.min(Math.max(centavos(Number(desconto) || 0), 0), centavos(subtotal))
  const total = (centavos(subtotal) - descontoC) / 100
  const vendidos = ratear(linhas.map(l => Number(l.tabela) || 0), total)
  const porProcedimento = new Map<string, { nome: string; sessoes: number; valorC: number; termo: string | null }>()
  linhas.forEach((l, i) => {
    const atual = porProcedimento.get(l.procedimentoId) ?? { nome: l.nome, sessoes: 0, valorC: 0, termo: l.termo }
    atual.sessoes += 1
    atual.valorC += centavos(vendidos[i] ?? 0)
    porProcedimento.set(l.procedimentoId, atual)
  })
  const itens = [...porProcedimento.values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .map(i => ({ nome: i.nome, sessoes: i.sessoes, valor: i.valorC / 100, termo: i.termo }))
  return { itens, subtotal, total }
}
