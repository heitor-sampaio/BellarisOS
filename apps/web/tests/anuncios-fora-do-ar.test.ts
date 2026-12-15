import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { ALL_PERMISSIONS } from '@/lib/permissions'
import { menuDaRedeFor } from '@/lib/menu'
import { abaNoPlano } from '@/lib/configuracoes/abas'
import { FUNCIONALIDADES, temFuncionalidade, funcionalidadeNoAr, TUDO_LIBERADO } from '@estetica-os/nucleo/lib/planos/recursos'

/**
 * Os Anúncios (Meta Ads e Google Ads) saem do ar por enquanto (o Heitor,
 * 2026-12-14: "a de anuncios, pode desabilitar por hora, ainda nao estamos
 * homologados pra isso e ela nao funciona"). A funcionalidade fica no
 * catálogo marcada "em breve" (`emBreve`: "ainda não existe no sistema: o
 * plano já pode prometer"), e o que é "em breve" não abre para rede nenhuma —
 * nem com o plano que a inclui, nem sem plano (o "tudo liberado").
 */

vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }))
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirect') } }))

const WEB = path.resolve(__dirname, '..')
const ler = (f: string) => fs.readFileSync(path.join(WEB, f), 'utf8')

describe('os Anúncios fora do ar', () => {
  it('a funcionalidade está "em breve" no catálogo', () => {
    const f = FUNCIONALIDADES.find(x => x.chave === 'anuncios')!
    expect('emBreve' in f && f.emBreve).toBe(true)
    expect(funcionalidadeNoAr('anuncios')).toBe(false)
    expect(funcionalidadeNoAr('campanhas')).toBe(true)
  })

  it('nenhuma rede tem: nem sem plano, nem com o plano que a inclui', () => {
    expect(temFuncionalidade(null, 'anuncios')).toBe(false)
    expect(temFuncionalidade(TUDO_LIBERADO, 'anuncios')).toBe(false)
    expect(temFuncionalidade(null, 'campanhas')).toBe(true)
    expect(temFuncionalidade(TUDO_LIBERADO, 'templates')).toBe(true)
  })

  it('temRecurso (a trava das telas e actions) recusa, com e sem plano', async () => {
    const { temRecurso } = await import('@/lib/auth')
    const semPlano = { plano: null } as unknown as Parameters<typeof temRecurso>[0]
    const comTudo = { plano: { funcionalidades: TUDO_LIBERADO.funcionalidades } } as unknown as Parameters<typeof temRecurso>[0]
    expect(temRecurso(semPlano, 'anuncios')).toBe(false)
    expect(temRecurso(comTudo, 'anuncios')).toBe(false)
    expect(temRecurso(semPlano, 'campanhas')).toBe(true)
  })

  it('o menu da rede não tem Anúncios, nem sem plano nem com o plano completo', () => {
    const chaves = (plano: Parameters<typeof menuDaRedeFor>[1]) =>
      menuDaRedeFor(ALL_PERMISSIONS, plano, undefined, { adminDaRede: true }).flatMap(s => s.entries.map(e => e.key))
    expect(chaves(null)).not.toContain('marketing')
    expect(chaves({ funcionalidades: TUDO_LIBERADO.funcionalidades } as Parameters<typeof menuDaRedeFor>[1])).not.toContain('marketing')
    expect(chaves(null)).toContain('notificacoes')
  })

  it('aba de Configurações de uma funcionalidade fora do ar some', () => {
    expect(abaNoPlano({ recurso: 'anuncios' }, null)).toBe(false)
    expect(abaNoPlano({ recurso: 'campanhas' }, null)).toBe(true)
  })

  it('Integrações só mostra o Meta Ads e o Google Ads com os Anúncios', () => {
    const tela = ler('components/admin/settings-integrations.tsx')
    expect(tela).toMatch(/comAnuncios/)
    expect(ler('app/_shared/configuracoes.tsx')).toMatch(/comAnuncios=\{temRecurso\(ctx, 'anuncios'\)\}/)
  })

  it('o painel da rede só pede "Conecte o Meta Ads" com os Anúncios', () => {
    expect(ler('app/admin/dashboard/page.tsx')).toMatch(/comAnuncios = temRecurso\(ctx, 'anuncios'\)/)
    expect(ler('components/admin/admin-dashboard-view.tsx')).toMatch(/marketing\.comAnuncios \?/)
  })
})
