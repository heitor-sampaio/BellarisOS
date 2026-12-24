import { describe, it, expect } from 'vitest'
import { politicaDoAppDaRede } from '@/lib/seguranca/csp'

/**
 * A tag do Google Ads guarda o clique do anúncio por `www.googleadservices.com`
 * quando a pessoa chega com `gclid`, e a CSP a barrava (o Heitor, 2026-12-24:
 * "liberar o google"). Só no cadastro, e só o caminho dos anúncios.
 */
const diretiva = (caminho: string, nome: string) =>
  politicaDoAppDaRede({ nonce: 'n', supabase: 'https://x.supabase.co', dev: false, caminho })
    .split('; ').find(d => d.startsWith(nome))!

describe('o Google Ads no cadastro', () => {
  it.each(['connect-src', 'img-src'])('%s libera o clique do anúncio na /register', nome => {
    expect(diretiva('/register', nome).split(' ')).toContain('https://www.googleadservices.com/pagead/')
  })
  it('nenhuma outra tela fala com ele', () => {
    for (const c of ['/login', '/admin/dashboard', '/setup'])
      expect(politicaDoAppDaRede({ nonce: 'n', supabase: 'https://x.supabase.co', dev: false, caminho: c })).not.toContain('googleadservices')
  })
})
