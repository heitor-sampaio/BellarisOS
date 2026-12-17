import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { observacaoDaCliente, OBSERVACAO_DA_CLIENTE_MAX } from '@/lib/appointments/observacao-da-cliente'

/**
 * AG-47 (o Heitor, 17/12, fora da lista: "Corrigir"): a cliente pode mandar
 * observações ao agendar pelo app, e o agendar não tinha o campo. O campo é
 * opcional e grava onde a equipe já lê a observação da cliente
 * (`appointments.client_notes`, "Solicitação da cliente" na tela do
 * atendimento).
 */
const WEB = join(__dirname, '..')
const fonte = (p: string) => readFileSync(join(WEB, p), 'utf8')

describe('a observação da cliente ao agendar pelo app', () => {
  it('é opcional: vazio vira nulo; o texto vai sem espaços nas pontas e com um teto', () => {
    expect(observacaoDaCliente('')).toBeNull()
    expect(observacaoDaCliente('   ')).toBeNull()
    expect(observacaoDaCliente(undefined)).toBeNull()
    expect(observacaoDaCliente('  Tenho alergia a látex  ')).toBe('Tenho alergia a látex')
    expect(observacaoDaCliente('x'.repeat(OBSERVACAO_DA_CLIENTE_MAX + 50))).toHaveLength(OBSERVACAO_DA_CLIENTE_MAX)
  })

  it('o Confirmar do app tem o campo e o envia', () => {
    const w = fonte('components/client-portal/new-appointment-wizard.tsx')
    expect(w).toMatch(/<textarea[^>]*data-observacao-da-cliente/)
    expect(w).toMatch(/createClientAppointment\(\{[^}]*observacao/)
  })

  it('a action grava em client_notes pelo núcleo da agenda', () => {
    const a = fonte('actions/appointments.ts')
    const acao = a.slice(a.indexOf('export async function createClientAppointment'), a.indexOf('export async function getSchedulingDaySlots'))
    expect(acao).toMatch(/clientNotes:\s*observacaoDaCliente\(params\.observacao\)/)
    const nucleo = fonte('lib/appointments/core.ts')
    expect(nucleo).toMatch(/client_notes:\s*input\.clientNotes \?\? null/)
  })

  it('a sessão de pacote (a função do banco) também grava a observação', () => {
    const pasta = join(WEB, '..', '..', 'supabase', 'migrations')
    const m = readdirSync(pasta).filter(f => f.startsWith('202702071')).map(f => readFileSync(join(pasta, f), 'utf8')).join('\n')
    expect(m).toMatch(/agendamento_criar_na_sessao_de_pacote/)
    expect(m).toMatch(/client_notes/)
  })
})
