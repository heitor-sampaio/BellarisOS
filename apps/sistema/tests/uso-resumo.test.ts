import { describe, it, expect } from 'vitest'
import { resumoDoUso, type LinhaDeUso, type RedeDoUso } from '@/lib/uso/resumo'

/** A leitura do uso (o Heitor, 29/12/2026: "onde investir em dev ou nao"). Os cortes são decisão do Claude, no desenho. */
const HOJE = '2027-03-31'
const DESDE = '2027-01-01'
const redes = (n: number, tem = ['agenda', 'estoque', 'pre_pago', 'relatorios']): RedeDoUso[] =>
  Array.from({ length: n }, (_, i) => ({ id: `r${i}`, nome: `Rede ${i}`, tem }))
const linha = (i: number, chave: string, o: Partial<LinhaDeUso> = {}): LinhaDeUso => ({
  tenant_id: `r${i}`, chave, abriu_em: '2027-03-20', usou_em: null, usou_desde: null, semanas: 0, pessoas: 0, ...o,
})
const usou = (semanas: number, usou_desde = '2027-01-05'): Partial<LinhaDeUso> => ({ usou_em: '2027-03-20', usou_desde, semanas, pessoas: 2 })
/** Dez redes ativas: todas abriram a agenda. */
const ativas = Array.from({ length: 10 }, (_, i) => linha(i, 'agenda', usou(3)))
const de = (linhas: LinhaDeUso[], chave = 'estoque', n = 10, desde = DESDE) =>
  resumoDoUso([...ativas.slice(0, n), ...linhas], redes(n), HOJE, desde).find(f => f.chave === chave)!

describe('os números de cada funcionalidade', () => {
  it('conta por rede ativa que tem a funcionalidade', () => {
    const f = de([linha(0, 'estoque'), linha(1, 'estoque', usou(1)), linha(2, 'estoque', usou(2))])
    expect(f).toMatchObject({ tem: 10, abriram: 3, usaram: 2, voltaram: 1, pessoas: 4 })
  })

  it('a rede sem nada no período fica fora, e a que não tem no plano também', () => {
    const todas = [...redes(3), { id: 'parada', nome: 'Parada', tem: ['agenda', 'estoque'] }, { id: 'semplano', nome: 'Sem', tem: ['agenda'] }]
    const linhas = [...ativas.slice(0, 3), { ...linha(0, 'agenda'), tenant_id: 'semplano' }, { ...linha(0, 'estoque', usou(2)), tenant_id: 'semplano' }]
    const f = resumoDoUso(linhas, todas, HOJE, DESDE).find(x => x.chave === 'estoque')!
    expect(f).toMatchObject({ tem: 3, abriram: 0, usaram: 0 })
  })

  it('quem usou abriu, mesmo antes de o registro existir', () => {
    expect(de([linha(0, 'estoque', { ...usou(1), abriu_em: null })])).toMatchObject({ abriram: 1, usaram: 1 })
  })

  it('a linha traz as redes, com o último uso, e nenhum nome de pessoa', () => {
    const f = de([linha(1, 'estoque', usou(2)), linha(0, 'estoque')])
    expect(f.redes[0]).toEqual({ id: 'r1', nome: 'Rede 1', abriu: true, usou: true, voltou: true, pessoas: 2, ultimo: '2027-03-20' })
    expect(f.redes).toHaveLength(10)
    expect(f.redes[9]).toMatchObject({ abriu: false, usou: false, ultimo: null })
  })
})

describe('a leitura', () => {
  const n = (quantas: number, o: Partial<LinhaDeUso> = {}, chave = 'estoque') => Array.from({ length: quantas }, (_, i) => linha(i, chave, o))

  it.each([
    ['Poucas abrem', n(2, usou(3))],
    ['Abrem e não usam', [...n(1, usou(3)), linha(5, 'estoque'), linha(6, 'estoque')]],
    ['Usam e não voltam', [...n(3, usou(1)), linha(7, 'estoque', usou(2))]],
    ['Em uso', [...n(1, usou(1)), linha(5, 'estoque', usou(2)), linha(6, 'estoque', usou(3))]],
  ])('%s', (leitura, linhas) => {
    expect(de(linhas).leitura).toBe(leitura)
  })

  it('no corte exato (30% e metade), não acusa', () => {
    expect(de([...n(3, usou(3))]).leitura).toBe('Em uso')
    expect(de([...n(2, usou(3)), linha(5, 'estoque'), linha(6, 'estoque')]).leitura).toBe('Em uso')
  })

  it('com menos de 5 redes tendo, não julga', () => {
    expect(de([], 'estoque', 4).leitura).toBe('Poucas redes ainda')
  })

  it('a rede que começou a usar há menos de 14 dias não conta como quem não voltou', () => {
    expect(de(n(4, usou(1, '2027-03-18'))).leitura).toBe('Em uso')
    expect(de(n(4, usou(1, '2027-03-17'))).leitura).toBe('Usam e não voltam')
  })

  it('antes de 14 dias de registro, não julga pela abertura', () => {
    expect(de(n(1, usou(3)), 'estoque', 10, '2027-03-18').leitura).toBe('Medindo')
    expect(de(n(1, usou(3)), 'estoque', 10, '2027-03-17').leitura).toBe('Poucas abrem')
    expect(de(n(6, usou(3)), 'estoque', 10, '2027-03-18').leitura).toBe('Em uso')
  })

  it('sem tela própria, compara quem usou com quem tem', () => {
    const f = de(n(2, usou(3), 'pre_pago'), 'pre_pago')
    expect(f).toMatchObject({ abriram: null, usaram: 2, leitura: 'Poucas usam' })
    expect(de(n(3, usou(3), 'pre_pago'), 'pre_pago').leitura).toBe('Em uso')
  })

  it('o que pede atenção vem primeiro', () => {
    const todas = resumoDoUso([...ativas, ...n(3, usou(1))], redes(10), HOJE, DESDE).map(f => [f.chave, f.leitura])
    expect(todas.findIndex(([c]) => c === 'relatorios')).toBeLessThan(todas.findIndex(([c]) => c === 'estoque'))
    expect(todas.findIndex(([c]) => c === 'estoque')).toBeLessThan(todas.findIndex(([c]) => c === 'agenda'))
  })
})
