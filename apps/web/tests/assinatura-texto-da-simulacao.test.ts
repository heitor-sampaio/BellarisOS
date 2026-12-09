import { describe, it, expect } from 'vitest'
import type { SimulacaoDoPedido } from '@estetica-os/types'
import { linhaDaSimulacao, linhaDoAgendado } from '@/lib/assinatura/texto-da-simulacao'

/**
 * O que a aba Assinatura diz antes de confirmar e depois, com o agendado
 * (desenho de 2026-12-09, Tarefa 7). Os textos são os do plano, e não vão além
 * deles (princípio 7). As datas são as de Brasília: o fim do ciclo pago chega
 * como dia (AAAA-MM-DD) e não passa por `new Date` (que o levaria à véspera).
 */
const base: SimulacaoDoPedido = {
  tipo: 'igual', totalAtual: 20000, totalNovo: 20000, proporcionalCentavos: 0, valeEm: null,
  perde: [], recusa: null, cicloFim: null, dias: null,
}
// O Intl escreve "R$" com o espaço que não quebra; o teste compara o texto com espaço comum.
const limpo = (t: string | null) => t?.replace(/ /g, ' ') ?? null

describe('a linha da simulação', () => {
  it('assinar no teste: o plano a partir do fim do teste, e quanto custa', () => {
    const s = { ...base, tipo: 'escolha' as const, totalNovo: 30000, valeEm: '2026-12-19T02:59:59+00:00' }
    expect(limpo(linhaDaSimulacao(s, { atual: null, novo: 'Pro' }))).toBe('Plano Pro a partir de 18/12: R$ 300,00/mês.')
  })

  it('subir no mês pago: o proporcional de hoje e a mensalidade do próximo ciclo', () => {
    const s = { ...base, tipo: 'sobe' as const, totalNovo: 30000, proporcionalCentavos: 5161, valeEm: '2026-12-16T15:00:00+00:00', cicloFim: '2027-01-01', dias: 16 }
    expect(limpo(linhaDaSimulacao(s, { atual: 'Pro', novo: 'Escala' })))
      .toBe('Hoje: R$ 51,61 (proporcional de 16 dias). A partir de 01/01: R$ 300,00/mês.')
  })

  it('o proporcional abaixo do mínimo do Asaas vale zero', () => {
    const s = { ...base, tipo: 'sobe' as const, totalNovo: 30000, proporcionalCentavos: 0, cicloFim: '2027-01-01', dias: 1 }
    expect(limpo(linhaDaSimulacao(s, { atual: 'Pro', novo: 'Escala' }))).toBe('Hoje: R$ 0,00. A partir de 01/01: R$ 300,00/mês.')
  })

  it('um dia só, no singular', () => {
    const s = { ...base, tipo: 'sobe' as const, totalNovo: 30000, proporcionalCentavos: 600, cicloFim: '2027-01-01', dias: 1 }
    expect(limpo(linhaDaSimulacao(s, { atual: 'Pro', novo: 'Escala' }))).toBe('Hoje: R$ 6,00 (proporcional de 1 dia). A partir de 01/01: R$ 300,00/mês.')
  })

  it('descer: vale no próximo ciclo, e até lá segue o de agora', () => {
    const s = { ...base, tipo: 'desce' as const, totalNovo: 10000, valeEm: '2027-01-01T03:00:00+00:00', cicloFim: '2027-01-01', dias: 16 }
    expect(linhaDaSimulacao(s, { atual: 'Pro', novo: 'Essencial' })).toBe('Plano Essencial a partir de 01/01. Até lá, segue o Pro.')
  })

  it('tirar um adicional no mês pago: a mensalidade nova a partir do próximo ciclo', () => {
    const s = { ...base, tipo: 'desce' as const, totalNovo: 10000, valeEm: '2027-01-01T03:00:00+00:00', cicloFim: '2027-01-01', dias: 16 }
    expect(limpo(linhaDaSimulacao(s, { atual: 'Pro', novo: null }))).toBe('A partir de 01/01: R$ 100,00/mês.')
  })

  it('cancelar: termina no fim do mês pago', () => {
    const s = { ...base, tipo: 'cancela' as const, totalNovo: 0, valeEm: '2027-01-01T03:00:00+00:00' }
    expect(linhaDaSimulacao(s, { atual: 'Pro', novo: null })).toBe('Sua assinatura termina em 01/01.')
  })

  it('recusa e nada a mudar: nenhuma linha (a recusa aparece à parte)', () => {
    expect(linhaDaSimulacao({ ...base, recusa: 'Pague a fatura em aberto antes de mudar a assinatura.' }, { atual: 'Pro', novo: 'Escala' })).toBeNull()
    expect(linhaDaSimulacao(base, { atual: 'Pro', novo: 'Pro' })).toBeNull()
  })
})

describe('a linha do agendado', () => {
  const ag = { planoNome: null, cancelar: false, motivo: null, valeEm: '2027-01-01T03:00:00+00:00', escolha: false }

  it('a escolha do teste', () => {
    expect(linhaDoAgendado({ ...ag, planoNome: 'Pro', escolha: true, valeEm: '2026-12-19T02:59:59+00:00' }, null, 20000))
      .toBe('Plano Pro a partir de 18/12')
  })
  it('a descida', () => {
    expect(linhaDoAgendado({ ...ag, planoNome: 'Essencial' }, 'Pro', 10000)).toBe('Plano Essencial a partir de 01/01. Até lá, segue o Pro.')
  })
  it('o cancelamento, também o da escolha no teste', () => {
    expect(linhaDoAgendado({ ...ag, cancelar: true }, 'Pro', 0)).toBe('Sua assinatura termina em 01/01.')
    expect(linhaDoAgendado({ ...ag, planoNome: 'Pro', escolha: true, cancelar: true }, null, 0)).toBe('Sua assinatura termina em 01/01.')
  })
  it('só os adicionais', () => {
    expect(limpo(linhaDoAgendado(ag, 'Pro', 14900))).toBe('A partir de 01/01: R$ 149,00/mês.')
  })
})
