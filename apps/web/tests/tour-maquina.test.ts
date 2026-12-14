import { describe, it, expect } from 'vitest'
import { passo, FECHADO } from '@/lib/tour/maquina'
import type { ParadaDoTour } from '@/lib/tour/paradas'

/**
 * O que o tour faz a cada clique (desenho do tour, 14/12): o cartão de
 * boas-vindas não bloqueia a tela; "Começar" leva à primeira parada; cada
 * passo grava onde a pessoa está; "Pronto" conclui e volta ao Dashboard;
 * "Agora não" e o ✕ nas boas-vindas pulam; o ✕, o Esc e sair da página no
 * meio guardam a parada. A tela (o DOM) é provada no E2E (e2e/tour.spec.ts).
 */
const p = (chave: string, href: string | null): ParadaDoTour =>
  ({ chave, titulo: chave, texto: '', caminho: null, href, marcas: [], imagem: `/tour/${chave}.png` })
const paradas = [p('boas-vindas', '/admin/dashboard'), p('dashboard', '/admin/dashboard'), p('agenda', '/admin/agenda'), p('automations', null), p('topo', '/admin/dashboard')]

describe('o tour, clique a clique', () => {
  it('abre sozinho nas boas-vindas, sem escurecer, e já conta como aberto', () => {
    const r = passo(paradas, FECHADO, { tipo: 'abrir-sozinho' })
    expect(r.tela).toEqual({ modo: 'boas-vindas', indice: 0 })
    expect(r.efeito).toEqual({ gravar: ['em_andamento', 'boas-vindas'] })
  })

  it('"Começar" leva à primeira parada e escurece', () => {
    const r = passo(paradas, { modo: 'boas-vindas', indice: 0 }, { tipo: 'comecar' })
    expect(r.tela).toEqual({ modo: 'guiando', indice: 1 })
    expect(r.efeito).toEqual({ gravar: ['em_andamento', 'dashboard'], navegar: '/admin/dashboard' })
  })

  it('"Próximo" navega e grava a parada nova', () => {
    const r = passo(paradas, { modo: 'guiando', indice: 1 }, { tipo: 'proximo' })
    expect(r.tela.indice).toBe(2)
    expect(r.efeito).toEqual({ gravar: ['em_andamento', 'agenda'], navegar: '/admin/agenda' })
  })

  it('parada sem endereço mostra o cartão sem navegar', () => {
    const r = passo(paradas, { modo: 'guiando', indice: 2 }, { tipo: 'proximo' })
    expect(r.tela.indice).toBe(3)
    expect(r.efeito.navegar).toBeUndefined()
  })

  it('"Anterior" não volta para as boas-vindas', () => {
    expect(passo(paradas, { modo: 'guiando', indice: 1 }, { tipo: 'anterior' }).tela.indice).toBe(1)
    expect(passo(paradas, { modo: 'guiando', indice: 3 }, { tipo: 'anterior' }).tela.indice).toBe(2)
  })

  it('"Pronto" na última conclui e volta ao Dashboard', () => {
    const r = passo(paradas, { modo: 'guiando', indice: 4 }, { tipo: 'proximo' })
    expect(r.tela).toEqual(FECHADO)
    expect(r.efeito).toEqual({ gravar: ['concluido', null], navegar: '/admin/dashboard' })
  })

  it('"Agora não" e o ✕ nas boas-vindas pulam', () => {
    for (const tipo of ['agora-nao', 'fechar'] as const) {
      const r = passo(paradas, { modo: 'boas-vindas', indice: 0 }, { tipo })
      expect(r.tela, tipo).toEqual(FECHADO)
      expect(r.efeito, tipo).toEqual({ gravar: ['pulado', null] })
    }
  })

  it('o ✕ ou o Esc no meio guardam a parada', () => {
    const r = passo(paradas, { modo: 'guiando', indice: 2 }, { tipo: 'fechar' })
    expect(r.tela).toEqual(FECHADO)
    expect(r.efeito).toEqual({ gravar: ['em_andamento', 'agenda'] })
  })

  it('sair da página no meio (o menu) fecha e guarda a parada', () => {
    const r = passo(paradas, { modo: 'guiando', indice: 2 }, { tipo: 'saiu-da-pagina' })
    expect(r.tela).toEqual(FECHADO)
    expect(r.efeito).toEqual({ gravar: ['em_andamento', 'agenda'] })
  })

  it('sair da página com as boas-vindas abertas não muda nada (o cartão não bloqueia)', () => {
    const r = passo(paradas, { modo: 'boas-vindas', indice: 0 }, { tipo: 'saiu-da-pagina' })
    expect(r.tela).toEqual({ modo: 'boas-vindas', indice: 0 })
    expect(r.efeito).toEqual({})
  })

  it('a Ajuda reabre de onde parou', () => {
    const r = passo(paradas, FECHADO, { tipo: 'reabrir', indice: 2 })
    expect(r.tela).toEqual({ modo: 'guiando', indice: 2 })
    expect(r.efeito).toEqual({ gravar: ['em_andamento', 'agenda'], navegar: '/admin/agenda' })
  })

  it('a Ajuda, do início, reabre nas boas-vindas', () => {
    const r = passo(paradas, FECHADO, { tipo: 'reabrir', indice: 0 })
    expect(r.tela).toEqual({ modo: 'boas-vindas', indice: 0 })
  })

  it('o fim do setup começa direto na primeira parada', () => {
    const r = passo(paradas, FECHADO, { tipo: 'comecar' })
    expect(r.tela).toEqual({ modo: 'guiando', indice: 1 })
  })

  it('fechado, o que não abre não faz nada', () => {
    for (const tipo of ['proximo', 'anterior', 'fechar', 'agora-nao', 'saiu-da-pagina'] as const)
      expect(passo(paradas, FECHADO, { tipo }), tipo).toEqual({ tela: FECHADO, efeito: {} })
  })
})
