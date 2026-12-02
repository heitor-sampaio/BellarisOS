import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { NomesDaAuditoria, RegistroDaAuditoria } from '@/lib/auditoria/tipos'

/**
 * A5 da 62ª simulação (plataforma AD-13: a gravação se lê pelo FATO; vizinha
 * da A4 da 61ª). Agendar a sessão do pré-pago (`agendarUnidadePrePaga` →
 * `createAppointmentCore` → `ligarCredito`) cria o agendamento e, noutra ida
 * ao banco, na mesma requisição, liga a sessão pré-paga a ele. A Auditoria
 * mostrava duas linhas: "Agendou Fernanda para …" e "Editou a sessão pré-paga
 * (agendamento)". O fato é um só: a ligação entra na gravação que CRIOU aquele
 * agendamento (o `appointment_id` que o gatilho passa a guardar é o
 * `registro_id` do "criou"), da mesma pessoa, segundos depois, e fica no
 * detalhe. O "Usar o pré-pago" feito à parte num agendamento que já existia
 * (`agendamento_usar_credito`) liga a sessão a OUTRO agendamento e fica na
 * linha dele, mesmo com um "Agendou" da mesma cliente pouco antes (revisão
 * da 62ª). A gravação de antes, sem o `appointment_id`, não se junta.
 * Decisão do Claude, 02/12 (62ª), pela AD-13 e pela AD-12 ("cada gravação
 * como uma linha só"), como a geração do documento e a resposta da ficha
 * (`comAsRepeticoesJuntas`).
 */

const sp = (s: string) => s.replace(/ /g, ' ')
let id = 7000
const r = (x: Partial<RegistroDaAuditoria>): RegistroDaAuditoria => ({
  id: id--, criado_em: '2026-12-02T13:00:00.100Z', branch_id: 'bA', client_id: 'cF', tabela: 'appointments', operacao: 'criou',
  registro_id: null, colunas: [], antes: {}, depois: {}, ator_user_id: 'u1', ator_nome: 'Josefa', ator_tipo: 'membro',
  incompleto: false, ...x,
})
const nomes: NomesDaAuditoria = {
  clientes: { cF: 'Fernanda Queiroga', cO: 'Outra Cliente' }, membros: { uP: 'Dra. Paula' }, unidades: { bA: 'Marabá' },
  procedimentos: { pr1: 'Drenagem linfática' },
}
const agendou = (x: Partial<RegistroDaAuditoria> = {}) => r({
  registro_id: 'ag1', depois: { status: 'SCHEDULED', scheduled_at: '2026-12-03T13:00:00.000Z', procedure_id: 'pr1', professional_id: 'uP' }, ...x,
})
// A ligação: o UPDATE de `ligarCredito` (só o appointment_id), na venda de outra unidade.
const ligou = (x: Partial<RegistroDaAuditoria> = {}) => r({
  tabela: 'procedure_sale_units', operacao: 'editou', registro_id: 'su2', branch_id: 'bV', criado_em: '2026-12-02T13:00:00.350Z',
  colunas: ['appointment_id'], antes: { status: 'DISPONIVEL', appointment_id: null }, depois: { status: 'DISPONIVEL', appointment_id: 'ag1' }, ...x,
})
const FRASE = 'Agendou Fernanda Queiroga para 03/12/2026 10:00 — Drenagem linfática, com Dra. Paula'

describe('A5 da 62ª: agendar a sessão do pré-pago é uma linha só', () => {
  it('a ligação da sessão entra na gravação do agendamento, e a linha diz "Agendou"', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    // Na ordem da leitura: o id decrescente (a ligação foi gravada depois).
    const grupos = gruposDaAuditoria([ligou(), agendou()], nomes, '/marab/auditoria', 'maraba')
    expect(grupos).toHaveLength(1)
    expect(sp(grupos[0]!.oQue)).toBe(FRASE)
    expect(grupos[0]!.unidade).toBe('Marabá')
    expect(grupos[0]!.detalhes).toHaveLength(2)
  })

  it('no CSV, a linha da ligação leva a frase da gravação', async () => {
    const { linhasDoCsvDaAuditoria } = await import('@/lib/auditoria/frase')
    const linhas = linhasDoCsvDaAuditoria([ligou(), agendou()], nomes)
    expect(linhas.map(l => sp(l.gravacao || l.oQue))).toEqual([FRASE, FRASE])
  })

  it('de outra pessoa, de outra cliente ou muito depois, fica à parte', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    expect(gruposDaAuditoria([ligou({ ator_user_id: 'u2', ator_nome: 'Lindalva' }), agendou()], nomes, '/x', 'x')).toHaveLength(2)
    expect(gruposDaAuditoria([ligou({ client_id: 'cO' }), agendou()], nomes, '/x', 'x')).toHaveLength(2)
    expect(gruposDaAuditoria([ligou({ criado_em: '2026-12-02T13:05:00.000Z' }), agendou()], nomes, '/x', 'x')).toHaveLength(2)
  })

  it('o "Usar o pré-pago" noutro agendamento, pouco depois de um "Agendou" da mesma cliente, fica na linha dele', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    // `agendamento_usar_credito` no agendamento ag9, que já existia; o preço já era o da sessão (só a ligação se audita).
    const usou = ligou({ criado_em: '2026-12-02T13:01:30.000Z', depois: { status: 'DISPONIVEL', appointment_id: 'ag9' } })
    expect(gruposDaAuditoria([usou, agendou()], nomes, '/x', 'x')).toHaveLength(2)
  })

  it('a ligação de outro agendamento não se junta, nem dentro da janela', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    expect(gruposDaAuditoria([ligou({ depois: { status: 'DISPONIVEL', appointment_id: 'ag9' } }), agendou()], nomes, '/x', 'x')).toHaveLength(2)
  })

  it('a janela é de segundos: a ligação 30 s depois do agendamento fica à parte', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    expect(gruposDaAuditoria([ligou({ criado_em: '2026-12-02T13:00:30.100Z' }), agendou()], nomes, '/x', 'x')).toHaveLength(2)
  })

  it('a gravação de antes (sem o appointment_id guardado) não se junta', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const antiga = ligou({ antes: { status: 'DISPONIVEL' }, depois: { status: 'DISPONIVEL' } })
    expect(gruposDaAuditoria([antiga, agendou()], nomes, '/x', 'x')).toHaveLength(2)
  })

  it('o cancelamento da sessão não entra no agendamento', async () => {
    const { gruposDaAuditoria } = await import('@/lib/auditoria/frase')
    const cancelou = ligou({ colunas: ['status', 'cancelled_at', 'cancel_reason'], depois: { status: 'CANCELADA', appointment_id: 'ag1' } })
    expect(gruposDaAuditoria([cancelou, agendou()], nomes, '/x', 'x')).toHaveLength(2)
  })

  it('o gatilho de procedure_sale_units passa a guardar o appointment_id, com a situação (a migration da faixa da Auditoria)', () => {
    const pasta = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')
    const arquivo = readdirSync(pasta).find(f => /^202701111\d{5}_auditoria_a_sessao_pre_paga_guarda_o_agendamento\.sql$/.test(f))
    expect(arquivo, 'a migration da faixa 20270111100001–20270111199999').toBeTruthy()
    const sql = readFileSync(path.join(pasta, arquivo!), 'utf8')
    for (const op of ['ins', 'upd', 'del']) {
      expect(sql).toMatch(new RegExp(`create trigger auditoria_${op}[\\s\\S]*?on public\\.procedure_sale_units[\\s\\S]*?private\\.auditar\\('normal', '', 'status,appointment_id', 'procedure_sales:sale_id', ''\\)`))
    }
    expect(sql.trimEnd()).toMatch(/notify pgrst, 'reload schema';$/)
  })
})
