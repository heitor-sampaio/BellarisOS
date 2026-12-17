import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Duas pessoas do CRM com o mesmo telefone, uma com ficha e outra sem: a
 * mensagem nova caía em qualquer uma (o `limit 1` sem ordem do gatilho
 * `fn_conversa_ganha_contato`), e na Conferência 2 (CR7) foi para a que não
 * tem ficha. Cai na que tem ficha, sempre (o Heitor, 17/12, fora da lista:
 * "Corrigir"). A mesma régua na oportunidade que a conversa nova leva
 * (`resolveConversation`, passo 2).
 */

const MIGRATIONS = resolve(__dirname, '../../../supabase/migrations')
const ARQUIVO = '20270207500001_mensagem_cai_na_pessoa_com_ficha.sql'
const sql = existsSync(join(MIGRATIONS, ARQUIVO)) ? readFileSync(join(MIGRATIONS, ARQUIVO), 'utf8') : ''
const codigo = sql.replace(/--[^\n]*/g, '')

describe('a mensagem do telefone de duas pessoas cai na que tem ficha', () => {
  it('a migration existe', () => {
    expect(sql, `supabase/migrations/${ARQUIVO}`).not.toBe('')
  })

  it('o gatilho escolhe a pessoa com ficha, depois a mais antiga (no corpo VIVO, com a conferência)', () => {
    expect(codigo).toMatch(/create or replace function pg_temp\.trocar_no_corpo/)
    expect(codigo).toMatch(/'public\.fn_conversa_ganha_contato\(\)'::regprocedure/)
    expect(codigo).toMatch(/raise exception/)
    expect(codigo).toMatch(/order by \(c\.client_id is null\), c\.created_at, c\.id\s+limit 1/)
  })

  it('termina recarregando o esquema', () => {
    expect(codigo).toMatch(/notify pgrst, 'reload schema';\s*$/)
  })

  it('a oportunidade do telefone: a da pessoa com ficha, depois a com ficha, depois a mais antiga', async () => {
    const { oportunidadeDoTelefone } = await import('@/lib/inbox/oportunidade-do-telefone')
    const sem   = { id: 'l1', name: 'Outra Pessoa', client_id: null, created_at: '2026-12-01T10:00:00Z', pessoa: { client_id: null } }
    const com   = { id: 'l2', name: 'Helena',       client_id: null, created_at: '2026-12-02T10:00:00Z', pessoa: { client_id: 'f1' } }
    const ficha = { id: 'l3', name: 'Helena card',  client_id: 'f1', created_at: '2026-12-03T10:00:00Z', pessoa: null }
    expect(oportunidadeDoTelefone([sem, com])?.id).toBe('l2')
    expect(oportunidadeDoTelefone([com, sem])?.id).toBe('l2')
    expect(oportunidadeDoTelefone([sem, ficha])?.id).toBe('l3')
    expect(oportunidadeDoTelefone([{ ...sem, id: 'l4', created_at: '2026-12-05T10:00:00Z' }, sem])?.id).toBe('l1')
    expect(oportunidadeDoTelefone([])).toBeNull()
  })

  it('resolveConversation lê as oportunidades do telefone e escolhe por ela, sem limit 1 às cegas', () => {
    const fonte = readFileSync(resolve(__dirname, '../lib/inbox/resolve-conversation.ts'), 'utf8')
    expect(fonte).toMatch(/oportunidadeDoTelefone\(/)
  })
})
