import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NO_PERMISSIONS } from '@/lib/permissions'
import type { ResolvedPermissions } from '@/lib/permissions'
import { soLeriaAsConfiguracoes, menuDaRedeFor, menuDaUnidadeFor } from '@/lib/menu'
import { ABAS_DA_REDE, ABAS_DA_UNIDADE } from '@/lib/configuracoes/abas'

/**
 * O resumo do cargo ("O que essa pessoa vai ver") e o plano da rede (princípio
 * 3: "O que a tela mostra é o que vale na conta"). O menu e a busca já tiram
 * Configurações de quem só abriria abas fora do plano (R90, o Heitor, 03/12:
 * "O menu e a busca oferecem Configurações com essas abas (a proposta)"); o
 * resumo chamava `soLeriaAsConfiguracoes` sem o plano e prometia Configurações
 * a um cargo só com Fichas em Ver numa rede sem fichas no plano.
 */
const WEB = join(__dirname, '..')
const ler = (rel: string) => readFileSync(join(WEB, rel), 'utf8')
const soFichasEmVer: ResolvedPermissions = { ...NO_PERMISSIONS, forms: 'VIEW' }
const semFichas = { funcionalidades: [] as string[] }
const comFichas = { funcionalidades: ['fichas'] }

describe('o resumo do cargo conta o plano da rede, como o menu', () => {
  it('só Fichas em Ver, sem fichas no plano: nem o menu nem a regra oferecem Configurações', () => {
    expect(soLeriaAsConfiguracoes(soFichasEmVer, false, ABAS_DA_UNIDADE, semFichas)).toBe(true)
    expect(soLeriaAsConfiguracoes(soFichasEmVer, false, ABAS_DA_REDE, semFichas)).toBe(true)
    expect(menuDaRedeFor(soFichasEmVer, semFichas, undefined, { adminDaRede: false }).flatMap(s => s.entries).some(e => e.key === 'settings')).toBe(false)
    expect(menuDaUnidadeFor(soFichasEmVer, semFichas, undefined, { base: '/c', daRede: true, adminDaRede: false })
      .flatMap(s => s.entries).some(e => e.key === 'settings')).toBe(false)
    // Com fichas no plano, a aba conta.
    expect(soLeriaAsConfiguracoes(soFichasEmVer, false, ABAS_DA_REDE, comFichas)).toBe(false)
  })

  it('o resumo, nas duas colunas, soma a conta com o plano', () => {
    const editor = ler('components/admin/roles-editor.tsx')
    expect(editor).toMatch(/soLeriaAsConfiguracoes\(permissions, false\)\s*\|\|\s*soLeriaAsConfiguracoes\(permissions, false, ABAS_DA_UNIDADE, plano\)/)
    expect(editor).toMatch(/soLeriaAsConfiguracoes\(permissions, false, ABAS_DA_REDE\)\s*\|\|\s*soLeriaAsConfiguracoes\(permissions, false, ABAS_DA_REDE, plano\)/)
    expect(editor, 'o editor passa o plano ao resumo').toMatch(/<MenuPreview[^>]*plano=\{plano\}/)
  })

  it('a página de Cargos (a mesma nos dois portais) passa o plano da rede ao editor', () => {
    expect(ler('app/_shared/configuracoes.tsx')).toMatch(/<RolesEditor[\s\S]*?plano=\{ctx\.plano \?\? null\}[\s\S]*?\/>/)
  })
})
