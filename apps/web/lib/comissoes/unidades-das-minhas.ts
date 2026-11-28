import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { contar } from '@/lib/db'

/**
 * As unidades das MINHAS COMISSÕES (a vista pessoal, CLAUDE.md §11; MC-01 e
 * MC-03 de `docs/catalogo/comissoes.md`). A vista é "só as próprias
 * comissões" — o recorte é o id dela —, e elas ficam onde foram gravadas: as
 * unidades são as que já são dela (a do endereço, as do "Atende"; no Copilot,
 * as ao alcance) e toda unidade de LEITURA da rede em que há comissão no nome
 * dela, inclusive a desativada de onde ela saiu (UN-13). Era a D1 da 44ª
 * simulação: a Pierina foi de Xaxim (desativada) para Xanxerê e via só R$ 68;
 * os R$ 184 lançados e os R$ 160 aguardando em Xaxim sumiam.
 *
 * Só MOSTRA: nenhuma ação passa a valer por ela (CG-04).
 */
export async function unidadesDasMinhasComissoes<T extends { id: string }>(args: {
  tenantId:       string
  profissionalId: string
  /** As unidades de leitura da rede (`unidadesParaLer`), na ordem da tela. */
  lidas:          T[]
  /** As que já são dela, sem perguntar ao banco (o endereço, o "Atende", o alcance). */
  jaDela:         (id: string) => boolean
  /** A que vem primeiro (a do endereço). */
  primeira?:      string
}): Promise<T[]> {
  const candidatas = args.lidas.filter(u => !args.jaDela(u.id))
  const comComissao = new Set<string>()
  if (candidatas.length) {
    const admin = createAdminClient()
    await Promise.all(candidatas.map(async u => {
      const n = await contar(admin.from('commission_lines').select('id', { count: 'exact', head: true })
        .eq('tenant_id', args.tenantId).eq('branch_id', u.id).eq('professional_id', args.profissionalId),
        'ver as unidades das comissões dela')
      if (n > 0) comComissao.add(u.id)
    }))
  }
  const dela = args.lidas.filter(u => args.jaDela(u.id) || comComissao.has(u.id))
  return [...dela.filter(u => u.id === args.primeira), ...dela.filter(u => u.id !== args.primeira)]
}
