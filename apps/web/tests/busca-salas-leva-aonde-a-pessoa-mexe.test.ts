import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ResolvedPermissions } from '@estetica-os/types'
import { NO_PERMISSIONS, ALL_PERMISSIONS } from '@/lib/permissions'
import { paginasDaBusca, paginasQueCasam } from '@/lib/busca/paginas'

/**
 * A3 da 55ª (PB-01, CU-04): no portal da rede, "salas" levava quem não é a
 * Admin da rede a Configurações → Unidades, que para ela só diz de quem é. As
 * salas que ela cria estão na aba Unidade do portal de cada unidade: a busca
 * leva aonde a pessoa mexe.
 */
const com = (p: Partial<ResolvedPermissions>): ResolvedPermissions => ({ ...NO_PERMISSIONS, ...p })
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('A3: "salas" no portal da rede', () => {
  it('quem não é a Admin da rede e tem Configurações em Gerenciar vai à aba Unidade da unidade', () => {
    const paginas = paginasDaBusca(null, ALL_PERMISSIONS, null, { adminDaRede: false, unidades: [{ slug: 'penedo', name: 'Penedo' }] })
    expect(paginasQueCasam(paginas, 'sala')).toEqual([
      expect.objectContaining({ id: 'settings:unidade:penedo', titulo: 'Configurações → Unidade', href: '/penedo/settings?tab=unidade#salas', subtitulo: 'Salas' }),
    ])
    // Unidades continua achada pelo nome dela.
    expect(paginasQueCasam(paginas, 'unidades').map(r => r.id)).toContain('settings:unidades')
  })

  it('com várias unidades, uma linha por unidade, com o nome dela', () => {
    const paginas = paginasDaBusca(null, ALL_PERMISSIONS, null, {
      adminDaRede: false, unidades: [{ slug: 'santarem', name: 'Santarém' }, { slug: 'altamira', name: 'Altamira' }],
    })
    expect(paginasQueCasam(paginas, 'sala').map(r => [r.titulo, r.href])).toEqual([
      ['Configurações → Unidade Santarém', '/santarem/settings?tab=unidade#salas'],
      ['Configurações → Unidade Altamira', '/altamira/settings?tab=unidade#salas'],
    ])
  })

  it('a Admin da rede segue em Unidades, onde ela mexe', () => {
    const paginas = paginasDaBusca(null, ALL_PERMISSIONS, null, { adminDaRede: true, unidades: [{ slug: 'penedo', name: 'Penedo' }] })
    expect(paginasQueCasam(paginas, 'sala')).toEqual([
      expect.objectContaining({ id: 'settings:unidades', href: '/admin/settings?tab=unidades#salas' }),
    ])
  })

  it('sem Configurações em Gerenciar, a aba Unidade não é dela: nada novo', () => {
    const paginas = paginasDaBusca(null, com({ clients: 'MANAGE' }), null, { adminDaRede: false, unidades: [{ slug: 'penedo', name: 'Penedo' }] })
    expect(paginas.map(p => p.key).filter(k => k.startsWith('settings:unidade:'))).toEqual([])
  })

  it('o portal da rede passa à busca as unidades ao alcance', () => {
    expect(fonte('components/shared/busca-universal.tsx')).toMatch(/paginasDaBusca\(slug, permissions, plano, \{[^}]*unidades/)
    expect(fonte('components/shared/topbar.tsx')).toMatch(/<BuscaUniversal [^>]*unidades=\{unidadesDaBusca\}/)
    expect(fonte('app/admin/layout.tsx')).toMatch(/unidadesDaBusca=\{/)
  })
})
