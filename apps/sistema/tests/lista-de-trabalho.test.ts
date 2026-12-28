import { describe, it, expect } from 'vitest'
import { listaDeTrabalho, type RedeDaLista } from '@/lib/redes/lista-de-trabalho'

/** O Início abre pelo que há para fazer hoje, com o motivo em cada linha (o Heitor, 28/12/2026). */
const agora = new Date('2026-12-28T15:00:00Z')
const rede = (id: string, r: Partial<RedeDaLista> = {}): RedeDaLista => ({
  id, name: `Rede ${id}`, is_active: true, plan_status: 'active', trial_ends_at: null, em_atraso_desde: null, ...r,
})
const nota = (tenant_id: string, proximo_contato: string | null, created_at = '2026-12-20T12:00:00Z') =>
  ({ tenant_id, proximo_contato, created_at })
const ver = (redes: RedeDaLista[], notas: ReturnType<typeof nota>[] = []) =>
  listaDeTrabalho(redes, notas, agora).map(l => [l.id, l.motivos.map(m => m.texto)])

describe('a lista de trabalho do Início', () => {
  it('cada motivo, com o texto dele', () => {
    expect(ver([
      rede('atraso', { plan_status: 'past_due', em_atraso_desde: '2026-12-10' }),
      rede('acaba', { plan_status: 'trial', trial_ends_at: '2026-12-31T02:59:59Z' }),
      rede('hoje', { plan_status: 'trial', trial_ends_at: '2026-12-29T02:59:59Z' }),
      rede('venceu', { plan_status: 'trial', trial_ends_at: '2026-12-20T02:59:59Z' }),
      rede('suspensa', { plan_status: 'suspended', em_atraso_desde: '2026-11-01' }),
      rede('desligada', { is_active: false }),
    ])).toEqual([
      ['venceu', ['Teste terminou em 19/12/2026']],
      ['hoje', ['Teste termina hoje']],
      ['acaba', ['Teste termina em 2 dias']],
      ['atraso', ['Em atraso desde 10/12/2026']],
      ['suspensa', ['Suspensa, em atraso desde 01/11/2026']],
      ['desligada', ['Desligada à mão']],
    ])
  })

  it('o contato combinado vem primeiro, o mais atrasado antes', () => {
    expect(ver([rede('a'), rede('b'), rede('c', { plan_status: 'past_due', em_atraso_desde: '2026-12-10' })],
      [nota('a', '2026-12-28'), nota('b', '2026-12-26')])).toEqual([
      ['b', ['Contato atrasado, era para 26/12/2026']],
      ['a', ['Contato combinado para hoje']],
      ['c', ['Em atraso desde 10/12/2026']],
    ])
  })

  it('a rede com dois motivos aparece uma vez, com os dois', () => {
    expect(ver([rede('a', { plan_status: 'past_due', em_atraso_desde: '2026-12-10' })], [nota('a', '2026-12-28')]))
      .toEqual([['a', ['Contato combinado para hoje', 'Em atraso desde 10/12/2026']]])
  })

  it('vale a anotação mais nova: sem data nela, ou com data adiante, não há contato hoje', () => {
    expect(ver([rede('a'), rede('b')], [
      nota('a', '2026-12-28', '2026-12-01T12:00:00Z'), nota('a', null, '2026-12-27T12:00:00Z'), nota('b', '2026-12-29'),
    ])).toEqual([])
  })

  it('fica de fora quem não pede nada: em dia, teste que ainda vai longe ou sem prazo, cancelada', () => {
    expect(ver([
      rede('dia'), rede('longe', { plan_status: 'trial', trial_ends_at: '2027-01-10T02:59:59Z' }),
      rede('sem-prazo', { plan_status: 'trial' }), rede('cancelada', { plan_status: 'canceled', trial_ends_at: '2026-12-20T02:59:59Z' }),
    ])).toEqual([])
  })
})

/** A situação vem do banco: o Sistema não fala com a Meta (o Heitor, 28/12/2026). */
describe('o WhatsApp oficial parado', () => {
  const parados = [{ tenant_id: 'a', motivos: [{ curto: 'sem forma de pagamento' }] }, { tenant_id: 'a', motivos: [{ curto: 'bloqueado pela Meta' }] },
    { tenant_id: 'susp', motivos: [{ curto: 'x' }] }, { tenant_id: 'desl', motivos: [{ curto: 'x' }] }, { tenant_id: 'b', motivos: [] }]
  const redes = [rede('a'), rede('b', { plan_status: 'past_due', em_atraso_desde: '2026-12-10' }), rede('c'),
    rede('susp', { plan_status: 'suspended' }), rede('desl', { is_active: false })]

  it('uma linha por rede, com os motivos curtos, depois dos outros; a bloqueada não ganha a linha', () => {
    expect(listaDeTrabalho(redes, [], agora, parados).map(l => [l.id, l.motivos.map(m => m.texto)])).toEqual([
      ['b', ['Em atraso desde 10/12/2026', 'WhatsApp oficial parado']],
      ['susp', ['Suspensa']],
      ['desl', ['Desligada à mão']],
      ['a', ['WhatsApp oficial parado: sem forma de pagamento, bloqueado pela Meta']],
    ])
  })
})
