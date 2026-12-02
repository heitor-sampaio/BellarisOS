import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * A6 da 62ª simulação (plataforma AD-13: "a linha diz o fato"). Ligar o
 * Peeling à Sala 2 de Marabá no cadastro do procedimento saía "Criou a sala do
 * procedimento · Da rede", sem a sala nem o procedimento: o gatilho de
 * `procedure_rooms` não guardava valor nenhum (e, sem coluna `id`, nem o
 * registro). Como o "Quem realiza" (A15 da 39ª), ele passa a guardar
 * `room_id` e `procedure_id` (só os ids; os nomes se leem na hora de mostrar),
 * e a frase diz "Marcou a sala Sala 2 em Marabá para Peeling" / "Tirou a sala
 * … de Peeling". A gravação de antes, sem os ids, diz "uma sala" e "o
 * procedimento". Decisão do Claude, 02/12 (62ª), pela AD-13.
 */

let id = 6000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-02T12:00:00.000Z', branch_id: null, client_id: null, tabela: 'procedure_rooms', operacao: 'criou',
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Valdirene', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: {}, membros: {}, unidades: { bM: 'Marabá', bP: 'Parauapebas' },
  procedimentos: { pPe: 'Peeling químico' },
  salas: { s2: 'Sala 2', sI: 'Ipê', sJ: 'Jatobá' },
  unidadesDasSalas: { s2: 'bM', sI: 'bM', sJ: 'bP' },
}

describe('A6 da 62ª: a sala do procedimento diz qual sala e de qual procedimento', () => {
  it('marcar uma sala', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([r({ depois: { room_id: 's2', procedure_id: 'pPe' } })], nomes))
      .toBe('Marcou a sala Sala 2 em Marabá para Peeling químico')
  })
  it('tirar uma sala', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([r({ operacao: 'apagou', antes: { room_id: 's2', procedure_id: 'pPe' } })], nomes))
      .toBe('Tirou a sala Sala 2 em Marabá de Peeling químico')
  })
  it('várias de uma vez, cada uma com a unidade dela', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    const linhas = ['sI', 'sJ'].map(s => r({ depois: { room_id: s, procedure_id: 'pPe' } }))
    expect(fraseDoGrupo(linhas, nomes)).toBe('Marcou as salas Ipê em Marabá e Jatobá em Parauapebas para Peeling químico')
  })
  it('a gravação de antes (sem os ids) diz "uma sala" e "o procedimento"', async () => {
    const { fraseDoGrupo } = await import('@/lib/auditoria/frase')
    expect(fraseDoGrupo([r({})], nomes)).toBe('Marcou uma sala para o procedimento')
    // Com a contração: "do procedimento", nunca "de o procedimento".
    expect(fraseDoGrupo([r({ operacao: 'apagou' })], nomes)).toBe('Tirou uma sala do procedimento')
  })
  it('a leitura busca o nome e a unidade da sala ligada', () => {
    const leitura = readFileSync(path.join(__dirname, '..', 'lib/auditoria/leitura.ts'), 'utf8')
    expect(leitura).toMatch(/r\.tabela === 'procedure_rooms'/)
    expect(leitura).toMatch(/unidadesDasSalas/)
  })
  it('o gatilho de procedure_rooms passa a guardar a sala e o procedimento (a migration da faixa da Auditoria)', () => {
    const pasta = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')
    const arquivo = readdirSync(pasta).find(f => /^202701111\d{5}_auditoria_a_sala_do_procedimento\.sql$/.test(f))
    expect(arquivo, 'a migration da faixa 20270111100001–20270111199999').toBeTruthy()
    const sql = readFileSync(path.join(pasta, arquivo!), 'utf8')
    for (const op of ['ins', 'upd', 'del']) {
      expect(sql).toMatch(new RegExp(`create trigger auditoria_${op}[\\s\\S]*?on public\\.procedure_rooms[\\s\\S]*?private\\.auditar\\('normal', '', 'room_id,procedure_id', '', 'procedure_id,room_id'\\)`))
    }
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})
