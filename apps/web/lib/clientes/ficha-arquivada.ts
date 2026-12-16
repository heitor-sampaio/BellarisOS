import type { createAdminClient } from '@/lib/supabase/admin'

/**
 * A ficha ARQUIVADA abre só para leitura (D4 da 67ª; crm-inbox LG-15: "abre só
 * para leitura: o histórico, o financeiro, os documentos e o prontuário"). A
 * tela não oferece gesto nenhum de gravar: os Dados e as Anotações (que a ficha
 * desliga por `arquivada`), os pontos, o crédito, os anexos, a ficha de saúde,
 * os injetáveis, o plano, o receber, o estornar e os termos. Fica o que é
 * leitura e o "Mais ações" de quem tem Clientes em Gerenciar, que é onde mora
 * o Reativar (e o Exportar da LGPD, que é leitura). O "+ Agendar" segue à vista
 * e desligado, com o motivo (J-23).
 *
 * Puro, e sem tipo da tela: a ficha o chama com as props dela.
 */
const GESTOS_DA_FICHA = [
  'canGrantCredit', 'canManageProcedures', 'podeEditarFichaDeSaude', 'podeEditarInjetaveis', 'podeAnexarClinico',
  'podeAnexarComum', 'podeReceber', 'podeMontarPlano', 'podeIniciarAtendimento', 'podeCancelarPacote',
  'podeRemarcar', 'podeEstornar', 'podeReceberParcela', 'podeAnotar', 'podeReceberAtendimento',
] as const

type FichaParaLer = {
  client: { isActive: boolean }
  termos?: { podeDispensar: boolean; soLeitura?: boolean } | null
  fidelidade?: { podeAjustar: boolean } | null
}

export function fichaArquivadaSoParaLer<P extends FichaParaLer>(p: P): P {
  if (p.client.isActive) return p
  const fechada: Record<string, unknown> = { ...p }
  for (const k of GESTOS_DA_FICHA) if (k in fechada) fechada[k] = false
  if (p.termos) fechada.termos = { ...p.termos, podeDispensar: false, soLeitura: true }
  if (p.fidelidade) fechada.fidelidade = { ...p.fidelidade, podeAjustar: false }
  return fechada as P
}

/** A recusa do servidor: a ficha arquivada não se grava até reativar (D4 da 67ª). */
export const FICHA_ARQUIVADA_SO_PARA_LER = 'Esta ficha está arquivada e abre só para leitura. Reative a ficha (em "Mais ações") para mudar.'

/**
 * A ficha desta rede está arquivada? Devolve a recusa, ou nulo (a ficha que
 * não existe quem chama já recusa). Só nas gravações que só a ficha faz: o
 * agendamento já marcado da arquivada segue (CL-26), e o atendimento, o
 * receber e o estorno dele não passam por aqui.
 */
export async function recusaDaFichaArquivada(
  admin: ReturnType<typeof createAdminClient>,
  tenantId: string, clientId: string,
): Promise<string | null> {
  const { data, error } = await admin.from('clients').select('is_active').eq('id', clientId).eq('tenant_id', tenantId).maybeSingle()
  if (error) throw new Error(`Não consegui conferir a ficha: ${error.message}`)
  return (data as { is_active: boolean } | null)?.is_active === false ? FICHA_ARQUIVADA_SO_PARA_LER : null
}
