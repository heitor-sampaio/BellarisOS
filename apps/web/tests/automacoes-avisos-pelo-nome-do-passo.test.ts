import { describe, it, expect } from 'vitest'
import { NODES, type GrafoDeAutomacao } from '@estetica-os/types'
import { validarGrafo } from '@/lib/automacoes/validar'

/**
 * Os avisos do editor citam o passo pelo NOME (o Heitor, 17/12, fora da lista:
 * "Corrigir"). Na Conferência 2 (11/12), com "Avisar a equipe" e "Avisar a
 * equipe 2" sem mensagem, as duas linhas diziam 'Falta a mensagem em "Avisar a
 * equipe".', o tipo do passo, e não dava para saber qual era o segundo.
 */
const grafo: GrafoDeAutomacao = {
  nos: [
    { id: 'g', tipo: NODES.GATILHO_EVENTO, pos: { x: 0, y: 0 }, config: { evento: 'agendamento.criado' } },
    { id: 'a1', tipo: NODES.ACAO_NOTIFICAR_EQUIPE, nome: 'Avisar a equipe', pos: { x: 0, y: 100 }, config: { alvo: 'responsavel' } },
    { id: 'a2', tipo: NODES.ACAO_NOTIFICAR_EQUIPE, nome: 'Avisar a equipe 2', pos: { x: 0, y: 200 }, config: { alvo: 'responsavel' } },
    { id: 'solto', tipo: NODES.ACAO_ANOTAR, nome: 'Anotar a visita', pos: { x: 0, y: 300 }, config: { texto: 'oi' } },
  ],
  ligacoes: [
    { id: 'l1', de: 'g', para: 'a1' },
    { id: 'l2', de: 'a1', para: 'a2' },
  ],
} as unknown as GrafoDeAutomacao

describe('os avisos do editor dizem o nome do passo', () => {
  it('cada passo sem mensagem é citado pelo nome dele', () => {
    const msgs = validarGrafo(grafo).map(p => p.mensagem)
    expect(msgs).toContain('Falta a mensagem em "Avisar a equipe".')
    expect(msgs).toContain('Falta a mensagem em "Avisar a equipe 2".')
  })

  it('o passo solto também é citado pelo nome', () => {
    const msgs = validarGrafo(grafo).map(p => p.mensagem)
    expect(msgs).toContain('"Anotar a visita" não está ligado ao fluxo — nunca vai acontecer.')
  })

  it('sem nome gravado, vale o nome que o editor mostra (o tipo, numerado quando repete)', () => {
    const semNome = {
      ...grafo,
      nos: grafo.nos.map(n => (n.id === 'a1' || n.id === 'a2' ? { ...n, nome: undefined } : n)),
    } as GrafoDeAutomacao
    const msgs = validarGrafo(semNome).map(p => p.mensagem)
    expect(msgs).toContain('Falta a mensagem em "Avisar a equipe 1".')
    expect(msgs).toContain('Falta a mensagem em "Avisar a equipe 2".')
  })
})
