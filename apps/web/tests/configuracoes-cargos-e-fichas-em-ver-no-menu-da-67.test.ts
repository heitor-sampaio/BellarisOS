import { describe, it, expect } from 'vitest'
import { NO_PERMISSIONS } from '@/lib/permissions'
import type { ResolvedPermissions } from '@/lib/permissions'
import { menuDaUnidadeFor, menuDaRedeFor } from '@/lib/menu'
import { paginasDaBusca } from '@/lib/busca/paginas'
import { ABAS_DA_REDE, ABAS_DA_UNIDADE, rotuloDasAbasAlcancadas, nivelQueAbreAAba } from '@/lib/configuracoes/abas'

/**
 * A2 da 67ª (CG-17; R90, o Heitor, 03/12: "O menu e a busca oferecem
 * Configurações com essas abas (a proposta)"). Quem tem Cargos ou Fichas em
 * Ver abre a aba e lê (o Heitor, 25/11, "8 - a"), mas não achava Configurações
 * no menu nem na busca ("Nada encontrado para Cargos"). As duas abas passam a
 * contar como abas que a pessoa usa: o menu das duas barras e a busca oferecem
 * Configurações, que abre nelas, só para ler. A busca segue o menu (R63, o
 * Heitor, 30/11). A aba fora do plano da rede não conta.
 */
const com = (p: Partial<ResolvedPermissions>): ResolvedPermissions => ({ ...NO_PERMISSIONS, ...p })
const naUnidade = (p: ResolvedPermissions, plano: { funcionalidades: string[] } | null = null) =>
  menuDaUnidadeFor(p, plano, undefined, { base: '/centro', daRede: true, adminDaRede: false }).flatMap(s => s.entries).some(e => e.key === 'settings')
const naRede = (p: ResolvedPermissions, plano: { funcionalidades: string[] } | null = null) =>
  menuDaRedeFor(p, plano, undefined, { adminDaRede: false }).flatMap(s => s.entries).some(e => e.key === 'settings')

describe('A2 da 67ª: Cargos e Fichas em Ver no menu e na busca', () => {
  it('o menu das duas barras oferece Configurações', () => {
    expect(naRede(com({ roles: 'VIEW' }))).toBe(true)
    expect(naUnidade(com({ roles: 'VIEW' }))).toBe(true)
    expect(naRede(com({ forms: 'VIEW' }))).toBe(true)
    expect(naUnidade(com({ forms: 'VIEW' }))).toBe(true)
  })

  it('a busca segue o menu e oferece as duas abas', () => {
    for (const slug of [null, 'centro']) {
      const keys = paginasDaBusca(slug, com({ roles: 'VIEW', forms: 'VIEW' }), null, { daRede: true, adminDaRede: false }).map(p => p.key)
      expect(keys).toContain('settings')
      expect(keys).toContain('settings:permissions')
      expect(keys).toContain('settings:fichas')
    }
  })

  it('a aba das Fichas fora do plano não conta', () => {
    const semFichas = { funcionalidades: ['comissoes'] }
    expect(naRede(com({ forms: 'VIEW' }), semFichas)).toBe(false)
    expect(naUnidade(com({ forms: 'VIEW' }), semFichas)).toBe(false)
    expect(paginasDaBusca(null, com({ forms: 'VIEW' }), semFichas, { adminDaRede: false }).map(p => p.key)).not.toContain('settings')
  })

  it('as outras abas da rede toda seguem fora (Documentos, Tags, Comissões e taxas)', () => {
    expect(naRede(com({ documents: 'MANAGE' }))).toBe(false)
    expect(naRede(com({ crm: 'MANAGE' }))).toBe(false)
    expect(naRede(com({ financial: 'MANAGE' }))).toBe(false)
  })

  it('o resumo do cargo diz as abas', () => {
    const pode = (p: Partial<ResolvedPermissions>) => (m: keyof ResolvedPermissions, n: 'VIEW' | 'MANAGE' = nivelQueAbreAAba(m)) =>
      n === 'VIEW' ? (p[m] ?? 'NONE') !== 'NONE' : p[m] === 'MANAGE'
    expect(rotuloDasAbasAlcancadas(ABAS_DA_REDE, pode({ roles: 'VIEW', forms: 'VIEW' }))).toBe('Configurações (só Cargos e Fichas)')
    expect(rotuloDasAbasAlcancadas(ABAS_DA_UNIDADE, pode({ roles: 'VIEW' }))).toBe('Configurações (só Cargos)')
  })
})
