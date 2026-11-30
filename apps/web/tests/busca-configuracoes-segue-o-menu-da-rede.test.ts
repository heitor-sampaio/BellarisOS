import { describe, it, expect } from 'vitest'
import type { ResolvedPermissions } from '@estetica-os/types'
import { NO_PERMISSIONS } from '@/lib/permissions'
import { paginasDaBusca } from '@/lib/busca/paginas'
import { menuDaRedeFor } from '@/lib/menu'

/**
 * R63 (o Heitor, 30/11: "A busca segue o menu (a proposta)"): no portal da
 * REDE, quem não é a Admin da rede e só chegaria às abas da rede toda não acha
 * Configurações na busca — o menu da rede também não a mostra (D3 da 51ª,
 * `menuDaRedeFor`). Antes a busca contava a aba Unidade, que a rede não tem.
 */
const com = (p: Partial<ResolvedPermissions>): ResolvedPermissions => ({ ...NO_PERMISSIONS, ...p })
const keysDoMenu = (p: ResolvedPermissions, adminDaRede: boolean) =>
  menuDaRedeFor(p, null, undefined, { adminDaRede }).flatMap(s => s.entries.map(i => i.key))

describe('a busca da rede segue o menu da rede em Configurações', () => {
  it('Configurações em Gerenciar, sem ser a Admin da rede: nem o menu nem a busca a oferecem', () => {
    const p = com({ settings: 'MANAGE' })
    expect(keysDoMenu(p, false)).not.toContain('settings')
    const keys = paginasDaBusca(null, p, null, { adminDaRede: false }).map(x => x.key)
    expect(keys).not.toContain('settings')
    expect(keys.filter(k => k.startsWith('settings:'))).toEqual([])
  })

  it('a Admin da rede acha Configurações e as abas da rede toda', () => {
    const p = com({ settings: 'MANAGE' })
    expect(keysDoMenu(p, true)).toContain('settings')
    const keys = paginasDaBusca(null, p, null, { adminDaRede: true }).map(x => x.key)
    expect(keys).toContain('settings')
    expect(keys).toContain('settings:fidelidade')
  })

  it('quem chega a uma aba do portal que não é da rede toda (a LGPD, com o Clientes) segue achando', () => {
    const p = com({ clients: 'VIEW' })
    const naBusca = paginasDaBusca(null, p, null, { adminDaRede: false }).map(x => x.key).includes('settings')
    expect(naBusca).toBe(keysDoMenu(p, false).includes('settings'))
  })
})
