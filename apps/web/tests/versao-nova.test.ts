import { describe, it, expect, vi } from 'vitest'
import { versaoNova } from '@/lib/versao/nova'

/**
 * O aviso de versão nova (o Heitor, 23/12: "avisar quando uma nova versao esta
 * disponivel com um botao para atualizar, que recarrega a pagina automaticamente").
 */
vi.mock('server-only', () => ({}))

describe('há versão nova?', () => {
  it('só quando o servidor responde uma versão diferente da desta página', () => {
    expect(versaoNova('a', 'b', null)).toBe(true)
    expect(versaoNova('a', 'a', null)).toBe(false)
  })
  it('sem saber uma das duas (no dev, ou a rede caiu), não avisa', () => {
    expect(versaoNova(null, 'b', null)).toBe(false)
    expect(versaoNova('a', null, null)).toBe(false)
  })
  it('fechado, só volta na próxima publicação', () => {
    expect(versaoNova('a', 'b', 'b')).toBe(false)
    expect(versaoNova('a', 'c', 'b')).toBe(true)
  })
})

it('/api/versao responde a versão do build, sem cache', async () => {
  vi.doMock('@/lib/versao/do-servidor', () => ({ versaoDoServidor: () => 'build-1' }))
  const { GET } = await import('@/app/api/versao/route')
  const r = GET()
  expect(await r.json()).toEqual({ versao: 'build-1' })
  expect(r.headers.get('cache-control')).toBe('no-store')
})
