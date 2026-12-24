import { describe, it, expect } from 'vitest'
import { ADMIN_MENU, BRANCH_MENU, SO_NO_MENU_DA_REDE, type MenuSection } from '@/lib/menu'
import { PARADAS, paradasDoTour } from '@/lib/tour/paradas'

/**
 * As paradas do tour do sistema (o Heitor, 14/12: "o guia leva para pagina e
 * apresenta com highlights e cartoes"). "O tour mostra o que o menu dela
 * mostra": as paradas saem das seções do menu, já filtradas pelas permissões e
 * pelo plano. Desenho: docs/superpowers/specs/2026-12-14-tour-do-sistema-design.md.
 */

const secao = (key: MenuSection['key'], label: string | null, entries: [string, string, string][]): MenuSection =>
  ({ key, label, entries: entries.map(([k, l, h]) => ({ key: k, label: l, href: h })) })

const daRede: MenuSection[] = [
  secao(null, null, [['dashboard', 'Dashboard', '/admin/dashboard']]),
  secao('atendimento', 'Atendimento', [['agenda', 'Agenda', '/admin/agenda'], ['clients', 'Clientes', '/admin/clients']]),
]
const opRede = { dashboard: '/admin/dashboard', portal: 'rede' as const, copilot: false }

describe('as paradas do tour', () => {
  it('toda entrada do menu tem a sua parada', () => {
    for (const e of [...ADMIN_MENU, ...BRANCH_MENU, ...SO_NO_MENU_DA_REDE]) expect(PARADAS[e.key], e.key).toBeDefined()
  })

  it('começa nas boas-vindas, segue o menu na ordem e fecha no topo', () => {
    const p = paradasDoTour(daRede, opRede)
    expect(p.map(x => x.chave)).toEqual(['boas-vindas', 'dashboard', 'agenda', 'clients', 'topo'])
    expect(p[0]!.href).toBe('/admin/dashboard')
    expect(p.at(-1)!.href).toBe('/admin/dashboard')
    expect(p[2]).toMatchObject({ titulo: 'Agenda', caminho: 'Atendimento → Agenda', href: '/admin/agenda', imagem: '/tour/agenda.png' })
    expect(p[1]!.caminho).toBeNull()
  })

  it('o título é o rótulo que o menu dá à pessoa', () => {
    const p = paradasDoTour([secao('atendimento', 'Atendimento', [['agenda', 'Minha agenda', '/admin/agenda']])], opRede)
    expect(p.find(x => x.chave === 'agenda')!.titulo).toBe('Minha agenda')
  })

  it('no portal da unidade, o que leva ao /admin vira só cartão', () => {
    const p = paradasDoTour([
      secao(null, null, [['dashboard', 'Dashboard', '/aurora/dashboard']]),
      secao('gestao', 'Gestão e configuração', [['automations', 'Automações', '/admin/automacoes']]),
    ], { dashboard: '/aurora/dashboard', portal: 'unidade', copilot: false })
    const a = p.find(x => x.chave === 'automations')!
    expect(a).toMatchObject({ href: null, marcas: [] })
    expect(a.texto).toContain('Fica no portal da rede.')
  })

  it('o Fechamento do dia entra no PDV; sem o PDV, ganha a parada', () => {
    const comPdv = paradasDoTour([
      secao('vendas', 'Comercial', [['pdv', 'PDV', '/admin/pdv']]),
      secao('dinheiro', 'Dinheiro e estoque', [['fechamento', 'Fechamento do dia', '/admin/pdv?fechar=1']]),
    ], opRede).map(x => x.chave)
    expect(comPdv).toContain('pdv')
    expect(comPdv).not.toContain('fechamento')
    const semPdv = paradasDoTour([secao('dinheiro', 'Dinheiro e estoque', [['fechamento', 'Fechamento do dia', '/admin/pdv?fechar=1']])], opRede).map(x => x.chave)
    expect(semPdv).toContain('fechamento')
  })

  it('a Equipe aparece uma vez', () => {
    const p = paradasDoTour([secao('gestao', 'Gestão e configuração', [['team', 'Equipe', '/admin/team'], ['team', 'Equipe', '/admin/team']])], opRede)
    expect(p.filter(x => x.chave === 'team')).toHaveLength(1)
  })

  it('o topo cita o Copilot só quando a pessoa o tem', () => {
    const sem = paradasDoTour(daRede, opRede).at(-1)!
    const com = paradasDoTour(daRede, { ...opRede, copilot: true }).at(-1)!
    expect(sem.marcas).not.toContain('topo-copilot')
    expect(com.marcas).toContain('topo-copilot')
  })

  it('cada parada destaca de um a três elementos', () => {
    for (const [k, d] of Object.entries(PARADAS)) {
      if (k === 'boas-vindas') continue
      expect(d.marcas.length, k).toBeGreaterThanOrEqual(1)
      expect(d.marcas.length, k).toBeLessThanOrEqual(3)
      for (const m of d.marcas) expect(m.startsWith(`${k}-`) || m.startsWith('topo-'), `${k}: ${m}`).toBe(true)
    }
  })

  // O Heitor, 23/12: "vamos atualizar o onboarding com as novas adicoes" (os públicos e a campanha por WhatsApp).
  it('as campanhas dizem os dois canais, o ritmo e o resultado de cada canal', () => {
    const t = PARADAS.notificacoes!.texto
    expect(t).toMatch(/aviso no celular/i)
    expect(t).toMatch(/WhatsApp/)
    expect(t).toMatch(/ritmo/i)
    expect(t).toMatch(/cada canal/i)
    // O lembrete e o aniversário de cada cliente são das Automações (MK1, 14/11), não da campanha.
    expect(t).not.toMatch(/lembrete|anivers[aá]rio/i)
  })

  it('a Agenda só promete as vistas que os dois portais têm (o mês é só da unidade)', () => {
    expect(PARADAS.agenda!.texto).toMatch(/por dia ou por semana/)
    expect(PARADAS.agenda!.texto).not.toMatch(/m[eê]s/i)
  })

  it('o público serve a várias campanhas e se refaz a cada envio', () => {
    expect(PARADAS.publicos!.texto).toMatch(/v[aá]rias campanhas/i)
    expect(PARADAS.publicos!.texto).toMatch(/a cada envio/i)
  })

  it('os templates dizem a imagem e onde são usados', () => {
    expect(PARADAS.templates!.texto).toMatch(/imagem/i)
    expect(PARADAS.templates!.texto).toMatch(/campanhas/i)
  })

  it('o texto não usa "clínica", "filial" nem nome de cargo', () => {
    for (const [k, d] of Object.entries(PARADAS))
      expect(d.texto, k).not.toMatch(/cl[ií]nica|filial|gerente|recepcionista|recep[cç][aã]o|contador/i)
  })
})
