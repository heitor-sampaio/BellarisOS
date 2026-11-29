import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { comQuemNoRemarcar } from '@/lib/clientes/com-quem-no-remarcar'

/**
 * D12 da 47ª simulação (AG-50: no remarcar do app noutra unidade, "o mesmo
 * profissional só fica se atende lá"; AG-52: a cliente escolhe entre quem
 * realiza na unidade): a Juraci remarcou de Marechal para Naviraí, e a Dra.
 * Celina, que atende nas três unidades, não aparecia — só as outras e "Quem
 * estiver livre". Os chips "Só com X" / "Sem preferência" olhavam a unidade DO
 * AGENDAMENTO (onde só ela realizava), e a lista tirava a atual. Agora o "Com
 * quem?" é o da unidade ESCOLHIDA: a atual entra se realiza lá.
 */
const celina = { id: 'celina', nome: 'Celina', atual: true }
const rosa = { id: 'rosa', nome: 'Rosa', atual: false }

describe('o "Com quem?" do remarcar do app, pela unidade escolhida', () => {
  it('noutra unidade em que a atual realiza, com mais gente: "Só com ela", "Sem preferência" e as outras', () => {
    const r = comQuemNoRemarcar({ outraUnidade: true, comAMesmaNaUnidade: true, ofereceSemPreferencia: false, pessoas: [celina, rosa] })
    expect(r.comAMesma).toBe(true)
    expect(r.ofereceComQuem).toBe(true)
    expect(r.outras.map(p => p.id)).toEqual(['rosa'])
  })
  it('noutra unidade em que a atual NÃO realiza: quem estiver livre, ou uma das de lá', () => {
    const r = comQuemNoRemarcar({ outraUnidade: true, comAMesmaNaUnidade: true, ofereceSemPreferencia: true, pessoas: [rosa] })
    expect(r.comAMesma).toBe(false)
    expect(r.ofereceComQuem).toBe(false)
    expect(r.outras.map(p => p.id)).toEqual(['rosa'])
  })
  it('noutra unidade em que só ela realiza: fica com ela, sem escolha', () => {
    const r = comQuemNoRemarcar({ outraUnidade: true, comAMesmaNaUnidade: true, ofereceSemPreferencia: true, pessoas: [celina] })
    expect(r).toEqual({ comAMesma: true, ofereceComQuem: false, outras: [] })
  })
  it('enquanto a lista da unidade não chega, vale o que a página disse', () => {
    expect(comQuemNoRemarcar({ outraUnidade: true, comAMesmaNaUnidade: false, ofereceSemPreferencia: true, pessoas: null }))
      .toEqual({ comAMesma: false, ofereceComQuem: false, outras: [] })
  })
  it('na mesma unidade, como sempre', () => {
    expect(comQuemNoRemarcar({ outraUnidade: false, comAMesmaNaUnidade: false, ofereceSemPreferencia: true, pessoas: [celina, rosa] }))
      .toEqual({ comAMesma: true, ofereceComQuem: true, outras: [rosa] })
    expect(comQuemNoRemarcar({ outraUnidade: false, comAMesmaNaUnidade: false, ofereceSemPreferencia: false, pessoas: [celina] }))
      .toEqual({ comAMesma: true, ofereceComQuem: false, outras: [] })
  })
  it('a tela usa a regra', () => {
    const tela = readFileSync(join(__dirname, '..', 'components/client-portal/alterar-agendamento.tsx'), 'utf8')
    expect(tela).toMatch(/comQuemNoRemarcar\(\{/)
    expect(tela).not.toMatch(/filter\(x => !x\.atual\)/)
  })
})
