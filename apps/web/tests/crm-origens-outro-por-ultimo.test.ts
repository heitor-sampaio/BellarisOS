import { describe, it, expect } from 'vitest'

/**
 * A8 da 51ª (princípio 7). Em "Configurar funis", o motivo de perda novo
 * entrava antes de "Outro" (`motivosComOutroPorUltimo`, A15 de 27/10), e a
 * origem nova, depois dele: a mesma ação com duas ordens. "Outro" vem sempre
 * por último também nas origens, na configuração e em toda escolha que lê
 * `origensDaRede` (o card, o painel do inbox, o Copilot).
 */
type Linha = { id: string; nome: string; ativo: boolean }

function adminFalso(linhas: Linha[]) {
  const b: Record<string, unknown> = {}
  for (const op of ['select', 'eq', 'order']) b[op] = () => b
  b.then = (ok: (r: { data: Linha[]; error: null }) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok)
  return { from: () => b } as never
}

describe('A8 da 51ª: a origem "Outro" vem por último', () => {
  it('a origem criada depois de "Outro" vem antes dele', async () => {
    const { origensDaRede } = await import('@/lib/crm/origens')
    const lidas = await origensDaRede(adminFalso([
      { id: '1', nome: 'Instagram', ativo: true },
      { id: '2', nome: 'Outro', ativo: true },
      { id: '3', nome: 'Feira de noivas', ativo: true },
    ]), 't', true)
    expect(lidas.map(o => o.nome)).toEqual(['Instagram', 'Feira de noivas', 'Outro'])
  })
})
