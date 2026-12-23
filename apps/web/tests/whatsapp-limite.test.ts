import { describe, expect, it } from 'vitest'
import { lerNivel } from '@/lib/whatsapp/limite-nivel'

describe('o limite que a Meta devolve', () => {
  it.each([['TIER_250', 250], ['TIER_2K', 2000], ['TIER_10K', 10_000], ['TIER_100K', 100_000], ['TIER_UNLIMITED', -1], [1000, 1000], ['1000', 1000]])('%s = %s', (v, n) => expect(lerNivel(v)).toBe(n))
  it.each([[null], [undefined], ['TIER_NOVO'], [''], [{}], [0]])('%s não se adivinha', v => expect(lerNivel(v)).toBeNull())
})
