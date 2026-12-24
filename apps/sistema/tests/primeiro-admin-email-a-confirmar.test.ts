import { describe, it, expect, vi } from 'vitest'

/**
 * Desde 23/12 o cadastro da rede entra sem provar o e-mail. O e-mail do
 * primeiro admin do sistema não vira ADMIN por esse caminho: a marca do login
 * diz que falta a confirmação, mesmo com o login liberado no Auth.
 */
const tocou = vi.fn()
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { tocou(); throw new Error('não devia chegar ao banco') } }))
vi.mock('@estetica-os/nucleo/lib/supabase/admin', () => ({ createAdminClient: () => { tocou(); throw new Error('não devia chegar ao banco') } }))
process.env.PLATAFORMA_ADMIN_EMAIL = 'admin@exemplo.invalid'
const { promoverSeForOAdmin } = await import('../lib/plataforma/primeiro-admin')

describe('o primeiro admin do sistema', () => {
  it('login com o e-mail ainda por confirmar não é promovido', async () => {
    const r = await promoverSeForOAdmin({
      id: 'u1', email: 'admin@exemplo.invalid', email_confirmed_at: '2026-12-23', app_metadata: { email_a_confirmar: true },
    })
    expect(r).toBe('nao_e_o_email')
    expect(tocou).not.toHaveBeenCalled()
  })
})
