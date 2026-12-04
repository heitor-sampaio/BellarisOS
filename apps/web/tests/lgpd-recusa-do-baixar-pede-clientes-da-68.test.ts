import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))

/**
 * A9 da 68ª simulação (crm-inbox:LG-10; princípio 7): a recusa do "Baixar"
 * para quem tem Clientes em Ver dizia "pede o Clientes em Gerenciar". A
 * permissão se diz como no resto do sistema: "pede Clientes em Gerenciar".
 */
describe('A9 da 68ª: a recusa do Baixar diz a permissão sem o artigo', () => {
  it('o aviso da volta à tela', async () => {
    const { AVISOS_DA_URL } = await import('@/lib/aviso-da-url')
    expect(AVISOS_DA_URL['lgpd-sem-acesso']).toBe('Baixar o pacote de dados pede Clientes em Gerenciar.')
  })

  it('a recusa das actions', async () => {
    const { textoDaRecusaDoBaixar } = await import('@/lib/lgpd/baixar-o-pacote')
    expect(textoDaRecusaDoBaixar('sem-acesso', false)).toBe('Baixar o pacote pede Clientes em Gerenciar.')
  })
})
