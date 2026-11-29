import 'server-only'
import type { PermissionLevel } from '@estetica-os/types'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'

/**
 * Tem comissão no nome dela (comissoes:MC-01; CLAUDE.md §11): o percentual de
 * venda próprio (`users.comissao_venda_pct`, no membro em cache) OU alguma
 * linha em `commissions` — a venda do plano e a do produto pagam pela regra da
 * REDE, sem o percentual no cadastro (o Heitor, 23/11: "vamos pela sua
 * recomendação"). Abre as Minhas comissões (`vistaPessoal`) e a entrada do menu.
 *
 * A comissão gravada se lê NA HORA (D8 da 47ª): no cache do membro (1 h), a
 * primeira comissão de quem não tinha nenhuma só valia quando ele vencia, e
 * quem grava comissão é o banco, por muitos caminhos (a conclusão, o
 * pagamento, a venda do plano, a devolução, o estorno, os cancelamentos) —
 * expirar o cache em cada um deixaria um esquecido. Só se consulta quando
 * decide alguma coisa: quem atende ou tem o Financeiro já abre tudo o que ela
 * abriria (`vistaPessoal`, `veMinhasComissoes` em lib/menu).
 */
export async function temComissaoNoNome(
  membro: { id: string; pctDeVendaProprio: boolean; providesServices: boolean },
  financeiro: PermissionLevel | undefined,
): Promise<boolean> {
  if (membro.pctDeVendaProprio) return true
  if (membro.providesServices || (financeiro ?? 'NONE') !== 'NONE') return false
  const linhas = await ler(
    createAdminClient().from('commissions').select('id').eq('professional_id', membro.id).limit(1),
    'ver se ela tem comissão',
  )
  return (linhas ?? []).length > 0
}
