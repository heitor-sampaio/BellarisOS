import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D2 da 47ª simulação (AG-43: "o servidor confere a sala escolhida em todo
 * caminho (ativa na unidade, usada para o procedimento e livre no horário)"):
 * a Drenagem passou a ser feita só na Sala 2, e a B06, marcada antes na Sala de
 * Maca, foi remarcada e continuou lá, sem aviso nem recusa. O marcado guarda a
 * sala que tinha (PC-10); REMARCAR é encaixar de novo, e confere a sala como a
 * criação confere (`recusaDaSala`): a que não serve mais é recusada no
 * servidor, e a janela de remarcar oferece as salas que servem, livres no
 * horário novo (as listas só oferecem o que está livre — R13/R14), ou sem sala
 * (a sala é opcional, H1). No app, a sala de antes só fica se ainda serve.
 * Decisão do Claude, 29/11, pela AG-43 e pela PC-10.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const trecho = (texto: string, de: string, ate: string) => texto.slice(texto.indexOf(de), texto.indexOf(ate, texto.indexOf(de) + 1))

describe('o remarcar da equipe confere a sala do procedimento', () => {
  const alteracoes = fonte('lib/appointments/alteracoes.ts')
  const remarcar = trecho(alteracoes, 'export async function remarcarCore', 'export async function mudarUnidadeCore')
  it('o núcleo confere a sala que fica (a do agendamento) pelo recusaDaSala, ao mudar o horário', () => {
    expect(remarcar).toMatch(/recusaDaSala\(admin, \{ branchId: existente\.branch_id, roomId: existente\.room_id, procedureId/)
    expect(remarcar).toMatch(/RECUSA_DA_SALA_QUE_NAO_SERVE/)
  })
  it('a sala escolhida no remarcar passa pelas peças (ativa, da unidade e do procedimento) e pela ocupação', () => {
    expect(remarcar).toMatch(/roomId\?: string \| null/)
    expect(remarcar).toMatch(/conferirPecasDoAgendamento\(admin, ctx, \{ branchId: existente\.branch_id, roomId: input\.roomId, procedureId/)
    expect(remarcar).toMatch(/room_id: input\.roomId/)
  })
  it('a action passa a sala do formulário só quando a janela a mostrou', () => {
    const acoes = fonte('actions/appointments.ts')
    const action = trecho(acoes, 'export async function rescheduleAppointment', 'export async function unidadesAoAlcance')
    expect(action).toMatch(/formData\.has\('room_id'\)/)
    expect(action).toMatch(/remarcarCore\(createAdminClient\(\), ctx, \{ appointmentId, scheduledAt, professionalId: professionalId \|\| null, roomId \}\)/)
  })
  it('o aviso do remarcar diz a sala que não serve e traz as que servem, livres no horário novo', () => {
    const acoes = fonte('actions/appointments.ts')
    const avisos = trecho(acoes, 'export async function avisosDoRemarcar', 'export async function clienteParaAgendar')
    expect(avisos).toMatch(/recusaDaSala\(admin, \{ branchId: a\.branch_id, roomId: a\.room_id, procedureId: a\.procedure_id \}\)/)
    expect(avisos).toMatch(/salasParaOHorario\(admin, \{/)
    expect(avisos).toMatch(/salaQueNaoServe/)
    expect(avisos).toMatch(/salasQueServem/)
  })
  it('a janela oferece as salas que servem (com "Sem sala") quando a do agendamento não serve mais', () => {
    const sheet = fonte('components/branch/appointment-sheet.tsx')
    expect(sheet).toMatch(/data-sala-que-nao-serve/)
    expect(sheet).toMatch(/name="room_id"/)
    expect(sheet).toMatch(/Sem sala/)
  })
})

describe('o remarcar do app não guarda a sala que não serve mais', () => {
  it('a sala de antes só fica se serve ao procedimento', () => {
    const portal = fonte('actions/portal-agendamentos.ts')
    const remarcar = trecho(portal, 'export async function remarcarPelaCliente', 'export async function horariosParaRemarcar')
    expect(remarcar).toMatch(/recusaDaSala\(admin, \{ branchId: unidade, roomId: a\.room_id, procedureId: a\.procedure_id \}\)/)
  })
})
