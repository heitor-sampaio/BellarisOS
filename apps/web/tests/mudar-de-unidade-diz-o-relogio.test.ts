import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { horaNaUnidadeNova } from '@/lib/unidades/hora-da-unidade'
import { textoDoHorarioAoMudar, perguntaDaMudanca, destinoDaMudanca } from '@/lib/agenda/mudar-de-unidade'

/**
 * A3 da 66ª simulação (indicadores FU-04: o "Mudar de unidade" diz a hora na
 * unidade nova quando a hora da parede muda, e "Quando a unidade não está no
 * horário de Brasília, a tela diz qual é o relógio"; atendimento AG-40).
 *
 * A C08, de Crateús (Brasília) para Brasiléia (Rio Branco): a janela dizia
 * "Fica às 07:00 em …", a pergunta "as 07:00 em …" e o toast o mesmo, sem
 * dizer que a hora é a de Rio Branco. A hora fala o relógio da unidade de
 * DESTINO quando ele não é o da tela (o da unidade de origem, a regra de
 * `relogioSeOutro`): "07:00 (horário de Rio Branco)", como `comORelogio`; de
 * Rio Branco para Brasília, "12:00 (horário de Brasília)" (revisão da 66ª).
 */
const fonte = (...p: string[]) => fs.readFileSync(path.resolve(__dirname, '..', ...p), 'utf8')
const SP = 'America/Sao_Paulo'
const RIO_BRANCO = 'America/Rio_Branco'
const MANAUS = 'America/Manaus'
type ComRelogio = (i: string, a: string, n: string, o: { dizORelogio: true }) => string | null
const hora = horaNaUnidadeNova as unknown as ComRelogio
// 09:00 em Crateús (Brasília) = 12:00Z = 07:00 em Rio Branco.
const NOVE_EM_CRATEUS = '2026-12-04T12:00:00.000Z'

describe('A3: a hora na unidade nova diz o relógio dela', () => {
  it('de Brasília para Rio Branco: "07:00 (horário de Rio Branco)"', () => {
    expect(hora(NOVE_EM_CRATEUS, SP, RIO_BRANCO, { dizORelogio: true })).toBe('07:00 (horário de Rio Branco)')
  })
  it('com o dia, quando ele muda: o relógio vai no fim', () => {
    // 00:30 de sex. em Brasília = 22:30 de qui. em Rio Branco.
    expect(hora('2026-12-04T03:30:00.000Z', SP, RIO_BRANCO, { dizORelogio: true })).toBe('22:30 de qui., 03/12 (horário de Rio Branco)')
  })
  it('para Brasília vindo de outro relógio: diz o de Brasília (o da tela é o da unidade de origem)', () => {
    // A revisão da A3 (a regra da 26ª, `relogioSeOutro`: o relógio quando não é o da TELA). A agenda de
    // Brasiléia, no relógio de Rio Branco, mudando para Crateús: 10:00 em Rio Branco = 12:00 em Brasília.
    expect(hora('2026-12-04T15:00:00.000Z', RIO_BRANCO, SP, { dizORelogio: true })).toBe('12:00 (horário de Brasília)')
    expect(hora(NOVE_EM_CRATEUS, RIO_BRANCO, SP, { dizORelogio: true })).toBe('09:00 (horário de Brasília)')
  })
  it('a mesma hora na parede: nada a dizer', () => {
    expect(hora(NOVE_EM_CRATEUS, MANAUS, 'America/Porto_Velho', { dizORelogio: true })).toBeNull()
  })

  it('a janela, a pergunta e o toast dizem a hora com o relógio', () => {
    const h = hora(NOVE_EM_CRATEUS, SP, RIO_BRANCO, { dizORelogio: true })
    expect(textoDoHorarioAoMudar('Cambucá Brasiléia', h))
      .toBe('Fica às 07:00 (horário de Rio Branco) em Cambucá Brasiléia. Para mudar o horário, use o Remarcar.')
    expect(perguntaDaMudanca({ de: 'Cambucá Crateús', nome: 'Cambucá Brasiléia', horaNova: h, quem: 'Dra. Tereza' }))
      .toBe('Mudar o agendamento de Cambucá Crateús para as 07:00 (horário de Rio Branco) em Cambucá Brasiléia, com Dra. Tereza? A cliente é avisada da unidade nova.')
    expect(destinoDaMudanca('Cambucá Brasiléia', h)).toBe('as 07:00 (horário de Rio Branco) em Cambucá Brasiléia')
  })

  it('o servidor manda a hora já com o relógio da unidade nova', () => {
    const a = fonte('actions', 'appointments.ts')
    const corpo = a.slice(a.indexOf('export async function opcoesParaMudarDeUnidade'), a.indexOf('const EntradaDaMudancaDeUnidade'))
    expect(corpo).toMatch(/horaNova: horaNaUnidadeNova\(a\.scheduled_at, fusoAtual, [^\n]*\{ dizORelogio: true \}\)/)
  })
})
