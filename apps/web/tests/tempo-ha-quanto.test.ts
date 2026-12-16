import { describe, it, expect } from 'vitest'
import { haQuanto } from '../../../packages/utils/src/crm-metrics'

/** A foto do inbox para o site (Conferência 2, 16/12) mostrou "Última interação há agora". */
describe('haQuanto', () => {
  it('o que acabou de acontecer não é "há agora"', () => {
    expect([0, 30, 59].map(haQuanto)).toEqual(['há menos de 1min', 'há menos de 1min', 'há menos de 1min'])
  })
  it('o resto é o tempo curto de sempre', () => {
    expect([720, 3 * 3600, 5 * 86400].map(haQuanto)).toEqual(['há 12min', 'há 3h', 'há 5d'])
  })
})
