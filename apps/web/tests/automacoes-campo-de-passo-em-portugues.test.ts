import { describe, it, expect } from 'vitest'
import { NODES, type GrafoDeAutomacao } from '@estetica-os/types'
import { resumoDoNo } from '@/lib/automacoes/resumo'
import { validarGrafo } from '@/lib/automacoes/validar'

/**
 * ED-08 (princípio 7: "Tela que uma pessoa nova não entende sozinha é defeito"):
 * "O editor fala português. Os campos aparecem pelo nome". Na Conferência 2
 * (11/12), o "Se" com uma regra sobre o que um passo anterior deixou mostrava no
 * card "passos.avisar_a_equipe.avisados é maior que 0" e, no aviso, 'a regra de
 * "passos.avisar_a_equipe.avisados" está sem o valor com que comparar', enquanto
 * o seletor dizia "Quantas pessoas avisou (Avisar a equipe)".
 */

const grafo: GrafoDeAutomacao = {
  nos: [
    { id: 'g', tipo: NODES.GATILHO_EVENTO, pos: { x: 0, y: 0 }, config: { evento: 'agendamento.criado' } },
    { id: 'a1', tipo: NODES.ACAO_NOTIFICAR_EQUIPE, nome: 'Avisar a equipe', pos: { x: 0, y: 100 }, config: {} },
    { id: 'a2', tipo: NODES.ACAO_NOTIFICAR_EQUIPE, nome: 'Avisar a equipe 2', pos: { x: 0, y: 200 }, config: {} },
    {
      id: 'se', tipo: NODES.CONDICAO_SE, pos: { x: 0, y: 300 },
      config: {
        grupo: {
          juncao: 'e',
          regras: [
            { campo: 'passos.avisar_a_equipe.avisados', operador: 'maior', valor: '' },
            { campo: 'passos.avisar_a_equipe_2.avisados', operador: 'preenchido' },
          ],
        },
      },
    },
  ],
  ligacoes: [
    { id: 'l1', de: 'g', para: 'a1' },
    { id: 'l2', de: 'a1', para: 'a2' },
    { id: 'l3', de: 'a2', para: 'se' },
  ],
} as unknown as GrafoDeAutomacao

describe('ED-08: o campo de um passo anterior aparece pelo nome', () => {
  it('o card do "Se" diz o nome do dado e de qual passo ele vem', () => {
    const se = grafo.nos.find(n => n.id === 'se')!
    const card = resumoDoNo(se.tipo, se.config as Record<string, unknown>, undefined, grafo)
    expect(card).not.toContain('passos.')
    expect(card).toContain('Quantas pessoas avisou (Avisar a equipe)')
    expect(card).toContain('Quantas pessoas avisou (Avisar a equipe 2) está preenchido')
  })

  it('o aviso da regra sem valor diz o mesmo nome', () => {
    const msgs = validarGrafo(grafo).map(p => p.mensagem).join(' | ')
    expect(msgs).not.toContain('passos.')
    expect(msgs).toContain('a regra de "Quantas pessoas avisou (Avisar a equipe)" está sem o valor com que comparar.')
  })
})
