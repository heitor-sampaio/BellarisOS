import { describe, it, expect, vi } from 'vitest'
import { ligarPushDaEquipe, destinoDoToque } from '@/lib/app-nativo/push-da-equipe'

/**
 * O push da EQUIPE no app Android (a topbar). Até 2026-12-03:
 * - o `register()` rodava ANTES do listener de 'registration' — o token que
 *   chega nesse meio-tempo se perdia, e o aparelho não ficava registrado;
 * - ninguém tratava o toque na notificação: o aviso com `data.url` (assinatura,
 *   acesso do suporte) abria o app na tela em que ele estava. No navegador, o
 *   `sw.js` abre o `data.url` no clique; o app passa a fazer o mesmo.
 */
function pushFalso(permissao: 'granted' | 'denied' = 'granted') {
  const ordem: string[] = []
  const ouvintes = new Map<string, (x: unknown) => void>()
  const removidos: string[] = []
  const push = {
    requestPermissions: vi.fn(async () => ({ receive: permissao })),
    register: vi.fn(async () => { ordem.push('register') }),
    addListener: vi.fn(async (evento: string, cb: (x: unknown) => void) => {
      ordem.push(`ouvir:${evento}`)
      ouvintes.set(evento, cb)
      return { remove: async () => { removidos.push(evento) } }
    }),
  }
  return { push, ordem, ouvintes, removidos }
}

const toque = (data: Record<string, string>) => ({ notification: { data } })

describe('ligarPushDaEquipe', () => {
  it('ouve o token ANTES de registrar o aparelho', async () => {
    const f = pushFalso()
    await ligarPushDaEquipe({ push: f.push, salvarToken: vi.fn(), abrir: vi.fn() })
    expect(f.ordem.indexOf('ouvir:registration')).toBeGreaterThanOrEqual(0)
    expect(f.ordem.indexOf('ouvir:registration')).toBeLessThan(f.ordem.indexOf('register'))
  })

  it('salva o token que o aparelho recebe', async () => {
    const f = pushFalso()
    const salvarToken = vi.fn(async () => {})
    await ligarPushDaEquipe({ push: f.push, salvarToken, abrir: vi.fn() })
    f.ouvintes.get('registration')!({ value: 'tok-123' })
    expect(salvarToken).toHaveBeenCalledWith('tok-123')
  })

  it('tocar no aviso abre a tela do data.url', async () => {
    const f = pushFalso()
    const abrir = vi.fn()
    await ligarPushDaEquipe({ push: f.push, salvarToken: vi.fn(), abrir })
    f.ouvintes.get('pushNotificationActionPerformed')!(toque({ url: '/admin/settings?tab=suporte' }))
    expect(abrir).toHaveBeenCalledWith('/admin/settings?tab=suporte')
  })

  it('sem permissão, não registra nem ouve nada', async () => {
    const f = pushFalso('denied')
    await ligarPushDaEquipe({ push: f.push, salvarToken: vi.fn(), abrir: vi.fn() })
    expect(f.push.register).not.toHaveBeenCalled()
    expect(f.push.addListener).not.toHaveBeenCalled()
  })

  it('a limpeza tira os ouvintes', async () => {
    const f = pushFalso()
    const limpar = await ligarPushDaEquipe({ push: f.push, salvarToken: vi.fn(), abrir: vi.fn() })
    await limpar()
    expect(f.removidos.sort()).toEqual(['pushNotificationActionPerformed', 'registration'])
  })
})

describe('destinoDoToque', () => {
  it('aceita a chave url (avisos da equipe) e a link (avisos da cliente)', () => {
    expect(destinoDoToque({ url: '/admin/settings?tab=assinatura' })).toBe('/admin/settings?tab=assinatura')
    expect(destinoDoToque({ link: '/clinica/cliente/pre-atendimento' })).toBe('/clinica/cliente/pre-atendimento')
  })

  it('só caminho deste app: endereço de fora não abre', () => {
    expect(destinoDoToque({ url: 'https://evil.com' })).toBeNull()
    expect(destinoDoToque({ url: '//evil.com' })).toBeNull()
    expect(destinoDoToque({ url: '/\\evil.com' })).toBeNull()
  })

  it('sem destino, null', () => {
    expect(destinoDoToque(undefined)).toBeNull()
    expect(destinoDoToque({})).toBeNull()
  })
})
