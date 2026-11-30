import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NO_PERMISSIONS } from '@/lib/permissions'
import type { ResolvedPermissions } from '@/lib/permissions'
import type { AppModule } from '@estetica-os/types'
import * as abas from '@/lib/configuracoes/abas'
import { ABAS_DE_CONFIGURACAO, ABAS_DA_REDE, ABAS_DA_UNIDADE, abaLiberada, rotuloDasAbasAlcancadas } from '@/lib/configuracoes/abas'
import { menuDaRedeFor, menuDaUnidadeFor } from '@/lib/menu'
import { paginasDaBusca } from '@/lib/busca/paginas'

/**
 * A aba LGPD de quem tem Clientes em Ver (LG-08 do catálogo de Clientes, com a
 * Q08 resolvida na revisão de 24/11: "Ver vê, Gerenciar mexe: a lista de
 * pedidos abre com Clientes em Ver; responder ao pedido pede Clientes em
 * Gerenciar"). A aba pedia Clientes em Gerenciar, e quem só via lia "Você não
 * tem acesso a esta área".
 *
 * O portal da REDE não tem a aba Unidade (CG-13): quem não é a Admin da rede e
 * tem só Configurações em Gerenciar abria lá uma tela em que nenhuma aba lhe
 * servia (CG-17: a quem só leria abas da rede toda, o menu e a busca não
 * oferecem Configurações; o resumo diz QUAIS abas ela usa).
 *
 * O aviso "Estas configurações valem para a rede inteira…" ficava em cima da
 * aba Unidade, que vale só para a unidade (princípio 3).
 */
const WEB = join(__dirname, '..')
const ler = (rel: string) => readFileSync(join(WEB, rel), 'utf8')
const com = (p: Partial<ResolvedPermissions>): ResolvedPermissions => ({ ...NO_PERMISSIONS, ...p })
const nivel = (n?: string) => (n === 'MANAGE' ? 2 : n === 'VIEW' ? 1 : 0)
/** O `can` da tela: o módulo no nível pedido (sem nível, o que abre a aba do módulo). */
const pode = (p: Partial<ResolvedPermissions>) => (m: AppModule, n: 'VIEW' | 'MANAGE' = abas.nivelQueAbreAAba(m)) =>
  nivel(p[m]) >= nivel(n)
const lgpd = ABAS_DE_CONFIGURACAO.find(a => a.key === 'lgpd')!
const tags = ABAS_DE_CONFIGURACAO.find(a => a.key === 'tags')!
const naRede = (p: ResolvedPermissions) =>
  menuDaRedeFor(p, null, undefined, { adminDaRede: false }).flatMap(s => s.entries).find(e => e.key === 'settings')
const naUnidade = (p: ResolvedPermissions, daRede = false) =>
  menuDaUnidadeFor(p, null, undefined, { base: '/centro', daRede, adminDaRede: false }).flatMap(s => s.entries).find(e => e.key === 'settings')

describe('D1: a aba LGPD abre com Clientes em Ver', () => {
  it('a aba LGPD é de quem tem Clientes em Ver; as Tags seguem pedindo Clientes em Gerenciar', () => {
    expect(abaLiberada(lgpd, pode({ clients: 'VIEW' }))).toBe(true)
    expect(abaLiberada(lgpd, pode({ medical_records: 'MANAGE' }))).toBe(true)
    expect(abaLiberada(lgpd, pode({ medical_records: 'VIEW' }))).toBe(false)
    expect(abaLiberada(lgpd, pode({ settings: 'MANAGE' }))).toBe(false)
    expect(abaLiberada(tags, pode({ clients: 'VIEW' }))).toBe(false)
  })

  it('a página de Configurações deixa entrar quem abre alguma aba do portal (não "sem acesso")', () => {
    const abreAlgumaAba = (abas as unknown as { abreAlgumaAba?: (a: readonly string[], p: ReturnType<typeof pode>) => boolean }).abreAlgumaAba
    expect(typeof abreAlgumaAba).toBe('function')
    expect(abreAlgumaAba!(ABAS_DA_REDE, pode({ clients: 'VIEW' }))).toBe(true)
    expect(abreAlgumaAba!(ABAS_DA_UNIDADE, pode({ clients: 'VIEW' }))).toBe(true)
    expect(abreAlgumaAba!(ABAS_DA_REDE, pode({ agenda: 'MANAGE' }))).toBe(false)
    // O que já abria segue abrindo: o Financeiro na rede (Comissões e taxas), não na unidade.
    expect(abreAlgumaAba!(ABAS_DA_REDE, pode({ financial: 'MANAGE' }))).toBe(true)
    expect(abreAlgumaAba!(ABAS_DA_UNIDADE, pode({ financial: 'MANAGE' }))).toBe(false)
    for (const p of ['app/admin/settings/page.tsx', 'app/[slug]/settings/page.tsx']) {
      expect(ler(p), p).toMatch(/abreAlgumaAba\(ABAS_DA_(REDE|UNIDADE), \(m, n\) => can\(ctx, m, n\)\)/)
    }
  })

  it('a tela filtra as abas com o nível de cada aba', () => {
    const tela = ler('app/_shared/configuracoes.tsx')
    expect(tela).toMatch(/abaLiberada\(t, \(m, n = nivelQueAbreAAba\(m\)\) => can\(ctx, m, n\)\)/)
  })

  it('o menu dos dois portais mostra Configurações a quem tem Clientes em Ver', () => {
    expect(naRede(com({ clients: 'VIEW' }))?.label).toBe('Configurações')
    expect(naUnidade(com({ clients: 'VIEW' }))?.label).toBe('Configurações')
  })

  it('a busca acha a aba LGPD com Clientes em Ver, e não as Tags', () => {
    const rede = paginasDaBusca(null, com({ clients: 'VIEW' }), null, { adminDaRede: false }).map(p => p.key)
    expect(rede).toContain('settings:lgpd')
    expect(rede).not.toContain('settings:tags')
  })

  it('o resumo do cargo diz "Configurações (só LGPD)" a quem tem Clientes em Ver', () => {
    expect(rotuloDasAbasAlcancadas(ABAS_DA_REDE, pode({ clients: 'VIEW' }))).toBe('Configurações (só LGPD)')
    expect(ler('components/admin/roles-editor.tsx')).toMatch(/const gerencia = \(m: AppModule, n: 'VIEW' \| 'MANAGE' = 'MANAGE'\)/)
  })
})

describe('D3: no portal da rede, Configurações só para quem usa alguma aba de lá', () => {
  it('só Configurações em Gerenciar: na unidade, sim (a aba Unidade); na rede, não', () => {
    expect(naUnidade(com({ settings: 'MANAGE' }), true)).toBeDefined()
    expect(naRede(com({ settings: 'MANAGE' }))).toBeUndefined()
    // Com Clientes, a LGPD serve nos dois portais.
    expect(naRede(com({ settings: 'MANAGE', clients: 'VIEW' }))).toBeDefined()
  })

  // A busca da REDE fica como estava: tests/busca-universal.test.ts ("aba de Configurações pede MANAGE no
  // módulo dela") quer que Configurações em Gerenciar ache lá as abas da rede toda — vai ao Heitor.
  it('a busca da unidade segue oferecendo a aba Unidade', () => {
    const unidade = paginasDaBusca('centro', com({ settings: 'MANAGE' }), null, { daRede: true, adminDaRede: false }).map(p => p.key)
    expect(unidade).toContain('settings:unidade')
  })

  it('o resumo do cargo diz que Configurações, na unidade, é a aba Unidade', () => {
    expect(rotuloDasAbasAlcancadas(ABAS_DA_UNIDADE, pode({ settings: 'MANAGE' }))).toBe('Configurações (só Unidade)')
    expect(rotuloDasAbasAlcancadas(ABAS_DA_UNIDADE, pode({ settings: 'MANAGE', clients: 'VIEW' }))).toBe('Configurações (só Unidade e LGPD)')
    expect(rotuloDasAbasAlcancadas(ABAS_DA_REDE, pode({ settings: 'MANAGE' }))).toBeNull()
    // A coluna "Na rede" do resumo tira Configurações de quem não usa nenhuma aba de lá.
    expect(ler('components/admin/roles-editor.tsx')).toMatch(/soLeriaAsConfiguracoes\(permissions, false, ABAS_DA_REDE\)/)
  })
})

describe('A1: o aviso "valem para a rede inteira" só nas abas da rede toda', () => {
  it('não na aba Unidade nem na LGPD; nas da rede toda, para quem as muda', () => {
    const avisoNaAba = (abas as unknown as { avisoDaRedeNaAba?: (aba: string, souAdmin: boolean) => boolean }).avisoDaRedeNaAba
    expect(typeof avisoNaAba).toBe('function')
    expect(avisoNaAba!('unidade', true)).toBe(false)
    expect(avisoNaAba!('lgpd', true)).toBe(false)
    expect(avisoNaAba!('tags', true)).toBe(true)
    // Quem não é a Admin da rede lê na aba "Esta configuração é só da Admin da rede": "Alterar aqui muda…" não vale.
    expect(avisoNaAba!('tags', false)).toBe(false)
    expect(ler('app/_shared/configuracoes.tsx')).toMatch(/aviso && !umaUnidade && avisoDaRedeNaAba\(activeTab, mexeNaConfigDaRede\(ctx\)\)/)
  })
})
