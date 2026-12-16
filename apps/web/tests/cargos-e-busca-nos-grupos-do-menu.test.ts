import { describe, it, expect } from 'vitest'
import { ALL_PERMISSIONS } from '@/lib/permissions'
import { MODULE_GROUPS } from '@/lib/permissions-copy'
import { ADMIN_MENU, BRANCH_MENU, MENU_GROUPS } from '@/lib/menu'
import { paginasDaBusca, paginasQueCasam, termoEhDeUmaPagina } from '@/lib/busca/paginas'

/**
 * Conferência 2, etapa 9 (16/12/2026):
 * - CG-11: "os módulos ficam em grupos, os mesmos do menu". O PDV estava em
 *   "Dinheiro e estoque" e as Automações em "Marketing"; no menu dos dois portais
 *   o PDV é do Comercial, e as Automações, da Gestão.
 * - CG-17: "a busca de cada portal segue o menu dele (na rede, a aba Unidade não
 *   conta)". No portal da rede, "Configurações" trazia "Configurações → Unidade".
 *   A aba Unidade se acha pelo que mora nela ("salas"), como a A3 da 55ª pediu.
 */
const grupoDo = (m: string) => MODULE_GROUPS.find(g => (g.modules as readonly string[]).includes(m))?.label

describe('CG-11: os grupos da tela de Cargos são os do menu', () => {
  it('o PDV no Comercial e as Automações na Gestão', () => {
    const doMenu = (menu: typeof ADMIN_MENU, key: string) => MENU_GROUPS.find(g => g.key === menu.find(e => e.key === key)?.group)?.label
    expect([doMenu(ADMIN_MENU, 'pdv'), doMenu(BRANCH_MENU, 'pdv')]).toEqual(['Comercial', 'Comercial'])
    expect(grupoDo('cashier')).toBe('Comercial')
    expect(grupoDo('automations')).toBe(doMenu(ADMIN_MENU, 'automations'))
  })
})

describe('CG-17: no portal da rede, a aba Unidade não se acha por "Configurações"', () => {
  const paginas = paginasDaBusca(null, ALL_PERMISSIONS, null, {
    adminDaRede: false, unidades: [{ slug: 'penedo', name: 'Penedo' }, { slug: 'altamira', name: 'Altamira' }],
  })
  const daUnidade = (termo: string) => paginasQueCasam(paginas, termo, 30).filter(r => r.id.startsWith('settings:unidade:')).map(r => r.subtitulo)

  it('nem por "Configurações", nem pelo nome da unidade', () => {
    for (const termo of ['configurações', 'configurações unidade', 'penedo']) expect(daUnidade(termo), termo).toEqual([])
    expect(termoEhDeUmaPagina(paginas, 'Configurações → Unidade Penedo')).toBe(false)
  })
  it('pelo que mora nela, sim, uma por unidade', () => {
    expect(daUnidade('salas')).toEqual(['Salas', 'Salas'])
    expect(daUnidade('horário de funcionamento')).toEqual(['Horário de funcionamento', 'Horário de funcionamento'])
    expect(termoEhDeUmaPagina(paginas, 'salas')).toBe(true)
  })
})
