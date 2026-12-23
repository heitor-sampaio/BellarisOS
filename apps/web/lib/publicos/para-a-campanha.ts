import 'server-only'
import { catalogoDoPublico, listarPublicos, nomesDasRegras, publicoDaCampanha } from '@/lib/publicos/ler'
import { fraseDoPublico } from '@/lib/publicos/frase'
import type { Publico } from '@/lib/publicos/tipos'
import type { PublicoParaEscolher } from '@/components/admin/notification-campaign-form'

/**
 * O que o formulário da campanha oferece: os públicos não arquivados (mais o da
 * própria campanha, se foi arquivado depois) e, na campanha criada pelo código
 * de antes de 18/12 que ainda não tem público, as regras guardadas nela.
 */
export async function publicosParaACampanha(
  tenantId: string,
  campanha?: { tenant_id: string; publico_id: string | null; audience_rules: unknown },
): Promise<{ publicos: PublicoParaEscolher[]; regrasDaCampanha: { publico: Publico; frases: string[] } | null }> {
  const [todos, catalogo, dela] = await Promise.all([
    listarPublicos(tenantId), catalogoDoPublico(), campanha ? publicoDaCampanha(campanha) : null,
  ])
  const oferece = todos.filter(p => !p.arquivado_em || p.id === campanha?.publico_id)
  const antigas = dela?.soDaCampanha ? dela.publico : null
  const nomes = await nomesDasRegras(tenantId, [...oferece.flatMap(p => p.regras), ...(antigas?.regras ?? [])])
  return {
    publicos: oferece.map(p => ({ id: p.id, nome: p.nome, arquivado: p.arquivado_em !== null, juncao: p.juncao, frases: fraseDoPublico(p, catalogo, nomes) })),
    regrasDaCampanha: antigas ? { publico: antigas, frases: fraseDoPublico(antigas, catalogo, nomes) } : null,
  }
}
