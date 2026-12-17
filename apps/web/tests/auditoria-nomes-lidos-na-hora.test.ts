import { describe, it, expect } from 'vitest'
import { fraseDaAuditoria } from '@/lib/auditoria/frase'
import type { RegistroDaAuditoria, NomesDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * AD-08, da conferência das regras sem teste (17/12): os nomes da linha da
 * Auditoria se leem na hora de mostrar. A mesma linha gravada sai com o nome
 * que a cliente e a unidade têm AGORA; o nome antigo não fica guardado nela.
 * (A anonimização pela LGPD, que a regra também cita, não existe no sistema:
 * quando existir, vale por este mesmo caminho.)
 */

const linha: RegistroDaAuditoria = {
  id: 1, criado_em: '2026-12-17T13:00:00Z', branch_id: 'u1', client_id: 'c1',
  tabela: 'appointments', operacao: 'criou', registro_id: 'a1',
  colunas: [], antes: {}, depois: {}, ator_user_id: null,
  ator_nome: 'Ana', ator_tipo: 'membro', incompleto: false,
}
const nomes = (cliente: string, unidade: string): NomesDaAuditoria =>
  ({ clientes: { c1: cliente }, membros: {}, unidades: { u1: unidade } })

describe('AD-08: os nomes da Auditoria são os de agora', () => {
  it('AD-08: a mesma linha muda de nome quando a cliente muda de nome', () => {
    const antes = fraseDaAuditoria(linha, nomes('Maria Souza', 'Centro'))
    const depois = fraseDaAuditoria(linha, nomes('Maria Souza Lima', 'Centro'))
    expect(antes).toContain('Maria Souza')
    expect(depois).toContain('Maria Souza Lima')
    expect(antes).not.toBe(depois)
  })

})
