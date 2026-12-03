import { describe, it, expect } from 'vitest'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * A4 da 67ª (AD-08, princípio 3): salvar o plano regrava as sessões (a função
 * apaga as do plano e grava as da tela, `20261124950001`). Na mesma gravação
 * ficam 3 "apagou" e 3 "criou" para um plano de 3 sessões, e a frase do pai
 * contava as 6 linhas: "Editou o plano de tratamento (6 sessões)".
 *
 * A conta das filhas é o que o pai tem depois da gravação: as criadas e as
 * editadas, cada registro uma vez. Só apagadas, a frase diz que apagou
 * (decisão do Claude, 03/12).
 */
let id = 9900
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-03T15:29:16.639Z', branch_id: 'b1', client_id: 'c1', tabela: 'treatment_plan_sessions',
  operacao: 'criou', registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Dra. Cleusa',
  ator_tipo: 'membro', incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: { c1: 'Dona Cida' }, membros: {}, unidades: { b1: 'Centro' }, fusos: { b1: 'America/Sao_Paulo' },
}
const plano = r({ tabela: 'treatment_plans', operacao: 'editou', registro_id: 'tp1', colunas: ['total'] })
const sessao = (n: number, operacao: RegistroDaAuditoria['operacao']) => r({ registro_id: `s${operacao}${n}`, operacao })

describe('A4 da 67ª: as sessões do plano regravadas contam uma vez', () => {
  it('3 apagadas e 3 criadas no plano de 3: "3 sessões", não "6 sessões"', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const frase = fraseDoGrupo([plano, sessao(1, 'apagou'), sessao(2, 'apagou'), sessao(3, 'apagou'),
      sessao(1, 'criou'), sessao(2, 'criou'), sessao(3, 'criou')], nomes)
    expect(frase).toContain('3 sessões')
    expect(frase).not.toContain('6 sessões')
  })

  it('o mesmo registro em duas linhas conta uma vez', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const frase = fraseDoGrupo([plano, r({ registro_id: 's9', operacao: 'criou' }), r({ registro_id: 's9', operacao: 'editou' })], nomes)
    expect(frase).toContain('1 sessão')
  })

  it('só apagadas: diz que apagou', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const frase = fraseDoGrupo([plano, sessao(1, 'apagou'), sessao(2, 'apagou')], nomes)
    expect(frase).toContain('apagou 2 sessões')
  })
})
