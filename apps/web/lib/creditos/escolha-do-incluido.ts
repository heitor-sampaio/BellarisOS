import type { CreditoParaAgendar } from '@/lib/creditos/credito'

/**
 * O "Incluído" que a janela de agendar escolhe sozinha pelo procedimento (A20
 * da 8ª: com o incluído do MESMO procedimento, ele vem escolhido) e quando ela
 * pergunta. O Heitor, 17/12, fora da lista ("Corrigir"): com pré-pago e pacote
 * do mesmo procedimento, escolhia o pré-pago sozinho. Agora, com mais de um
 * TIPO (pré-pago, pacote, plano) daquele procedimento, nenhum vem escolhido e
 * a janela pergunta qual usar.
 */
export function escolhaDoIncluido<C extends Pick<CreditoParaAgendar, 'tipo' | 'procedureId'>>(
  creditos: C[], procId: string,
): { automatico: C | null; perguntar: C[] } {
  if (!procId) return { automatico: null, perguntar: [] }
  const doProcedimento = creditos.filter(c => c.procedureId === procId)
  if (!doProcedimento.length) return { automatico: null, perguntar: [] }
  if (new Set(doProcedimento.map(c => c.tipo)).size > 1) return { automatico: null, perguntar: doProcedimento }
  return { automatico: doProcedimento[0]!, perguntar: [] }
}
