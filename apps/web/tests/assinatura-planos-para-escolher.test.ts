import { describe, it, expect } from 'vitest'
import { TUDO_LIBERADO, type RecursosDoPlano } from '@estetica-os/nucleo/lib/planos/recursos'
import { planosDaTabela } from '@/lib/assinatura/planos-para-escolher'

/**
 * A tabela dos planos da aba Assinatura (desenho de 2026-12-09, Tarefa 7,
 * correção): a coluna "Seu plano" mostra o que a rede TEM (o retrato gravado
 * na assinatura: o que ela contratou e o preço dela), não o catálogo de hoje.
 * Senão a tabela diz uma coisa e "O que o seu plano inclui" outra (princípio 3).
 */
const soAgenda: RecursosDoPlano = { ...TUDO_LIBERADO, funcionalidades: ['agenda'] }
const lidos = [
  { id: 'a', nome: 'Essencial', valor_centavos: 10000, ativo: true, recursos: { ...TUDO_LIBERADO } },
  { id: 'b', nome: 'Pro', valor_centavos: 25000, ativo: true, recursos: { ...TUDO_LIBERADO } },
]
const linha = (t: ReturnType<typeof planosDaTabela>, rotulo: string) =>
  t.comparativo.secoes.flatMap(s => s.linhas).find(l => l.rotulo === rotulo)!

describe('os planos da tabela', () => {
  it('sem plano: o catálogo, com o preço de cada um', () => {
    const t = planosDaTabela(lidos, null)
    expect(t.comparativo.planos.map(p => p.id)).toEqual(['a', 'b'])
    expect(t.precos).toEqual({ a: 10000, b: 25000 })
    expect(linha(t, 'Prontuário e fichas').celulas.map(c => c.tipo)).toEqual(['sim', 'sim'])
  })

  it('a coluna do plano da rede é o retrato: o que ela tem e quanto paga', () => {
    const t = planosDaTabela(lidos, { planoId: 'b', recursos: soAgenda, valorCentavos: 20000 })
    expect(t.precos).toEqual({ a: 10000, b: 20000 })
    expect(linha(t, 'Valor mensal').celulas[1]).toEqual({ tipo: 'texto', texto: expect.stringMatching(/200,00/) })
    expect(linha(t, 'Agenda').celulas.map(c => c.tipo)).toEqual(['sim', 'sim'])
    expect(linha(t, 'Prontuário e fichas').celulas.map(c => c.tipo)).toEqual(['sim', 'nao'])
  })

  it('sem retrato ainda (o plano escolhido no teste): o catálogo', () => {
    const t = planosDaTabela(lidos, { planoId: 'b', recursos: null, valorCentavos: 25000 })
    expect(linha(t, 'Prontuário e fichas').celulas.map(c => c.tipo)).toEqual(['sim', 'sim'])
  })
})
