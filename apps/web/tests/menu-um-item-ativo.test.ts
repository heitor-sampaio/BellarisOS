import { describe, it, expect } from 'vitest'
import { hrefAtivo } from '@/lib/menu'

/** Públicos mora dentro de Notificações no endereço: só o item da tela fica aceso, não os dois. */
describe('o item ativo do menu', () => {
  const hrefs = ['/admin/notificacoes', '/admin/notificacoes/publicos', '/admin/templates']
  it('vale o endereço mais específico', () => {
    expect(hrefAtivo('/admin/notificacoes/publicos/novo', hrefs)).toBe('/admin/notificacoes/publicos')
    expect(hrefAtivo('/admin/notificacoes/publicos', hrefs)).toBe('/admin/notificacoes/publicos')
    expect(hrefAtivo('/admin/notificacoes/nova', hrefs)).toBe('/admin/notificacoes')
  })
  it('não confunde o começo do nome, nem inventa item', () => {
    expect(hrefAtivo('/admin/templates-antigos', hrefs)).toBeNull()
    expect(hrefAtivo('/admin/agenda', hrefs)).toBeNull()
  })
})
