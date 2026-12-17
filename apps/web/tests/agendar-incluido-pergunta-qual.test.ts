import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O Heitor, 17/12, fora da lista da Conferência 2, etapa 4 ("Corrigir"): com
 * pré-pago e pacote do mesmo procedimento, o "Incluído" do agendar escolhia o
 * pré-pago sozinho. Agora pergunta qual usar: nenhum vem escolhido, e o
 * Confirmar espera a escolha (ou o "Não usar"). Com um só incluído daquele
 * procedimento, ele continua vindo escolhido (A20 da 8ª).
 */

const ler = (caminho: string) => readFileSync(join(__dirname, '..', caminho), 'utf8')
const c = (tipo: 'PRE_PAGO' | 'PACOTE' | 'PLANO', id: string, procedureId = 'limpeza') => ({ tipo, id, procedureId })

describe('o "Incluído" do agendar pergunta qual usar quando há mais de um tipo do mesmo procedimento', () => {
  it('pré-pago e pacote do mesmo procedimento: nenhum escolhido, pergunta entre os dois', async () => {
    const { escolhaDoIncluido } = await import('@/lib/creditos/escolha-do-incluido')
    const r = escolhaDoIncluido([c('PRE_PAGO', 'u1'), c('PACOTE', 's1'), c('PACOTE', 's9', 'outro')], 'limpeza')
    expect(r.automatico).toBeNull()
    expect(r.perguntar.map(x => x.id)).toEqual(['u1', 's1'])
  })

  it('um só daquele procedimento: vem escolhido, sem pergunta', async () => {
    const { escolhaDoIncluido } = await import('@/lib/creditos/escolha-do-incluido')
    const r = escolhaDoIncluido([c('PACOTE', 's1'), c('PRE_PAGO', 'u2', 'outro')], 'limpeza')
    expect(r.automatico?.id).toBe('s1')
    expect(r.perguntar).toEqual([])
  })

  it('sem procedimento escolhido ou sem incluído dele: nada', async () => {
    const { escolhaDoIncluido } = await import('@/lib/creditos/escolha-do-incluido')
    expect(escolhaDoIncluido([c('PACOTE', 's1')], '')).toEqual({ automatico: null, perguntar: [] })
    expect(escolhaDoIncluido([c('PACOTE', 's1')], 'outro')).toEqual({ automatico: null, perguntar: [] })
  })

  it('a janela de agendar usa a escolha, pergunta e espera a resposta para confirmar', () => {
    const t = ler('components/branch/appointment-modal.tsx')
    expect(t).toContain('escolhaDoIncluido(')
    expect(t).toContain('data-pergunta-do-incluido')
    expect(t).toMatch(/disabled=\{[^}]*perguntaDoIncluido/)
  })
})
