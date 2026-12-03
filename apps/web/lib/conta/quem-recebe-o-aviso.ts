import { alcancaOMembro } from '@/lib/equipe/alcance-do-membro'
import { unidadesDoMembro } from '@/lib/unidades/do-membro'

type Membro = { id: string; branch_id: string | null; outras_unidades?: string[] | null }

/**
 * Quem recebe o aviso "excluiu a conta" (R86, o Heitor, 2026-12-03): as Admins
 * da rede e quem tem a Equipe em Gerenciar E alcança a pessoa pela regra da
 * Equipe para desativar e repassar (`alcancaOMembro` com TODAS as unidades
 * dela). Quem só tem a unidade B não ouve sobre quem é da A; de quem é da rede
 * inteira, só ouve quem é da rede inteira. Quem excluiu fica de fora.
 */
export function quemRecebeOAvisoDaExclusao(excluida: Membro, comAEquipe: Membro[], admins: ReadonlySet<string>): Set<string> {
  const ids = new Set<string>(admins)
  for (const m of comAEquipe) {
    const minhas = unidadesDoMembro({ branchId: m.branch_id, outrasUnidades: m.outras_unidades })
    if (alcancaOMembro(minhas, excluida, true)) ids.add(m.id)
  }
  ids.delete(excluida.id)
  return ids
}
