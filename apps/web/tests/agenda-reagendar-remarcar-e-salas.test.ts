import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buscaDoReagendar, semOPedido } from '@/components/shared/novo-agendamento-da-url'
import { filtrosDaAgenda } from '@/lib/agenda/filtros'
import { motivoDoConfirmarDesligado } from '@/lib/agenda/motivo-do-confirmar'
import { nomeDaSalaNoCartao } from '@/lib/agenda/sala-no-cartao'
import { RECUSA_DA_SALA_OCUPADA } from '@/lib/agenda/so-o-que-esta-livre'

/**
 * A agenda e as salas (decisões do Claude, 28/11):
 * - O "Reagendar" (AG-38): o novo agendamento vem com a cliente, o procedimento
 *   e quem atende. O pedido ia na URL como `?profissional=`, o MESMO nome do
 *   filtro de profissional da agenda (18/11): o Reagendar filtrava a grade e,
 *   ao abrir o modal, apagava o filtro que a pessoa tinha posto. E o modal só
 *   lia o procedimento e quem atende ao NASCER (a cliente, por efeito): o pedido
 *   que chegava com ele já aberto trazia só a cliente.
 * - A falta marcada termina com o próximo passo à mão: o "Reagendar" no retorno
 *   da ação (AG-38, princípio 7).
 * - O remarcar avisa a sala ocupada no horário novo ANTES de gravar (AG-11: "o
 *   aviso de bloqueio, de fora do expediente, de choque ou de sala está na tela
 *   antes de gravar"), com o Confirmar desligado.
 * - A sala escolhida que o servidor recusou por ocupada volta marcada (AG-45).
 * - A sala desativada continua no cartão do agendamento já marcado, com a marca
 *   (princípio 3: a sala gravada continua valendo).
 * - O agendar do app grava a sala ÚNICA que serve ao procedimento, livre (a
 *   regra da única opção, como o remarcar do app e o checkout do plano).
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('o pedido do Reagendar na URL', () => {
  it('leva a cliente, o procedimento e quem atende, sem mexer no filtro de profissional da agenda', () => {
    const busca = buscaDoReagendar('date=2026-11-28&profissional=filtro1&cancelados=1', { cliente: 'c1', procedimento: 'p1', profissional: 'prof1' })
    const q = new URLSearchParams(busca)
    expect(q.get('novo')).toBe('1')
    expect(q.get('cliente')).toBe('c1')
    expect(q.get('procedimento')).toBe('p1')
    expect(q.get('quem_atende')).toBe('prof1')
    // O filtro que a pessoa tinha posto fica como estava.
    expect(q.get('profissional')).toBe('filtro1')
    expect(q.get('cancelados')).toBe('1')
    expect(filtrosDaAgenda({ profissional: q.get('profissional') ?? undefined }, { profissionais: ['filtro1', 'prof1'], salas: [], tags: [] }).profissional).toBe('filtro1')
  })
  it('sem filtro, o Reagendar não cria um', () => {
    const q = new URLSearchParams(buscaDoReagendar('date=2026-11-28', { cliente: 'c1', procedimento: 'p1', profissional: 'prof1' }))
    expect(q.get('profissional')).toBeNull()
  })
  it('aberto o modal, sai só o pedido: o dia e os filtros ficam', () => {
    expect(semOPedido('date=2026-11-28&profissional=filtro1&novo=1&cliente=c1&procedimento=p1&quem_atende=prof1'))
      .toBe('date=2026-11-28&profissional=filtro1')
  })
  it('a janela do agendamento monta o Reagendar por ele', () => {
    const sheet = fonte('components/branch/appointment-sheet.tsx')
    expect(sheet).toMatch(/buscaDoReagendar\(/)
    expect(sheet).not.toMatch(/q\.set\('profissional'/)
  })
})

describe('o modal aplica o pedido que chega com ele já aberto', () => {
  it('o procedimento e quem atende do pedido valem também depois de montado (como a cliente)', () => {
    const modal = fonte('components/branch/appointment-modal.tsx')
    expect(modal).toMatch(/if \(pedidoVisto !== chaveDoPedido\)/)
    expect(modal).toMatch(/if \(procedimentoInicialId\) setProcId\(procedimentoInicialId\)/)
    expect(modal).toMatch(/if \(profissionalInicialId\) setProfId\(profissionalInicialId\)/)
  })
})

describe('a falta marcada termina com o "Reagendar"', () => {
  it('o retorno da falta traz o "Reagendar"', () => {
    const sheet = fonte('components/branch/appointment-sheet.tsx')
    expect(sheet).toMatch(/status === 'NO_SHOW'[\s\S]{0,200}action: \{ label: 'Reagendar'/)
  })
})

describe('o remarcar e a sala do agendamento', () => {
  it('o motivo do Confirmar desligado diz o que fazer (no remarcar não se escolhe a sala)', () => {
    expect(motivoDoConfirmarDesligado({ salaDoAgendamento: true })).toBe('Escolha outro horário: a sala do agendamento está ocupada.')
    // O choque e o bloqueio vêm antes, como sempre.
    expect(motivoDoConfirmarDesligado({ choque: true, salaDoAgendamento: true })).toBe('Escolha outro horário: este bate com outro atendimento.')
  })
  it('o aviso do remarcar confere a sala do agendamento no horário novo', () => {
    const acoes = fonte('actions/appointments.ts')
    const corpo = acoes.slice(acoes.indexOf('export async function avisosDoRemarcar'), acoes.indexOf('export async function clienteParaAgendar'))
    expect(corpo).toMatch(/horarioOcupado\(admin, \{[\s\S]*?roomId: a\.room_id/)
    expect(corpo).toMatch(/salaOcupada:/)
  })
  it('a janela diz "Não vai ser remarcado" com o nome da sala, e o Confirmar desliga', () => {
    const sheet = fonte('components/branch/appointment-sheet.tsx')
    expect(sheet).toMatch(/Não vai ser remarcado: \{salaRemarcar\} já está ocupada nesse horário\./)
    expect(sheet).toMatch(/salaDoAgendamento: !!salaRemarcar/)
  })
})

describe('a sala recusada pelo servidor volta marcada (AG-45)', () => {
  it('a recusa é a do núcleo', () => {
    expect(fonte('lib/appointments/core.ts')).toContain(`return { error: '${RECUSA_DA_SALA_OCUPADA}' }`)
  })
  it('recusada, a janela relê as salas do horário', () => {
    const modal = fonte('components/branch/appointment-modal.tsx')
    expect(modal).toMatch(/state\?\.error === RECUSA_DA_SALA_OCUPADA\) setRodadaDasSalas/)
    expect(modal).toMatch(/const chaveDasSalas = `[^`]*\$\{rodadaDasSalas\}`/)
  })
})

describe('a sala desativada no cartão do agendamento já marcado', () => {
  it('fica com a marca', () => {
    expect(nomeDaSalaNoCartao({ name: 'Sala 3', is_active: false })).toBe('Sala 3 (desativada)')
    expect(nomeDaSalaNoCartao({ name: 'Sala 1', is_active: true })).toBe('Sala 1')
    expect(nomeDaSalaNoCartao(null)).toBeNull()
  })
  it('as duas agendas leem a sala gravada, ativa ou não', () => {
    expect(fonte('app/[slug]/agenda/page.tsx')).toMatch(/nomeDaSalaNoCartao\(/)
    expect(fonte('app/admin/agenda/page.tsx')).toMatch(/rooms\(name, is_active\)/)
    expect(fonte('components/admin/admin-agenda-view.tsx')).toMatch(/roomName:\s+nomeDaSalaNoCartao\(selecionado\.rooms/)
  })
})

describe('o agendar do app grava a sala única do procedimento', () => {
  it('pela mesma conta do remarcar do app (salaUnicaDoHorario)', () => {
    const acoes = fonte('actions/appointments.ts')
    const corpo = acoes.slice(acoes.indexOf('export async function createClientAppointment'), acoes.indexOf('export async function getSchedulingDaySlots'))
    expect(corpo).toMatch(/salaUnicaDoHorario\(admin, \{/)
    expect(corpo).toMatch(/roomId:\s+sala/)
  })
})
