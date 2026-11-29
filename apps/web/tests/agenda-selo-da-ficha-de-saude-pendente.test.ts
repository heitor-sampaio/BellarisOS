import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('server-only', () => ({}))

/**
 * FI-08 ("conta como pendente, mesmo dentro da validade, em todo lugar que diz a
 * situação") e AT-03: a janela do agendamento passou a dizer "Ficha de saúde
 * pendente" da respondida sem a obrigatória de agora (D7 da 47ª), mas o selo do
 * bloco na agenda (`selosDaFicha`) seguia dizendo RESPONDIDA. Vale a mesma conta
 * do "Finalizar" (`obrigatoriasDaFichaDeSaudeQueFaltam`), para o agendamento que
 * ainda vai acontecer; o encerrado guarda o selo de respondida (a pendência é de
 * hoje).
 */

type Filtros = Record<string, unknown>
let responder: (tabela: string, filtros: Filtros) => unknown = () => null
function consulta(tabela: string) {
  const filtros: Filtros = {}
  const cadeia: Record<string, unknown> = {}
  const devolve = () => cadeia
  for (const m of ['select', 'gt', 'gte', 'lt', 'lte', 'not', 'or', 'order', 'range', 'limit', 'is', 'contains', 'filter'])
    cadeia[m] = devolve
  cadeia.eq = (col: string, v: unknown) => { filtros[col] = v; return cadeia }
  cadeia.neq = (col: string, v: unknown) => { filtros[`neq:${col}`] = v; return cadeia }
  cadeia.in = (col: string, v: unknown) => { filtros[`in:${col}`] = v; return cadeia }
  cadeia.maybeSingle = () => { filtros.__um = true; return cadeia }
  cadeia.single = devolve
  cadeia.then = (ok: (r: { data: unknown; error: null }) => unknown) => ok({ data: responder(tabela, filtros), error: null })
  return cadeia
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => consulta(t) }) }))

const fichaDaRede = {
  id: 'f1', name: 'Ficha de saúde',
  schema: { rows: [
    { id: 'r1', fields: [{ id: 'alergia', type: 'text', label: 'Tem alergia?', required: true }] },
    { id: 'r2', fields: [{ id: 'procedimento', type: 'text', label: 'Fez algum procedimento?', required: true }] },
  ] },
}
const antiga = { versao: 2, ficha: { formId: 'f1', nome: 'Ficha de saúde', rows: [fichaDaRede.schema.rows[0]] }, respostas: { alergia: 'Não' } }
const completa = { versao: 2, ficha: { formId: 'f1', nome: 'Ficha de saúde', rows: fichaDaRede.schema.rows }, respostas: { alergia: 'Não', procedimento: 'Não' } }

beforeEach(() => {
  responder = (tabela, f) => {
    if (tabela === 'pre_atendimentos' && f.status === 'PENDENTE') return []
    if (tabela === 'pre_atendimentos' && f.status === 'RESPONDIDO') return [{ appointment_id: 'a-antiga' }, { appointment_id: 'a-completa' }, { appointment_id: 'a-concluido' }]
    if (tabela === 'forms') return fichaDaRede
    if (tabela === 'medical_records') {
      const todas = [{ client_id: 'c-antiga', general_anamnesis: antiga }, { client_id: 'c-completa', general_anamnesis: completa }]
      const ids = f['in:client_id'] as string[] | undefined
      if (f.__um) return todas.find(m => m.client_id === f.client_id) ?? null
      return ids ? todas.filter(m => ids.includes(m.client_id)) : todas
    }
    return []
  }
})

describe('o selo da ficha de saúde no bloco da agenda', () => {
  it('a respondida sem a obrigatória de agora é PENDENTE, como na janela e no "Finalizar"', async () => {
    const { selosDaFicha } = await import('@/lib/pre-atendimento/selos')
    const selos = await selosDaFicha('t1', [
      { id: 'a-antiga', client_id: 'c-antiga', status: 'SCHEDULED' },
      { id: 'a-completa', client_id: 'c-completa', status: 'CONFIRMED' },
    ])
    expect(selos['a-antiga']).toBe('PENDENTE')
    expect(selos['a-completa']).toBe('RESPONDIDA')
  })

  it('o agendamento encerrado guarda o selo de respondida (a pendência é de hoje)', async () => {
    const { selosDaFicha } = await import('@/lib/pre-atendimento/selos')
    const selos = await selosDaFicha('t1', [{ id: 'a-concluido', client_id: 'c-antiga', status: 'COMPLETED' }])
    expect(selos['a-concluido']).toBe('RESPONDIDA')
  })
})
